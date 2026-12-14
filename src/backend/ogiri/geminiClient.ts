import {
  OGIRI_TECHNIQUES,
  OgiriFeedbackItem,
  OgiriScoreBreakdown,
  OgiriTechniqueId,
} from '../../shared/ogiriTypes';
import {
  getOgiriRank,
  OGIRI_RULES,
  OGIRI_SCORE_ITEM_LABELS,
} from './config';

const VALID_TECHNIQUE_IDS = new Set<string>(OGIRI_TECHNIQUES.map((t) => t.id));

export interface GeminiJsonCallParams {
  apiKey: string;
  model: string;
  systemInstruction: string;
  userText: string;
  temperature: number;
  thinkingLevel?: 'LOW' | 'MEDIUM' | 'HIGH';
}

export interface GeminiCallMeta {
  model: string;
  durationMs: number;
  promptTokens?: number;
  candidatesTokens?: number;
  cachedTokens?: number;
}

/**
 * Gemini REST API を呼び出し、thinking パートを除外して JSON パース結果を返す。
 * エラー時はサイレントに失敗させず例外を投げる（G-5）。
 */
export async function callGeminiJson<T = Record<string, unknown>>(
  params: GeminiJsonCallParams
): Promise<{ data: T; meta: GeminiCallMeta }> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${params.model}:generateContent?key=${params.apiKey}`;
  const generationConfig: Record<string, unknown> = {
    temperature: params.temperature,
    responseMimeType: 'application/json',
  };
  if (params.thinkingLevel) {
    generationConfig.thinkingConfig = {
      thinkingLevel: params.thinkingLevel,
    };
  }

  const startedAt = Date.now();
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: params.systemInstruction }],
      },
      contents: [
        {
          role: 'user',
          parts: [{ text: params.userText }],
        },
      ],
      generationConfig,
    }),
  });
  const durationMs = Date.now() - startedAt;

  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    console.error(`[OGIRI_GEMINI] HTTP ${res.status} (${params.model}):`, errBody);
    throw new Error(`Gemini API HTTP Error (${res.status}): ${errBody.slice(0, 300)}`);
  }

  const resJson = (await res.json()) as {
    candidates?: Array<{
      content?: {
        parts?: Array<{ text?: string; thought?: boolean }>;
      };
      finishReason?: string;
    }>;
    usageMetadata?: {
      promptTokenCount?: number;
      candidatesTokenCount?: number;
      cachedContentTokenCount?: number;
    };
  };

  const parts = resJson.candidates?.[0]?.content?.parts || [];
  // Gemini 3.x thinking モデルは thought: true の思考パートを含む場合があるため除外する
  const answerText = parts
    .filter((p) => !p.thought && typeof p.text === 'string')
    .map((p) => p.text as string)
    .join('')
    .trim();

  if (!answerText) {
    console.error(`[OGIRI_GEMINI] Empty response (${params.model}):`, JSON.stringify(resJson).slice(0, 400));
    throw new Error(`Gemini API returned empty content (${params.model})`);
  }

  const cleanJson = answerText
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    const parsed = JSON.parse(cleanJson) as T;
    return {
      data: parsed,
      meta: {
        model: params.model,
        durationMs,
        promptTokens: resJson.usageMetadata?.promptTokenCount,
        candidatesTokens: resJson.usageMetadata?.candidatesTokenCount,
        cachedTokens: resJson.usageMetadata?.cachedContentTokenCount,
      },
    };
  } catch (parseErr) {
    console.error(`[OGIRI_GEMINI] JSON parse error (${params.model}):`, cleanJson.slice(0, 500));
    throw new Error(`Gemini API JSON parse failed: ${(parseErr as Error).message}`);
  }
}

export interface NormalizedScoreResult {
  scoreBreakdown: OgiriScoreBreakdown;
  scoreTotal: number;
  rank: string;
  oneLineComment: string;
  logicAnalysis: string;
  logicTypes: OgiriTechniqueId[];
  modeTypeMatched: boolean;
  feedback: OgiriFeedbackItem[];
  betaExample: string;
  brushupText: string;
}

function clampItemScore(val: unknown): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(OGIRI_RULES.MAX_SCORE_PER_ITEM, Math.round(n)));
}

/**
 * モデル出力の採点JSONを正規化し、5項目の合計をサーバー側で確定させる。
 */
export function parseAndNormalizeScore(
  raw: Record<string, unknown>,
  requestedModeType?: OgiriTechniqueId | null
): NormalizedScoreResult {
  const rawScores = (raw.scores && typeof raw.scores === 'object'
    ? raw.scores
    : {}) as Record<string, unknown>;

  const scoreBreakdown: OgiriScoreBreakdown = {
    chakuganten: clampItemScore(rawScores.chakuganten),
    hikyori: clampItemScore(rawScores.hikyori),
    nattokukan: clampItemScore(rawScores.nattokukan),
    hikizan: clampItemScore(rawScores.hikizan),
    tango: clampItemScore(rawScores.tango),
  };

  const scoreTotal =
    scoreBreakdown.chakuganten +
    scoreBreakdown.hikyori +
    scoreBreakdown.nattokukan +
    scoreBreakdown.hikizan +
    scoreBreakdown.tango;

  const rank = getOgiriRank(scoreTotal);

  const rawLogicTypes = Array.isArray(raw.logic_types) ? raw.logic_types : [];
  const logicTypes = rawLogicTypes
    .map((t) => String(t).trim())
    .filter((t): t is OgiriTechniqueId => VALID_TECHNIQUE_IDS.has(t))
    .slice(0, 2);

  const rawFeedback = Array.isArray(raw.feedback) ? raw.feedback : [];
  let feedback: OgiriFeedbackItem[] = rawFeedback
    .filter((f): f is Record<string, unknown> => Boolean(f && typeof f === 'object'))
    .map((f) => ({
      item: String(f.item || '').trim() || '改善ポイント',
      score: clampItemScore(f.score),
      advice: String(f.advice || '').trim(),
    }))
    .filter((f) => f.advice.length > 0)
    .slice(0, 2);

  if (feedback.length === 0) {
    const entries = (Object.entries(scoreBreakdown) as Array<[keyof OgiriScoreBreakdown, number]>)
      .sort((a, b) => a[1] - b[1]);
    const lowest = entries[0];
    feedback = [
      {
        item: OGIRI_SCORE_ITEM_LABELS[lowest[0]],
        score: lowest[1],
        advice: 'もう一歩踏み込んだ具体語や意外な視点にズラすと、さらにキレが出ます！',
      },
    ];
  }

  return {
    scoreBreakdown,
    scoreTotal,
    rank,
    oneLineComment: String(raw.one_line_comment || '').trim() || '良いチャレンジです！次の角度も試してみよう。',
    logicAnalysis: String(raw.logic_analysis || '').trim() || 'お題に対して素直な連想から組み立てています。',
    logicTypes,
    modeTypeMatched: Boolean(requestedModeType && raw.mode_type_matched === true),
    feedback,
    betaExample: String(raw.beta_example || '').trim(),
    brushupText: String(raw.brushup || '').trim(),
  };
}

/**
 * 同じ回答・ほぼ同じ回答の連投を判定するための正規化。
 */
export function normalizeAnswerText(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s\u3000、。,.!?！？「」『』()（）【】・…ー〜\-_'":;／/]+/g, '');
}

function getBigrams(str: string): string[] {
  const res: string[] = [];
  for (let i = 0; i < str.length - 1; i++) {
    res.push(str.slice(i, i + 2));
  }
  return res;
}

function diceSimilarity(a: string, b: string): number {
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return 0;
  const bigramsA = getBigrams(a);
  const bigramsB = getBigrams(b);
  const countsB = new Map<string, number>();
  for (const bg of bigramsB) {
    countsB.set(bg, (countsB.get(bg) || 0) + 1);
  }
  let intersection = 0;
  for (const bg of bigramsA) {
    const c = countsB.get(bg) || 0;
    if (c > 0) {
      intersection += 1;
      countsB.set(bg, c - 1);
    }
  }
  return (2 * intersection) / (bigramsA.length + bigramsB.length);
}

/**
 * 既存回答リストと完全一致またはほぼ同一（4文字以上で2-gram類似度0.85以上）かを判定する。
 */
export function isDuplicateOrNearDuplicate(
  candidateNorm: string,
  existingNorms: string[]
): boolean {
  if (!candidateNorm) return true;
  for (const prev of existingNorms) {
    if (!prev) continue;
    if (candidateNorm === prev) return true;
    if (candidateNorm.length >= 4 && prev.length >= 4 && diceSimilarity(candidateNorm, prev) >= 0.85) {
      return true;
    }
  }
  return false;
}
