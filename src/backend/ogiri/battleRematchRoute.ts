import { Hono } from 'hono';
import { API_ROUTES } from '../../shared/apiRoutes';
import { OgiriBattleDetail } from '../../shared/ogiriBattleTypes';
import { OgiriGenreId, OgiriTechniqueId } from '../../shared/ogiriTypes';
import { invalidateBattleListCache, loadBattleDetail } from './battleQueries';
import { OGIRI_INFERENCE_CONFIG, OGIRI_MODELS } from './config';
import { callGeminiJson } from './geminiClient';
import { buildPromptGenerationRequest } from './prompts';
import {
  OgiriBindings,
  OgiriRouteDeps,
  VALID_GENRE_SET,
  VALID_TECHNIQUE_SET,
} from './routeHelpers';

const PENDING_PREFIX = 'pending:';
const PENDING_STALE_MS = 20_000;
const WAIT_POLL_MS = 400;
const WAIT_MAX_TRIES = 20;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function isPendingTokenStale(token: string): boolean {
  const parts = token.split(':');
  const ts = Number(parts[2]);
  return !Number.isFinite(ts) || Date.now() - ts > PENDING_STALE_MS;
}

async function ensureUserInBattle(
  db: OgiriBindings['DB'],
  battleId: string,
  userId: string
): Promise<void> {
  const pid = `ogbp_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  await db.prepare(
    "INSERT OR IGNORE INTO ogiri_battle_participants (id, battle_id, user_id, joined_at) VALUES (?, ?, ?, datetime('now'))"
  )
    .bind(pid, battleId, userId)
    .run();
  invalidateBattleListCache();
}

async function resolveExistingNextBattle(
  db: OgiriBindings['DB'],
  parentBattleId: string,
  nextId: string,
  userId: string
): Promise<OgiriBattleDetail | null> {
  const exists = await db.prepare('SELECT id FROM ogiri_battles WHERE id = ?')
    .bind(nextId)
    .first<{ id: string }>();
  if (!exists) {
    await db.prepare('UPDATE ogiri_battles SET next_battle_id = NULL WHERE id = ? AND next_battle_id = ?')
      .bind(parentBattleId, nextId)
      .run();
    return null;
  }
  await ensureUserInBattle(db, nextId, userId);
  return loadBattleDetail(db, nextId, userId);
}

/**
 * 「同じメンバーで次の1問！」同期エンドポイント。
 * 原子ロック（next_battle_id）により、全員同時・時間差押下のどちらでも1ルームだけ生成し全員を合流させる。
 */
export function registerBattleRematchRoute(
  router: Hono<{ Bindings: OgiriBindings }>,
  deps: OgiriRouteDeps
): void {
  const { checkRateLimit } = deps;

  router.post(`${API_ROUTES.OGIRI_BATTLES}/:id/rematch`, async (c) => {
    try {
      const limited = await checkRateLimit(c, 'ogiri-battle-rematch', 20);
      if (limited) return limited;

      const parentId = c.req.param('id');
      const body = await c.req.json<{ userId?: string }>();
      const userId = (body.userId || '').trim();
      if (!userId) return c.json({ success: false, error: 'userId is required' }, 400);

      const [parentRow, userRow] = await Promise.all([
        c.env.DB.prepare(
          'SELECT id, mode_type, genre, is_blind, status, next_battle_id FROM ogiri_battles WHERE id = ?'
        )
          .bind(parentId)
          .first<{
            id: string;
            mode_type: string | null;
            genre: string;
            is_blind: number;
            status: string;
            next_battle_id: string | null;
          }>(),
        c.env.DB.prepare('SELECT id FROM users WHERE id = ?')
          .bind(userId)
          .first<{ id: string }>(),
      ]);

      if (!parentRow) return c.json({ success: false, error: '対決ルームが見つかりません' }, 404);
      if (!userRow) return c.json({ success: false, error: 'User not found' }, 404);

      const apiKey = c.env.GEMINI_API_KEY;
      if (!apiKey) return c.json({ success: false, error: 'GEMINI_API_KEY is not configured' }, 500);

      for (let attempt = 0; attempt < 2; attempt++) {
        const cur = attempt === 0
          ? parentRow
          : await c.env.DB.prepare(
              'SELECT id, mode_type, genre, is_blind, status, next_battle_id FROM ogiri_battles WHERE id = ?'
            )
              .bind(parentId)
              .first<typeof parentRow>();
        if (!cur) return c.json({ success: false, error: '対決ルームが見つかりません' }, 404);

        const linked = (cur.next_battle_id || '').trim();

        // 1. 確定済みリンクがある場合は既存ルームへ合流（AI呼び出し0回）
        if (linked && !linked.startsWith(PENDING_PREFIX)) {
          const detail = await resolveExistingNextBattle(c.env.DB, parentId, linked, userId);
          if (detail) {
            return c.json({ success: true, detail, joinedExisting: true });
          }
          continue;
        }

        // 2. 他メンバーが生成中の場合は確定まで待機して同じルームに合流
        if (linked.startsWith(PENDING_PREFIX)) {
          if (isPendingTokenStale(linked)) {
            await c.env.DB.prepare(
              'UPDATE ogiri_battles SET next_battle_id = NULL WHERE id = ? AND next_battle_id = ?'
            )
              .bind(parentId, linked)
              .run();
            continue;
          }

          for (let i = 0; i < WAIT_MAX_TRIES; i++) {
            await sleep(WAIT_POLL_MS);
            const polled = await c.env.DB.prepare(
              'SELECT next_battle_id FROM ogiri_battles WHERE id = ?'
            )
              .bind(parentId)
              .first<{ next_battle_id: string | null }>();
            const val = (polled?.next_battle_id || '').trim();
            if (!val) break;
            if (!val.startsWith(PENDING_PREFIX)) {
              const detail = await resolveExistingNextBattle(c.env.DB, parentId, val, userId);
              if (detail) {
                return c.json({ success: true, detail, joinedExisting: true });
              }
              break;
            }
          }
          continue;
        }

        // 3. 未作成なので原子ロックで生成権を獲得
        const now = Date.now();
        const suffix = Math.random().toString(36).substring(2, 7);
        const newBattleId = `ogb_${now}_${suffix}`;
        const pendingToken = `${PENDING_PREFIX}${newBattleId}:${now}`;

        const claimRes = await c.env.DB.prepare(
          "UPDATE ogiri_battles SET next_battle_id = ? WHERE id = ? AND (next_battle_id IS NULL OR next_battle_id = '')"
        )
          .bind(pendingToken, parentId)
          .run();

        if ((claimRes.meta?.changes || 0) === 0) {
          // 同時リクエストで別端末が先着 → 次ループで待機・合流
          continue;
        }

        try {
          const modeType: OgiriTechniqueId | null =
            cur.mode_type && VALID_TECHNIQUE_SET.has(cur.mode_type)
              ? (cur.mode_type as OgiriTechniqueId)
              : null;
          const genre: OgiriGenreId =
            cur.genre && VALID_GENRE_SET.has(cur.genre)
              ? (cur.genre as OgiriGenreId)
              : 'random';

          const [recentRes, partsRes] = await Promise.all([
            c.env.DB.prepare('SELECT prompt_text FROM ogiri_prompts ORDER BY created_at DESC LIMIT 20')
              .all<{ prompt_text: string }>(),
            c.env.DB.prepare('SELECT user_id FROM ogiri_battle_participants WHERE battle_id = ?')
              .bind(parentId)
              .all<{ user_id: string }>(),
          ]);

          const recentPrompts = (recentRes.results || []).map((r) => r.prompt_text);
          const { systemInstruction, userText } = buildPromptGenerationRequest({
            modeType,
            genre,
            recentPrompts,
          });

          const { data } = await callGeminiJson<{ prompt_text?: string }>({
            apiKey,
            model: OGIRI_MODELS.PROMPT,
            systemInstruction,
            userText,
            temperature: OGIRI_INFERENCE_CONFIG.PROMPT_TEMPERATURE,
          });

          const promptText = String(data?.prompt_text || '').trim();
          if (!promptText) {
            throw new Error('お題の生成結果が空でした');
          }

          const promptId = `ogp_${now}_${suffix}`;
          await c.env.DB.prepare(
            "INSERT INTO ogiri_prompts (id, user_id, prompt_text, mode_type, genre, hint_revealed, created_at) VALUES (?, ?, ?, ?, ?, 0, datetime('now'))"
          )
            .bind(promptId, userId, promptText, modeType, genre)
            .run();

          await c.env.DB.prepare(
            "INSERT INTO ogiri_battles (id, prompt_id, created_by, mode_type, genre, is_blind, status, ai_summary, created_at) VALUES (?, ?, ?, ?, ?, ?, 'open', '', datetime('now'))"
          )
            .bind(newBattleId, promptId, userId, modeType, genre, cur.is_blind ? 1 : 0)
            .run();

          const memberIds = Array.from(
            new Set([userId, ...(partsRes.results || []).map((p) => p.user_id)])
          ).filter(Boolean);
          for (const uid of memberIds) {
            await ensureUserInBattle(c.env.DB, newBattleId, uid);
          }

          await c.env.DB.prepare(
            'UPDATE ogiri_battles SET next_battle_id = ? WHERE id = ? AND next_battle_id = ?'
          )
            .bind(newBattleId, parentId, pendingToken)
            .run();
          invalidateBattleListCache();

          const detail = await loadBattleDetail(c.env.DB, newBattleId, userId);
          return c.json({ success: true, detail, joinedExisting: false });
        } catch (createErr) {
          await c.env.DB.prepare(
            'UPDATE ogiri_battles SET next_battle_id = NULL WHERE id = ? AND next_battle_id = ?'
          )
            .bind(parentId, pendingToken)
            .run();
          throw createErr;
        }
      }

      return c.json(
        { success: false, error: '他のメンバーが次のお題を用意中です。数秒後にもう一度お試しください。' },
        409
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('[OGIRI_BATTLE_REMATCH] error:', msg);
      return c.json({ success: false, error: `次の対決ルーム作成に失敗しました: ${msg}` }, 502);
    }
  });
}
