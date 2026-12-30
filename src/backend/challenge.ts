import type { D1Database } from '@cloudflare/workers-types';
import { CHALLENGE, CHALLENGE_ITEMS, CHALLENGE_MILESTONES, ChallengeProgress, buildChallengeDays, eveLogs, findRescue, inChallenge, lentLogs, shiftDate } from '../shared/challenge';

/**
 * 運動ログから達成日を集計し、未付与の節目ボーナスを付与する。
 * ログIDを「チャレンジ×ユーザー×節目」で固定し、加算と記録を1トランザクションにして二重付与を防ぐ。
 */
export async function syncChallenge(
  db: D1Database,
  userId: string,
  today: string
): Promise<ChallengeProgress & { newBonus: number }> {
  const bonusId = (days: number) => `log_challenge_${CHALLENGE.id}_${userId}_${days}`;
  const { results: logs } = await db.prepare(
    `SELECT date(datetime(created_at, '+5 hours')) AS date, title_or_menu AS title, earned_points AS points FROM action_logs
     WHERE user_id = ? AND category = 'training'
     AND created_at >= datetime(?, '-2 days') AND created_at < datetime(?, '+2 days')`
  ).bind(userId, CHALLENGE.start, CHALLENGE.end).all<{ date: string; title: string; points: number }>();

  const days = buildChallengeDays(logs, today);
  const completedDays = days.filter((d) => d.complete).length;
  const reached = CHALLENGE_MILESTONES.filter((m) => completedDays >= m.days);

  const { results: paidRows } = await db.prepare(
    `SELECT id FROM action_logs WHERE id IN (${CHALLENGE_MILESTONES.map(() => '?').join(',')})`
  ).bind(...CHALLENGE_MILESTONES.map((m) => bonusId(m.days))).all<{ id: string }>();
  const paid = new Set(paidRows.map((r) => r.id));

  let newBonus = 0;
  for (const m of reached.filter((r) => !paid.has(bonusId(r.days)))) {
    const id = bonusId(m.days);
    const [credit] = await db.batch([
      db.prepare(
        'UPDATE users SET current_points = current_points + ? WHERE id = ? AND NOT EXISTS (SELECT 1 FROM action_logs WHERE id = ?)'
      ).bind(m.points, userId, id),
      db.prepare(
        `INSERT OR IGNORE INTO action_logs (id, user_id, category, title_or_menu, review_text, earned_points, base_points, status, created_at)
         VALUES (?, ?, 'bonus', ?, ?, ?, 0, 'approved', datetime('now'))`
      ).bind(id, userId, `【📅チャレンジ${m.days}日達成＋${m.points}pt！】`, `${CHALLENGE.title}の達成ボーナスです！`, m.points),
    ]);
    if (credit.meta.changes) newBonus += m.points;
    paid.add(id);
  }

  const awarded = CHALLENGE_MILESTONES.filter((m) => paid.has(bonusId(m.days)));
  const recorded = [
    ...logs.filter((l) => inChallenge(l.date) && CHALLENGE_ITEMS.some((i) => l.title.includes(i.keyword))),
    ...eveLogs(logs), // 開始前日に 1/1 の分を前借りした記録
    ...lentLogs(logs, shiftDate(CHALLENGE.end, 1)), // 最終日の分を翌日に取り返した記録
  ];

  return {
    today,
    days,
    completedDays,
    awardedDays: awarded.map((m) => m.days),
    rescue: findRescue(days, logs, today),
    earnedPoints: [...recorded, ...awarded].reduce((sum, x) => sum + x.points, 0),
    newBonus,
  };
}
