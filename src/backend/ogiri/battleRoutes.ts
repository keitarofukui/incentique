import { Hono } from 'hono';
import { API_ROUTES } from '../../shared/apiRoutes';
import { OgiriTechniqueId } from '../../shared/ogiriTypes';
import { registerBattleActionRoutes } from './battleActionRoutes';
import { invalidateBattleListCache, loadBattleDetail, registerBattleQueryRoutes } from './battleQueries';
import { registerBattleRematchRoute } from './battleRematchRoute';
import { revealBattleAndAwardPoints } from './battleService';
import { OgiriBindings, OgiriRouteDeps, VALID_TECHNIQUE_SET } from './routeHelpers';

export function registerBattleRoutes(
  router: Hono<{ Bindings: OgiriBindings }>,
  deps: OgiriRouteDeps
): void {
  const { getLogicalDate, updateStreaks } = deps;

  registerBattleQueryRoutes(router);
  registerBattleActionRoutes(router, deps);
  registerBattleRematchRoute(router, deps);

  /** 7. せーの開票進行（open -> voting または -> revealed） */
  router.post(`${API_ROUTES.OGIRI_BATTLES}/:id/advance`, async (c) => {
    try {
      const battleId = c.req.param('id');
      const body = await c.req.json<{ userId?: string }>();
      const userId = (body.userId || '').trim();
      if (!userId) return c.json({ success: false, error: 'userId is required' }, 400);

      const battle = await c.env.DB.prepare(
        `SELECT b.*, p.prompt_text
         FROM ogiri_battles b
         JOIN ogiri_prompts p ON b.prompt_id = p.id
         WHERE b.id = ?`
      )
        .bind(battleId)
        .first<Record<string, unknown>>();

      if (!battle) return c.json({ success: false, error: '対決ルームが見つかりません' }, 404);

      const status = String(battle.status || 'open');
      if (status === 'revealed' || status === 'revealing') {
        const detail = await loadBattleDetail(c.env.DB, battleId, userId);
        return c.json({ success: true, detail });
      }

      const countRow = await c.env.DB.prepare(
        'SELECT COUNT(*) AS cnt FROM ogiri_answers WHERE battle_id = ?'
      )
        .bind(battleId)
        .first<{ cnt: number }>();

      if ((Number(countRow?.cnt) || 0) === 0) {
        return c.json({ success: false, error: 'まだ1件も回答が提出されていません' }, 400);
      }

      const isBlind = Number(battle.is_blind) === 1;
      if (status === 'open' && isBlind) {
        await c.env.DB.prepare(
          "UPDATE ogiri_battles SET status = 'voting' WHERE id = ? AND status = 'open'"
        )
          .bind(battleId)
          .run();
        invalidateBattleListCache();
      } else {
        // 複数端末から同時に開票ボタンを押されても先着1件だけ実行し、他端末へは「集計中(revealing)」を即返却する
        const claimRes = await c.env.DB.prepare(
          "UPDATE ogiri_battles SET status = 'revealing' WHERE id = ? AND status = ?"
        )
          .bind(battleId, status)
          .run();

        if ((claimRes.meta?.changes || 0) > 0) {
          invalidateBattleListCache();
          const modeType =
            battle.mode_type && VALID_TECHNIQUE_SET.has(String(battle.mode_type))
              ? (String(battle.mode_type) as OgiriTechniqueId)
              : null;
          try {
            await revealBattleAndAwardPoints({
              db: c.env.DB,
              apiKey: c.env.GEMINI_API_KEY,
              battleId,
              promptId: String(battle.prompt_id),
              promptText: String(battle.prompt_text),
              modeType,
              logicalToday: getLogicalDate(),
              updateStreaks,
            });
          } catch (revealErr) {
            await c.env.DB.prepare(
              "UPDATE ogiri_battles SET status = ? WHERE id = ? AND status = 'revealing'"
            )
              .bind(status, battleId)
              .run();
            throw revealErr;
          } finally {
            invalidateBattleListCache();
          }
        }
      }

      const detail = await loadBattleDetail(c.env.DB, battleId, userId);
      return c.json({ success: true, detail });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('[OGIRI_BATTLE_ADVANCE] error:', msg);
      return c.json({ success: false, error: `開票処理に失敗しました: ${msg}` }, 500);
    }
  });

  /** 8. 匿名投票・結果画面での「😂 笑った」スタンプトグル */
  router.post(`${API_ROUTES.OGIRI_BATTLES}/:id/reactions`, async (c) => {
    try {
      const battleId = c.req.param('id');
      const body = await c.req.json<{ userId?: string; answerId?: string }>();
      const userId = (body.userId || '').trim();
      const answerId = (body.answerId || '').trim();
      if (!userId || !answerId) {
        return c.json({ success: false, error: 'userId and answerId are required' }, 400);
      }

      const [battle, answerRow] = await Promise.all([
        c.env.DB.prepare('SELECT id, status FROM ogiri_battles WHERE id = ?')
          .bind(battleId)
          .first<{ id: string; status: string }>(),
        c.env.DB.prepare('SELECT id, user_id FROM ogiri_answers WHERE id = ? AND battle_id = ?')
          .bind(answerId, battleId)
          .first<{ id: string; user_id: string }>(),
      ]);

      if (!battle) return c.json({ success: false, error: '対決ルームが見つかりません' }, 404);
      if (battle.status === 'open') {
        return c.json({ success: false, error: '開票前はスタンプを押せません' }, 400);
      }
      if (!answerRow) return c.json({ success: false, error: '回答が見つかりません' }, 404);
      if (answerRow.user_id === userId) {
        return c.json({ success: false, error: '自分の回答にはスタンプを押せません' }, 400);
      }

      const existing = await c.env.DB.prepare(
        "SELECT id FROM ogiri_reactions WHERE answer_id = ? AND user_id = ? AND reaction_type = 'laugh'"
      )
        .bind(answerId, userId)
        .first<{ id: string }>();

      let userReacted = false;
      if (existing) {
        await c.env.DB.prepare('DELETE FROM ogiri_reactions WHERE id = ?').bind(existing.id).run();
      } else {
        const rid = `ogr_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
        await c.env.DB.prepare(
          "INSERT INTO ogiri_reactions (id, answer_id, user_id, reaction_type, created_at) VALUES (?, ?, ?, 'laugh', datetime('now'))"
        )
          .bind(rid, answerId, userId)
          .run();
        userReacted = true;
      }

      const countRow = await c.env.DB.prepare(
        "SELECT COUNT(*) AS cnt FROM ogiri_reactions WHERE answer_id = ? AND reaction_type = 'laugh'"
      )
        .bind(answerId)
        .first<{ cnt: number }>();

      return c.json({
        success: true,
        laughCount: Number(countRow?.cnt) || 0,
        userReacted,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return c.json({ success: false, error: msg }, 500);
    }
  });
}
