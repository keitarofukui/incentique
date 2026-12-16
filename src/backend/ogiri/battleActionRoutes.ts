import { Hono } from 'hono';
import { API_ROUTES } from '../../shared/apiRoutes';
import { OgiriGenreId, OgiriTechniqueId } from '../../shared/ogiriTypes';
import { invalidateBattleListCache, loadBattleDetail } from './battleQueries';
import { scoreBattleAnswer } from './battleService';
import { OGIRI_INFERENCE_CONFIG, OGIRI_MODELS } from './config';
import { callGeminiJson, normalizeAnswerText } from './geminiClient';
import { buildPromptGenerationRequest } from './prompts';
import {
  OgiriBindings,
  OgiriRouteDeps,
  VALID_GENRE_SET,
  VALID_TECHNIQUE_SET,
} from './routeHelpers';

async function parseDeleteUserId(c: {
  req: { text: () => Promise<string>; query: (k: string) => string | undefined };
}): Promise<string> {
  let body: { userId?: string } = {};
  try {
    const raw = await c.req.text();
    if (raw.trim()) body = JSON.parse(raw) as { userId?: string };
  } catch (err) {
    console.error('[OGIRI_BATTLE_DELETE] body parse error', err);
  }
  return (body.userId || c.req.query('user_id') || '').trim();
}

export function registerBattleActionRoutes(
  router: Hono<{ Bindings: OgiriBindings }>,
  deps: OgiriRouteDeps
): void {
  const { checkRateLimit } = deps;

  /** 2. 対決ルーム新規作成（お題生成＋作成者＆引継メンバー自動参戦） */
  router.post(API_ROUTES.OGIRI_BATTLES, async (c) => {
    try {
      const limited = await checkRateLimit(c, 'ogiri-battle-create', 20);
      if (limited) return limited;

      const body = await c.req.json<{
        userId?: string;
        modeType?: string | null;
        genre?: string | null;
        isBlind?: boolean;
        carryOverUserIds?: string[];
      }>();

      const userId = (body.userId || '').trim();
      if (!userId) return c.json({ success: false, error: 'userId is required' }, 400);

      const userRow = await c.env.DB.prepare('SELECT id FROM users WHERE id = ?')
        .bind(userId)
        .first<{ id: string }>();
      if (!userRow) return c.json({ success: false, error: 'User not found' }, 404);

      const apiKey = c.env.GEMINI_API_KEY;
      if (!apiKey) return c.json({ success: false, error: 'GEMINI_API_KEY is not configured' }, 500);

      const modeType: OgiriTechniqueId | null =
        body.modeType && VALID_TECHNIQUE_SET.has(body.modeType)
          ? (body.modeType as OgiriTechniqueId)
          : null;
      const genre: OgiriGenreId =
        body.genre && VALID_GENRE_SET.has(body.genre)
          ? (body.genre as OgiriGenreId)
          : 'random';
      const isBlind = body.isBlind !== false;

      const recentRes = await c.env.DB.prepare(
        'SELECT prompt_text FROM ogiri_prompts ORDER BY created_at DESC LIMIT 20'
      ).all<{ prompt_text: string }>();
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
        return c.json({ success: false, error: 'お題の生成結果が空でした。もう一度お試しください。' }, 502);
      }

      const suffix = Math.random().toString(36).substring(2, 7);
      const now = Date.now();
      const promptId = `ogp_${now}_${suffix}`;
      const battleId = `ogb_${now}_${suffix}`;

      await c.env.DB.prepare(
        "INSERT INTO ogiri_prompts (id, user_id, prompt_text, mode_type, genre, hint_revealed, created_at) VALUES (?, ?, ?, ?, ?, 0, datetime('now'))"
      ).bind(promptId, userId, promptText, modeType, genre).run();

      await c.env.DB.prepare(
        "INSERT INTO ogiri_battles (id, prompt_id, created_by, mode_type, genre, is_blind, status, ai_summary, created_at) VALUES (?, ?, ?, ?, ?, ?, 'open', '', datetime('now'))"
      ).bind(battleId, promptId, userId, modeType, genre, isBlind ? 1 : 0).run();

      const memberIds = Array.from(
        new Set([userId, ...(Array.isArray(body.carryOverUserIds) ? body.carryOverUserIds : [])])
      ).filter(Boolean);

      for (const uid of memberIds) {
        const exists = await c.env.DB.prepare('SELECT id FROM users WHERE id = ?')
          .bind(uid)
          .first<{ id: string }>();
        if (!exists) continue;
        const pid = `ogbp_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
        await c.env.DB.prepare(
          "INSERT OR IGNORE INTO ogiri_battle_participants (id, battle_id, user_id, joined_at) VALUES (?, ?, ?, datetime('now'))"
        ).bind(pid, battleId, uid).run();
      }
      invalidateBattleListCache();

      const detail = await loadBattleDetail(c.env.DB, battleId, userId);
      return c.json({ success: true, detail });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('[OGIRI_BATTLE_CREATE] error:', msg);
      return c.json({ success: false, error: `対決ルームの作成に失敗しました: ${msg}` }, 502);
    }
  });

  /** 4. 任意参戦する */
  router.post(`${API_ROUTES.OGIRI_BATTLES}/:id/join`, async (c) => {
    try {
      const battleId = c.req.param('id');
      const body = await c.req.json<{ userId?: string }>();
      const userId = (body.userId || '').trim();
      if (!userId) return c.json({ success: false, error: 'userId is required' }, 400);

      const [battle, userRow] = await Promise.all([
        c.env.DB.prepare('SELECT id, status FROM ogiri_battles WHERE id = ?')
          .bind(battleId)
          .first<{ id: string; status: string }>(),
        c.env.DB.prepare('SELECT id FROM users WHERE id = ?').bind(userId).first<{ id: string }>(),
      ]);
      if (!battle) return c.json({ success: false, error: '対決ルームが見つかりません' }, 404);
      if (!userRow) return c.json({ success: false, error: 'User not found' }, 404);
      if (battle.status !== 'open') {
        return c.json({ success: false, error: 'すでに開票処理に入っているため参加できません' }, 400);
      }

      const pid = `ogbp_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      await c.env.DB.prepare(
        "INSERT OR IGNORE INTO ogiri_battle_participants (id, battle_id, user_id, joined_at) VALUES (?, ?, ?, datetime('now'))"
      ).bind(pid, battleId, userId).run();
      invalidateBattleListCache();

      const detail = await loadBattleDetail(c.env.DB, battleId, userId);
      return c.json({ success: true, detail });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return c.json({ success: false, error: msg }, 500);
    }
  });

  /** 5.5 対決ルームのクローズ（作成者または参戦者、未開票のみ） */
  router.delete(`${API_ROUTES.OGIRI_BATTLES}/:id`, async (c) => {
    try {
      const battleId = c.req.param('id');
      const userId = await parseDeleteUserId(c);
      if (!userId) return c.json({ success: false, error: 'userId is required' }, 400);

      const [battle, participantRow] = await Promise.all([
        c.env.DB.prepare('SELECT id, created_by, status FROM ogiri_battles WHERE id = ?')
          .bind(battleId)
          .first<{ id: string; created_by: string; status: string }>(),
        c.env.DB.prepare('SELECT id FROM ogiri_battle_participants WHERE battle_id = ? AND user_id = ?')
          .bind(battleId, userId)
          .first<{ id: string }>(),
      ]);

      if (!battle) return c.json({ success: false, error: '対決ルームが見つかりません' }, 404);
      if (battle.status === 'revealing') {
        return c.json({ success: false, error: '開票・集計中のためクローズできません' }, 400);
      }
      if (battle.status === 'revealed') {
        return c.json({ success: false, error: '開票済みの対決ルームはクローズできません' }, 400);
      }
      if (battle.created_by !== userId && !participantRow) {
        return c.json({ success: false, error: '作成者または参戦者のみルームをクローズできます' }, 403);
      }

      await c.env.DB.prepare(
        'DELETE FROM ogiri_reactions WHERE answer_id IN (SELECT id FROM ogiri_answers WHERE battle_id = ?)'
      ).bind(battleId).run();
      await c.env.DB.prepare(
        "DELETE FROM ogiri_answers WHERE battle_id = ? AND review_status = 'battle_hidden'"
      ).bind(battleId).run();
      await c.env.DB.prepare('DELETE FROM ogiri_battle_participants WHERE battle_id = ?').bind(battleId).run();
      await c.env.DB.prepare('UPDATE ogiri_battles SET next_battle_id = NULL WHERE next_battle_id = ?').bind(battleId).run();
      await c.env.DB.prepare("DELETE FROM ogiri_battles WHERE id = ? AND status IN ('open', 'voting')").bind(battleId).run();
      invalidateBattleListCache();

      return c.json({ success: true, closed: true, battleId });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('[OGIRI_BATTLE_CLOSE] error:', msg);
      return c.json({ success: false, error: `ルームのクローズに失敗しました: ${msg}` }, 500);
    }
  });

  /** 5. 参戦取り消し（未提出かつopen中のみ） */
  router.delete(`${API_ROUTES.OGIRI_BATTLES}/:id/join`, async (c) => {
    try {
      const battleId = c.req.param('id');
      const userId = await parseDeleteUserId(c);
      if (!userId) return c.json({ success: false, error: 'userId is required' }, 400);

      const [battle, submitted] = await Promise.all([
        c.env.DB.prepare('SELECT id, status FROM ogiri_battles WHERE id = ?')
          .bind(battleId)
          .first<{ id: string; status: string }>(),
        c.env.DB.prepare('SELECT id FROM ogiri_answers WHERE battle_id = ? AND user_id = ?')
          .bind(battleId, userId)
          .first<{ id: string }>(),
      ]);
      if (!battle) return c.json({ success: false, error: '対決ルームが見つかりません' }, 404);
      if (battle.status !== 'open') {
        return c.json({ success: false, error: '開票開始後は抜けられません' }, 400);
      }
      if (submitted) {
        return c.json({ success: false, error: '回答提出後は参戦を取り消せません' }, 400);
      }

      await c.env.DB.prepare('DELETE FROM ogiri_battle_participants WHERE battle_id = ? AND user_id = ?')
        .bind(battleId, userId)
        .run();
      invalidateBattleListCache();

      const [remainParts, remainAns] = await Promise.all([
        c.env.DB.prepare('SELECT COUNT(*) AS cnt FROM ogiri_battle_participants WHERE battle_id = ?')
          .bind(battleId)
          .first<{ cnt: number }>(),
        c.env.DB.prepare('SELECT COUNT(*) AS cnt FROM ogiri_answers WHERE battle_id = ?')
          .bind(battleId)
          .first<{ cnt: number }>(),
      ]);

      if ((Number(remainParts?.cnt) || 0) === 0 && (Number(remainAns?.cnt) || 0) === 0) {
        await c.env.DB.prepare('UPDATE ogiri_battles SET next_battle_id = NULL WHERE next_battle_id = ?')
          .bind(battleId)
          .run();
        await c.env.DB.prepare("DELETE FROM ogiri_battles WHERE id = ? AND status = 'open'")
          .bind(battleId)
          .run();
        invalidateBattleListCache();
        return c.json({ success: true, detail: null, deleted: true });
      }

      const detail = await loadBattleDetail(c.env.DB, battleId, userId);
      return c.json({ success: true, detail });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return c.json({ success: false, error: msg }, 500);
    }
  });

  /** 5.5 対決ルームのクローズ（作成者または参戦者、未開票のみ） */
  router.delete(`${API_ROUTES.OGIRI_BATTLES}/:id`, async (c) => {
    try {
      const battleId = c.req.param('id');
      const userId = await parseDeleteUserId(c);
      if (!userId) return c.json({ success: false, error: 'userId is required' }, 400);

      const [battle, participantRow] = await Promise.all([
        c.env.DB.prepare('SELECT id, created_by, status FROM ogiri_battles WHERE id = ?')
          .bind(battleId)
          .first<{ id: string; created_by: string; status: string }>(),
        c.env.DB.prepare('SELECT id FROM ogiri_battle_participants WHERE battle_id = ? AND user_id = ?')
          .bind(battleId, userId)
          .first<{ id: string }>(),
      ]);

      if (!battle) return c.json({ success: false, error: '対決ルームが見つかりません' }, 404);
      if (battle.status === 'revealing') {
        return c.json({ success: false, error: '開票・集計中のためクローズできません' }, 400);
      }
      if (battle.status === 'revealed') {
        return c.json({ success: false, error: '開票済みの対決ルームはクローズできません' }, 400);
      }
      if (battle.created_by !== userId && !participantRow) {
        return c.json({ success: false, error: '作成者または参戦者のみルームをクローズできます' }, 403);
      }

      await c.env.DB.prepare(
        'DELETE FROM ogiri_reactions WHERE answer_id IN (SELECT id FROM ogiri_answers WHERE battle_id = ?)'
      ).bind(battleId).run();
      await c.env.DB.prepare(
        "DELETE FROM ogiri_answers WHERE battle_id = ? AND review_status = 'battle_hidden'"
      ).bind(battleId).run();
      await c.env.DB.prepare('DELETE FROM ogiri_battle_participants WHERE battle_id = ?').bind(battleId).run();
      await c.env.DB.prepare('UPDATE ogiri_battles SET next_battle_id = NULL WHERE next_battle_id = ?').bind(battleId).run();
      await c.env.DB.prepare("DELETE FROM ogiri_battles WHERE id = ? AND status IN ('open', 'voting')").bind(battleId).run();
      invalidateBattleListCache();

      return c.json({ success: true, closed: true, battleId });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('[OGIRI_BATTLE_CLOSE] error:', msg);
      return c.json({ success: false, error: `ルームのクローズに失敗しました: ${msg}` }, 500);
    }
  });

  /** 6. 対決回答提出（裏側でAI採点・80+二段審査まで済ませ battle_hidden で保存） */
  router.post(`${API_ROUTES.OGIRI_BATTLES}/:id/submit`, async (c) => {
    try {
      const limited = await checkRateLimit(c, 'ogiri-battle-submit', 20);
      if (limited) return limited;

      const battleId = c.req.param('id');
      const body = await c.req.json<{ userId?: string; answerText?: string }>();
      const userId = (body.userId || '').trim();
      const answerText = (body.answerText || '').trim();

      if (!userId || !answerText) {
        return c.json({ success: false, error: '回答を入力してください。' }, 400);
      }
      if (answerText.length > 200) {
        return c.json({ success: false, error: '回答は200文字以内で入力してください。' }, 400);
      }

      const apiKey = c.env.GEMINI_API_KEY;
      if (!apiKey) return c.json({ success: false, error: 'GEMINI_API_KEY is not configured' }, 500);

      const [battleRow, participantRow, existingAns] = await Promise.all([
        c.env.DB.prepare(
          `SELECT b.id, b.prompt_id, b.mode_type, b.status, p.prompt_text
           FROM ogiri_battles b
           JOIN ogiri_prompts p ON b.prompt_id = p.id
           WHERE b.id = ?`
        )
          .bind(battleId)
          .first<{ id: string; prompt_id: string; mode_type: string | null; status: string; prompt_text: string }>(),
        c.env.DB.prepare('SELECT id FROM ogiri_battle_participants WHERE battle_id = ? AND user_id = ?')
          .bind(battleId, userId)
          .first<{ id: string }>(),
        c.env.DB.prepare('SELECT id FROM ogiri_answers WHERE battle_id = ? AND user_id = ?')
          .bind(battleId, userId)
          .first<{ id: string }>(),
      ]);

      if (!battleRow) return c.json({ success: false, error: '対決ルームが見つかりません' }, 404);
      if (battleRow.status !== 'open') {
        return c.json({ success: false, error: 'この対決はすでに開票に進んでいます' }, 400);
      }
      if (!participantRow) {
        return c.json({ success: false, error: '先に「参戦する」を押してから回答を提出してください' }, 400);
      }
      if (existingAns) {
        return c.json({ success: false, error: 'このお題にはすでに提出済みです' }, 400);
      }

      const modeType =
        battleRow.mode_type && VALID_TECHNIQUE_SET.has(battleRow.mode_type)
          ? (battleRow.mode_type as OgiriTechniqueId)
          : null;

      const { normalized, scoredModel, primaryScore } = await scoreBattleAnswer({
        apiKey,
        promptText: battleRow.prompt_text,
        answerText,
        modeType,
      });

      const answerId = `oga_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      const normalizedAnswer = normalizeAnswerText(answerText);

      await c.env.DB.prepare(
        `INSERT INTO ogiri_answers (
          id, prompt_id, user_id, parent_answer_id, answer_text, normalized_answer,
          score_total, score_breakdown_json, rank, logic_analysis, logic_types_json,
          one_line_comment, feedback_json, brushup_text, beta_example, mode_type_matched,
          assist_flag, points_awarded, point_breakdown_json, is_hall_of_fame,
          scored_model, primary_score, review_status, battle_id, created_at
        ) VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, '{}', 0, ?, ?, 'battle_hidden', ?, datetime('now'))`
      )
        .bind(
          answerId, battleRow.prompt_id, userId, answerText, normalizedAnswer,
          normalized.scoreTotal, JSON.stringify(normalized.scoreBreakdown), normalized.rank,
          normalized.logicAnalysis, JSON.stringify(normalized.logicTypes), normalized.oneLineComment,
          JSON.stringify(normalized.feedback), normalized.brushupText, normalized.betaExample,
          normalized.modeTypeMatched ? 1 : 0, scoredModel, primaryScore, battleId
        )
        .run();
      invalidateBattleListCache();

      const detail = await loadBattleDetail(c.env.DB, battleId, userId);
      return c.json({ success: true, detail });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('[OGIRI_BATTLE_SUBMIT] error:', msg);
      return c.json({ success: false, error: `回答の提出・採点に失敗しました: ${msg}` }, 502);
    }
  });
}
