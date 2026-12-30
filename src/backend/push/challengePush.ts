import { CHALLENGE_ITEMS, CHALLENGE_MILESTONES, ChallengeProgress, challengeRun, inChallenge, requiredItems, shiftDate, CHALLENGE } from '../../shared/challenge';
import { TOTALS } from '../../shared/challengeSimulation';
import { syncChallenge } from '../challenge';
import { evaluateUserPushAlerts, PushAlertPayload, PushEnv, PushSubscriptionRow, PushUserRow, sendOnceWithLog } from './pushService';

/** 毎日11時と朝7時（日本時間）の cron。無料枠は全アプリで5本までなので1本にまとめる。wrangler.toml と揃える */
export const DAYTIME_CRON = '0 2,22 * * *';
/** 11時（日本時間）の回の UTC の時 */
export const NOON_UTC_HOUR = 2;

export type PushSlot = 'morning' | 'noon' | 'evening';

/** 寝ている・電源が切れている端末にもあとから届き、次の回や朝4時の締切より後には届かない長さ */
const TTL_SECONDS: Record<PushSlot, number> = { morning: 12 * 60 * 60, noon: 8 * 60 * 60, evening: 8 * 60 * 60 };

const LAUNCH_BODY = `全力なら${TOTALS.max.toLocaleString()}pt！中古のPixel 8が買えるくらい貯まる🔥 タップしてしくみを見る`;
const LAUNCHES: Record<string, { title: string; body: string }> = {
  '2026-12-31 noon': {
    title: '💰 1月で習慣にして、約5万pt稼いじゃえ！',
    body: '明日の分は、今日から前倒しできる！しくっても翌日に挽回できるから大丈夫🔥 タップしてしくみを見る',
  },
  '2026-12-31 evening': { title: '🎍 明日スタート！1か月で進化するチャレンジ', body: LAUNCH_BODY },
  '2027-01-01 morning': { title: '🎍 今日スタート！1か月で進化するチャレンジ', body: LAUNCH_BODY },
};

const labels = (keys: string[]): string =>
  CHALLENGE_ITEMS.filter((i) => keys.includes(i.key)).map((i) => i.label).join('・');

/** その人の進み具合に合わせた1通。知らせることが無ければ null */
export function buildChallengePush(progress: ChallengeProgress, slot: PushSlot): PushAlertPayload | null {
  const { today, days, completedDays, rescue } = progress;
  const message = (title: string, body: string): PushAlertPayload => ({ title, body, url: '/?tab=challenge', tag: 'quest-challenge' });
  const run = challengeRun(progress);
  const done = days.find((d) => d.date === today)?.done ?? [];
  const todayLeft = labels(requiredItems(today).filter((key) => !done.includes(key)));
  const rescueLeft = rescue?.needed ? labels(rescue.left) : '';

  if (rescueLeft && (slot === 'morning' || !todayLeft)) {
    const extra = inChallenge(today) ? '今日の分とは別に' : '';
    return message(
      slot === 'morning' ? '🔁 きのうの分、今日なら取り返せる！' : '⏰ きのうの分は、あさ4時まで！',
      `${extra}「${rescueLeft}」をやれば、きのうも達成${run > 0 ? `。${run}日連続がつながる！` : '！'}`
    );
  }
  if (!todayLeft) return null;
  if (slot === 'evening') {
    return message(
      run > 0 ? `🔥 ${run}日連続を守ろう！` : '💪 今日の分、まだ間に合う！',
      `あと「${todayLeft}」で今日も達成。あさ4時までOK！${rescueLeft ? ` きのうの分「${rescueLeft}」も今日まで。` : ''}`
    );
  }
  const reachable = completedDays + days.filter((d) => !d.complete && d.date >= today).length;
  const next = CHALLENGE_MILESTONES.find((m) => completedDays < m.days && m.days <= reachable);
  return message(
    run > 0 ? `☀️ ${run}日連続達成中！今日も頑張ろう` : '☀️ おはよう！今日から積み上げよう',
    `今日は「${todayLeft}」。${next ? `あと${next.days - completedDays}日で+${next.points.toLocaleString()}pt！` : 'きのうの自分を超えよう！'}`
  );
}

/** 今日まだ何も記録が無く、アプリ全体の連続記録が切れそうな人の日数（切れそうでなければ 0） */
async function appStreakAtRisk(env: PushEnv, userId: string, today: string): Promise<number> {
  const user = await env.DB.prepare(
    'SELECT current_points, last_action_date, current_streak_days, inactivity_penalty_stage, penalty_base_date FROM users WHERE id = ?'
  ).bind(userId).first<PushUserRow>();
  return user ? evaluateUserPushAlerts(user, today).streakRisk?.streakDays ?? 0 : 0;
}

/** 1か月チャレンジの通知を送る。同じ端末には朝・夜それぞれ1日1回。戻り値は、アプリ全体の連続記録の警告も兼ねて届けられた端末の ID */
export async function runChallengePush(env: PushEnv, today: string, slot: PushSlot): Promise<Set<string>> {
  const streakTold = new Set<string>();
  const launch = LAUNCHES[`${today} ${slot}`];
  // 11時は LAUNCHES に載せた日だけ送る
  if (slot === 'noon' && !launch) return streakTold;
  // 最終日の分を取り返せる翌日まで
  if (!launch && !(today >= CHALLENGE.start && today <= shiftDate(CHALLENGE.end, 1))) return streakTold;
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) {
    console.error('[CHALLENGE_PUSH] VAPID keys missing; skipping', slot);
    return streakTold;
  }

  const { results: subs } = await env.DB.prepare(
    'SELECT id, user_id, endpoint, p256dh, auth, include_family_alerts FROM push_subscriptions'
  ).all<PushSubscriptionRow>();
  for (const userId of new Set(subs.map((s) => s.user_id))) {
    try {
      const payload = launch
        ? { ...launch, url: '/challenge/', tag: 'quest-challenge' }
        : buildChallengePush(await syncChallenge(env.DB, userId, today), slot);
      if (!payload) continue;
      const streakDays = !launch && slot === 'evening' ? await appStreakAtRisk(env, userId, today) : 0;
      if (streakDays > 0) payload.body += ` どれか1つやれば、毎日の記録の${streakDays}日連続も守れる！`;
      for (const sub of subs.filter((s) => s.user_id === userId)) {
        const delivered = await sendOnceWithLog(env, sub, userId, today, `challenge_${slot}`, payload, TTL_SECONDS[slot]);
        if (delivered && streakDays > 0) streakTold.add(sub.id);
      }
    } catch (err) {
      // 1人分の失敗で、ほかの人の通知と失効の予告を止めない
      console.error('[CHALLENGE_PUSH] failed', userId, err);
    }
  }
  return streakTold;
}
