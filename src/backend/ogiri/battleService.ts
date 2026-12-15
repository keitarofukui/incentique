import type { D1Database } from '@cloudflare/workers-types';
import { OgiriTechniqueId } from '../../shared/ogiriTypes';
import { OGIRI_INFERENCE_CONFIG, OGIRI_MODELS } from './config';
import {
  callGeminiJson,
  NormalizedScoreResult,
  parseAndNormalizeScore,
} from './geminiClient';
import { awardOgiriPointsToLedger, calculateOgiriPoints } from './points';
import {
  buildScoringSystemInstruction,
  buildScoringUserMessage,
  buildSecondReviewSystemInstruction,
  buildSecondReviewUserMessage,
} from './prompts';
import { buildBattleSummaryRequest } from './battlePrompts';
import { safeJsonParse } from './routeHelpers';

/**
 * 匿名投票・開票表示で回答順序と「回答A/B/C…」仮ラベルがポーリングごとに揺れないよう、
 * battleId + answerId の決定論的ハッシュ順で並べる。
 */
function hashPair(a: string, b: string): number {
  const s = `${a}:${b}`;
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function assignDeterministicLabels<T extends { id: string }>(
  battleId: string,
  rows: T[]
): Array<T & { label: string }> {
  const sorted = [...rows].sort((a, b) => {
    const ha = hashPair(battleId, a.id);
    const hb = hashPair(battleId, b.id);
    if (ha !== hb) return ha - hb;
    return a.id.localeCompare(b.id);
  });
  return sorted.map((row, idx) => {
    const code = idx < 26 ? String.fromCharCode(65 + idx) : String(idx + 1);
    return { ...row, label: `回答${code}` };
  });
}

/**
 * 家族対決の提出回答を裏側で採点する（80点以上は二段審査も完了させて保存する）。
 * 開票までポイント付与・結果公開は行わない。
 */
export async function scoreBattleAnswer(params: {
  apiKey: string;
  promptText: string;
  answerText: string;
  modeType: OgiriTechniqueId | null;
}): Promise<{
  normalized: NormalizedScoreResult;
  scoredModel: string;
  primaryScore: number;
}> {
  const systemInstruction = buildScoringSystemInstruction();
  const userText = buildScoringUserMessage({
    promptText: params.promptText,
    answerText: params.answerText,
    modeType: params.modeType,
  });

  const primaryRes = await callGeminiJson<Record<string, unknown>>({
    apiKey: params.apiKey,
    model: OGIRI_MODELS.SCORE_PRIMARY,
    systemInstruction,
    userText,
    temperature: OGIRI_INFERENCE_CONFIG.PRIMARY_SCORE_TEMPERATURE,
    ...(OGIRI_INFERENCE_CONFIG.PRIMARY_THINKING_LEVEL
      ? { thinkingLevel: OGIRI_INFERENCE_CONFIG.PRIMARY_THINKING_LEVEL }
      : {}),
  });

  const primaryNorm = parseAndNormalizeScore(primaryRes.data, params.modeType);
  const primaryScore = primaryNorm.scoreTotal;

  if (primaryScore >= OGIRI_INFERENCE_CONFIG.SECOND_REVIEW_THRESHOLD) {
    const secondRes = await callGeminiJson<Record<string, unknown>>({
      apiKey: params.apiKey,
      model: OGIRI_MODELS.SCORE_SECOND_REVIEW,
      systemInstruction: buildSecondReviewSystemInstruction(),
      userText: buildSecondReviewUserMessage({
        promptText: params.promptText,
        answerText: params.answerText,
        modeType: params.modeType,
      }),
      temperature: OGIRI_INFERENCE_CONFIG.SECOND_REVIEW_TEMPERATURE,
      thinkingLevel: OGIRI_INFERENCE_CONFIG.SECOND_REVIEW_THINKING_LEVEL,
    });
    const secondNorm = parseAndNormalizeScore(secondRes.data, params.modeType);
    return {
      normalized: secondNorm,
      scoredModel: OGIRI_MODELS.SCORE_SECOND_REVIEW,
      primaryScore,
    };
  }

  return {
    normalized: primaryNorm,
    scoredModel: OGIRI_MODELS.SCORE_PRIMARY,
    primaryScore,
  };
}

/**
 * 対決を一斉開票し、各参加者の回答を completed 化＆ポイント台帳へ反映し、AI司会総評を生成する。
 */
export async function revealBattleAndAwardPoints(params: {
  db: D1Database;
  apiKey?: string;
  battleId: string;
  promptId: string;
  promptText: string;
  modeType: OgiriTechniqueId | null;
  logicalToday: string;
  updateStreaks: (db: D1Database, userId: string) => Promise<void>;
}): Promise<string> {
  const { db, apiKey, battleId, promptId, promptText, modeType, logicalToday, updateStreaks } = params;

  const { results } = await db.prepare(
    `SELECT id, user_id, answer_text, normalized_answer, score_total, rank,
            logic_types_json, mode_type_matched, review_status
     FROM ogiri_answers
     WHERE battle_id = ?
     ORDER BY created_at ASC`
  )
    .bind(battleId)
    .all<Record<string, unknown>>();

  const answerRows: Array<Record<string, unknown> & { id: string }> = (results || []).map((r) => ({
    ...r,
    id: String(r.id),
  }));
  const labeledRows = assignDeterministicLabels(battleId, answerRows);

  for (const row of labeledRows) {
    if (String(row.review_status) !== 'battle_hidden') continue;
    const answerId = row.id;
    const userId = String(row.user_id);
    const scoreTotal = Number(row.score_total) || 0;
    const rank = String(row.rank || '');
    const answerText = String(row.answer_text || '');
    const normalizedAnswer = String(row.normalized_answer || '');
    const modeTypeMatched = Number(row.mode_type_matched) === 1;

    const { pointBreakdown } = await calculateOgiriPoints({
      db,
      userId,
      promptId,
      excludeAnswerId: answerId,
      normalizedAnswer,
      scoreTotal,
      modeType,
      modeTypeMatched,
      logicalToday,
    });

    // 同時開票リクエスト時の二重付与防止として review_status='battle_hidden' を条件に更新する
    const updateRes = await db.prepare(
      `UPDATE ogiri_answers
       SET review_status = 'completed',
           points_awarded = ?,
           point_breakdown_json = ?
       WHERE id = ? AND review_status = 'battle_hidden'`
    )
      .bind(pointBreakdown.totalAwarded, JSON.stringify(pointBreakdown), answerId)
      .run();

    if ((updateRes.meta?.changes || 0) > 0) {
      await awardOgiriPointsToLedger({
        db,
        userId,
        promptText,
        answerText,
        scoreTotal,
        rank,
        pointsAwarded: pointBreakdown.totalAwarded,
        updateStreaks,
      });
    }
  }

  let aiSummary = 'みんなの回答が出揃いました！それぞれの切り口と笑いのツボを楽しもう。';
  if (apiKey && labeledRows.length > 0) {
    try {
      const { systemInstruction, userText } = buildBattleSummaryRequest({
        promptText,
        entries: labeledRows.map((r) => ({
          label: r.label,
          answerText: String(r.answer_text || ''),
          scoreTotal: Number(r.score_total) || 0,
          logicTypes: safeJsonParse<string[]>(String(r.logic_types_json), []),
        })),
      });
      const summaryRes = await callGeminiJson<{ summary?: string }>({
        apiKey,
        model: OGIRI_MODELS.PROMPT,
        systemInstruction,
        userText,
        temperature: 0.7,
      });
      const candidate = String(summaryRes.data?.summary || '').trim();
      if (candidate) aiSummary = candidate;
    } catch (err) {
      // 総評生成失敗で開票自体は止めない
      console.error('[OGIRI_BATTLE_SUMMARY] failed:', err);
    }
  }

  await db.prepare(
    `UPDATE ogiri_battles
     SET status = 'revealed',
         ai_summary = CASE WHEN ai_summary = '' THEN ? ELSE ai_summary END,
         revealed_at = COALESCE(revealed_at, datetime('now'))
     WHERE id = ? AND status IN ('open', 'voting', 'revealing')`
  )
    .bind(aiSummary, battleId)
    .run();

  return aiSummary;
}
