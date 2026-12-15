import { Hono } from 'hono';
import { API_ROUTES } from '../../shared/apiRoutes';
import {
  OgiriFeedbackItem,
  OgiriHallOfFameItem,
  OgiriHallOfFameStats,
  OgiriHistoryItem,
  OgiriHistoryStats,
  OgiriScoreBreakdown,
  OgiriTechniqueId,
} from '../../shared/ogiriTypes';
import { OGIRI_MODELS, OGIRI_RULES } from './config';
import { callGeminiJson } from './geminiClient';
import { buildBrushupHintRequest } from './prompts';
import { OgiriBindings, safeJsonParse } from './routeHelpers';

export function registerHallOfFameAndHistoryRoutes(
  router: Hono<{ Bindings: OgiriBindings }>
): void {
  /**
   * 4. ヒント（ブラッシュアップ完成文）を閲覧する（未生成ならオンデマンド生成して保存）
   */
  router.post(`${API_ROUTES.OGIRI_ANSWERS}/:id/reveal-hint`, async (c) => {
    try {
      const answerId = c.req.param('id');
      const body = await c.req.json<{ userId?: string }>();
      const userId = (body.userId || '').trim();
      if (!userId) {
        return c.json({ success: false, error: 'userId is required' }, 400);
      }

      const answer = await c.env.DB.prepare(
        `SELECT a.id, a.prompt_id, a.user_id, a.answer_text, a.brushup_text, a.feedback_json, p.prompt_text
         FROM ogiri_answers a
         JOIN ogiri_prompts p ON a.prompt_id = p.id
         WHERE a.id = ?`
      )
        .bind(answerId)
        .first<{
          id: string;
          prompt_id: string;
          user_id: string;
          answer_text: string;
          brushup_text: string;
          feedback_json: string;
          prompt_text: string;
        }>();

      if (!answer || answer.user_id !== userId) {
        return c.json({ success: false, error: '回答が見つかりません' }, 404);
      }

      let brushupText = String(answer.brushup_text || '').trim();
      if (!brushupText) {
        const apiKey = c.env.GEMINI_API_KEY;
        if (!apiKey) {
          return c.json({ success: false, error: 'GEMINI_API_KEY is not configured' }, 500);
        }

        const feedbacks = safeJsonParse<Array<{ item?: string; advice?: string }>>(
          String(answer.feedback_json || '[]'),
          []
        );
        const feedbackSummary = feedbacks
          .map((f) => [f.item, f.advice].filter(Boolean).join(': '))
          .filter(Boolean)
          .join(' / ');

        const { systemInstruction, userText } = buildBrushupHintRequest({
          promptText: answer.prompt_text,
          answerText: answer.answer_text,
          feedbackSummary,
        });

        const { data } = await callGeminiJson<{ brushup?: string }>({
          apiKey,
          model: OGIRI_MODELS.PROMPT,
          systemInstruction,
          userText,
          temperature: 0.7,
        });

        brushupText = String(data.brushup || '').trim();
        if (!brushupText) {
          return c.json({ success: false, error: 'ヒント完成文の生成に失敗しました' }, 502);
        }

        await c.env.DB.prepare('UPDATE ogiri_answers SET brushup_text = ? WHERE id = ?')
          .bind(brushupText, answer.id)
          .run();
      }

      await c.env.DB.prepare('UPDATE ogiri_prompts SET hint_revealed = 1 WHERE id = ?')
        .bind(answer.prompt_id)
        .run();

      return c.json({
        success: true,
        brushupText,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return c.json({ success: false, error: msg }, 502);
    }
  });

  /**
   * 5. 殿堂入り一覧・歴代最高記録取得
   */
  router.get(API_ROUTES.OGIRI_HALL_OF_FAME, async (c) => {
    try {
      const userId = (c.req.query('user_id') || '').trim();

      const [entriesRes, highRes, userBestRes] = await Promise.all([
        c.env.DB.prepare(
          `SELECT
             a.id AS answer_id, a.prompt_id, p.prompt_text, a.answer_text,
             a.user_id, u.name AS user_name, u.avatar AS user_avatar,
             a.score_total, a.rank, a.logic_types_json, a.one_line_comment,
             COALESCE(a.hall_of_fame_at, a.created_at) AS hall_of_fame_at,
             (SELECT COUNT(*) FROM ogiri_reactions r WHERE r.answer_id = a.id AND r.reaction_type = 'laugh') AS laugh_count,
             CASE WHEN ? != '' THEN
               EXISTS(SELECT 1 FROM ogiri_reactions r2 WHERE r2.answer_id = a.id AND r2.user_id = ? AND r2.reaction_type = 'laugh')
             ELSE 0 END AS user_reacted
           FROM ogiri_answers a
           JOIN ogiri_prompts p ON a.prompt_id = p.id
           JOIN users u ON a.user_id = u.id
           WHERE a.is_hall_of_fame = 1 AND a.review_status = 'completed'
           ORDER BY COALESCE(a.hall_of_fame_at, a.created_at) DESC
           LIMIT 50`
        )
          .bind(userId, userId)
          .all<Record<string, unknown>>(),
        c.env.DB.prepare(
          "SELECT COALESCE(MAX(score_total), 0) AS max_score FROM ogiri_answers WHERE review_status = 'completed' AND assist_flag = 0"
        ).first<{ max_score: number }>(),
        userId
          ? c.env.DB.prepare(
              "SELECT COALESCE(MAX(score_total), 0) AS max_score FROM ogiri_answers WHERE user_id = ? AND review_status = 'completed' AND assist_flag = 0"
            )
              .bind(userId)
              .first<{ max_score: number }>()
          : Promise.resolve({ max_score: 0 }),
      ]);

      const entries: OgiriHallOfFameItem[] = (entriesRes.results || []).map((r) => ({
        answerId: String(r.answer_id),
        promptId: String(r.prompt_id),
        promptText: String(r.prompt_text),
        answerText: String(r.answer_text),
        userId: String(r.user_id),
        userName: String(r.user_name || 'メンバー'),
        userAvatar: String(r.user_avatar || '⚡'),
        scoreTotal: Number(r.score_total) || 0,
        rank: String(r.rank || '殿堂級'),
        logicTypes: safeJsonParse<OgiriTechniqueId[]>(String(r.logic_types_json), []),
        oneLineComment: String(r.one_line_comment || ''),
        hallOfFameAt: String(r.hall_of_fame_at || ''),
        laughCount: Number(r.laugh_count) || 0,
        userReacted: Number(r.user_reacted) === 1,
      }));

      const allTimeHighScore = Number(highRes?.max_score) || 0;
      const userBestScore = Number(userBestRes?.max_score) || 0;
      const stats: OgiriHallOfFameStats = {
        allTimeHighScore,
        pointsToHallOfFame: Math.max(0, OGIRI_RULES.HALL_OF_FAME_MIN_SCORE - allTimeHighScore),
        userBestScore,
        totalEntries: entries.length,
      };

      return c.json({ success: true, entries, stats });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return c.json({ success: false, error: msg }, 500);
    }
  });

  /**
   * 6. 殿堂に飾る（90点以上・アシスト無・本人のみ）
   */
  router.post(`${API_ROUTES.OGIRI_ANSWERS}/:id/hall-of-fame`, async (c) => {
    try {
      const answerId = c.req.param('id');
      const body = await c.req.json<{ userId?: string }>();
      const userId = (body.userId || '').trim();
      if (!userId) {
        return c.json({ success: false, error: 'userId is required' }, 400);
      }

      const answer = await c.env.DB.prepare(
        'SELECT id, user_id, score_total, assist_flag, review_status FROM ogiri_answers WHERE id = ?'
      )
        .bind(answerId)
        .first<{
          id: string;
          user_id: string;
          score_total: number;
          assist_flag: number;
          review_status: string;
        }>();

      if (!answer) {
        return c.json({ success: false, error: '回答が見つかりません' }, 404);
      }
      if (answer.user_id !== userId) {
        return c.json({ success: false, error: '本人の回答のみ殿堂に飾れます' }, 403);
      }
      if (answer.review_status !== 'completed') {
        return c.json({ success: false, error: '二段審査完了後に殿堂に飾れます' }, 400);
      }
      if (Number(answer.assist_flag) === 1) {
        return c.json({ success: false, error: 'ヒント（完成文）閲覧後の回答は殿堂入り対象外です' }, 400);
      }
      if (Number(answer.score_total) < OGIRI_RULES.HALL_OF_FAME_MIN_SCORE) {
        return c.json(
          { success: false, error: `殿堂入りは${OGIRI_RULES.HALL_OF_FAME_MIN_SCORE}点以上の回答が対象です` },
          400
        );
      }

      await c.env.DB.prepare(
        "UPDATE ogiri_answers SET is_hall_of_fame = 1, hall_of_fame_at = COALESCE(hall_of_fame_at, datetime('now')) WHERE id = ?"
      )
        .bind(answerId)
        .run();

      return c.json({ success: true, isHallOfFame: true });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return c.json({ success: false, error: msg }, 500);
    }
  });

  /**
   * 7. 殿堂からの取り下げ（本人または保護者）
   */
  router.delete(`${API_ROUTES.OGIRI_ANSWERS}/:id/hall-of-fame`, async (c) => {
    try {
      const answerId = c.req.param('id');
      let body: { userId?: string; isParent?: boolean } = {};
      try {
        const rawBody = await c.req.text();
        if (rawBody.trim()) {
          body = JSON.parse(rawBody) as { userId?: string; isParent?: boolean };
        }
      } catch (parseErr) {
        console.error('[OGIRI_HOF_DELETE] body parse failed, falling back to query params', parseErr);
      }
      const userId = (body.userId || c.req.query('user_id') || '').trim();
      const isParent = body.isParent === true || c.req.query('is_parent') === 'true';

      const answer = await c.env.DB.prepare('SELECT id, user_id FROM ogiri_answers WHERE id = ?')
        .bind(answerId)
        .first<{ id: string; user_id: string }>();

      if (!answer) {
        return c.json({ success: false, error: '回答が見つかりません' }, 404);
      }
      if (!isParent && answer.user_id !== userId) {
        return c.json({ success: false, error: '取り下げ権限がありません' }, 403);
      }

      await c.env.DB.prepare('UPDATE ogiri_answers SET is_hall_of_fame = 0 WHERE id = ?')
        .bind(answerId)
        .run();

      return c.json({ success: true, isHallOfFame: false });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return c.json({ success: false, error: msg }, 500);
    }
  });

  /**
   * 8. 「笑った」スタンプのトグル
   */
  router.post(`${API_ROUTES.OGIRI_ANSWERS}/:id/reactions`, async (c) => {
    try {
      const answerId = c.req.param('id');
      const body = await c.req.json<{ userId?: string; reactionType?: string }>();
      const userId = (body.userId || '').trim();
      const reactionType = (body.reactionType || 'laugh').trim();

      if (!userId) {
        return c.json({ success: false, error: 'userId is required' }, 400);
      }
      if (reactionType !== 'laugh') {
        return c.json({ success: false, error: 'Unsupported reactionType' }, 400);
      }

      const [userRow, answerRow] = await Promise.all([
        c.env.DB.prepare('SELECT id FROM users WHERE id = ?').bind(userId).first<{ id: string }>(),
        c.env.DB.prepare('SELECT id FROM ogiri_answers WHERE id = ? AND is_hall_of_fame = 1')
          .bind(answerId)
          .first<{ id: string }>(),
      ]);

      if (!userRow) return c.json({ success: false, error: 'User not found' }, 404);
      if (!answerRow) return c.json({ success: false, error: '殿堂入り回答が見つかりません' }, 404);

      const existing = await c.env.DB.prepare(
        'SELECT id FROM ogiri_reactions WHERE answer_id = ? AND user_id = ? AND reaction_type = ?'
      )
        .bind(answerId, userId, reactionType)
        .first<{ id: string }>();

      let userReacted = false;
      if (existing) {
        await c.env.DB.prepare('DELETE FROM ogiri_reactions WHERE id = ?').bind(existing.id).run();
        userReacted = false;
      } else {
        const rid = 'ogr_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);
        await c.env.DB.prepare(
          "INSERT INTO ogiri_reactions (id, answer_id, user_id, reaction_type, created_at) VALUES (?, ?, ?, ?, datetime('now'))"
        )
          .bind(rid, answerId, userId, reactionType)
          .run();
        userReacted = true;
      }

      const countRow = await c.env.DB.prepare(
        'SELECT COUNT(*) AS cnt FROM ogiri_reactions WHERE answer_id = ? AND reaction_type = ?'
      )
        .bind(answerId, reactionType)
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

  /**
   * 9. 自分の回答履歴（0pt含む・新着/高得点順・サマリー統計付き）
   */
  router.get(API_ROUTES.OGIRI_HISTORY, async (c) => {
    try {
      const userId = (c.req.query('user_id') || '').trim();
      const sort = c.req.query('sort') === 'score' ? 'score' : 'recent';
      const rawLimit = parseInt(c.req.query('limit') || '50', 10);
      const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(100, rawLimit)) : 50;

      if (!userId) {
        return c.json({ success: false, error: 'user_id is required' }, 400);
      }

      const orderClause =
        sort === 'score'
          ? 'ORDER BY a.assist_flag ASC, a.score_total DESC, a.created_at DESC'
          : 'ORDER BY a.created_at DESC';

      const [rowsRes, statsRow] = await Promise.all([
        c.env.DB.prepare(
          `SELECT a.id AS answer_id, a.prompt_id, p.prompt_text, a.answer_text,
                  a.score_total, a.score_breakdown_json, a.rank, a.logic_analysis,
                  a.logic_types_json, a.one_line_comment, a.feedback_json, a.beta_example,
                  a.points_awarded, a.assist_flag, a.is_hall_of_fame, a.scored_model,
                  a.battle_id, a.created_at
           FROM ogiri_answers a
           JOIN ogiri_prompts p ON a.prompt_id = p.id
           WHERE a.user_id = ? AND a.review_status = 'completed'
           ${orderClause}
           LIMIT ?`
        )
          .bind(userId, limit)
          .all<Record<string, unknown>>(),
        c.env.DB.prepare(
          `SELECT COUNT(*) AS total_count,
                  COALESCE(ROUND(AVG(score_total), 1), 0) AS avg_score,
                  COALESCE(MAX(CASE WHEN assist_flag = 0 THEN score_total ELSE NULL END), 0) AS best_score,
                  COALESCE(MAX(CASE WHEN assist_flag = 1 THEN score_total ELSE NULL END), 0) AS assist_best_score,
                  COALESCE(SUM(CASE WHEN assist_flag = 0 AND score_total >= 80 THEN 1 ELSE 0 END), 0) AS count_80_plus
           FROM ogiri_answers
           WHERE user_id = ? AND review_status = 'completed'`
        )
          .bind(userId)
          .first<Record<string, unknown>>(),
      ]);

      const items: OgiriHistoryItem[] = (rowsRes.results || []).map((r) => ({
        answerId: String(r.answer_id),
        promptId: String(r.prompt_id),
        promptText: String(r.prompt_text),
        answerText: String(r.answer_text),
        scoreTotal: Number(r.score_total) || 0,
        scoreBreakdown: safeJsonParse<OgiriScoreBreakdown>(String(r.score_breakdown_json || '{}'), {
          chakuganten: 0,
          hikyori: 0,
          nattokukan: 0,
          hikizan: 0,
          tango: 0,
        }),
        rank: String(r.rank || ''),
        oneLineComment: String(r.one_line_comment || ''),
        logicAnalysis: String(r.logic_analysis || ''),
        logicTypes: safeJsonParse<OgiriTechniqueId[]>(String(r.logic_types_json || '[]'), []),
        feedback: safeJsonParse<OgiriFeedbackItem[]>(String(r.feedback_json || '[]'), []),
        betaExample: String(r.beta_example || ''),
        pointsAwarded: Number(r.points_awarded) || 0,
        assistFlag: Number(r.assist_flag) === 1,
        isHallOfFame: Number(r.is_hall_of_fame) === 1,
        scoredModel: String(r.scored_model || ''),
        battleId: r.battle_id ? String(r.battle_id) : null,
        createdAt: String(r.created_at || ''),
      }));

      const stats: OgiriHistoryStats = {
        totalCount: Number(statsRow?.total_count) || 0,
        avgScore: Number(statsRow?.avg_score) || 0,
        bestScore: Number(statsRow?.best_score) || 0,
        assistBestScore: Number(statsRow?.assist_best_score) || 0,
        count80Plus: Number(statsRow?.count_80_plus) || 0,
      };

      return c.json({ success: true, items, stats });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return c.json({ success: false, error: msg }, 500);
    }
  });
}
