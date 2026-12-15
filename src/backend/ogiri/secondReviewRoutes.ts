import { Hono } from 'hono';
import { API_ROUTES } from '../../shared/apiRoutes';
import { OgiriAnswerResult, OgiriTechniqueId } from '../../shared/ogiriTypes';
import { OGIRI_INFERENCE_CONFIG, OGIRI_MODELS } from './config';
import { callGeminiJson, parseAndNormalizeScore } from './geminiClient';
import { awardOgiriPointsToLedger, calculateOgiriPoints } from './points';
import { buildSecondReviewSystemInstruction, buildSecondReviewUserMessage } from './prompts';
import {
  buildAnswerResultFromDbRow,
  OgiriBindings,
  OgiriRouteDeps,
  VALID_TECHNIQUE_SET,
} from './routeHelpers';

export function registerSecondReviewRoutes(
  router: Hono<{ Bindings: OgiriBindings }>,
  deps: OgiriRouteDeps
): void {
  const { checkRateLimit, getLogicalDate, updateStreaks } = deps;

  /**
   * 3. 二段審査（80点以上のみ gemini-3.8-flash (LOW) で再採点し最終確定する）
   */
  router.post(`${API_ROUTES.OGIRI_ANSWERS}/:id/second-review`, async (c) => {
    try {
      const limited = await checkRateLimit(c, 'ogiri-second-review', 20);
      if (limited) return limited;

      const answerId = c.req.param('id');
      const row = await c.env.DB.prepare(
        `SELECT a.*, p.prompt_text, p.mode_type, p.hint_revealed
         FROM ogiri_answers a
         JOIN ogiri_prompts p ON a.prompt_id = p.id
         WHERE a.id = ?`
      )
        .bind(answerId)
        .first<Record<string, unknown>>();

      if (!row) {
        return c.json({ success: false, error: '回答レコードが見つかりません' }, 404);
      }

      const userId = String(row.user_id);

      // すでに確定済みなら二重付与せずそのまま返す
      if (row.review_status === 'completed') {
        const userRow = await c.env.DB.prepare('SELECT current_points FROM users WHERE id = ?')
          .bind(userId)
          .first<{ current_points: number }>();
        const result = buildAnswerResultFromDbRow(
          row,
          userRow ? Number(userRow.current_points) : undefined
        );
        return c.json({ success: true, pendingSecondReview: false, result });
      }

      const apiKey = c.env.GEMINI_API_KEY;
      if (!apiKey) {
        return c.json({ success: false, error: 'GEMINI_API_KEY is not configured' }, 500);
      }

      const requestedModeType =
        row.mode_type && VALID_TECHNIQUE_SET.has(String(row.mode_type))
          ? (String(row.mode_type) as OgiriTechniqueId)
          : null;

      const { data } = await callGeminiJson<Record<string, unknown>>({
        apiKey,
        model: OGIRI_MODELS.SCORE_SECOND_REVIEW,
        systemInstruction: buildSecondReviewSystemInstruction(),
        userText: buildSecondReviewUserMessage({
          promptText: String(row.prompt_text),
          answerText: String(row.answer_text),
          modeType: requestedModeType,
        }),
        temperature: OGIRI_INFERENCE_CONFIG.SECOND_REVIEW_TEMPERATURE,
        thinkingLevel: OGIRI_INFERENCE_CONFIG.SECOND_REVIEW_THINKING_LEVEL,
      });

      const normalized = parseAndNormalizeScore(data, requestedModeType);
      const logicalToday = getLogicalDate();
      const { pointBreakdown } = await calculateOgiriPoints({
        db: c.env.DB,
        userId,
        promptId: String(row.prompt_id),
        excludeAnswerId: answerId,
        normalizedAnswer: String(row.normalized_answer),
        scoreTotal: normalized.scoreTotal,
        modeType: requestedModeType,
        modeTypeMatched: normalized.modeTypeMatched,
        logicalToday,
      });

      await c.env.DB.prepare(
        `UPDATE ogiri_answers
         SET score_total = ?, score_breakdown_json = ?, rank = ?, logic_analysis = ?,
             logic_types_json = ?, one_line_comment = ?, feedback_json = ?, brushup_text = ?,
             beta_example = ?, mode_type_matched = ?, points_awarded = ?, point_breakdown_json = ?,
             scored_model = ?, review_status = 'completed'
         WHERE id = ?`
      )
        .bind(
          normalized.scoreTotal,
          JSON.stringify(normalized.scoreBreakdown),
          normalized.rank,
          normalized.logicAnalysis,
          JSON.stringify(normalized.logicTypes),
          normalized.oneLineComment,
          JSON.stringify(normalized.feedback),
          normalized.brushupText,
          normalized.betaExample,
          normalized.modeTypeMatched ? 1 : 0,
          pointBreakdown.totalAwarded,
          JSON.stringify(pointBreakdown),
          OGIRI_MODELS.SCORE_SECOND_REVIEW,
          answerId
        )
        .run();

      await awardOgiriPointsToLedger({
        db: c.env.DB,
        userId,
        promptText: String(row.prompt_text),
        answerText: String(row.answer_text),
        scoreTotal: normalized.scoreTotal,
        rank: normalized.rank,
        pointsAwarded: pointBreakdown.totalAwarded,
        updateStreaks,
      });

      const updatedUser = await c.env.DB.prepare('SELECT current_points FROM users WHERE id = ?')
        .bind(userId)
        .first<{ current_points: number }>();

      const assistFlag = Number(row.assist_flag) === 1;
      const showBrushup = Boolean(row.parent_answer_id) || assistFlag || Number(row.hint_revealed) === 1;
      const result: OgiriAnswerResult = {
        answerId,
        promptId: String(row.prompt_id),
        promptText: String(row.prompt_text),
        answerText: String(row.answer_text),
        scoreTotal: normalized.scoreTotal,
        primaryScore: row.primary_score !== null ? Number(row.primary_score) : null,
        scoreBreakdown: normalized.scoreBreakdown,
        rank: normalized.rank,
        oneLineComment: normalized.oneLineComment,
        logicAnalysis: normalized.logicAnalysis,
        logicTypes: normalized.logicTypes,
        modeTypeMatched: normalized.modeTypeMatched,
        feedback: normalized.feedback,
        betaExample: normalized.betaExample,
        brushupText: showBrushup && normalized.brushupText ? normalized.brushupText : null,
        assistFlag,
        pointsAwarded: pointBreakdown.totalAwarded,
        pointBreakdown,
        isHallOfFame: false,
        scoredModel: OGIRI_MODELS.SCORE_SECOND_REVIEW,
        reviewStatus: 'completed',
        newTotalPoints: updatedUser ? Number(updatedUser.current_points) : undefined,
      };

      return c.json({
        success: true,
        pendingSecondReview: false,
        result,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('[OGIRI_SECOND_REVIEW] error:', msg);
      return c.json({ success: false, error: `二段審査に失敗しました: ${msg}` }, 502);
    }
  });
}
