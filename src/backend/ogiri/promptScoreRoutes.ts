import { Hono } from 'hono';
import { API_ROUTES } from '../../shared/apiRoutes';
import {
  OgiriAnswerResult,
  OgiriGenreId,
  OgiriTechniqueId,
} from '../../shared/ogiriTypes';
import { OGIRI_INFERENCE_CONFIG, OGIRI_MODELS } from './config';
import {
  callGeminiJson,
  isDuplicateOrNearDuplicate,
  normalizeAnswerText,
  parseAndNormalizeScore,
} from './geminiClient';
import { awardOgiriPointsToLedger, calculateOgiriPoints } from './points';
import {
  buildPromptGenerationRequest,
  buildScoringSystemInstruction,
  buildScoringUserMessage,
} from './prompts';
import {
  OgiriBindings,
  OgiriRouteDeps,
  VALID_GENRE_SET,
  VALID_TECHNIQUE_SET,
} from './routeHelpers';

export function registerPromptAndScoreRoutes(
  router: Hono<{ Bindings: OgiriBindings }>,
  deps: OgiriRouteDeps
): void {
  const { checkRateLimit, getLogicalDate, updateStreaks } = deps;

  /**
   * 1. お題生成（その場生成・直近20件回避・個人情報非送信）
   */
  router.post(API_ROUTES.OGIRI_PROMPT, async (c) => {
    try {
      const limited = await checkRateLimit(c, 'ogiri-prompt', 20);
      if (limited) return limited;

      const body = await c.req.json<{
        userId?: string;
        modeType?: string | null;
        genre?: string | null;
      }>();

      const userId = (body.userId || '').trim();
      if (!userId) {
        return c.json({ success: false, error: 'userId is required' }, 400);
      }

      const userRow = await c.env.DB.prepare('SELECT id FROM users WHERE id = ?')
        .bind(userId)
        .first<{ id: string }>();
      if (!userRow) {
        return c.json({ success: false, error: 'User not found' }, 404);
      }

      const apiKey = c.env.GEMINI_API_KEY;
      if (!apiKey) {
        return c.json({ success: false, error: 'GEMINI_API_KEY is not configured' }, 500);
      }

      const modeType: OgiriTechniqueId | null =
        body.modeType && VALID_TECHNIQUE_SET.has(body.modeType)
          ? (body.modeType as OgiriTechniqueId)
          : null;
      const genre: OgiriGenreId =
        body.genre && VALID_GENRE_SET.has(body.genre)
          ? (body.genre as OgiriGenreId)
          : 'random';

      const recentRes = await c.env.DB.prepare(
        'SELECT prompt_text FROM ogiri_prompts WHERE user_id = ? ORDER BY created_at DESC LIMIT 20'
      )
        .bind(userId)
        .all<{ prompt_text: string }>();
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

      const id = 'ogp_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);
      await c.env.DB.prepare(
        "INSERT INTO ogiri_prompts (id, user_id, prompt_text, mode_type, genre, hint_revealed, created_at) VALUES (?, ?, ?, ?, ?, 0, datetime('now'))"
      )
        .bind(id, userId, promptText, modeType, genre)
        .run();

      return c.json({
        success: true,
        prompt: {
          id,
          promptText,
          modeType,
          genre,
          hintRevealed: false,
          createdAt: new Date().toISOString(),
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('[OGIRI_PROMPT] error:', msg);
      return c.json({ success: false, error: `お題の生成に失敗しました: ${msg}` }, 502);
    }
  });

  /**
   * 2. 一次採点（gemini-3.5-flash-lite）。80点以上は二段審査（gemini-3.8-flash）待ちで仮保存する。
   */
  router.post(API_ROUTES.OGIRI_SCORE, async (c) => {
    try {
      const limited = await checkRateLimit(c, 'ogiri-score', 20);
      if (limited) return limited;

      const body = await c.req.json<{
        userId?: string;
        promptId?: string;
        answerText?: string;
        parentAnswerId?: string | null;
        sealedBetaText?: string;
      }>();

      const userId = (body.userId || '').trim();
      const promptId = (body.promptId || '').trim();
      const answerText = (body.answerText || '').trim();
      const parentAnswerId = body.parentAnswerId ? String(body.parentAnswerId).trim() : null;
      const sealedBetaText = body.sealedBetaText ? String(body.sealedBetaText).trim().slice(0, 100) || null : null;

      if (!userId || !promptId || !answerText) {
        return c.json({ success: false, error: 'お題と回答を入力してください。' }, 400);
      }
      if (answerText.length > 200) {
        return c.json({ success: false, error: '回答は200文字以内で入力してください。' }, 400);
      }

      const apiKey = c.env.GEMINI_API_KEY;
      if (!apiKey) {
        return c.json({ success: false, error: 'GEMINI_API_KEY is not configured' }, 500);
      }

      const [userRow, promptRow] = await Promise.all([
        c.env.DB.prepare('SELECT id, current_points FROM users WHERE id = ?')
          .bind(userId)
          .first<{ id: string; current_points: number }>(),
        c.env.DB.prepare('SELECT id, user_id, prompt_text, mode_type, hint_revealed FROM ogiri_prompts WHERE id = ?')
          .bind(promptId)
          .first<{
            id: string;
            user_id: string;
            prompt_text: string;
            mode_type: string | null;
            hint_revealed: number;
          }>(),
      ]);

      if (!userRow) {
        return c.json({ success: false, error: 'User not found' }, 404);
      }
      if (!promptRow || promptRow.user_id !== userId) {
        return c.json({ success: false, error: 'お題が見つかりません' }, 404);
      }
      if (promptRow.hint_revealed === 1) {
        return c.json(
          {
            success: false,
            error: '完成文ヒントを見たお題は終了しています。「次のお題」へ進もう！',
          },
          400
        );
      }

      const normalizedAnswer = normalizeAnswerText(answerText);
      const recentAnswersRes = await c.env.DB.prepare(
        `SELECT normalized_answer
         FROM ogiri_answers
         WHERE user_id = ? AND review_status = 'completed'
         ORDER BY created_at DESC LIMIT 40`
      )
        .bind(userId)
        .all<{ normalized_answer: string }>();

      const recentNorms = (recentAnswersRes.results || []).map((r) => r.normalized_answer);
      if (isDuplicateOrNearDuplicate(normalizedAnswer, recentNorms)) {
        return c.json(
          {
            success: false,
            error: '同じまたはほぼ同じ回答が直近にあります。少し切り口を変えて挑戦してみよう！',
          },
          400
        );
      }

      const requestedModeType =
        promptRow.mode_type && VALID_TECHNIQUE_SET.has(promptRow.mode_type)
          ? (promptRow.mode_type as OgiriTechniqueId)
          : null;

      const { data } = await callGeminiJson<Record<string, unknown>>({
        apiKey,
        model: OGIRI_MODELS.SCORE_PRIMARY,
        systemInstruction: buildScoringSystemInstruction(),
        userText: buildScoringUserMessage({
          promptText: promptRow.prompt_text,
          answerText,
          modeType: requestedModeType,
        }),
        temperature: OGIRI_INFERENCE_CONFIG.PRIMARY_SCORE_TEMPERATURE,
        ...(OGIRI_INFERENCE_CONFIG.PRIMARY_THINKING_LEVEL
          ? { thinkingLevel: OGIRI_INFERENCE_CONFIG.PRIMARY_THINKING_LEVEL }
          : {}),
      });

      const normalized = parseAndNormalizeScore(data, requestedModeType);
      const assistFlag = promptRow.hint_revealed === 1 ? 1 : 0;
      const answerId = 'oga_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);

      if (normalized.scoreTotal >= OGIRI_INFERENCE_CONFIG.SECOND_REVIEW_THRESHOLD) {
        await c.env.DB.prepare(
          `INSERT INTO ogiri_answers (
            id, prompt_id, user_id, parent_answer_id, answer_text, normalized_answer,
            score_total, score_breakdown_json, rank, logic_analysis, logic_types_json,
            one_line_comment, feedback_json, brushup_text, beta_example, mode_type_matched,
            assist_flag, points_awarded, point_breakdown_json, is_hall_of_fame,
            scored_model, primary_score, sealed_beta_text, review_status, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, '{}', 0, ?, ?, ?, 'pending_second_review', datetime('now'))`
        )
          .bind(
            answerId, promptId, userId, parentAnswerId, answerText, normalizedAnswer,
            normalized.scoreTotal, JSON.stringify(normalized.scoreBreakdown), normalized.rank,
            normalized.logicAnalysis, JSON.stringify(normalized.logicTypes), normalized.oneLineComment,
            JSON.stringify(normalized.feedback), normalized.brushupText, normalized.betaExample,
            normalized.modeTypeMatched ? 1 : 0, assistFlag, OGIRI_MODELS.SCORE_PRIMARY, normalized.scoreTotal,
            sealedBetaText
          )
          .run();

        return c.json({
          success: true,
          pendingSecondReview: true,
          answerId,
          primaryScore: normalized.scoreTotal,
        });
      }

      const logicalToday = getLogicalDate();
      const { pointBreakdown } = await calculateOgiriPoints({
        db: c.env.DB,
        userId,
        promptId,
        normalizedAnswer,
        scoreTotal: normalized.scoreTotal,
        modeType: requestedModeType,
        modeTypeMatched: normalized.modeTypeMatched,
        logicalToday,
      });

      await c.env.DB.prepare(
        `INSERT INTO ogiri_answers (
          id, prompt_id, user_id, parent_answer_id, answer_text, normalized_answer,
          score_total, score_breakdown_json, rank, logic_analysis, logic_types_json,
          one_line_comment, feedback_json, brushup_text, beta_example, mode_type_matched,
          assist_flag, points_awarded, point_breakdown_json, is_hall_of_fame,
          scored_model, primary_score, sealed_beta_text, review_status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, 'completed', datetime('now'))`
      )
        .bind(
          answerId, promptId, userId, parentAnswerId, answerText, normalizedAnswer,
          normalized.scoreTotal, JSON.stringify(normalized.scoreBreakdown), normalized.rank,
          normalized.logicAnalysis, JSON.stringify(normalized.logicTypes), normalized.oneLineComment,
          JSON.stringify(normalized.feedback), normalized.brushupText, normalized.betaExample,
          normalized.modeTypeMatched ? 1 : 0, assistFlag, pointBreakdown.totalAwarded,
          JSON.stringify(pointBreakdown), OGIRI_MODELS.SCORE_PRIMARY, normalized.scoreTotal,
          sealedBetaText
        )
        .run();

      await awardOgiriPointsToLedger({
        db: c.env.DB,
        userId,
        promptText: promptRow.prompt_text,
        answerText,
        scoreTotal: normalized.scoreTotal,
        rank: normalized.rank,
        pointsAwarded: pointBreakdown.totalAwarded,
        updateStreaks,
      });

      const updatedUser = await c.env.DB.prepare('SELECT current_points FROM users WHERE id = ?')
        .bind(userId)
        .first<{ current_points: number }>();

      const showBrushup = Boolean(parentAnswerId) || assistFlag === 1;
      const result: OgiriAnswerResult = {
        answerId,
        promptId,
        promptText: promptRow.prompt_text,
        answerText,
        scoreTotal: normalized.scoreTotal,
        primaryScore: normalized.scoreTotal,
        scoreBreakdown: normalized.scoreBreakdown,
        rank: normalized.rank,
        oneLineComment: normalized.oneLineComment,
        logicAnalysis: normalized.logicAnalysis,
        logicTypes: normalized.logicTypes,
        modeTypeMatched: normalized.modeTypeMatched,
        feedback: normalized.feedback,
        betaExample: normalized.betaExample,
        brushupText: showBrushup && normalized.brushupText ? normalized.brushupText : null,
        assistFlag: assistFlag === 1,
        pointsAwarded: pointBreakdown.totalAwarded,
        pointBreakdown,
        isHallOfFame: false,
        scoredModel: OGIRI_MODELS.SCORE_PRIMARY,
        reviewStatus: 'completed',
        newTotalPoints: updatedUser ? Number(updatedUser.current_points) : userRow.current_points,
      };

      return c.json({
        success: true,
        pendingSecondReview: false,
        result,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('[OGIRI_SCORE] error:', msg);
      return c.json({ success: false, error: `AI採点に失敗しました: ${msg}` }, 502);
    }
  });
}
