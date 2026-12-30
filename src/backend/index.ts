import { Hono, Context } from 'hono';
import { cors } from 'hono/cors';
// Imported as types (not via tsconfig "types") so the Workers globals don't
// override the DOM lib the frontend compiles against.
import type { D1Database, ScheduledController, ExecutionContext } from '@cloudflare/workers-types';
import { MORNING_CRON, NOON_CRON, runChallengePush } from './push/challengePush';
import { WINTER_SLOT } from '../shared/challengeSimulation';
import { API_ROUTES } from '../shared/apiRoutes';
import { invalidateBattleListCache } from './ogiri/battleQueries';
import { createOgiriRoutes } from './ogiri/routes';
import { createPushRoutes } from './push/pushRoutes';
import { runDailyPushReminders } from './push/pushService';
import { syncChallenge } from './challenge';
import { NO_RESCUE, findStreakRescue, payRescuedBonus } from './streakRescue';
import { shiftDate } from '../shared/challenge';

export type Bindings = {
  DB: D1Database;
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  RESEND_API_KEY?: string;
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  VAPID_SUBJECT?: string;
};

const app = new Hono<{ Bindings: Bindings }>();

/** レート制限のウィンドウ幅（ミリ秒） */
const RATE_LIMIT_WINDOW_MS = 60_000
/** 1ウィンドウあたりの許容回数（呼び出し元IP × エンドポイント単位） */
const RATE_LIMIT_MAX_HITS = 10

/**
 * 外部APIを呼ぶエンドポイント用のレート制限。
 * 認証がないため、URLを知られると第三者が外部APIの枠を消費できてしまう。
 * 呼び出し元IP × エンドポイント単位で数え、超過分は外部APIに到達する前に429で返す。
 */
const checkRateLimit = async (
  c: Context<{ Bindings: Bindings }>,
  label: string,
  maxHits: number = RATE_LIMIT_MAX_HITS
): Promise<Response | null> => {
  try {
    const ip = c.req.header('CF-Connecting-IP') ?? 'unknown'
    const windowStart = Math.floor(Date.now() / RATE_LIMIT_WINDOW_MS) * RATE_LIMIT_WINDOW_MS
    const bucketKey = `${ip}:${label}:${windowStart}`

    const row = await c.env.DB.prepare(
      `INSERT INTO rate_limit_counters (bucket_key, hits, window_start)
       VALUES (?, 1, ?)
       ON CONFLICT(bucket_key) DO UPDATE SET hits = hits + 1
       RETURNING hits`
    )
      .bind(bucketKey, windowStart)
      .first<{ hits: number }>()

    const hits = row?.hits ?? 1

    // 新しいウィンドウの最初の1回だけ、古い行を掃除する
    if (hits === 1) {
      await c.env.DB.prepare('DELETE FROM rate_limit_counters WHERE window_start < ?')
        .bind(windowStart - RATE_LIMIT_WINDOW_MS * 10)
        .run()
    }

    if (hits <= maxHits) return null

    return c.json({ error: 'リクエストが多すぎます。少し待ってから再試行してください。' }, 429)
  } catch (err) {
    // カウンタ側の障害で本来の機能を止めない
    console.error('rate limit check failed', err)
    return null
  }
}

function isSummerBreakPeriod(): boolean {
  const now = new Date();
  const jstNow = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  const year = jstNow.getUTCFullYear();
  const month = jstNow.getUTCMonth() + 1;

  // Summer break campaign: July 1 – Aug 31, 2026 (JST).
  // NOTE: hard-coded to 2026 — the campaign silently ends after this year.
  if (year === 2026 && (month === 7 || month === 8)) {
    return true;
  }
  return false;
}

/** 1日の区切り（朝4時）に合わせる。最終日の夜中の記録も2倍の対象 */
function isWinterCampaignPeriod(): boolean {
  const today = getLogicalDate();
  return today >= WINTER_SLOT.start && today <= WINTER_SLOT.end;
}

function rollGachaMultiplier(): {
  multiplier: number;
  bonusTier: string;
  bonusLabel: string;
  isSummerBonus?: boolean;
  isWinterBonus?: boolean;
} {
  const isSummer = isSummerBreakPeriod();
  const isWinter = !isSummer && isWinterCampaignPeriod();
  const rand = Math.random() * 100;

  if (isSummer || isWinter) {
    // 確率2倍キャンペーン（10倍:3%, 3倍:17%, 2倍:40%, 通常:40%）
    const prefix = isWinter ? '❄️冬休み確率UP中' : '☀️夏休み確率UP中';
    const flag = isWinter ? { isWinterBonus: true } : { isSummerBonus: true };
    if (rand < 3.0) {
      return { multiplier: 10, bonusTier: 'jackpot_10x', bonusLabel: `${prefix}🎰 超激レア 10倍 JACKPOT！`, ...flag };
    } else if (rand < 20.0) {
      return { multiplier: 3, bonusTier: 'super_3x', bonusLabel: `${prefix}⚡ 3倍 SUPER FEVER！`, ...flag };
    } else if (rand < 60.0) {
      return { multiplier: 2, bonusTier: 'fever_2x', bonusLabel: `${prefix}🔥 2倍 FEVER！`, ...flag };
    } else {
      return { multiplier: 1, bonusTier: 'normal', bonusLabel: '通常' };
    }
  } else {
    if (rand < 1.5) {
      return { multiplier: 10, bonusTier: 'jackpot_10x', bonusLabel: '🎰 超激レア 10倍 JACKPOT！' };
    } else if (rand < 10.0) {
      return { multiplier: 3, bonusTier: 'super_3x', bonusLabel: '⚡ 3倍 SUPER FEVER！' };
    } else if (rand < 30.0) {
      return { multiplier: 2, bonusTier: 'fever_2x', bonusLabel: '🔥 2倍 FEVER！' };
    } else {
      return { multiplier: 1, bonusTier: 'normal', bonusLabel: '通常' };
    }
  }
}

/** 1日の区切りを朝4時とする論理日付（YYYY-MM-DD）を取得する */
function getLogicalDate(): string {
  const now = new Date();
  const jstNow = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  
  if (jstNow.getUTCHours() < 4) {
    jstNow.setUTCDate(jstNow.getUTCDate() - 1);
  }
  
  const yyyy = jstNow.getUTCFullYear();
  const mm = String(jstNow.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(jstNow.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function getDaysDifference(date1: string, date2: string): number {
  const d1 = new Date(date1);
  const d2 = new Date(date2);
  const diffTime = Math.abs(d2.getTime() - d1.getTime());
  return Math.floor(diffTime / (1000 * 60 * 60 * 24));
}

interface UserPenaltyRecord {
  id: string;
  current_points: number;
  last_action_date?: string | null;
  inactivity_penalty_stage?: number | null;
  last_penalty_date?: string | null;
  penalty_base_date?: string | null;
  comeback_started_date?: string | null;
  comeback_last_date?: string | null;
  comeback_days?: number | null;
}

const COMEBACK_MILESTONES: Record<number, number> = {
  1: 1000,
  3: 500,
  5: 1000,
  7: 1000,
  10: 1500,
};

function computeComebackStatus(
  user: Pick<UserPenaltyRecord, 'last_action_date' | 'comeback_started_date' | 'comeback_last_date' | 'comeback_days'>,
  logicalToday: string
) {
  const milestoneEntries = Object.entries(COMEBACK_MILESTONES).map(([d, p]) => [Number(d), p] as const);
  const calcEarned = (days: number) =>
    milestoneEntries.reduce((sum, [d, p]) => (d <= days ? sum + p : sum), 0);
  const nextMilestone = (days: number) => {
    const next = milestoneEntries.find(([d]) => d > days);
    return next ? { day: next[0], points: next[1] } : { day: null, points: null };
  };

  const inCooldownWindow = Boolean(
    user.comeback_started_date && getDaysDifference(user.comeback_started_date, logicalToday) < 30
  );

  if (inCooldownWindow && user.comeback_last_date && Number(user.comeback_days) >= 1) {
    const diffLast = getDaysDifference(user.comeback_last_date, logicalToday);
    const days = Number(user.comeback_days);
    if (days === 10 && user.comeback_last_date === logicalToday) {
      return {
        status: 'completed' as const,
        currentDays: 10,
        doneToday: true,
        totalBonusMax: 5000,
        earnedBonusTotal: 5000,
        nextMilestoneDay: null,
        nextMilestonePoints: null,
      };
    }
    if (days < 10 && diffLast <= 1) {
      const next = nextMilestone(days);
      return {
        status: 'active' as const,
        currentDays: days,
        doneToday: user.comeback_last_date === logicalToday,
        totalBonusMax: 5000,
        earnedBonusTotal: calcEarned(days),
        nextMilestoneDay: next.day,
        nextMilestonePoints: next.points,
      };
    }
    return {
      status: 'none' as const,
      currentDays: 0,
      doneToday: false,
      totalBonusMax: 5000,
      earnedBonusTotal: 0,
      nextMilestoneDay: null,
      nextMilestonePoints: null,
    };
  }

  if (user.last_action_date && getDaysDifference(user.last_action_date, logicalToday) >= 8) {
    return {
      status: 'eligible' as const,
      currentDays: 0,
      doneToday: false,
      totalBonusMax: 5000,
      earnedBonusTotal: 0,
      nextMilestoneDay: 1,
      nextMilestonePoints: 1000,
    };
  }

  return {
    status: 'none' as const,
    currentDays: 0,
    doneToday: false,
    totalBonusMax: 5000,
    earnedBonusTotal: 0,
    nextMilestoneDay: null,
    nextMilestonePoints: null,
  };
}

/**
 * 1ポイントも獲得しない日が続いた場合のポイント失効処理
 * - 3日連続0pt: 所持ptの 1/3 失効 (stage 1)
 * - 5日連続0pt: さらに 50% 失効 (stage 2)
 * - 10日連続0pt: 全額0pt失効 (stage 3)
 */
async function checkAndApplyInactivityPenalty(
  db: D1Database,
  user: UserPenaltyRecord,
  logicalToday: string
): Promise<{ updatedPoints: number; penaltyApplied: boolean }> {
  let currentPoints = Number(user.current_points) || 0;
  if (currentPoints <= 0) {
    return { updatedPoints: 0, penaltyApplied: false };
  }

  // 基準日（過去放置分の即時全額失効を防ぐため penalty_base_date を優先考慮）
  let baseDate = user.penalty_base_date || '2026-09-18';
  if (user.last_action_date && user.last_action_date > baseDate) {
    baseDate = user.last_action_date;
  }

  if (baseDate >= logicalToday) {
    return { updatedPoints: currentPoints, penaltyApplied: false };
  }

  const daysDiff = getDaysDifference(baseDate, logicalToday);
  const inactiveDays = Math.max(0, daysDiff - 1);
  let currentStage = Number(user.inactivity_penalty_stage) || 0;
  let penaltyApplied = false;

  // Stage 1: 3日以上未活動 (所持ptの1/3失効)
  if (inactiveDays >= 3 && currentStage < 1 && currentPoints > 0) {
    const decay = Math.round(currentPoints / 3);
    if (decay > 0) {
      currentPoints = Math.max(0, currentPoints - decay);
      const logId = 'log_decay_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);
      await db.prepare(
        "INSERT INTO action_logs (id, user_id, category, title_or_menu, review_text, earned_points, base_points, status, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?, datetime('now'))"
      ).bind(
        logId,
        user.id,
        'parent_adjustment',
        `⚠️ 3日連続未活動によるポイント失効 (-${decay}pt)`,
        '3日間連続でポイント獲得がなかったため、所持ポイントの1/3が失効しました。',
        -decay,
        'approved'
      ).run();
      penaltyApplied = true;
    }
    currentStage = 1;
  }

  // Stage 2: 5日以上未活動 (さらに50%失効)
  if (inactiveDays >= 5 && currentStage < 2 && currentPoints > 0) {
    const decay = Math.round(currentPoints * 0.5);
    if (decay > 0) {
      currentPoints = Math.max(0, currentPoints - decay);
      const logId = 'log_decay_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);
      await db.prepare(
        "INSERT INTO action_logs (id, user_id, category, title_or_menu, review_text, earned_points, base_points, status, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?, datetime('now'))"
      ).bind(
        logId,
        user.id,
        'parent_adjustment',
        `⚠️ 5日連続未活動による追加50%ポイント失効 (-${decay}pt)`,
        '5日間連続でポイント獲得がなかったため、所持ポイントの50%が失効しました。',
        -decay,
        'approved'
      ).run();
      penaltyApplied = true;
    }
    currentStage = 2;
  }

  // Stage 3: 10日以上未活動 (全額0pt失効)
  if (inactiveDays >= 10 && currentStage < 3 && currentPoints > 0) {
    const decay = currentPoints;
    currentPoints = 0;
    const logId = 'log_decay_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);
    await db.prepare(
      "INSERT INTO action_logs (id, user_id, category, title_or_menu, review_text, earned_points, base_points, status, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?, datetime('now'))"
    ).bind(
      logId,
      user.id,
      'parent_adjustment',
      `⚠️ 10日連続未活動による全ポイント失効 (-${decay}pt)`,
      '10日間連続でポイント獲得がなかったため、全所持ポイントが失効しました。',
      -decay,
      'approved'
    ).run();
    penaltyApplied = true;
    currentStage = 3;
  }

  if (penaltyApplied || currentStage !== (Number(user.inactivity_penalty_stage) || 0)) {
    await db.prepare(
      'UPDATE users SET current_points = ?, inactivity_penalty_stage = ?, last_penalty_date = ? WHERE id = ?'
    ).bind(currentPoints, currentStage, logicalToday, user.id).run();
  }

  return { updatedPoints: currentPoints, penaltyApplied };
}

/**
 * 連続記録の節目（日数）。序盤を厚くしてある。
 * 実績上、子どもたちは3〜4日連続を繰り返し作れているのに5日には一度も届いていない。
 * 旧テーブル（3,5,10,20,…）は4日目に報酬が無く、到達範囲のすぐ先にご褒美が無かった。
 * フロント側（RivalPulse.tsx の STREAK_MILESTONES）と揃えること。
 */
const STREAK_MILESTONE_DAYS = [2, 3, 4, 5, 6, 7, 10, 14, 21, 30, 50, 100, 150, 200, 250, 300, 365];

/**
 * 「全カテゴリ制覇」判定に使うカテゴリ群。1日でこの6つすべてに記録があればボーナス。
 * 付与ポイントは point_rules の 'bonus_all_category'（保護者ポータルで変更・0で無効化）。
 */
const ALL_CATEGORY_GROUPS = [
  { key: 'quiz', label: 'クイズ', icon: '🧠', match: "category IN ('quiz','study')" },
  { key: 'ogiri', label: '大喜利', icon: '🎭', match: "category = 'ogiri'" },
  { key: 'input', label: 'インプット', icon: '📚', match: "category LIKE 'input\\_%' ESCAPE '\\'" },
  { key: 'training', label: '運動', icon: '🏋️', match: "category = 'training'" },
  { key: 'housework', label: '家事', icon: '🧹', match: "category = 'housework'" },
  { key: 'meal', label: '食事', icon: '🍚', match: "category IN ('eat_rice','eat_meat')" },
] as const;

/**
 * 1日ボリュームボーナスの段。threshold は「ボーナス・ガチャ倍率を除いた素点」で判定する。
 * 付与ポイントは point_rules（保護者ポータル）で変更でき、0 にすればその段を止められる。
 */
const VOLUME_BONUS_TIERS = [
  { threshold: 300, ruleKey: 'bonus_300pt', defaultPoints: 200, column: 'last_300pt_bonus_date', label: '🎉1日300pt突破！特大ボーナス' },
  { threshold: 500, ruleKey: 'bonus_500pt', defaultPoints: 300, column: 'last_500pt_bonus_date', label: '🔥1日500pt突破！超特大ボーナス' },
  { threshold: 1000, ruleKey: 'bonus_1000pt', defaultPoints: 500, column: 'last_1000pt_bonus_date', label: '🤯1日1000pt突破！やりすぎ神ボーナス' },
] as const;

/** アクション記録後にストリークを更新し、節目に達していればボーナスを付与する */
async function updateStreaks(db: any, userId: string): Promise<void> {
  const logicalToday = getLogicalDate();

  const user = await db.prepare(
    'SELECT last_action_date, current_streak_days, last_50pt_date, current_50pt_streak_days, last_100pt_date, current_100pt_streak_days, last_300pt_bonus_date, last_500pt_bonus_date, last_1000pt_bonus_date, last_all_category_date, comeback_started_date, comeback_last_date, comeback_days FROM users WHERE id = ?'
  ).bind(userId).first();

  if (!user) return;

  // DBから動的な連続ボーナスルールを取得
  let ruleMap: { [key: string]: any } = {};
  try {
    const rulesRes = await db.prepare("SELECT category, points, description FROM point_rules WHERE category LIKE 'streak_%'").all();
    (rulesRes.results || []).forEach((r: any) => { ruleMap[r.category] = r; });
  } catch (_) {}

  const streakMilestoneStr = ruleMap.streak_milestones?.description || '2,3,4,5,6,7,10,14,21,30,50,100,150,200,250,300,365';
  const STREAK_MILESTONES: number[] = streakMilestoneStr
    .split(',')
    .map((s: string) => parseInt(s.trim(), 10))
    .filter((n: number) => !isNaN(n));

  const dailyMultiplier = Number.isFinite(ruleMap.streak_daily_multiplier?.points) ? Number(ruleMap.streak_daily_multiplier.points) : 10;
  const midThreshold = Number.isFinite(ruleMap.streak_mid_threshold?.points) ? Number(ruleMap.streak_mid_threshold.points) : 100;
  const midMultiplier = Number.isFinite(ruleMap.streak_mid_multiplier?.points) ? Number(ruleMap.streak_mid_multiplier.points) : 30;
  const godThreshold = Number.isFinite(ruleMap.streak_god_threshold?.points) ? Number(ruleMap.streak_god_threshold.points) : 250;
  const godMultiplier = Number.isFinite(ruleMap.streak_god_multiplier?.points) ? Number(ruleMap.streak_god_multiplier.points) : 100;

  let newLastActionDate = user.last_action_date;
  let newCurrentStreak = user.current_streak_days || 0;
  let newLast50ptDate = user.last_50pt_date;
  let newCurrent50ptStreak = user.current_50pt_streak_days || 0;
  let newLast100ptDate = user.last_100pt_date;
  let newCurrent100ptStreak = user.current_100pt_streak_days || 0;
  let newLast300ptBonusDate = user.last_300pt_bonus_date;
  let newLast500ptBonusDate = user.last_500pt_bonus_date;
  let newLast1000ptBonusDate = user.last_1000pt_bonus_date;
  let newLastAllCategoryDate = user.last_all_category_date;
  let newComebackStartedDate: string | null = user.comeback_started_date || null;
  let newComebackLastDate: string | null = user.comeback_last_date || null;
  let newComebackDays: number = Number(user.comeback_days) || 0;

  let updatesRequired = false;
  let bonusPointsTotal = 0;
  let bonusMessages: string[] = [];

  // --- おかえり10日間カムバック判定（元の last_action_date 上書き前に実施） ---
  const comebackInCooldown = Boolean(
    user.comeback_started_date && getDaysDifference(user.comeback_started_date, logicalToday) < 30
  );
  if (
    comebackInCooldown &&
    user.comeback_last_date &&
    user.comeback_last_date !== logicalToday &&
    getDaysDifference(user.comeback_last_date, logicalToday) === 1 &&
    newComebackDays >= 1 &&
    newComebackDays < 10
  ) {
    newComebackDays += 1;
    newComebackLastDate = logicalToday;
    updatesRequired = true;
    const cbPts = COMEBACK_MILESTONES[newComebackDays] || 0;
    if (cbPts > 0) {
      bonusPointsTotal += cbPts;
      bonusMessages.push(`【🎁おかえりDay${newComebackDays}ボーナス＋${cbPts}pt！】`);
    }
  } else if (
    !comebackInCooldown &&
    user.last_action_date &&
    user.last_action_date !== logicalToday &&
    getDaysDifference(user.last_action_date, logicalToday) >= 8
  ) {
    newComebackStartedDate = logicalToday;
    newComebackLastDate = logicalToday;
    newComebackDays = 1;
    updatesRequired = true;
    const cbPts = COMEBACK_MILESTONES[1];
    bonusPointsTotal += cbPts;
    bonusMessages.push(`【🎁おかえりDay1ボーナス＋${cbPts}pt！】`);
  }

  // --- 通常ストリーク判定 ---
  if (user.last_action_date !== logicalToday) {
    updatesRequired = true;
    newLastActionDate = logicalToday;

    if (!user.last_action_date) {
      newCurrentStreak = 1;
    } else {
      const diff = getDaysDifference(user.last_action_date, logicalToday);
      if (diff === 1) {
        newCurrentStreak += 1;
      } else {
        newCurrentStreak = 1; // 途切れた
      }
    }

    if (STREAK_MILESTONES.includes(newCurrentStreak)) {
      // 日数は更新。ボーナスポイントは後段のステップアップロジックで一括差額判定される
    }
  }

  // 記録は保存済みなので、ここで失敗しても500にしない（再送による二重記録を防ぐ）。次の記録で計算し直す
  let rescue = NO_RESCUE;
  try {
    rescue = await findStreakRescue(db, userId, logicalToday, { mid: midThreshold, god: godThreshold });
  } catch (err) {
    console.error('[CHALLENGE] streak rescue failed', err);
  }

  // --- 1日の獲得量にもとづく判定（中級/神ストリーク＋ボリュームボーナス）---
  if (
    rescue.lentPoints > 0 ||
    newLast50ptDate !== logicalToday ||
    newLast100ptDate !== logicalToday ||
    newLast300ptBonusDate !== logicalToday ||
    newLast500ptBonusDate !== logicalToday ||
    newLast1000ptBonusDate !== logicalToday ||
    newLastAllCategoryDate !== logicalToday
  ) {
    const categoryFlags = ALL_CATEGORY_GROUPS
      .map((g) => `MAX(CASE WHEN ${g.match} THEN 1 ELSE 0 END) AS has_${g.key}`)
      .join(',\n             ');

    const todayPointsResult = await db.prepare(`
      SELECT SUM(COALESCE(base_points, earned_points)) as total,
             ${categoryFlags}
      FROM action_logs
      WHERE user_id = ?
      AND created_at >= datetime('now', '-36 hours')
      AND category NOT IN ('bonus', 'parent_adjustment')
      AND date(datetime(created_at, '+5 hours')) = ?
    `).bind(userId, logicalToday).first();

    const todayPoints = todayPointsResult?.total || 0;

    // 中級ストリーク判定 (閾値: midThreshold)
    if (todayPoints >= midThreshold && newLast50ptDate !== logicalToday) {
      updatesRequired = true;
      newLast50ptDate = logicalToday;

      if (!user.last_50pt_date) {
        newCurrent50ptStreak = 1;
      } else {
        const diff = getDaysDifference(user.last_50pt_date, logicalToday);
        newCurrent50ptStreak = diff === 1 ? newCurrent50ptStreak + 1 : 1;
      }
    }

    // 神ストリーク判定 (閾値: godThreshold)
    if (todayPoints >= godThreshold && newLast100ptDate !== logicalToday) {
      updatesRequired = true;
      newLast100ptDate = logicalToday;

      if (!user.last_100pt_date) {
        newCurrent100ptStreak = 1;
      } else {
        const diff = getDaysDifference(user.last_100pt_date, logicalToday);
        newCurrent100ptStreak = diff === 1 ? newCurrent100ptStreak + 1 : 1;
      }
    }

    // --- 1か月チャレンジ：翌日の取り返しで、きのう途切れた連続をつなぐ ---
    // きのうに回した分を除くと今日が基準に届かないなら、きのうまでの連続に戻し、届いた時点で+1する
    const yesterday = shiftDate(logicalToday, -1);
    if (rescue.daily.run > 0) newCurrentStreak = rescue.daily.run + 1;
    if (rescue.mid.run > 0) {
      newLast50ptDate = rescue.mid.todayReached ? logicalToday : yesterday;
      newCurrent50ptStreak = rescue.mid.run + (rescue.mid.todayReached ? 1 : 0);
    }
    if (rescue.god.run > 0) {
      newLast100ptDate = rescue.god.todayReached ? logicalToday : yesterday;
      newCurrent100ptStreak = rescue.god.run + (rescue.god.todayReached ? 1 : 0);
    }
    if (rescue.lentPoints > 0) {
      updatesRequired = true;
      const bonusFor = (run: number, multiplier: number) => (STREAK_MILESTONES.includes(run) ? run * multiplier : 0);
      const target = Math.max(bonusFor(rescue.daily.run, dailyMultiplier), bonusFor(rescue.mid.run, midMultiplier), bonusFor(rescue.god.run, godMultiplier));
      if (target > 0) await payRescuedBonus(db, userId, yesterday, target);
    }

    // --- ストリークボーナス目標額の算出（動的倍率適用）---
    let targetMaxStreakBonus = 0;
    let streakMessages: string[] = [];

    // 通常ストリーク満額（本日ログイン・アクション実行済みの場合のみ）
    if (newLastActionDate === logicalToday && STREAK_MILESTONES.includes(newCurrentStreak) && dailyMultiplier > 0) {
      const b = newCurrentStreak * dailyMultiplier;
      if (b > targetMaxStreakBonus) targetMaxStreakBonus = b;
      streakMessages.push(`🔥${newCurrentStreak}日連続`);
    }
    // 中級ストリーク満額（本日素点が midThreshold 以上達成済みの場合のみ）
    if (newLast50ptDate === logicalToday && STREAK_MILESTONES.includes(newCurrent50ptStreak) && midMultiplier > 0) {
      const b = newCurrent50ptStreak * midMultiplier;
      if (b > targetMaxStreakBonus) targetMaxStreakBonus = b;
      streakMessages.push(`💥${midThreshold}pt以上${newCurrent50ptStreak}日連続`);
    }
    // 神ストリーク満額（本日素点が godThreshold 以上達成済みの場合のみ）
    if (newLast100ptDate === logicalToday && STREAK_MILESTONES.includes(newCurrent100ptStreak) && godMultiplier > 0) {
      const b = newCurrent100ptStreak * godMultiplier;
      if (b > targetMaxStreakBonus) targetMaxStreakBonus = b;
      streakMessages.push(`👑${godThreshold}pt以上${newCurrent100ptStreak}日連続`);
    }

    // --- 差額給付（ステップアップ）計算 ---
    if (targetMaxStreakBonus > 0) {
      const paidResult = await db.prepare(`
        SELECT SUM(earned_points) as total_paid
        FROM action_logs
        WHERE user_id = ?
        AND category = 'bonus'
        AND created_at >= datetime(?, '-1 day')
        AND created_at < datetime(?, '+2 days')
        AND title_or_menu LIKE '%【ストリークボーナス】%'
        AND date(datetime(created_at, '+5 hours')) = ?
      `).bind(userId, logicalToday, logicalToday, logicalToday).first();

      const paidToday = paidResult?.total_paid || 0;
      const stepUpBonus = Math.max(0, targetMaxStreakBonus - paidToday);

      if (stepUpBonus > 0) {
        bonusPointsTotal += stepUpBonus;
        bonusMessages.push(`【ストリークボーナス】${streakMessages.join('・')} 達成！ステップアップ＋${stepUpBonus}pt`);
      }
    }

    // --- 1日ボリュームボーナス（各段1日1回、保護者ポータルで増減可）---
    const tierState: { [column: string]: string | null } = {
      last_300pt_bonus_date: newLast300ptBonusDate,
      last_500pt_bonus_date: newLast500ptBonusDate,
      last_1000pt_bonus_date: newLast1000ptBonusDate,
    };

    let rulePoints: { [category: string]: number } = {};
    try {
      const ruleRows = await db.prepare(
        "SELECT category, points FROM point_rules WHERE category IN ('bonus_300pt','bonus_500pt','bonus_1000pt','bonus_all_category')"
      ).all();
      (ruleRows.results || []).forEach((r: any) => { rulePoints[r.category] = Number(r.points); });
    } catch (_) {}

    for (const tier of VOLUME_BONUS_TIERS) {
      // 取り返し分はきのうの点なので、500pt以上の段には数えない（休んで翌日まとめるほうが得になるのを防ぐ）
      const tierPoints = tier.ruleKey === 'bonus_300pt' ? todayPoints : todayPoints - rescue.lentPoints;
      if (tierPoints < tier.threshold) continue;
      if (tierState[tier.column] === logicalToday) continue;

      const pts = Number.isFinite(rulePoints[tier.ruleKey]) ? rulePoints[tier.ruleKey] : tier.defaultPoints;
      tierState[tier.column] = logicalToday;
      updatesRequired = true;

      // 0pt に設定して段を無効化できるようにする
      if (pts > 0) {
        bonusPointsTotal += pts;
        bonusMessages.push(`【${tier.label}＋${pts}pt！】`);
      }
    }

    newLast300ptBonusDate = tierState.last_300pt_bonus_date;
    newLast500ptBonusDate = tierState.last_500pt_bonus_date;
    newLast1000ptBonusDate = tierState.last_1000pt_bonus_date;

    // --- 全カテゴリ制覇ボーナス（1日1回）---
    // 素点の多寡は問わない。ALL_CATEGORY_GROUPS の全カテゴリ（現在6種）に手を出したこと自体を評価する。
    const coveredAll = ALL_CATEGORY_GROUPS.every(
      (g) => Number((todayPointsResult as any)?.[`has_${g.key}`]) === 1
    );

    if (coveredAll && newLastAllCategoryDate !== logicalToday) {
      const pts = Number.isFinite(rulePoints.bonus_all_category) ? rulePoints.bonus_all_category : 100;
      newLastAllCategoryDate = logicalToday;
      updatesRequired = true;

      if (pts > 0) {
        const groupNames = ALL_CATEGORY_GROUPS.map((g) => g.label).join('・');
        bonusPointsTotal += pts;
        bonusMessages.push(`【🎯全カテゴリ制覇！${groupNames}コンプリート＋${pts}pt！】`);
      }
    }
  }

  if (updatesRequired) {
    await db.prepare(`
      UPDATE users 
      SET last_action_date = ?, current_streak_days = ?, last_50pt_date = ?, current_50pt_streak_days = ?, last_100pt_date = ?, current_100pt_streak_days = ?, last_300pt_bonus_date = ?, last_500pt_bonus_date = ?, last_1000pt_bonus_date = ?, last_all_category_date = ?, comeback_started_date = ?, comeback_last_date = ?, comeback_days = ?
      WHERE id = ?
    `).bind(newLastActionDate, newCurrentStreak, newLast50ptDate, newCurrent50ptStreak, newLast100ptDate, newCurrent100ptStreak, newLast300ptBonusDate, newLast500ptBonusDate, newLast1000ptBonusDate, newLastAllCategoryDate, newComebackStartedDate, newComebackLastDate, newComebackDays, userId).run();

    if (bonusPointsTotal > 0) {
      // ポイント付与
      await db.prepare('UPDATE users SET current_points = current_points + ? WHERE id = ?')
        .bind(bonusPointsTotal, userId).run();

      // ボーナスログ記録
      const logId = 'log_bonus_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);
      const title = bonusMessages.join(' ');
      await db.prepare(
        'INSERT INTO action_logs (id, user_id, category, title_or_menu, review_text, earned_points, base_points, status, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?, datetime(\'now\'))'
      ).bind(logId, userId, 'bonus', title, '連続記録によるボーナスポイントが付与されました！', bonusPointsTotal, 'approved').run();
    }
  }

  // アクションが記録されたので失効ステージと基準日をリセット
  await db.prepare('UPDATE users SET inactivity_penalty_stage = 0, penalty_base_date = ? WHERE id = ?')
    .bind(logicalToday, userId).run();
}

app.use('*', cors());

// ==========================================
// 1. Users & Authentication
// ==========================================
app.get('/api/users', async (c) => {
  try {
    const logicalToday = getLogicalDate();
    // Never select pin_code — the login screen is public and 1-click, so no
    // client needs it. (Per-child PIN login was removed; only the parent PIN
    // in app_settings is still used, via /api/parent/verify-pin.)
    const { results } = await c.env.DB.prepare(
      'SELECT id, name, grade_level, avatar, current_points, created_at, last_action_date, current_streak_days, last_50pt_date, current_50pt_streak_days, last_100pt_date, current_100pt_streak_days, last_300pt_bonus_date, last_500pt_bonus_date, last_1000pt_bonus_date, last_all_category_date, inactivity_penalty_stage, last_penalty_date, penalty_base_date, comeback_started_date, comeback_last_date, comeback_days FROM users ORDER BY created_at ASC'
    ).all<UserPenaltyRecord>();

    const users = [];
    for (const u of (results || [])) {
      const { updatedPoints } = await checkAndApplyInactivityPenalty(c.env.DB, u, logicalToday);
      const cb = computeComebackStatus(u, logicalToday);
      users.push({
        ...u,
        current_points: updatedPoints,
        comebackEligible: cb.status === 'eligible' || cb.status === 'active',
      });
    }

    return c.json({ success: true, users });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return c.json({ success: false, error: message }, 500);
  }
});

app.get('/api/users/:id/summary', async (c) => {
  try {
    const userId = c.req.param('id');
    const logicalToday = getLogicalDate();

    const user = await c.env.DB.prepare(
      'SELECT id, current_points, last_action_date, inactivity_penalty_stage, last_penalty_date, penalty_base_date, comeback_started_date, comeback_last_date, comeback_days FROM users WHERE id = ?'
    )
      .bind(userId)
      .first<UserPenaltyRecord>();

    if (!user) {
      return c.json({ success: false, error: 'User not found' }, 404);
    }

    // 未活動ポイント失効チェックと最新所持ポイントの反映
    const { updatedPoints } = await checkAndApplyInactivityPenalty(c.env.DB, user, logicalToday);
    const currentPoints = updatedPoints;

    // 未活動日数の算出
    let baseDate = user.penalty_base_date || '2026-09-18';
    if (user.last_action_date && user.last_action_date > baseDate) {
      baseDate = user.last_action_date;
    }
    const daysDiff = baseDate >= logicalToday ? 0 : getDaysDifference(baseDate, logicalToday);
    const inactiveDays = Math.max(0, daysDiff - 1);

    // 次回失効までの日数と警告情報
    let nextPenaltyDays = null;
    let nextPenaltyLabel = null;
    if (currentPoints > 0) {
      if (inactiveDays < 3) {
        nextPenaltyDays = 3 - inactiveDays;
        nextPenaltyLabel = '3分の1失効';
      } else if (inactiveDays < 5) {
        nextPenaltyDays = 5 - inactiveDays;
        nextPenaltyLabel = 'さらに50%失効';
      } else if (inactiveDays < 10) {
        nextPenaltyDays = 10 - inactiveDays;
        nextPenaltyLabel = '全額0pt失効';
      }
    }

    // 本日の獲得ポイント・完了カテゴリ＋直近ログID＋交換済みご褒美＋全期間集計キャッシュを並列取得
    const aggCacheKey = `user_summary_agg_${userId}`;
    const [todayRowsRes, claimedWishRes, latestLogRow, aggCacheRow] = await Promise.all([
      c.env.DB.prepare(
        "SELECT category, COALESCE(SUM(earned_points), 0) as pts FROM action_logs WHERE user_id = ? AND created_at >= datetime(?, '-1 day') AND created_at < datetime(?, '+2 days') AND date(datetime(created_at, '+5 hours')) = ? GROUP BY category"
      ).bind(userId, logicalToday, logicalToday, logicalToday).all<{ category: string; pts: number }>(),
      c.env.DB.prepare(
        'SELECT id, title, required_points, approved_points, item_type, COALESCE(approved_at, created_at) as approved_at FROM wish_items WHERE user_id = ? AND is_approved = 1 ORDER BY COALESCE(approved_at, created_at) DESC LIMIT 20'
      ).bind(userId).all<{ id: string; title: string; required_points: number; approved_points: number | null; item_type: string | null; approved_at: string }>(),
      c.env.DB.prepare(
        'SELECT id, created_at FROM action_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT 1'
      ).bind(userId).first<{ id: string; created_at: string }>(),
      c.env.DB.prepare(
        'SELECT value FROM app_settings WHERE key = ?'
      ).bind(aggCacheKey).first<{ value: string }>(),
    ]);

    const todayRows = todayRowsRes.results || [];
    const todayEarnedPoints = todayRows.reduce((sum, r) => sum + (Number(r.pts) || 0), 0);
    const categoryList = todayRows.map((r) => r.category);
    const todayCategories: { [key: string]: boolean } = {
      quiz: categoryList.includes('quiz') || categoryList.includes('study'),
      study: categoryList.includes('quiz') || categoryList.includes('study'),
      ogiri: categoryList.includes('ogiri'),
      input_book: categoryList.includes('input_book') || categoryList.includes('input_manga') || categoryList.includes('input_movie') || categoryList.includes('input_drama'),
      training: categoryList.includes('training'),
      housework: categoryList.includes('housework'),
      eat_rice: categoryList.includes('eat_rice') || categoryList.includes('eat_meat'),
    };

    const latestLogKey = latestLogRow ? `${latestLogRow.id}:${latestLogRow.created_at}` : 'empty';
    type SummaryAggCache = {
      v: number;
      latestLogKey: string;
      lifetimeEarnedPoints: number;
      quizTotalCount: number;
      categoryBreakdown: { group: string; label: string; points: number; count: number }[];
      topActivities: { category: string; title: string; count: number; points: number }[];
      penaltyHistory: { id: string; title: string; reason: string; points: number; createdAt: string }[];
    };

    let cachedAgg: SummaryAggCache | null = null;
    if (aggCacheRow?.value) {
      try {
        const parsed = JSON.parse(aggCacheRow.value) as SummaryAggCache;
        if (parsed && parsed.v === 4 && parsed.latestLogKey === latestLogKey) {
          cachedAgg = parsed;
        }
      } catch (err) {
        console.error('[USER_SUMMARY] failed to parse agg cache', err);
      }
    }

    let lifetimeEarnedPoints: number;
    let quizTotalCount: number;
    let categoryBreakdown: { group: string; label: string; points: number; count: number }[];
    let topActivities: { category: string; title: string; count: number; points: number }[];
    let penaltyHistory: { id: string; title: string; reason: string; points: number; createdAt: string }[];

    if (cachedAgg) {
      lifetimeEarnedPoints = cachedAgg.lifetimeEarnedPoints;
      quizTotalCount = cachedAgg.quizTotalCount;
      categoryBreakdown = cachedAgg.categoryBreakdown;
      topActivities = cachedAgg.topActivities;
      penaltyHistory = cachedAgg.penaltyHistory;
    } else {
      // 全期間集計（累計獲得pt・クイズ累計・カテゴリ内訳を1クエリに統合 + 種目別上位 + 大喜利上位 + 失効履歴）
      const [allCatRes, topActRes, topOgiriRes, penaltyRes] = await Promise.all([
        c.env.DB.prepare(
          "SELECT category, COUNT(*) as total_cnt, COALESCE(SUM(earned_points), 0) as net_pts, SUM(CASE WHEN earned_points > 0 THEN 1 ELSE 0 END) as pos_cnt, COALESCE(SUM(CASE WHEN earned_points > 0 THEN earned_points ELSE 0 END), 0) as pos_pts FROM action_logs WHERE user_id = ? AND status = 'approved' GROUP BY category"
        ).bind(userId).all<{ category: string; total_cnt: number; net_pts: number; pos_cnt: number; pos_pts: number }>(),
        c.env.DB.prepare(
          "SELECT category, title_or_menu, COUNT(*) as cnt, COALESCE(SUM(earned_points), 0) as pts FROM action_logs WHERE user_id = ? AND status = 'approved' AND earned_points > 0 AND category IN ('training', 'housework', 'input_book', 'input_manga', 'input_movie', 'input_drama', 'eat_rice', 'eat_meat') GROUP BY category, title_or_menu ORDER BY cnt DESC LIMIT 30"
        ).bind(userId).all<{ category: string; title_or_menu: string; cnt: number; pts: number }>(),
        c.env.DB.prepare(
          "SELECT category, title_or_menu, COUNT(*) as cnt, COALESCE(SUM(earned_points), 0) as pts FROM action_logs WHERE user_id = ? AND status = 'approved' AND earned_points > 0 AND category = 'ogiri' GROUP BY category, title_or_menu ORDER BY pts DESC, MAX(created_at) DESC LIMIT 10"
        ).bind(userId).all<{ category: string; title_or_menu: string; cnt: number; pts: number }>(),
        c.env.DB.prepare(
          "SELECT id, title_or_menu, review_text, earned_points, created_at FROM action_logs WHERE user_id = ? AND category = 'parent_adjustment' AND earned_points < 0 AND (title_or_menu LIKE '%失効%' OR review_text LIKE '%失効%') ORDER BY created_at DESC LIMIT 20"
        ).bind(userId).all<{ id: string; title_or_menu: string; review_text: string | null; earned_points: number; created_at: string }>(),
      ]);

      const catRows = allCatRes.results || [];
      lifetimeEarnedPoints = catRows.reduce((sum, r) => sum + (Number(r.net_pts) || 0), 0);
      quizTotalCount = Number(catRows.find((r) => r.category === 'quiz')?.total_cnt) || 0;

      type GroupKey = 'quiz' | 'training' | 'housework' | 'input' | 'meal' | 'ogiri' | 'bonus';
      const GROUP_META: Record<GroupKey, string> = {
        quiz: 'クイズ・勉強',
        training: '運動',
        housework: '家事',
        input: 'インプット',
        meal: '食事',
        ogiri: '大喜利',
        bonus: 'ボーナス等',
      };
      const toGroup = (cat: string): GroupKey => {
        if (cat === 'quiz' || cat === 'study') return 'quiz';
        if (cat === 'training') return 'training';
        if (cat === 'housework') return 'housework';
        if (cat.startsWith('input_')) return 'input';
        if (cat.startsWith('eat_')) return 'meal';
        if (cat === 'ogiri') return 'ogiri';
        return 'bonus';
      };
      const groupAcc = new Map<GroupKey, { points: number; count: number }>();
      for (const row of catRows) {
        if ((Number(row.pos_cnt) || 0) <= 0) continue;
        const g = toGroup(row.category);
        const cur = groupAcc.get(g) || { points: 0, count: 0 };
        cur.points += Number(row.pos_pts) || 0;
        cur.count += Number(row.pos_cnt) || 0;
        groupAcc.set(g, cur);
      }
      categoryBreakdown = Array.from(groupAcc.entries())
        .map(([group, val]) => ({ group, label: GROUP_META[group], points: val.points, count: val.count }))
        .filter((item) => item.points > 0)
        .sort((a, b) => b.points - a.points);

      topActivities = [...(topActRes.results || []), ...(topOgiriRes.results || [])].map((r) => ({
        category: r.category,
        title: r.title_or_menu,
        count: Number(r.cnt) || 0,
        points: Number(r.pts) || 0,
      }));

      penaltyHistory = (penaltyRes.results || []).map((r) => ({
        id: r.id,
        title: r.title_or_menu,
        reason: r.review_text || '',
        points: Number(r.earned_points) || 0,
        createdAt: r.created_at,
      }));

      try {
        const cachePayload: SummaryAggCache = {
          v: 4,
          latestLogKey,
          lifetimeEarnedPoints,
          quizTotalCount,
          categoryBreakdown,
          topActivities,
          penaltyHistory,
        };
        await c.env.DB.prepare(
          'INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
        ).bind(aggCacheKey, JSON.stringify(cachePayload)).run();
      } catch (err) {
        console.error('[USER_SUMMARY] failed to write agg cache', err);
      }
    }

    // 交換に使った分は wish_items から別集計せず差分で出す。そうすれば
    // 「累計 - 使用 = 所持」が画面上で必ず成立し、2 系統の集計がズレる余地がない。
    const spentPoints = Math.max(0, lifetimeEarnedPoints - currentPoints);

    const claimedWishes = (claimedWishRes.results || []).map((r) => ({
      id: r.id,
      title: r.title,
      points: Number(r.approved_points ?? r.required_points) || 0,
      itemType: r.item_type || 'goods',
      approvedAt: r.approved_at,
    }));

    return c.json({
      success: true,
      summary: {
        totalPoints: currentPoints,
        lifetimeEarnedPoints,
        spentPoints,
        todayEarnedPoints,
        quizTotalCount,
        todayCategories,
        inactiveDays,
        penaltyWarning: nextPenaltyDays !== null ? {
          inactiveDays,
          daysUntilPenalty: nextPenaltyDays,
          penaltyLabel: nextPenaltyLabel,
        } : null,
        insights: {
          categoryBreakdown,
          topActivities,
          claimedWishes,
          penaltyHistory,
        },
        winterCampaign: {
          active: isWinterCampaignPeriod(),
          endDate: WINTER_SLOT.end,
        },
        comeback: computeComebackStatus(user, logicalToday),
      }
    });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

app.get('/api/users/:id/daily-stats', async (c) => {
  try {
    const userId = c.req.param('id');
    const days = parseInt(c.req.query('days') || '30', 10);

    const { results } = await c.env.DB.prepare(`
      SELECT 
        date(datetime(created_at, '+5 hours')) as dateStr,
        category,
        SUM(earned_points) as points
      FROM action_logs
      WHERE user_id = ?
        AND created_at >= datetime('now', '-' || (? + 5) || ' days')
        AND date(datetime(created_at, '+5 hours')) >= date('now', '-' || ? || ' days')
      GROUP BY dateStr, category
      ORDER BY dateStr ASC
    `).bind(userId, days, days).all();

    // 日別に集計して整形
    const dateMap: { [dateStr: string]: any } = {};

    (results || []).forEach((row: any) => {
      const d = row.dateStr;
      if (!dateMap[d]) {
        dateMap[d] = { dateStr: d, quiz: 0, input: 0, training: 0, housework: 0, meal: 0, ogiri: 0, bonus: 0, total: 0 };
      }
      const cat = row.category;
      const pts = Number(row.points) || 0;
      if (cat === 'quiz' || cat === 'study') {
        dateMap[d].quiz += pts;
      } else if (cat === 'input_book' || cat === 'input_manga' || cat === 'input_movie' || cat === 'input_drama') {
        dateMap[d].input += pts;
      } else if (cat === 'training') {
        dateMap[d].training += pts;
      } else if (cat === 'housework') {
        dateMap[d].housework += pts;
      } else if (cat === 'eat_rice' || cat === 'eat_meat') {
        dateMap[d].meal += pts;
      } else if (cat === 'ogiri') {
        dateMap[d].ogiri += pts;
      } else if (cat === 'bonus') {
        dateMap[d].bonus += pts;
      }
      dateMap[d].total += pts;
    });

    const dailyStats = Object.values(dateMap);

    return c.json({
      success: true,
      dailyStats
    });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

app.post('/api/users', async (c) => {
  try {
    const body = await c.req.json<{
      name: string;
      gradeLevel: string;
      avatar?: string;
    }>();

    if (!body.name || !body.name.trim()) {
      return c.json({ success: false, error: 'Name is required' }, 400);
    }

    const id = 'user_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);
    const avatar = body.avatar || '⚡';

    await c.env.DB.prepare(
      'INSERT INTO users (id, name, grade_level, avatar, current_points) VALUES (?, ?, ?, ?, 0)'
    )
      .bind(id, body.name.trim(), body.gradeLevel || 'high_3', avatar)
      .run();

    const newUser: any = await c.env.DB.prepare(
      'SELECT id, name, grade_level, avatar, current_points, last_action_date, current_streak_days, last_50pt_date, current_50pt_streak_days, last_100pt_date, current_100pt_streak_days FROM users WHERE id = ?'
    ).bind(id).first();

    return c.json({ success: true, user: newUser });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

app.delete('/api/users/:id', async (c) => {
  try {
    const id = c.req.param('id');
    await c.env.DB.prepare('DELETE FROM users WHERE id = ?').bind(id).run();
    await c.env.DB.prepare('DELETE FROM action_logs WHERE user_id = ?').bind(id).run();
    await c.env.DB.prepare('DELETE FROM wish_items WHERE user_id = ?').bind(id).run();
    await c.env.DB.prepare('DELETE FROM user_goals WHERE user_id = ?').bind(id).run();
    await c.env.DB.prepare('DELETE FROM ogiri_battle_participants WHERE user_id = ?').bind(id).run();
    await c.env.DB.prepare('DELETE FROM ogiri_battle_participants WHERE battle_id IN (SELECT id FROM ogiri_battles WHERE created_by = ?)').bind(id).run();
    await c.env.DB.prepare('DELETE FROM ogiri_battles WHERE created_by = ?').bind(id).run();
    invalidateBattleListCache();
    await c.env.DB.prepare('DELETE FROM ogiri_reactions WHERE user_id = ?').bind(id).run();
    await c.env.DB.prepare('DELETE FROM ogiri_answers WHERE user_id = ?').bind(id).run();
    await c.env.DB.prepare('DELETE FROM ogiri_prompts WHERE user_id = ?').bind(id).run();
    await c.env.DB.prepare('DELETE FROM push_subscriptions WHERE user_id = ?').bind(id).run();
    await c.env.DB.prepare('DELETE FROM app_settings WHERE key = ?').bind(`user_summary_agg_${id}`).run();

    return c.json({ success: true, id });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

app.patch('/api/users/:id/grade', async (c) => {
  try {
    const id = c.req.param('id');
    const body = await c.req.json<{ gradeLevel: string }>();
    const validGrades = ['high_3', 'junior_1', 'other'];

    if (!body || !validGrades.includes(body.gradeLevel)) {
      return c.json({ success: false, error: 'Invalid grade_level. Must be high_3, junior_1, or other.' }, 400);
    }

    const existing = await c.env.DB.prepare('SELECT id FROM users WHERE id = ?').bind(id).first<{ id: string }>();
    if (!existing) {
      return c.json({ success: false, error: 'User not found' }, 404);
    }

    await c.env.DB.prepare('UPDATE users SET grade_level = ? WHERE id = ?')
      .bind(body.gradeLevel, id)
      .run();

    return c.json({ success: true, id, gradeLevel: body.gradeLevel });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    return c.json({ success: false, error: message }, 500);
  }
});

app.get('/api/rivals', async (c) => {
  try {
    const { results } = await c.env.DB.prepare(
      'SELECT id, name, grade_level, avatar, current_points, last_action_date, current_streak_days, last_50pt_date, current_50pt_streak_days, last_100pt_date, current_100pt_streak_days FROM users ORDER BY current_points DESC'
    ).all();

    return c.json({ success: true, rivals: results });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

// ==========================================
// Point Rules Master Endpoints
// ==========================================
app.get('/api/point-rules', async (c) => {
  try {
    const { results } = await c.env.DB.prepare('SELECT * FROM point_rules').all();
    return c.json({ success: true, rules: results });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

app.put('/api/point-rules', async (c) => {
  try {
    const body = await c.req.json<{
      category: string;
      points?: number;
      description?: string;
    }>();

    if (body.description !== undefined) {
      await c.env.DB.prepare(
        'UPDATE point_rules SET points = ?, description = ?, updated_at = CURRENT_TIMESTAMP WHERE category = ?'
      )
        .bind(body.points ?? 0, body.description, body.category)
        .run();
    } else {
      await c.env.DB.prepare(
        'UPDATE point_rules SET points = ?, updated_at = CURRENT_TIMESTAMP WHERE category = ?'
      )
        .bind(body.points ?? 0, body.category)
        .run();
    }

    const { results } = await c.env.DB.prepare('SELECT * FROM point_rules').all();
    return c.json({ success: true, rules: results });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

// ==========================================
// 2. Target & Deadline Goals
// ==========================================
app.get('/api/goals/:userId', async (c) => {
  try {
    const userId = c.req.param('userId');
    const goal = await c.env.DB.prepare('SELECT * FROM user_goals WHERE user_id = ? ORDER BY created_at DESC LIMIT 1')
      .bind(userId)
      .first();

    return c.json({ success: true, goal: goal || null });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

app.post('/api/goals', async (c) => {
  try {
    const body = await c.req.json<{
      userId: string;
      targetTitle: string;
      targetPoints: number;
      targetDate: string;
    }>();

    const existing: any = await c.env.DB.prepare('SELECT id FROM user_goals WHERE user_id = ?').bind(body.userId).first();

    if (existing) {
      await c.env.DB.prepare(
        'UPDATE user_goals SET target_title = ?, target_points = ?, target_date = ? WHERE user_id = ?'
      )
        .bind(body.targetTitle, body.targetPoints, body.targetDate, body.userId)
        .run();
    } else {
      const id = 'goal_' + Date.now();
      await c.env.DB.prepare(
        'INSERT INTO user_goals (id, user_id, target_title, target_points, target_date) VALUES (?, ?, ?, ?, ?)'
      )
        .bind(id, body.userId, body.targetTitle, body.targetPoints, body.targetDate)
        .run();
    }

    const updated = await c.env.DB.prepare('SELECT * FROM user_goals WHERE user_id = ?').bind(body.userId).first();

    return c.json({ success: true, goal: updated });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

// ==========================================
// 3. Quizzes & Gemini API
// ==========================================
const QUIZ_SELECT_COLUMNS =
  'id, grade_level, category, question_text, options_json, correct_index, difficulty, explanation, image_key, created_at';

/** 配列から重複なしで最大 k 件を Fisher-Yates で抽出する */
function sampleRandom<T>(arr: T[], k: number): T[] {
  if (arr.length <= k) return [...arr];
  const copy = [...arr];
  for (let i = 0; i < k; i++) {
    const j = i + Math.floor(Math.random() * (copy.length - i));
    const temp = copy[i];
    copy[i] = copy[j];
    copy[j] = temp;
  }
  return copy.slice(0, k);
}

/** quiz_questions 行を API 返却形式へ整形する */
function formatQuizRow(q: Record<string, unknown>) {
  return {
    ...q,
    options: JSON.parse(typeof q.options_json === 'string' ? q.options_json : '[]') as string[],
  };
}

/** カテゴリコードを表示ラベルに変換する */
function getQuizCategoryLabel(cat: string): string {
  const labels: Record<string, string> = {
    english: '英語',
    math: '数学',
    science: '理科',
    social_studies: '社会',
    japanese: '国語',
    music: '音楽',
    art: '美術',
    pe: '保健体育',
    tech_home: '技術・家庭',
    anime_manga: '🍿箸休めアニメ',
    driving_karimen: '仮免学科',
    driving_honmen: '本免学科',
    driving_hazard: '危険予測',
    driving_aptitude: '適性検査',
  };
  return labels[cat] || 'クイズ';
}

/** quiz_questions のフィルタ別 ID リストを app_settings でキャッシュし、maxId 変化時のみ再取得する */
async function getCachedQuizIds(
  db: D1Database,
  cacheKey: string,
  maxId: number,
  query: string,
  params: (string | number)[] = []
): Promise<number[]> {
  try {
    const cacheRow = await db.prepare('SELECT value FROM app_settings WHERE key = ?')
      .bind(cacheKey)
      .first<{ value: string }>();

    if (cacheRow?.value) {
      const parsed = JSON.parse(cacheRow.value);
      if (Array.isArray(parsed.ids) && parsed.maxId === maxId) {
        return parsed.ids;
      }
    }
  } catch (err) {
    console.error(`[QUIZ_CACHE] read failed (${cacheKey})`, err);
  }

  const idsRes = await db.prepare(query).bind(...params).all<{ id: number }>();
  const ids = (idsRes.results || [])
    .map((r) => Number(r.id))
    .filter((n) => Number.isInteger(n) && n > 0);

  try {
    await db.prepare(
      'INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
    )
      .bind(cacheKey, JSON.stringify({ ids, timestamp: Date.now(), maxId }))
      .run();
  } catch (err) {
    console.error(`[QUIZ_CACHE] write failed (${cacheKey})`, err);
  }

  return ids;
}

app.get(API_ROUTES.QUIZZES, async (c) => {
  try {
    const gradeLevel = c.req.query('grade_level');
    const category = c.req.query('category');
    const isDriving = Boolean(category && category.startsWith('driving_'));

    let studyWhere = " WHERE category != 'anime_manga'";
    const studyParams: (string | number)[] = [];

    if (category === 'driving_all') {
      studyWhere += " AND category LIKE 'driving_%'";
    } else if (category && category !== 'all') {
      studyWhere += ' AND category = ?';
      studyParams.push(category);
    } else {
      // 通常の「全教科」には自動車学校問題を混入させない
      studyWhere += " AND category NOT LIKE 'driving_%'";
    }

    if (!isDriving && gradeLevel && gradeLevel !== 'all' && gradeLevel !== 'other') {
      if (gradeLevel === 'junior_1') {
        studyWhere += " AND (grade_level LIKE 'junior_1%' OR grade_level = 'all')";
      } else {
        studyWhere += " AND (grade_level = ? OR grade_level = 'all')";
        studyParams.push(gradeLevel);
      }
    }

    // id is an INTEGER PRIMARY KEY, so MAX(id) is a single b-tree lookup (1 row
    // read). It drives the cache invalidation signal when questions are added.
    const maxRow = await c.env.DB.prepare('SELECT MAX(id) as maxId FROM quiz_questions').first<{ maxId: number }>();
    const maxId = Number(maxRow?.maxId) || 0;

    // 1. Get filtered study quiz IDs (cached in app_settings, invalidated on maxId bump)
    const cacheKey = `quiz_ids_${category || 'all'}_${gradeLevel || 'all'}`;
    const studyIds = await getCachedQuizIds(
      c.env.DB,
      cacheKey,
      maxId,
      `SELECT id FROM quiz_questions${studyWhere}`,
      studyParams
    );

    const totalCount = studyIds.length;
    const NEEDED = 45;

    // 2. Sample 45 study quiz IDs and fetch ONLY those rows (Row Read: at most 45 rows)
    let studyQuizzes: Record<string, unknown>[] = [];
    if (studyIds.length > 0) {
      const sampledStudyIds = sampleRandom(studyIds, NEEDED);
      const inClause = sampledStudyIds.join(',');
      const rowsRes = await c.env.DB.prepare(
        `SELECT ${QUIZ_SELECT_COLUMNS} FROM quiz_questions WHERE id IN (${inClause})`
      ).all();
      studyQuizzes = (rowsRes.results || []) as Record<string, unknown>[];
    }

    // 3. Fetch Anime Break-time Quizzes (3 items) - skip during driving school mode
    let animeQuizzes: Record<string, unknown>[] = [];
    if (studyQuizzes.length > 0 && !isDriving) {
      const animeIds = await getCachedQuizIds(
        c.env.DB,
        'quiz_ids_anime_manga',
        maxId,
        "SELECT id FROM quiz_questions WHERE category = 'anime_manga'"
      );

      if (animeIds.length > 0) {
        const sampledAnimeIds = sampleRandom(animeIds, 3);
        const inClause = sampledAnimeIds.join(',');
        const animeRowsRes = await c.env.DB.prepare(
          `SELECT ${QUIZ_SELECT_COLUMNS} FROM quiz_questions WHERE id IN (${inClause})`
        ).all();
        animeQuizzes = (animeRowsRes.results || []) as Record<string, unknown>[];
      }
    }

    // 4. Combine & Fisher-Yates Shuffle
    const combined = [...studyQuizzes, ...animeQuizzes];
    for (let i = combined.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [combined[i], combined[j]] = [combined[j], combined[i]];
    }

    const formatted = combined.map(formatQuizRow);

    return c.json({
      success: true,
      quizzes: formatted,
      totalCount: totalCount
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return c.json({ success: false, error: message }, 500);
  }
});

const SCHOOL_VALID_GRADES = new Set([
  'junior_1_early_mid',
  'junior_1_early_final',
  'junior_1_late_mid',
  'junior_1_late_final',
  'junior_1_all',
]);
const SCHOOL_MAJOR_SUBJECTS = ['english', 'math', 'science', 'social_studies', 'japanese'];
const SCHOOL_MINOR_SUBJECTS = ['music', 'art', 'pe', 'tech_home'];
const SCHOOL_ALL_SUBJECTS = [...SCHOOL_MAJOR_SUBJECTS, ...SCHOOL_MINOR_SUBJECTS];
const SCHOOL_VALID_SUBJECTS = new Set([...SCHOOL_ALL_SUBJECTS, 'major_5', 'minor_4', 'all_9']);

app.get(API_ROUTES.QUIZZES_MOCK, async (c) => {
  try {
    const examType = c.req.query('examType');
    if (examType !== 'karimen' && examType !== 'honmen' && examType !== 'school') {
      return c.json({ success: false, error: 'Invalid examType' }, 400);
    }

    const maxRow = await c.env.DB.prepare('SELECT MAX(id) as maxId FROM quiz_questions').first<{ maxId: number }>();
    const maxId = Number(maxRow?.maxId) || 0;

    if (examType === 'school') {
      const gradeLevel = c.req.query('gradeLevel') || '';
      const subject = c.req.query('subject') || '';
      if (!SCHOOL_VALID_GRADES.has(gradeLevel) || !SCHOOL_VALID_SUBJECTS.has(subject)) {
        return c.json({ success: false, error: 'Invalid gradeLevel or subject' }, 400);
      }
      const gradeWhere = gradeLevel === 'junior_1_all' ? "grade_level LIKE 'junior_1%'" : 'grade_level = ?';
      const params: string[] = gradeLevel === 'junior_1_all' ? [] : [gradeLevel];
      let subjectWhere = '';
      if (subject === 'major_5') {
        subjectWhere = `category IN (${SCHOOL_MAJOR_SUBJECTS.map((s) => `'${s}'`).join(',')})`;
      } else if (subject === 'minor_4') {
        subjectWhere = `category IN (${SCHOOL_MINOR_SUBJECTS.map((s) => `'${s}'`).join(',')})`;
      } else if (subject === 'all_9') {
        subjectWhere = `category IN (${SCHOOL_ALL_SUBJECTS.map((s) => `'${s}'`).join(',')})`;
      } else {
        subjectWhere = 'category = ?';
        params.push(subject);
      }
      const ids = await getCachedQuizIds(
        c.env.DB,
        `quiz_mock_ids_school_${gradeLevel}_${subject}`,
        maxId,
        `SELECT id FROM quiz_questions WHERE ${gradeWhere} AND ${subjectWhere}`,
        params
      );
      const sampledIds = sampleRandom(ids, 25);
      if (sampledIds.length === 0) {
        return c.json({ success: false, error: '該当問題がありません' }, 404);
      }
      const rowsRes = await c.env.DB.prepare(
        `SELECT ${QUIZ_SELECT_COLUMNS} FROM quiz_questions WHERE id IN (${sampledIds.join(',')})`
      ).all();
      const shuffled = sampleRandom((rowsRes.results || []) as Record<string, unknown>[], 25).map((q) => ({
        ...formatQuizRow(q),
        points: 4,
      }));
      return c.json({
        success: true,
        examType,
        timeLimitMinutes: 20,
        passScore: 80,
        totalScore: shuffled.length * 4,
        questions: shuffled,
      });
    }

    if (examType === 'karimen') {
      const ids = await getCachedQuizIds(
        c.env.DB,
        'quiz_mock_ids_karimen',
        maxId,
        "SELECT id FROM quiz_questions WHERE category = 'driving_karimen'"
      );
      const sampledIds = sampleRandom(ids, 50);
      if (sampledIds.length === 0) {
        return c.json({ success: false, error: '仮免問題が登録されていません' }, 404);
      }
      const rowsRes = await c.env.DB.prepare(
        `SELECT ${QUIZ_SELECT_COLUMNS} FROM quiz_questions WHERE id IN (${sampledIds.join(',')})`
      ).all();
      const shuffled = sampleRandom((rowsRes.results || []) as Record<string, unknown>[], 50).map((q) => ({
        ...formatQuizRow(q),
        points: 2,
      }));
      return c.json({
        success: true,
        examType,
        timeLimitMinutes: 30,
        passScore: 90,
        totalScore: shuffled.length * 2,
        questions: shuffled,
      });
    }

    // honmen: 文章90問(1点) + 危険予測5問(2点)
    const [textIds, hazardIds] = await Promise.all([
      getCachedQuizIds(
        c.env.DB,
        'quiz_mock_ids_honmen_text',
        maxId,
        "SELECT id FROM quiz_questions WHERE category IN ('driving_karimen', 'driving_honmen')"
      ),
      getCachedQuizIds(
        c.env.DB,
        'quiz_mock_ids_honmen_hazard',
        maxId,
        "SELECT id FROM quiz_questions WHERE category = 'driving_hazard'"
      ),
    ]);

    const sampledTextIds = sampleRandom(textIds, 90);
    const sampledHazardIds = sampleRandom(hazardIds, 5);

    const textRows = sampledTextIds.length > 0
      ? ((await c.env.DB.prepare(`SELECT ${QUIZ_SELECT_COLUMNS} FROM quiz_questions WHERE id IN (${sampledTextIds.join(',')})`).all()).results || []) as Record<string, unknown>[]
      : [];
    const hazardRows = sampledHazardIds.length > 0
      ? ((await c.env.DB.prepare(`SELECT ${QUIZ_SELECT_COLUMNS} FROM quiz_questions WHERE id IN (${sampledHazardIds.join(',')})`).all()).results || []) as Record<string, unknown>[]
      : [];

    const textQuestions = sampleRandom(textRows, 90).map((q) => ({ ...formatQuizRow(q), points: 1 }));
    const hazardQuestions = sampleRandom(hazardRows, 5).map((q) => ({ ...formatQuizRow(q), points: 2 }));
    const questions = [...textQuestions, ...hazardQuestions];

    return c.json({
      success: true,
      examType,
      timeLimitMinutes: 50,
      passScore: 90,
      totalScore: textQuestions.length + hazardQuestions.length * 2,
      questions,
    });
  } catch (err) {
    console.error('[QUIZZES_MOCK] error:', err);
    const message = err instanceof Error ? err.message : 'Unknown error';
    return c.json({ success: false, error: message }, 500);
  }
});

app.post(API_ROUTES.QUIZZES_MOCK_SUBMIT, async (c) => {
  try {
    const body = await c.req.json<{
      userId: string;
      examType: 'karimen' | 'honmen' | 'school';
      schoolLabel?: string;
      answers: { questionId: number; selectedIndex: number | null }[];
    }>();

    if (
      !body.userId ||
      (body.examType !== 'karimen' && body.examType !== 'honmen' && body.examType !== 'school') ||
      !Array.isArray(body.answers)
    ) {
      return c.json({ success: false, error: 'Invalid request payload' }, 400);
    }

    const userRow = await c.env.DB.prepare('SELECT current_points, grade_level FROM users WHERE id = ?')
      .bind(body.userId)
      .first<{ current_points: number; grade_level: string }>();
    if (!userRow) {
      return c.json({ success: false, error: 'User not found' }, 404);
    }
    if (body.examType === 'school' && (userRow.grade_level || '').startsWith('high')) {
      return c.json({ success: false, error: '高校生は中学生定期テスト模試ではポイントを獲得できません' }, 403);
    }

    const validAnswers = body.answers.filter((a) => Number.isInteger(a.questionId) && a.questionId > 0);
    const questionIds = Array.from(new Set(validAnswers.map((a) => a.questionId)));

    const answerKeyMap = new Map<number, { category: string; correctIndex: number }>();
    if (questionIds.length > 0) {
      const rowsRes = await c.env.DB.prepare(
        `SELECT id, category, correct_index FROM quiz_questions WHERE id IN (${questionIds.join(',')})`
      ).all<{ id: number; category: string; correct_index: number }>();
      for (const r of rowsRes.results || []) {
        answerKeyMap.set(Number(r.id), { category: r.category, correctIndex: Number(r.correct_index) });
      }
    }

    let score = 0;
    let correctCount = 0;
    for (const ans of validAnswers) {
      const key = answerKeyMap.get(ans.questionId);
      if (key && ans.selectedIndex === key.correctIndex) {
        correctCount += 1;
        if (body.examType === 'school') {
          score += 4;
        } else {
          score += body.examType === 'karimen' || key.category === 'driving_hazard' ? 2 : 1;
        }
      }
    }

    const passScore = body.examType === 'school' ? 80 : 90;
    const passed = score >= passScore;
    const requiredCount = body.examType === 'karimen' ? 50 : body.examType === 'honmen' ? 95 : 25;
    const answeredCount = validAnswers.filter((a) => a.selectedIndex !== null).length;
    const isCompletedAll = validAnswers.length >= requiredCount && answeredCount >= requiredCount;
    let pointsEarned = 0;
    if (isCompletedAll) {
      const baseCompletion = body.examType === 'honmen' ? 20 : 10;
      const passBonus = passed ? (body.examType === 'karimen' ? 50 : body.examType === 'honmen' ? 100 : 30) : 0;
      pointsEarned = baseCompletion + passBonus;

      await c.env.DB.prepare('UPDATE users SET current_points = current_points + ? WHERE id = ?')
        .bind(pointsEarned, body.userId)
        .run();

      const logId = 'log_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);
      const examLabel =
        body.examType === 'karimen'
          ? '仮免学科'
          : body.examType === 'honmen'
          ? '本免学科'
          : body.schoolLabel || '中学定期テスト';
      const resultLabel = passed ? '合格' : '不合格';
      await c.env.DB.prepare(
        "INSERT INTO action_logs (id, user_id, category, title_or_menu, review_text, earned_points, base_points, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))"
      )
        .bind(
          logId,
          body.userId,
          'quiz',
          `【模擬試験】${examLabel} (${score}点・${resultLabel})`,
          `正答数: ${correctCount}/${validAnswers.length}問`,
          pointsEarned,
          pointsEarned,
          'approved'
        )
        .run();

      await updateStreaks(c.env.DB, body.userId);
    }

    const updatedUser = await c.env.DB.prepare('SELECT current_points FROM users WHERE id = ?')
      .bind(body.userId)
      .first<{ current_points: number }>();

    return c.json({
      success: true,
      score,
      correctCount,
      totalCount: validAnswers.length,
      passed,
      pointsEarned,
      newTotalPoints: updatedUser ? updatedUser.current_points : userRow.current_points,
    });
  } catch (err) {
    console.error('[QUIZZES_MOCK_SUBMIT] error:', err);
    const message = err instanceof Error ? err.message : 'Unknown error';
    return c.json({ success: false, error: message }, 500);
  }
});

app.post(API_ROUTES.QUIZZES_ANSWER, async (c) => {
  try {
    const body = await c.req.json<{
      userId: string;
      questionId: number;
      selectedIndex: number;
    }>();

    const question = await c.env.DB.prepare(
      `SELECT ${QUIZ_SELECT_COLUMNS} FROM quiz_questions WHERE id = ?`
    )
      .bind(body.questionId)
      .first<{
        id: number;
        grade_level: string;
        category: string;
        question_text: string;
        correct_index: number;
      }>();

    if (!question) {
      return c.json({ success: false, error: 'Question not found' }, 404);
    }

    const isCorrect = question.correct_index === body.selectedIndex;
    let basePoints = 0;
    let multiplier = 1;
    let pointsEarned = 0;
    let bonusTier = 'normal';
    let bonusLabel = '';
    let isFoul = false;
    let foulMessage = '';

    if (isCorrect) {
      // Check for foul: High school user answering junior questions
      const userRow = await c.env.DB.prepare('SELECT grade_level FROM users WHERE id = ?').bind(body.userId).first<{ grade_level: string }>();
      const isHighSchool = userRow && (userRow.grade_level || '').startsWith('high');
      if (isHighSchool && (question.grade_level || '').startsWith('junior')) {
        isFoul = true;
        foulMessage = '高校生は中学生クイズではポイントを獲得できません（反則）';
      } else {
        // Honour the 'study_quiz' rule the parent portal edits (falls back to 1pt)
        const quizRule = await c.env.DB.prepare(
          "SELECT points FROM point_rules WHERE category = 'study_quiz'"
        ).first<{ points: number }>();
        basePoints = quizRule && Number(quizRule.points) > 0 ? Number(quizRule.points) : 1;

        const gacha = rollGachaMultiplier();
        multiplier = gacha.multiplier;
        bonusTier = gacha.bonusTier;
        bonusLabel = gacha.bonusLabel;
        pointsEarned = basePoints * multiplier;

        await c.env.DB.prepare('UPDATE users SET current_points = current_points + ? WHERE id = ?')
          .bind(pointsEarned, body.userId)
          .run();

        const logId = 'log_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);
        const catLabel = getQuizCategoryLabel(question.category);
        const titlePrefix = multiplier > 1 ? `【クイズ正解】${bonusLabel} ` : `【クイズ正解】`;

        await c.env.DB.prepare(
          'INSERT INTO action_logs (id, user_id, category, title_or_menu, review_text, earned_points, base_points, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime(\'now\'))'
        )
          .bind(
            logId,
            body.userId,
            'quiz',
            `${titlePrefix}${catLabel}`,
            `問題: ${question.question_text}`,
            pointsEarned,
            basePoints,
            'approved'
          )
          .run();

        // ストリーク更新
        await updateStreaks(c.env.DB, body.userId);
      }
    }

    const user: any = await c.env.DB.prepare('SELECT current_points FROM users WHERE id = ?')
      .bind(body.userId)
      .first();

    return c.json({
      success: true,
      isCorrect,
      correctIndex: question.correct_index,
      basePoints,
      multiplier,
      bonusTier,
      bonusLabel,
      pointsEarned,
      isFoul,
      message: foulMessage,
      newTotalPoints: user ? user.current_points : 0
    });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

app.post('/api/quizzes/generate', async (c) => {
  try {
    const limited = await checkRateLimit(c, 'quizzes-generate')
    if (limited) return limited;
    // process.env is not available in the Workers runtime — use the binding only
    const apiKey = c.env.GEMINI_API_KEY;
    const body = await c.req.json<{
      gradeLevel: string;
      category: string;
      count?: number;
      topic?: string;
    }>();

    const count = body.count || 5;
    const gradeTitle = body.gradeLevel === 'high_3' ? '高校レベル' : '中学レベル';
    const catLabel = body.category === 'english' ? '英語' : body.category === 'social_studies' ? '社会' : '理科';
    const topicDesc = body.topic ? `（テーマ: ${body.topic}）` : '';

    const prompt = `あなたは小中高生の学習を支援する優秀な教育AIです。
${gradeTitle}向けの「${catLabel}」科目に関する4択学習クイズを${count}問作成してください${topicDesc}。

【出力フォーマット】
以下のキーを持つ厳密なJSON配列（Markdown装飾コードブロックなし）のみを出力してください：
[
  {
    "question_text": "問題文",
    "options": ["選択肢1", "選択肢2", "選択肢3", "選択肢4"],
    "correct_index": 0,
    "difficulty": 2
  }
]`;

    let generatedQuestions: any[] = [];

    if (apiKey) {
      const model = c.env.GEMINI_MODEL || 'gemini-3.1-flash-lite';
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json' }
        })
      });

      if (!res.ok) {
        const errText = await res.text();
        throw new Error(`Gemini API HTTP Error (${res.status}): ${errText}`);
      }

      const resData: any = await res.json();
      const rawText = resData.candidates?.[0]?.content?.parts?.[0]?.text || '[]';
      const cleanJson = rawText.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
      generatedQuestions = JSON.parse(cleanJson);
    } else {
      generatedQuestions = Array.from({ length: count }).map((_, i) => ({
        question_text: `【AI生成サンプル】${catLabel} 問題 #${i + 1}`,
        options: [`正解の選択肢 A`, `選択肢 B`, `選択肢 C`, `選択肢 D`],
        correct_index: 0,
        difficulty: (i % 3) + 1
      }));
    }

    const insertedIds: number[] = [];
    for (const q of generatedQuestions) {
      const optionsJson = JSON.stringify(q.options || []);
      const stmt = await c.env.DB.prepare(
        'INSERT INTO quiz_questions (grade_level, category, question_text, options_json, correct_index, difficulty) VALUES (?, ?, ?, ?, ?, ?)'
      )
        .bind(
          body.gradeLevel,
          body.category,
          q.question_text,
          optionsJson,
          q.correct_index ?? 0,
          q.difficulty ?? 1
        )
        .run();

      if (stmt.meta?.last_row_id) {
        insertedIds.push(stmt.meta.last_row_id);
      }
    }

    return c.json({
      success: true,
      count: generatedQuestions.length,
      questions: generatedQuestions,
      insertedCount: insertedIds.length
    });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

// ==========================================
// Training Menus Master Endpoints
// ==========================================
app.get('/api/training-menus', async (c) => {
  try {
    const { results } = await c.env.DB.prepare('SELECT * FROM training_menus ORDER BY created_at ASC').all();
    return c.json({ success: true, menus: results });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

app.post('/api/training-menus', async (c) => {
  try {
    const body = await c.req.json<{
      menuName: string;
      defaultPoints?: number;
      videoUrl?: string;
    }>();

    const id = 'menu_' + Date.now();
    const pts = body.defaultPoints || 50;

    await c.env.DB.prepare(
      'INSERT INTO training_menus (id, menu_name, default_points, video_url) VALUES (?, ?, ?, ?)'
    )
      .bind(id, body.menuName, pts, body.videoUrl || null)
      .run();

    const { results } = await c.env.DB.prepare('SELECT * FROM training_menus ORDER BY created_at ASC').all();
    return c.json({ success: true, menus: results });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

app.put('/api/training-menus/:id', async (c) => {
  try {
    const id = c.req.param('id');
    const body = await c.req.json<{
      menuName: string;
      defaultPoints: number;
      videoUrl?: string;
    }>();

    await c.env.DB.prepare(
      'UPDATE training_menus SET menu_name = ?, default_points = ?, video_url = ? WHERE id = ?'
    )
      .bind(body.menuName, body.defaultPoints || 50, body.videoUrl || null, id)
      .run();

    const { results } = await c.env.DB.prepare('SELECT * FROM training_menus ORDER BY created_at ASC').all();
    return c.json({ success: true, menus: results });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

app.delete('/api/training-menus/:id', async (c) => {
  try {
    const id = c.req.param('id');
    await c.env.DB.prepare('DELETE FROM training_menus WHERE id = ?').bind(id).run();

    const { results } = await c.env.DB.prepare('SELECT * FROM training_menus ORDER BY created_at ASC').all();
    return c.json({ success: true, menus: results });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

// ==========================================
// Housework Menus Master Endpoints
// ==========================================
app.get('/api/housework-menus', async (c) => {
  try {
    const { results } = await c.env.DB.prepare('SELECT * FROM housework_menus ORDER BY created_at ASC').all();
    return c.json({ success: true, menus: results });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

app.post('/api/housework-menus', async (c) => {
  try {
    const body = await c.req.json<{
      menuName: string;
      defaultPoints?: number;
      icon?: string;
      description?: string;
    }>();

    const id = 'hw_' + Date.now();
    const pts = body.defaultPoints || 30;

    await c.env.DB.prepare(
      'INSERT INTO housework_menus (id, menu_name, default_points, icon, description) VALUES (?, ?, ?, ?, ?)'
    )
      .bind(id, body.menuName, pts, body.icon || '🧹', body.description || null)
      .run();

    const { results } = await c.env.DB.prepare('SELECT * FROM housework_menus ORDER BY created_at ASC').all();
    return c.json({ success: true, menus: results });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

app.put('/api/housework-menus/:id', async (c) => {
  try {
    const id = c.req.param('id');
    const body = await c.req.json<{
      menuName: string;
      defaultPoints: number;
      icon?: string;
      description?: string;
    }>();

    await c.env.DB.prepare(
      'UPDATE housework_menus SET menu_name = ?, default_points = ?, icon = ?, description = ? WHERE id = ?'
    )
      .bind(body.menuName, body.defaultPoints || 30, body.icon || '🧹', body.description || null, id)
      .run();

    const { results } = await c.env.DB.prepare('SELECT * FROM housework_menus ORDER BY created_at ASC').all();
    return c.json({ success: true, menus: results });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

app.delete('/api/housework-menus/:id', async (c) => {
  try {
    const id = c.req.param('id');
    await c.env.DB.prepare('DELETE FROM housework_menus WHERE id = ?').bind(id).run();

    const { results } = await c.env.DB.prepare('SELECT * FROM housework_menus ORDER BY created_at ASC').all();
    return c.json({ success: true, menus: results });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

// ==========================================
// 4. Action Logs & Wishlist
// ==========================================
app.get('/api/action-logs', async (c) => {
  try {
    const userId = c.req.query('user_id');
    const status = c.req.query('status');
    const date = c.req.query('date');
    const page = parseInt(c.req.query('page') || '1', 10);
    const limit = parseInt(c.req.query('limit') || '50', 10);
    const includeCount = c.req.query('include_count') === '1' || c.req.query('include_count') === 'true';
    const offset = (page - 1) * limit;

    let baseQuery = ' FROM action_logs JOIN users ON action_logs.user_id = users.id';
    let countBaseQuery = ' FROM action_logs';
    const conditions: string[] = [];
    const countConditions: string[] = [];
    const params: any[] = [];

    if (userId) {
      conditions.push('action_logs.user_id = ?');
      countConditions.push('user_id = ?');
      params.push(userId);
    }
    if (status) {
      conditions.push('action_logs.status = ?');
      countConditions.push('status = ?');
      params.push(status);
    }
    if (date) {
      conditions.push(
        "action_logs.created_at >= datetime(?, '-1 day') AND action_logs.created_at < datetime(?, '+2 days') AND date(datetime(action_logs.created_at, '+5 hours')) = ?"
      );
      countConditions.push(
        "created_at >= datetime(?, '-1 day') AND created_at < datetime(?, '+2 days') AND date(datetime(created_at, '+5 hours')) = ?"
      );
      params.push(date, date, date);
    }

    if (conditions.length > 0) {
      baseQuery += ' WHERE ' + conditions.join(' AND ');
      countBaseQuery += ' WHERE ' + countConditions.join(' AND ');
    }

    // データ一覧の取得
    const dataQuery = 'SELECT action_logs.*, users.name as user_name' + baseQuery + ' ORDER BY action_logs.created_at DESC LIMIT ? OFFSET ?';
    const dataParams = [...params, limit, offset];

    let totalCount: number;
    let totalPages: number;
    let results: Record<string, unknown>[];

    if (includeCount) {
      // 総件数の取得（ページネーションが必要な保護者ポータル等のみ実行）
      const countQuery = 'SELECT COUNT(*) as total' + countBaseQuery;
      const [countResult, dataResult] = await Promise.all([
        c.env.DB.prepare(countQuery).bind(...params).first<{ total: number }>(),
        c.env.DB.prepare(dataQuery).bind(...dataParams).all(),
      ]);
      totalCount = countResult?.total || 0;
      totalPages = Math.ceil(totalCount / limit);
      results = dataResult.results || [];
    } else {
      const dataResult = await c.env.DB.prepare(dataQuery).bind(...dataParams).all();
      results = dataResult.results || [];
      totalCount = results.length;
      totalPages = 1;
    }

    return c.json({
      success: true,
      logs: results,
      pagination: {
        page,
        limit,
        totalCount,
        totalPages
      }
    });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

app.post('/api/action-logs', async (c) => {
  try {
    const body = await c.req.json<{
      userId: string;
      category: string;
      titleOrMenu: string;
      reviewText?: string;
      earnedPoints?: number;
      grams?: number;
    }>();

    const id = 'log_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);
    let basePoints = body.earnedPoints || 50;

    // Server-side recalculation for meal quests, so the client can't inflate points.
    // Rates must stay in sync with MEAL_RATES in src/frontend/components/EatRiceModal.tsx.
    if ((body.category === 'eat_rice' || body.category === 'eat_meat') && body.grams) {
      const user: any = await c.env.DB.prepare('SELECT grade_level FROM users WHERE id = ?').bind(body.userId).first();
      if (user) {
        const isJunior = (user.grade_level || '').startsWith('junior');
        // Meat gets a 1.5x rate bonus for the protein
        const ratePercent = body.category === 'eat_meat' ? (isJunior ? 15 : 4.5) : isJunior ? 10 : 3;
        const requestedGrams = Math.min(1000, Math.max(1, body.grams));
        basePoints = Math.floor((requestedGrams * ratePercent) / 100);
      }
    } else if (body.category === 'input_manga') {
      const user: any = await c.env.DB.prepare('SELECT grade_level FROM users WHERE id = ?').bind(body.userId).first();
      if (user && (user.grade_level || '').startsWith('high')) {
        basePoints = Math.floor(basePoints / 10);
      }
    }

    // Roll Lucky Multiplier Gacha!
    const gacha = rollGachaMultiplier();
    const finalEarnedPoints = basePoints * gacha.multiplier;

    const displayTitle =
      gacha.multiplier > 1 ? `【${gacha.bonusLabel}】${body.titleOrMenu}` : body.titleOrMenu;

    // Auto-approve logs upon submission (self-reporting model)
    await c.env.DB.prepare(
      'INSERT INTO action_logs (id, user_id, category, title_or_menu, review_text, earned_points, base_points, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime(\'now\'))'
    )
      .bind(
        id,
        body.userId,
        body.category,
        displayTitle,
        body.reviewText || '',
        finalEarnedPoints,
        basePoints,
        'approved'
      )
      .run();

    // Automatically award points to user
    await c.env.DB.prepare(
      'UPDATE users SET current_points = current_points + ? WHERE id = ?'
    )
      .bind(finalEarnedPoints, body.userId)
      .run();

    // ストリーク更新
    await updateStreaks(c.env.DB, body.userId);

    // 記録自体は保存済みなので、ここで失敗しても500にしない（再送による二重記録を防ぐ）。
    // 未付与分は次の記録またはチャレンジ画面を開いた時に付与される。
    let challengeBonus = 0;
    if (body.category === 'training') {
      try {
        challengeBonus = (await syncChallenge(c.env.DB, body.userId, getLogicalDate())).newBonus;
      } catch (err) {
        console.error('[CHALLENGE] sync failed', err);
      }
    }

    return c.json({
      success: true,
      id,
      status: 'approved',
      challengeBonus,
      basePoints,
      multiplier: gacha.multiplier,
      bonusTier: gacha.bonusTier,
      bonusLabel: gacha.bonusLabel,
      finalEarnedPoints
    });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

app.delete('/api/action-logs/:id', async (c) => {
  try {
    const id = c.req.param('id');
    const log: any = await c.env.DB.prepare('SELECT * FROM action_logs WHERE id = ?').bind(id).first();

    if (!log) {
      return c.json({ success: false, error: 'Action log not found' }, 404);
    }

    if (log.status === 'approved' && log.earned_points > 0) {
      await c.env.DB.prepare(
        'UPDATE users SET current_points = MAX(0, current_points - ?) WHERE id = ?'
      )
        .bind(log.earned_points, log.user_id)
        .run();

      // 大喜利ログ削除時は ogiri_answers.points_awarded も0へ戻し台帳との整合を保つ
      if (log.category === 'ogiri') {
        const rawReview = String(log.review_text || '');
        const answerText = rawReview.startsWith('回答: ') ? rawReview.slice(4) : rawReview;
        const sql = answerText
          ? `SELECT id FROM ogiri_answers
             WHERE user_id = ? AND review_status = 'completed' AND points_awarded = ? AND answer_text = ?
             ORDER BY ABS(strftime('%s', created_at) - strftime('%s', ?)) ASC LIMIT 1`
          : `SELECT id FROM ogiri_answers
             WHERE user_id = ? AND review_status = 'completed' AND points_awarded = ?
             ORDER BY ABS(strftime('%s', created_at) - strftime('%s', ?)) ASC LIMIT 1`;
        const binds = answerText
          ? [log.user_id, log.earned_points, answerText, log.created_at]
          : [log.user_id, log.earned_points, log.created_at];
        const targetAns = await c.env.DB.prepare(sql).bind(...binds).first<{ id: string }>();
        if (targetAns?.id) {
          await c.env.DB.prepare('UPDATE ogiri_answers SET points_awarded = 0 WHERE id = ?')
            .bind(targetAns.id)
            .run();
        }
      }
    }

    await c.env.DB.prepare('DELETE FROM action_logs WHERE id = ?').bind(id).run();
    await c.env.DB.prepare('DELETE FROM app_settings WHERE key = ?').bind(`user_summary_agg_${log.user_id}`).run();

    return c.json({ success: true });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

app.get('/api/wish-items', async (c) => {
  try {
    const userId = c.req.query('user_id');
    let query = 'SELECT wish_items.*, users.name as user_name FROM wish_items JOIN users ON wish_items.user_id = users.id';
    const params: any[] = [];

    if (userId) {
      query += ' WHERE wish_items.user_id = ?';
      params.push(userId);
    }

    query += ' ORDER BY wish_items.is_approved ASC, wish_items.approved_at DESC, wish_items.created_at DESC, wish_items.required_points ASC';

    const { results } = await c.env.DB.prepare(query).bind(...params).all();
    return c.json({ success: true, wishItems: results });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

app.post('/api/wish-items', async (c) => {
  try {
    const body = await c.req.json<{
      userId: string;
      title: string;
      imageUrl?: string;
      productUrl?: string;
      requiredPoints: number;
      itemType?: 'goods' | 'cash';
    }>();

    const id = 'wish_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);
    const itemType = body.itemType || 'goods';

    await c.env.DB.prepare(
      'INSERT INTO wish_items (id, user_id, title, image_url, product_url, required_points, item_type, is_approved, is_claimed) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0)'
    )
      .bind(
        id,
        body.userId,
        body.title,
        body.imageUrl || (itemType === 'cash' ? 'https://images.unsplash.com/photo-1554224155-8d04cb21cd6c?w=600&auto=format&fit=crop' : 'https://images.unsplash.com/photo-1511512578047-dfb367046420?w=600&auto=format&fit=crop'),
        body.productUrl || null,
        body.requiredPoints,
        itemType
      )
      .run();

    return c.json({ success: true, id });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

app.delete('/api/wish-items/:id', async (c) => {
  try {
    const id = c.req.param('id');
    const wish: any = await c.env.DB.prepare('SELECT * FROM wish_items WHERE id = ?').bind(id).first();

    if (!wish) {
      return c.json({ success: false, error: 'Wish item not found' }, 404);
    }

    // An already-approved exchange has been paid out in real life — deleting the
    // row must not hand the points back.
    await c.env.DB.prepare('DELETE FROM wish_items WHERE id = ?').bind(id).run();

    return c.json({ success: true, id });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

app.put('/api/wish-items/:id/claim', async (c) => {
  try {
    const id = c.req.param('id');
    const wish: any = await c.env.DB.prepare('SELECT * FROM wish_items WHERE id = ?').bind(id).first();

    if (!wish) {
      return c.json({ success: false, error: 'Wish item not found' }, 404);
    }

    const user: any = await c.env.DB.prepare('SELECT current_points FROM users WHERE id = ?')
      .bind(wish.user_id)
      .first();

    if (!user || user.current_points < wish.required_points) {
      return c.json({ success: false, error: 'Points insufficient for this item' }, 400);
    }

    // 出し直しなので前回の差し戻しコメントは消す
    await c.env.DB.prepare('UPDATE wish_items SET is_claimed = 1, parent_comment = NULL WHERE id = ?').bind(id).run();

    // Trigger notification
    try {
      const emailRow: any = await c.env.DB.prepare(
        'SELECT value FROM app_settings WHERE key = ?'
      )
        .bind('notification_email')
        .first();

      const userDetail: any = await c.env.DB.prepare('SELECT name FROM users WHERE id = ?')
        .bind(wish.user_id)
        .first();

      const childName = userDetail?.name || 'お子様';

      if (emailRow && emailRow.value && emailRow.value.trim()) {
        const targetEmail = emailRow.value.trim();
        console.log(`[Notification] Claim submitted by ${childName} for "${wish.title}". Target email: ${targetEmail}`);

        if (!c.env.RESEND_API_KEY) {
          // 鍵が無いと黙って送られないままになるので、はっきり残す
          console.error('[Notification] RESEND_API_KEY is not configured — e-mail was NOT sent');
        } else {
          const mailRes = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${c.env.RESEND_API_KEY}`,
            },
            body: JSON.stringify({
              from: 'INCENTI QUEST <onboarding@resend.dev>',
              to: targetEmail,
              subject: `【INCENTI QUEST】🎁 ${childName} さんからご褒美交換のリクエストが届きました！`,
              html: `
                <div style="font-family: sans-serif; padding: 20px; color: #1e293b;">
                  <h2>🎁 ご褒美交換リクエストのお知らせ</h2>
                  <p>保護者様</p>
                  <p>お子様より新しいご褒美の交換リクエストが提出されました！</p>
                  <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 15px 0;" />
                  <p><strong>■ リクエスト者:</strong> ${childName} さん</p>
                  <p><strong>■ 交換ご褒美:</strong> ${wish.title} ${wish.item_type === 'cash' ? '💵 (現金還元 7掛け)' : ''}</p>
                  <p><strong>■ 必要ポイント:</strong> ${wish.required_points.toLocaleString()} pt</p>
                  ${wish.item_type === 'cash' ? `<p><strong>■ 還元金額 (70%還元):</strong> ${Math.floor(wish.required_points * 0.7).toLocaleString()} 円</p>` : ''}
                  <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 15px 0;" />
                  <p>実生活で物品・お小遣いを手渡した後に、管理者ポータルにて「ポイント引き落とし」を行ってください。</p>
                </div>
              `,
            }),
          }).catch((err) => {
            console.error('[Notification] send failed (network)', err);
            return null;
          });

          // fetch は 4xx/5xx でも reject しないため、応答を見ないと失敗に気づけない
          if (!mailRes) {
            // ネットワーク例外は上で記録済み
          } else if (mailRes.ok) {
            console.log(`[Notification] sent to ${targetEmail}`);
          } else {
            const detail = await mailRes.text().catch(() => '');
            console.error(`[Notification] send failed (${mailRes.status}) ${detail}`);
          }
        }
      }
    } catch (notifErr) {
      console.error('Notification logic error', notifErr);
    }

    return c.json({ success: true, message: 'Claim submitted for parent approval!' });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

// ログインなしで呼べるため、設定の値（メールアドレス・PIN など）は返さず、登録の有無だけを返す
app.get('/api/settings', async (c) => {
  try {
    const row = await c.env.DB.prepare(
      "SELECT 1 AS registered FROM app_settings WHERE key = 'notification_email' AND TRIM(value) != ''"
    ).first<{ registered: number }>();
    return c.json({ success: true, notificationEmailRegistered: row !== null });
  } catch (err: unknown) {
    console.error('[SETTINGS] failed to read', err);
    return c.json({ success: false, error: '設定の読み込みに失敗しました' }, 500);
  }
});

app.put('/api/settings', async (c) => {
  try {
    const body = await c.req.json<{ key: string; value: string }>();
    await c.env.DB.prepare(
      'INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
    )
      .bind(body.key, body.value)
      .run();
    return c.json({ success: true, message: 'Settings saved' });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

app.post('/api/parent/verify-pin', async (c) => {
  try {
    const body = await c.req.json<{ pin: string }>();
    const row: any = await c.env.DB.prepare('SELECT value FROM app_settings WHERE key = \'parent_pin\'').first();
    const targetPin = row?.value || '1234';

    if (body.pin === targetPin) {
      return c.json({ success: true, valid: true });
    } else {
      return c.json({ success: true, valid: false, error: 'PINコードが正しくありません' });
    }
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

app.put('/api/parent/set-pin', async (c) => {
  try {
    const body = await c.req.json<{ newPin: string }>();
    if (!body.newPin || body.newPin.length !== 4 || !/^\d{4}$/.test(body.newPin)) {
      return c.json({ success: false, error: '4桁の数字を入力してください' }, 400);
    }
    await c.env.DB.prepare(
      'INSERT INTO app_settings (key, value) VALUES (\'parent_pin\', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
    ).bind(body.newPin).run();

    return c.json({ success: true, message: '保護者PINを変更しました' });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

app.post('/api/parent/adjust-points', async (c) => {
  try {
    const body = await c.req.json<{ userId?: string; amount?: number; reason?: string; type?: 'add' | 'deduct' }>();
    const { userId, reason, type } = body;
    const rawAmount = Number(body.amount);

    if (!userId || typeof userId !== 'string' || userId.trim() === '') return c.json({ success: false, error: '対象ユーザーIDを指定してください' }, 400);
    if (!Number.isInteger(rawAmount) || rawAmount === 0) return c.json({ success: false, error: '調整ポイントは0以外の整数を指定してください' }, 400);
    if (!reason || typeof reason !== 'string' || reason.trim() === '') return c.json({ success: false, error: '調整理由を入力してください' }, 400);

    const finalAmount = (type === 'deduct' || rawAmount < 0) ? -Math.abs(rawAmount) : Math.abs(rawAmount);
    const user = await c.env.DB.prepare('SELECT id, name, current_points FROM users WHERE id = ?').bind(userId).first<{ id: string; name: string; current_points: number }>();
    if (!user) return c.json({ success: false, error: '指定されたユーザーが見つかりません' }, 404);

    const currentPoints = Number(user.current_points) || 0;
    if (finalAmount < 0 && currentPoints < Math.abs(finalAmount)) {
      return c.json({ success: false, error: `ポイントが不足しているため引き落とせません（所持: ${currentPoints.toLocaleString()}pt, 減算希望: ${Math.abs(finalAmount).toLocaleString()}pt）` }, 400);
    }

    if (finalAmount < 0) {
      const updateResult = await c.env.DB.prepare('UPDATE users SET current_points = current_points - ? WHERE id = ? AND current_points >= ?').bind(Math.abs(finalAmount), userId, Math.abs(finalAmount)).run();
      if (!updateResult.meta?.changes) return c.json({ success: false, error: 'ポイントの引き落としに失敗しました（残高不足または競合）' }, 400);
    } else {
      await c.env.DB.prepare('UPDATE users SET current_points = current_points + ? WHERE id = ?').bind(finalAmount, userId).run();
    }

    const logId = 'log_adj_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);
    const title = finalAmount > 0 ? `保護者ボーナス (+${finalAmount}pt)` : `保護者ポイント調整 (${finalAmount}pt)`;
    await c.env.DB.prepare('INSERT INTO action_logs (id, user_id, category, title_or_menu, review_text, earned_points, base_points, status, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?, datetime(\'now\'))').bind(logId, userId, 'parent_adjustment', title, reason.trim(), finalAmount, 'approved').run();

    const updatedUser = await c.env.DB.prepare('SELECT current_points FROM users WHERE id = ?').bind(userId).first<{ current_points: number }>();
    const newTotal = updatedUser ? Number(updatedUser.current_points) : currentPoints + finalAmount;

    return c.json({
      success: true,
      message: finalAmount > 0 ? `${finalAmount}pt を付与しました！` : `${Math.abs(finalAmount)}pt を引き落としました`,
      newTotalPoints: newTotal,
      adjustedPoints: finalAmount,
      logId
    });
  } catch (err) {
    const errorText = err instanceof Error ? err.message : String(err);
    console.error('[/api/parent/adjust-points] error:', errorText);
    return c.json({ success: false, error: errorText || 'ポイント調整処理に失敗しました' }, 500);
  }
});

/**
 * 交換リクエストの差し戻し。
 * 申請時点ではポイントを引いていないので返却処理は不要で、申請状態を解除して
 * 保護者のコメントを残すだけでよい。子どもは一覧でコメントを読み、直してから
 * 出し直せる。
 */
app.put('/api/wish-items/:id/return', async (c) => {
  try {
    const id = c.req.param('id');
    const wish: any = await c.env.DB.prepare('SELECT * FROM wish_items WHERE id = ?').bind(id).first();

    if (!wish) {
      return c.json({ success: false, error: 'Wish item not found' }, 404);
    }
    if (wish.is_approved) {
      return c.json({ success: false, error: 'すでに承認済みのため差し戻せません' }, 400);
    }
    if (!wish.is_claimed) {
      return c.json({ success: false, error: 'この項目はまだ申請されていません' }, 400);
    }

    let body: { comment?: string } = {};
    try {
      body = await c.req.json<{ comment?: string }>();
    } catch (_) {}

    const comment = (body.comment || '').trim().slice(0, 500);
    if (!comment) {
      return c.json({ success: false, error: '差し戻しの理由を入力してください' }, 400);
    }

    await c.env.DB.prepare(
      "UPDATE wish_items SET is_claimed = 0, parent_comment = ?, returned_at = datetime('now') WHERE id = ?"
    ).bind(comment, id).run();

    return c.json({ success: true, id, comment });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

app.put('/api/wish-items/:id/approve', async (c) => {
  try {
    const id = c.req.param('id');
    const wish: any = await c.env.DB.prepare('SELECT * FROM wish_items WHERE id = ?').bind(id).first();

    if (!wish) {
      return c.json({ success: false, error: 'Wish item not found' }, 404);
    }

    if (wish.is_approved) {
      return c.json({ success: false, error: 'この項目はすでに承認済みです' }, 400);
    }

    // 実際に引くポイントは保護者が指定できる（申請額と購入額がずれるため）。
    // 指定が無ければ申請額をそのまま使う。
    let body: { points?: number } = {};
    try {
      body = await c.req.json<{ points?: number }>();
    } catch (_) {
      // ボディ無しの呼び出しも許容する
    }

    const requested = Number(wish.required_points) || 0;
    const raw = body.points === undefined || body.points === null ? requested : Number(body.points);

    if (!Number.isFinite(raw) || raw < 0) {
      return c.json({ success: false, error: '引き落としポイントは0以上の数値で指定してください' }, 400);
    }
    const deductPoints = Math.floor(raw);

    // Only mark the item exchanged if the deduction actually happened, otherwise
    // an under-funded claim would be approved for free.
    // 0pt 指定（おまけ等）は引き落とし不要なので残高チェックを飛ばす。
    if (deductPoints > 0) {
      const deduction = await c.env.DB.prepare('UPDATE users SET current_points = current_points - ? WHERE id = ? AND current_points >= ?')
        .bind(deductPoints, wish.user_id, deductPoints)
        .run();

      if (!deduction.meta?.changes) {
        return c.json({ success: false, error: 'ポイントが不足しているため引き落とせませんでした' }, 400);
      }
    }

    // 実際に引いた額と日時を残す。残高の突き合わせと承認履歴の両方でこれを使う。
    await c.env.DB.prepare(
      "UPDATE wish_items SET is_approved = 1, is_claimed = 1, approved_points = ?, approved_at = datetime('now') WHERE id = ?"
    ).bind(deductPoints, id).run();

    const updatedUser: any = await c.env.DB.prepare('SELECT current_points FROM users WHERE id = ?')
      .bind(wish.user_id)
      .first();

    return c.json({
      success: true,
      message: 'Item exchange approved!',
      deductedPoints: deductPoints,
      newTotalPoints: updatedUser ? updatedUser.current_points : 0
    });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

app.route('/', createOgiriRoutes({ checkRateLimit, getLogicalDate, updateStreaks }));
app.route('/', createPushRoutes({ checkRateLimit }));

app.get(`${API_ROUTES.CHALLENGE}/:userId`, async (c) => {
  try {
    const userId = c.req.param('userId');
    const user = await c.env.DB.prepare('SELECT id FROM users WHERE id = ?').bind(userId).first();
    if (!user) return c.json({ success: false, error: 'ユーザーが見つかりません' }, 404);
    return c.json({ success: true, progress: await syncChallenge(c.env.DB, userId, getLogicalDate()) });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('[CHALLENGE] error', message);
    return c.json({ success: false, error: message }, 500);
  }
});

// Static frontend assets are served by the platform (assets.directory in
// wrangler.toml) before a request reaches the Worker, so anything landing here
// is an unknown path.
app.get('*', (c) => {
  if (c.req.path.startsWith('/api')) {
    return c.json({ error: 'Not found' }, 404);
  }
  return c.text('Not Found', 404);
});

/** 夜8時：チャレンジの通知で連続記録の警告も届いた端末には、「連続が途切れそう」を重ねて送らない */
async function runEveningPush(env: Bindings, today: string): Promise<void> {
  let streakTold = new Set<string>();
  try {
    streakTold = await runChallengePush(env, today, 'evening');
  } catch (err) {
    console.error('[CHALLENGE_PUSH] evening failed', err);
  }
  await runDailyPushReminders(env, today, streakTold);
}

export default {
  fetch: app.fetch,
  scheduled: async (controller: ScheduledController, env: Bindings, ctx: ExecutionContext) => {
    const today = getLogicalDate();
    if (controller.cron === MORNING_CRON) {
      ctx.waitUntil(runChallengePush(env, today, 'morning'));
      return;
    }
    if (controller.cron === NOON_CRON) {
      ctx.waitUntil(runChallengePush(env, today, 'noon'));
      return;
    }
    ctx.waitUntil(runEveningPush(env, today));
  },
};
