import React from 'react';
import { CHALLENGE, CHALLENGE_MILESTONES, ChallengeProgress, requiredItems } from '../../shared/challenge';

interface ChallengeStatusProps {
  progress: ChallengeProgress;
  /** 種目ごとの、いま選んでいるメニューの素点 */
  itemPoints: Record<string, number>;
}

/** 貯まったポイントと、このまま毎日達成した場合の見込み */
export const ChallengeStatus: React.FC<ChallengeStatusProps> = ({ progress, itemPoints }) => {
  const { today, days, completedDays, awardedDays, earnedPoints, rescue } = progress;
  const rescuing = Boolean(rescue?.needed && rescue.left.length > 0);
  const sumPoints = (keys: string[]) => keys.reduce((sum, key) => sum + (itemPoints[key] ?? 0), 0);
  const ahead = days.filter((d) => d.date >= today);
  const expectedDays = completedDays + ahead.filter((d) => !d.complete).length + (rescuing ? 1 : 0);
  const expected = earnedPoints
    + ahead.reduce((sum, d) => sum + sumPoints(requiredItems(d.date).filter((key) => !d.done.includes(key))), 0)
    + (rescuing && rescue ? sumPoints(rescue.left) : 0)
    + CHALLENGE_MILESTONES.filter((m) => m.days <= expectedDays && !awardedDays.includes(m.days)).reduce((sum, m) => sum + m.points, 0);

  // 今日がまだ途中なら、きのうまでの連続を数える。きのうの分が取り返せる間は、途切れる前の日数を見せる
  const settled = days.filter((d) => (rescuing && rescue ? d.date < rescue.date : d.date < today || (d.date === today && d.complete)));
  const run = settled.length - 1 - settled.map((d) => d.complete).lastIndexOf(false);
  const todayInfo = days.find((d) => d.date === today);
  const todayLeft = todayInfo ? requiredItems(today).filter((key) => !todayInfo.done.includes(key)) : [];
  const message = today < CHALLENGE.start ? '1/1からスタート。毎日やりきると、ここまで貯まるよ！'
    : !todayInfo ? 'おつかれさま！ 1か月の成果だよ'
    : todayLeft.length > 0 ? `今日はあと${todayLeft.length}つで💮（+${sumPoints(todayLeft)}pt）`
    : '今日は達成！ この調子で明日も💮をつけよう';

  return (
    <section className="p-4 rounded-2xl bg-white border border-amber-300 shadow-md space-y-3">
      <h3 className="text-sm font-black text-amber-900">💰 この企画で貯まったポイント</h3>
      <div className="flex items-end justify-between gap-2">
        <div>
          <div className="text-2xl font-black text-amber-800">{earnedPoints.toLocaleString()}<span className="text-sm">pt</span></div>
          <div className="text-[11px] font-bold text-slate-700">いままで</div>
        </div>
        {ahead.length > 0 && (
          <div className="text-right">
            <div className="text-2xl font-black text-emerald-800">{expected.toLocaleString()}<span className="text-sm">pt</span></div>
            <div className="text-[11px] font-bold text-slate-700">{today < CHALLENGE.start ? '毎日やりきると' : 'このまま毎日続けると'}</div>
          </div>
        )}
      </div>
      <div className="h-3 rounded-full bg-slate-200 overflow-hidden" aria-hidden="true">
        <div className="h-full bg-amber-500" style={{ width: `${expected > 0 ? (earnedPoints / expected) * 100 : 0}%` }} />
      </div>
      <div className="grid grid-cols-2 gap-2 text-center text-sm font-black">
        <div className="py-1.5 rounded-lg bg-emerald-50 border border-emerald-300 text-emerald-900">💮 達成 {completedDays}日</div>
        <div className="py-1.5 rounded-lg bg-orange-50 border border-orange-300 text-orange-900">🔥 連続 {run}日</div>
      </div>
      <p className="text-sm font-bold text-slate-800">{message}</p>
      <p className="text-[11px] text-slate-700">4種目の記録と達成ボーナスの合計です。連続記録や1日300pt突破のボーナスは、これとは別にもらえます。</p>
    </section>
  );
};
