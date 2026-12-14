import type { D1Database } from '@cloudflare/workers-types';
import { OgiriPointBreakdown, OgiriTechniqueId } from '../../shared/ogiriTypes';
import { getStagePoints, OGIRI_RULES } from './config';
import { isDuplicateOrNearDuplicate } from './geminiClient';

export interface CalculatePointsInput {
  db: D1Database;
  userId: string;
  promptId: string;
  excludeAnswerId?: string;
  normalizedAnswer: string;
  scoreTotal: number;
  modeType: OgiriTechniqueId | null;
  modeTypeMatched: boolean;
  logicalToday: string;
}

/**
 * 大喜利のポイント付与額を計算する。
 * - 重複・ほぼ同じ回答は 0pt
 * - 同一お題の書き直しは前回最高点を超えた場合のみ段階差額を付与
 * - 89点以下は1日上限200pt（DAILY_UNDER_90_CAP）、90点以上のジャックポットは上限外
 * - 型縛り成功 +5pt（同一お題で1回）、日初80点以上 +10pt（1日1回）
 */
export async function calculateOgiriPoints(
  input: CalculatePointsInput
): Promise<{ isDuplicate: boolean; pointBreakdown: OgiriPointBreakdown }> {
  const { db, userId, promptId, excludeAnswerId, normalizedAnswer, scoreTotal, modeType, modeTypeMatched, logicalToday } = input;

  // 1. 重複・類似回答チェック（同一お題の過去完了回答＋直近40件のユーザー完了回答）
  const [samePromptRes, recentAnswersRes] = await Promise.all([
    db.prepare(
      `SELECT id, normalized_answer, score_total, point_breakdown_json
       FROM ogiri_answers
       WHERE prompt_id = ? AND user_id = ? AND review_status = 'completed'
       ${excludeAnswerId ? 'AND id != ?' : ''}
       ORDER BY created_at ASC`
    )
      .bind(...(excludeAnswerId ? [promptId, userId, excludeAnswerId] : [promptId, userId]))
      .all<{ id: string; normalized_answer: string; score_total: number; point_breakdown_json: string }>(),
    db.prepare(
      `SELECT normalized_answer
       FROM ogiri_answers
       WHERE user_id = ? AND review_status = 'completed'
       ${excludeAnswerId ? 'AND id != ?' : ''}
       ORDER BY created_at DESC LIMIT 40`
    )
      .bind(...(excludeAnswerId ? [userId, excludeAnswerId] : [userId]))
      .all<{ normalized_answer: string }>(),
  ]);

  const samePromptAnswers = samePromptRes.results || [];
  const recentNorms = (recentAnswersRes.results || []).map((r) => r.normalized_answer);
  const isDup = isDuplicateOrNearDuplicate(normalizedAnswer, recentNorms);

  // 本日の89点以下付与合計 & 初80点以上達成済み判定（論理日付：朝4時区切り）
  const todayStatsRow = await db.prepare(
    `SELECT
       COALESCE(SUM(CASE WHEN score_total < ? THEN points_awarded ELSE 0 END), 0) AS used_under_90,
       SUM(CASE WHEN score_total >= 80 AND COALESCE(json_extract(point_breakdown_json, '$.isDuplicate'), 0) = 0 THEN 1 ELSE 0 END) AS count_80_plus
     FROM ogiri_answers
     WHERE user_id = ?
       AND review_status = 'completed'
       AND created_at >= datetime(?, '-1 day')
       AND created_at < datetime(?, '+2 days')
       AND date(datetime(created_at, '+5 hours')) = ?
       ${excludeAnswerId ? 'AND id != ?' : ''}`
  )
    .bind(
      ...(excludeAnswerId
        ? [OGIRI_RULES.HALL_OF_FAME_MIN_SCORE, userId, logicalToday, logicalToday, logicalToday, excludeAnswerId]
        : [OGIRI_RULES.HALL_OF_FAME_MIN_SCORE, userId, logicalToday, logicalToday, logicalToday])
    )
    .first<{ used_under_90: number; count_80_plus: number }>();

  const dailyUnder90UsedBefore = Number(todayStatsRow?.used_under_90) || 0;
  const alreadyHit80Today = (Number(todayStatsRow?.count_80_plus) || 0) > 0;
  const isJackpot = scoreTotal >= OGIRI_RULES.HALL_OF_FAME_MIN_SCORE;

  if (isDup) {
    return {
      isDuplicate: true,
      pointBreakdown: {
        stagePoints: 0,
        rewriteDiffApplied: false,
        modeTypeBonus: 0,
        first80Bonus: 0,
        dailyCapApplied: false,
        dailyUnder90UsedBefore,
        dailyUnder90Limit: OGIRI_RULES.DAILY_UNDER_90_CAP,
        isDuplicate: true,
        isJackpot,
        totalAwarded: 0,
        reason: '同じまたはほぼ同じ回答のためポイントは付与されません',
      },
    };
  }

  // 2. 段階ポイント（書き直し時は前回最高点を超えた場合のみ差分付与）
  let stagePoints = getStagePoints(scoreTotal);
  let rewriteDiffApplied = false;
  let alreadyGotModeBonusOnPrompt = false;

  if (samePromptAnswers.length > 0) {
    let prevMaxScore = -1;
    let prevMaxStagePts = 0;
    for (const prev of samePromptAnswers) {
      const s = Number(prev.score_total) || 0;
      if (s > prevMaxScore) prevMaxScore = s;
      const st = getStagePoints(s);
      if (st > prevMaxStagePts) prevMaxStagePts = st;
      try {
        const pb = JSON.parse(prev.point_breakdown_json || '{}') as Partial<OgiriPointBreakdown>;
        if ((pb.modeTypeBonus || 0) > 0) alreadyGotModeBonusOnPrompt = true;
      } catch (err) {
        console.error('[OGIRI_POINTS] failed to parse previous point_breakdown_json', err);
      }
    }

    rewriteDiffApplied = true;
    if (scoreTotal <= prevMaxScore) {
      stagePoints = 0;
    } else {
      stagePoints = Math.max(0, stagePoints - prevMaxStagePts);
    }
  }

  // 3. 各種ボーナス
  const modeTypeBonus =
    modeType && modeTypeMatched && !alreadyGotModeBonusOnPrompt
      ? OGIRI_RULES.MODE_TYPE_BONUS
      : 0;
  const first80Bonus =
    scoreTotal >= 80 && !alreadyHit80Today
      ? OGIRI_RULES.FIRST_80_DAILY_BONUS
      : 0;

  const rawTotal = stagePoints + modeTypeBonus + first80Bonus;

  // 4. 日次上限適用（DAILY_UNDER_90_CAP > 0 の場合のみ適用、0 は上限なし）
  const dailyLimit = OGIRI_RULES.DAILY_UNDER_90_CAP;
  let totalAwarded = rawTotal;
  let dailyCapApplied = false;
  if (!isJackpot && dailyLimit > 0) {
    const remaining = Math.max(0, dailyLimit - dailyUnder90UsedBefore);
    totalAwarded = Math.min(rawTotal, remaining);
    dailyCapApplied = totalAwarded < rawTotal;
  }

  const reasons: string[] = [];
  if (isJackpot) {
    reasons.push('90点以上の殿堂級ジャックポット（日次上限外）！');
  } else if (dailyCapApplied) {
    reasons.push(`本日の通常上限(${dailyLimit}pt)に到達（90点以上は上限外）`);
  }
  if (rewriteDiffApplied) {
    reasons.push(stagePoints > 0 ? '書き直し記録更新による差分付与' : '前回スコア未更新のため段階ptなし');
  }

  return {
    isDuplicate: false,
    pointBreakdown: {
      stagePoints,
      rewriteDiffApplied,
      modeTypeBonus,
      first80Bonus,
      dailyCapApplied,
      dailyUnder90UsedBefore,
      dailyUnder90Limit: OGIRI_RULES.DAILY_UNDER_90_CAP,
      isDuplicate: false,
      isJackpot,
      totalAwarded,
      reason: reasons.join(' / ') || '段階ポイント付与',
    },
  };
}

/**
 * 既存のポイント台帳（users.current_points + action_logs）にカテゴリ 'ogiri' として記録し、
 * ストリークを更新する。
 */
export async function awardOgiriPointsToLedger(params: {
  db: D1Database;
  userId: string;
  promptText: string;
  answerText: string;
  scoreTotal: number;
  rank: string;
  pointsAwarded: number;
  updateStreaks: (db: D1Database, userId: string) => Promise<void>;
}): Promise<void> {
  const { db, userId, promptText, answerText, scoreTotal, rank, pointsAwarded, updateStreaks } = params;
  if (pointsAwarded <= 0) return;

  await db.prepare('UPDATE users SET current_points = current_points + ? WHERE id = ?')
    .bind(pointsAwarded, userId)
    .run();

  const logId = 'log_ogiri_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);
  const shortPrompt = promptText.length > 36 ? promptText.slice(0, 36) + '…' : promptText;
  const title = `【大喜利 ${scoreTotal}点・${rank}】${shortPrompt}`;
  const review = `回答: ${answerText}`;

  await db.prepare(
    "INSERT INTO action_logs (id, user_id, category, title_or_menu, review_text, earned_points, base_points, status, created_at) VALUES (?, ?, 'ogiri', ?, ?, ?, ?, 'approved', datetime('now'))"
  )
    .bind(logId, userId, title, review, pointsAwarded, pointsAwarded)
    .run();

  await updateStreaks(db, userId);
}
