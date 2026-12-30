import type { D1Database } from '@cloudflare/workers-types';
import { CHALLENGE, inChallenge, lentLogs, shiftDate } from '../shared/challenge';

/** 1種類の連続について、取り返しの結果 */
export interface RescuedStreak {
  /** きのうまでの連続日数。0 は取り返しなし */
  run: number;
  /** きのうに回した分を除いても、今日が基準に届いているか */
  todayReached: boolean;
}

export interface StreakRescue {
  lentPoints: number;
  daily: RescuedStreak;
  mid: RescuedStreak;
  god: RescuedStreak;
}

const NOT_RESCUED: RescuedStreak = { run: 0, todayReached: false };
export const NO_RESCUE: StreakRescue = { lentPoints: 0, daily: NOT_RESCUED, mid: NOT_RESCUED, god: NOT_RESCUED };

const HISTORY_DAYS = 120;
const LOGICAL_DATE = "date(datetime(created_at, '+5 hours'))";

/**
 * チャレンジ期間中、きのう無かった種目を今日2回目としてやった分を「きのうの点」とみなし、
 * それで基準に届いた連続だけ、きのうまでの日数を記録から計算し直す。
 */
export async function findStreakRescue(
  db: D1Database,
  userId: string,
  today: string,
  thresholds: { mid: number; god: number }
): Promise<StreakRescue> {
  const yesterday = shiftDate(today, -1);
  if (!inChallenge(yesterday)) return NO_RESCUE;

  const trainingSince = async (from: string) => (await db.prepare(
    `SELECT ${LOGICAL_DATE} AS date, title_or_menu AS title, COALESCE(base_points, earned_points) AS points
     FROM action_logs WHERE user_id = ? AND category = 'training' AND created_at >= datetime(?, '-1 day')
     ORDER BY created_at, id`
  ).bind(userId, from).all<{ date: string; title: string; points: number }>()).results;
  const sum = (logs: Array<{ points: number }>) => logs.reduce((total, l) => total + l.points, 0);

  const lentToday = lentLogs(await trainingSince(yesterday), today);
  if (lentToday.length === 0) return NO_RESCUE;

  const { results: rows } = await db.prepare(
    `SELECT ${LOGICAL_DATE} AS date, SUM(COALESCE(base_points, earned_points)) AS points
     FROM action_logs WHERE user_id = ? AND created_at >= datetime(?, '-1 day')
     AND category NOT IN ('bonus', 'parent_adjustment') GROUP BY 1`
  ).bind(userId, shiftDate(today, -HISTORY_DAYS)).all<{ date: string; points: number }>();
  const own = new Map(rows.map((r) => [r.date, r.points]));
  const training = await trainingSince(CHALLENGE.start);

  /**
   * その日の点 = 記録の点 − 前の日に回した分 ＋ 次の日から受けた分。
   * 回すのは、前の日が基準に足りず、回せば届くときだけ。記録が無い日は -1 とし、threshold 0 で「何か記録した日」を表す。
   */
  const rescued = (threshold: number): RescuedStreak => {
    const points = new Map(own);
    const reached = (date: string) => (points.get(date) ?? -1) >= threshold;
    let rescuedToday = false;
    for (let date = shiftDate(CHALLENGE.start, 1); date <= today; date = shiftDate(date, 1)) {
      const prev = shiftDate(date, -1);
      const lent = lentLogs(training, date);
      const filled = (points.get(prev) ?? 0) + sum(lent);
      if (lent.length === 0 || reached(prev) || filled < threshold) continue;
      points.set(prev, filled);
      points.set(date, (points.get(date) ?? 0) - sum(lent));
      rescuedToday = date === today;
    }
    if (!rescuedToday) return NOT_RESCUED;
    let run = 0;
    while (reached(shiftDate(yesterday, -run))) run++;
    return { run, todayReached: reached(today) };
  };
  return { lentPoints: sum(lentToday), daily: rescued(0), mid: rescued(thresholds.mid), god: rescued(thresholds.god) };
}

/** 取り返した日に本来出ていた連続ボーナスを、支払済みとの差額で付与する */
export async function payRescuedBonus(db: D1Database, userId: string, yesterday: string, target: number, retries = 2): Promise<void> {
  const prefix = `log_rescue_${userId}_${yesterday}_`;
  const { results } = await db.prepare(
    `SELECT id, title_or_menu AS title, earned_points AS points FROM action_logs
     WHERE user_id = ? AND category = 'bonus' AND created_at >= datetime(?, '-1 day')
     AND (${LOGICAL_DATE} = ? OR substr(id, 1, ?) = ?)`
  ).bind(userId, yesterday, yesterday, prefix.length, prefix).all<{ id: string; title: string; points: number }>();
  // 通常の連続ボーナスは他のボーナスと1行にまとまるため、題名の内訳から連続分だけを読む。
  // 同じ日の log_rescue_ は、別の日の分なので数えない。
  const paid = results.reduce((sum, r) => {
    if (r.id.startsWith(prefix)) return sum + r.points;
    return sum + Number(r.title.match(/【ストリークボーナス】.*?ステップアップ＋(\d+)pt/)?.[1] ?? 0);
  }, 0);
  const points = target - paid;
  if (points <= 0) return;

  // 読んだ後に別の記録が先に払っていたら、払わずに読み直す
  const rescuePaid = results.filter((r) => r.id.startsWith(prefix)).reduce((sum, r) => sum + r.points, 0);
  const unchanged = '(SELECT COALESCE(SUM(earned_points), 0) FROM action_logs WHERE user_id = ? AND category = \'bonus\' AND substr(id, 1, ?) = ?) = ?';
  const guard = [userId, prefix.length, prefix, rescuePaid];
  const [credit] = await db.batch([
    db.prepare(`UPDATE users SET current_points = current_points + ? WHERE id = ? AND ${unchanged}`).bind(points, userId, ...guard),
    db.prepare(
      `INSERT INTO action_logs (id, user_id, category, title_or_menu, review_text, earned_points, base_points, status, created_at)
       SELECT ?, ?, 'bonus', ?, ?, ?, 0, 'approved', datetime('now') WHERE ${unchanged}`
    ).bind(`${prefix}${target}`, userId, `【⏰きのうの連続ボーナス＋${points}pt！】`, '翌日に取り返して、連続記録がつながりました！', points, ...guard),
  ]);
  if (!credit.meta.changes && retries > 0) await payRescuedBonus(db, userId, yesterday, target, retries - 1);
}
