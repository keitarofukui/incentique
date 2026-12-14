import { Context } from 'hono';
import type { D1Database } from '@cloudflare/workers-types';
import {
  OGIRI_GENRES,
  OGIRI_TECHNIQUES,
  OgiriAnswerResult,
  OgiriPointBreakdown,
  OgiriScoreBreakdown,
  OgiriTechniqueId,
} from '../../shared/ogiriTypes';
import { OGIRI_RULES } from './config';

export type OgiriBindings = {
  DB: D1Database;
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  RESEND_API_KEY?: string;
};

export interface OgiriRouteDeps {
  checkRateLimit: (
    c: Context<{ Bindings: OgiriBindings }>,
    label: string,
    maxHits?: number
  ) => Promise<Response | null>;
  getLogicalDate: () => string;
  updateStreaks: (db: D1Database, userId: string) => Promise<void>;
}

export const VALID_TECHNIQUE_SET = new Set<string>(OGIRI_TECHNIQUES.map((t) => t.id));
export const VALID_GENRE_SET = new Set<string>(OGIRI_GENRES.map((g) => g.id));

export function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch (err) {
    console.error('[OGIRI] safeJsonParse failed', err);
    return fallback;
  }
}

export function buildAnswerResultFromDbRow(
  row: Record<string, unknown>,
  newTotalPoints?: number
): OgiriAnswerResult {
  const assistFlag = Number(row.assist_flag) === 1;
  const showBrushup = Boolean(row.parent_answer_id) || assistFlag || Number(row.hint_revealed) === 1;
  return {
    answerId: String(row.id),
    promptId: String(row.prompt_id),
    promptText: String(row.prompt_text),
    answerText: String(row.answer_text),
    scoreTotal: Number(row.score_total),
    primaryScore: row.primary_score !== null ? Number(row.primary_score) : null,
    scoreBreakdown: safeJsonParse<OgiriScoreBreakdown>(String(row.score_breakdown_json), {
      chakuganten: 0,
      hikyori: 0,
      nattokukan: 0,
      hikizan: 0,
      tango: 0,
    }),
    rank: String(row.rank),
    oneLineComment: String(row.one_line_comment || ''),
    logicAnalysis: String(row.logic_analysis || ''),
    logicTypes: safeJsonParse<OgiriTechniqueId[]>(String(row.logic_types_json), []),
    modeTypeMatched: Number(row.mode_type_matched) === 1,
    feedback: safeJsonParse(String(row.feedback_json), []),
    betaExample: String(row.beta_example || ''),
    brushupText: showBrushup && row.brushup_text ? String(row.brushup_text) : null,
    assistFlag,
    pointsAwarded: Number(row.points_awarded) || 0,
    pointBreakdown: safeJsonParse<OgiriPointBreakdown>(String(row.point_breakdown_json), {
      stagePoints: 0,
      rewriteDiffApplied: false,
      modeTypeBonus: 0,
      first80Bonus: 0,
      dailyCapApplied: false,
      dailyUnder90UsedBefore: 0,
      dailyUnder90Limit: OGIRI_RULES.DAILY_UNDER_90_CAP,
      isDuplicate: false,
      isJackpot: false,
      totalAwarded: Number(row.points_awarded) || 0,
      reason: '',
    }),
    isHallOfFame: Number(row.is_hall_of_fame) === 1,
    scoredModel: String(row.scored_model),
    reviewStatus: 'completed',
    newTotalPoints,
  };
}
