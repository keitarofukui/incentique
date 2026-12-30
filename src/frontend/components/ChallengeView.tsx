import React, { useEffect, useState } from 'react';
import { API_ROUTES } from '../../shared/apiRoutes';
import { CHALLENGE, CHALLENGE_ITEMS, CHALLENGE_MILESTONES, ChallengeProgress } from '../../shared/challenge';

interface ChallengeViewProps {
  userId: string;
  onNavigate: (tab: string) => void;
}

const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];

export const ChallengeView: React.FC<ChallengeViewProps> = ({ userId, onNavigate }) => {
  const [progress, setProgress] = useState<ChallengeProgress | null>(null);
  const [error, setError] = useState<string>('');

  useEffect(() => {
    let stale = false;
    const load = async () => {
      setProgress(null);
      setError('');
      try {
        const res = await fetch(`${API_ROUTES.CHALLENGE}/${encodeURIComponent(userId)}`);
        if (!res.ok) {
          const body = await res.text();
          console.error('[CHALLENGE] failed', res.status, body);
          if (!stale) setError(`読み込みに失敗しました (${res.status}): ${body}`);
          return;
        }
        const data: { progress: ChallengeProgress } = await res.json();
        if (!stale) setProgress(data.progress);
      } catch (e) {
        console.error('[CHALLENGE] network error', e);
        if (!stale) setError('通信に失敗しました。開き直してください。');
      }
    };
    load();
    return () => { stale = true; };
  }, [userId]);

  if (error) return <p role="alert" className="p-4 rounded-2xl bg-rose-50 border border-rose-300 text-rose-900 text-sm break-all">{error}</p>;
  if (!progress) return <p className="p-4 text-sm text-slate-700">読み込み中…</p>;

  const { today, days, completedDays, awardedDays } = progress;
  const todayInfo = days.find((d) => d.date === today);
  // 休んだ日があると届かなくなる節目（31日）は「次の目標」に出さない
  const reachable = completedDays + days.filter((d) => !d.complete && d.date >= today).length;
  const next = CHALLENGE_MILESTONES.find((m) => completedDays < m.days);
  const goalText = !next ? '：全部達成！'
    : next.days > reachable ? ''
    : `：あと${next.days - completedDays}日で+${next.points.toLocaleString()}pt`;

  return (
    <div className="max-w-2xl mx-auto space-y-3">
      <section className="p-4 rounded-2xl bg-white border border-sky-300 shadow-md space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-black text-sky-900">📅 {CHALLENGE.title}</h2>
          <span className="text-sm font-black text-amber-800 shrink-0">{completedDays} / {days.length}日</span>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center">
          {WEEKDAYS.map((w) => <div key={w} className="text-[11px] font-bold text-slate-700">{w}</div>)}
          {days.map((d, i) => {
            const missed = d.date < today && !d.complete;
            const tone = d.complete ? 'bg-emerald-50 border-emerald-400 text-emerald-900'
              : missed ? 'bg-slate-100 border-slate-300 text-slate-600'
              : d.restDay ? 'bg-rose-50 border-rose-200 text-rose-900' : 'bg-white border-slate-300 text-slate-800';
            const mark = d.complete ? '✅' : missed ? '－' : d.restDay ? '🧘' : d.done.length > 0 ? `${d.done.length}/4` : '・';
            return (
              <div
                key={d.date}
                style={i === 0 ? { gridColumnStart: new Date(`${d.date}T00:00:00Z`).getUTCDay() + 1 } : undefined}
                aria-label={`${Number(d.date.slice(8))}日 ${d.complete ? '達成' : missed ? '未達成' : d.restDay ? 'ヨガのみ' : `${d.done.length}/4`}`}
                className={`rounded-lg border py-1 ${tone} ${d.date === today ? 'ring-2 ring-sky-600' : ''}`}
              >
                <div className="text-[11px] font-bold">{Number(d.date.slice(8))}</div>
                <div className="text-sm font-black leading-5">{mark}</div>
              </div>
            );
          })}
        </div>
        <p className="text-xs text-slate-700">
          日曜はオフ（🧘骨盤ヨガだけで達成）。日曜も「神」の連続を続けるには、1日の素点が合計300pt必要です。
        </p>
      </section>

      <section className="p-4 rounded-2xl bg-white border border-emerald-300 shadow-md space-y-2">
        <h3 className="text-sm font-black text-emerald-900">
          {todayInfo ? '今日のメニュー' : today < CHALLENGE.start ? '1/1スタート！ 毎日のメニュー' : 'チャレンジは終了しました'}
        </h3>
        <div className="grid grid-cols-2 gap-2">
          {CHALLENGE_ITEMS.filter((i) => !todayInfo?.restDay || i.key === 'yoga').map((i) => (
            <div key={i.key} className="px-3 py-2 rounded-xl border border-slate-300 text-sm font-bold text-slate-900">
              {todayInfo?.done.includes(i.key) ? '✅' : i.icon} {i.label}
            </div>
          ))}
        </div>
        {todayInfo && !todayInfo.complete && (
          <button type="button" onClick={() => onNavigate('training')} className="w-full py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white keep-white text-sm font-black">
            トレーニングを記録する
          </button>
        )}
      </section>

      <section className="p-4 rounded-2xl bg-white border border-amber-300 shadow-md space-y-2">
        <h3 className="text-sm font-black text-amber-900">
          達成ボーナス（合計+10,000pt）{goalText}
        </h3>
        <div className="grid grid-cols-4 gap-1.5 text-center">
          {CHALLENGE_MILESTONES.map((m) => (
            <div key={m.days} className={`py-1.5 rounded-lg border ${awardedDays.includes(m.days) ? 'bg-emerald-50 border-emerald-400 text-emerald-900' : 'bg-amber-50 border-amber-300 text-amber-900'}`}>
              <div className="text-[11px] font-bold">{awardedDays.includes(m.days) ? '✅ ' : ''}{m.days}日</div>
              <div className="text-xs font-black">+{m.points.toLocaleString()}</div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
