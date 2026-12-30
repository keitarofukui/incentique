import React, { useCallback, useEffect, useState } from 'react';
import { API_ROUTES } from '../../shared/apiRoutes';
import { CHALLENGE, CHALLENGE_ITEMS, CHALLENGE_MILESTONES, ChallengeProgress } from '../../shared/challenge';
import { TrainingMenu } from '../types';
import { ChallengeItemCard } from './ChallengeItemCard';
import { GachaResult } from './LuckyGachaModal';
import { SuccessToast } from './SuccessToast';

interface ChallengeViewProps {
  userId: string;
  onSuccess: () => void;
  onGachaResult: (result: GachaResult) => void;
}

const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];

/** 失敗時はサーバーの原文を含むエラーを投げる */
async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) throw new Error(`(${res.status}) ${await res.text()}`);
  return res.json();
}

interface RecordResponse extends Omit<GachaResult, 'actionTitle'> {
  challengeBonus: number;
}

export const ChallengeView: React.FC<ChallengeViewProps> = ({ userId, onSuccess, onGachaResult }) => {
  const [progress, setProgress] = useState<ChallengeProgress | null>(null);
  const [menus, setMenus] = useState<TrainingMenu[]>([]);
  const [error, setError] = useState<string>('');
  const [toast, setToast] = useState<string>('');

  const loadProgress = useCallback(async () => {
    const data = await requestJson<{ progress: ChallengeProgress }>(`${API_ROUTES.CHALLENGE}/${encodeURIComponent(userId)}`);
    setProgress(data.progress);
  }, [userId]);

  const reportError = (label: string, e: unknown) => {
    console.error('[CHALLENGE]', label, e);
    setError(`${label}: ${e instanceof Error ? e.message : String(e)}`);
  };

  useEffect(() => {
    loadProgress().catch((e) => reportError('カレンダーを読み込めませんでした', e));
    requestJson<{ menus: TrainingMenu[] }>('/api/training-menus')
      .then((data) => setMenus(data.menus))
      .catch((e) => reportError('動画メニューを読み込めませんでした', e));
  }, [loadProgress]);

  const record = async (menu: TrainingMenu, itemKey: string) => {
    setError('');
    let data: RecordResponse;
    try {
      data = await requestJson<RecordResponse>('/api/action-logs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, category: 'training', titleOrMenu: menu.menu_name, earnedPoints: menu.default_points }),
      });
    } catch (e) {
      reportError('記録できませんでした', e);
      return;
    }
    setToast(`✅「${menu.menu_name}」を記録しました！(+${data.finalEarnedPoints}pt)${data.challengeBonus > 0 ? ` 📅チャレンジボーナス+${data.challengeBonus}pt！` : ''}`);
    if (data.multiplier > 1) onGachaResult({ ...data, actionTitle: menu.menu_name });
    // 直後の再取得に失敗しても二重に記録できないよう、先に手元で済みにする
    setProgress((p) => p && { ...p, days: p.days.map((d) => (d.date === p.today ? { ...d, done: [...d.done, itemKey] } : d)) });
    onSuccess();
    try {
      await loadProgress();
    } catch (e) {
      reportError('記録は完了しましたが、カレンダーを更新できませんでした', e);
    }
  };

  // 記録ボタンは画面の下のほうにあるため、どこを見ていても気づくよう下部に固定する
  const errorBox = error && (
    <div role="alert" className="fixed inset-x-4 bottom-5 z-[45] max-w-md mx-auto p-4 rounded-2xl bg-rose-50 border-2 border-rose-400 shadow-2xl text-rose-900 text-sm break-all flex items-start gap-2">
      <span className="flex-1">{error}</span>
      <button type="button" onClick={() => setError('')} className="font-black shrink-0">閉じる</button>
    </div>
  );
  if (!progress) return errorBox || <p className="p-4 text-sm text-slate-700">読み込み中…</p>;

  const { today, days, completedDays, awardedDays } = progress;
  const todayInfo = days.find((d) => d.date === today);
  // 休んだ日は、残りの日曜に4種すべてやれば1日ずつ取り返せる
  const missedCount = days.filter((d) => !d.complete && d.date < today).length;
  const makeupLeft = days.filter((d) => d.restDay && d.date >= today && d.done.length < CHALLENGE_ITEMS.length).length;
  const reachable = completedDays + days.filter((d) => !d.complete && d.date >= today).length + Math.min(missedCount, makeupLeft);
  const canMakeUpToday = Boolean(todayInfo?.restDay && todayInfo.done.length < CHALLENGE_ITEMS.length) && missedCount > 0;
  const next = CHALLENGE_MILESTONES.find((m) => completedDays < m.days);
  const goalText = !next ? '：全部達成！'
    : next.days > reachable ? ''
    : `：あと${next.days - completedDays}日で+${next.points.toLocaleString()}pt`;

  return (
    <div className="max-w-2xl mx-auto space-y-3" onPointerDown={() => setToast('')}>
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
            const mark = d.madeUp ? '🔁' : d.complete ? '✅' : missed ? '－' : d.restDay ? '🧘' : d.done.length > 0 ? `${d.done.length}/4` : '・';
            return (
              <div
                key={d.date}
                style={i === 0 ? { gridColumnStart: new Date(`${d.date}T00:00:00Z`).getUTCDay() + 1 } : undefined}
                aria-label={`${Number(d.date.slice(8))}日 ${d.madeUp ? '振替で達成' : d.complete ? '達成' : missed ? '未達成' : d.restDay ? 'ヨガのみ' : `${d.done.length}/4`}`}
                className={`rounded-lg border py-1 ${tone} ${d.date === today ? 'ring-2 ring-sky-600' : ''}`}
              >
                <div className="text-[11px] font-bold">{Number(d.date.slice(8))}</div>
                <div className="text-sm font-black leading-5">{mark}</div>
              </div>
            );
          })}
        </div>
        <p className="text-xs text-slate-700">
          日曜はオフ（🧘骨盤ヨガだけで達成）。日曜に4つ全部やると、休んだ日を1日取り返せます（🔁）。
        </p>
        {missedCount > 0 && makeupLeft > 0 && (
          <p className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-300 text-sm font-bold text-amber-900">
            {canMakeUpToday ? '🔁 今日4つ全部やれば、休んだ日を1日取り返せる！' : `💪 まだ間に合う！ 休んだ${missedCount}日のうち${Math.min(missedCount, makeupLeft)}日は、日曜の振替で取り返せるよ`}
          </p>
        )}
      </section>

      <section className="p-4 rounded-2xl bg-white border border-emerald-300 shadow-md space-y-2">
        <h3 className="text-sm font-black text-emerald-900">
          {todayInfo ? '今日のメニュー' : today < CHALLENGE.start ? '1/1スタート！ 毎日のメニュー' : 'チャレンジは終了しました'}
        </h3>
        <div className="space-y-2">
          {CHALLENGE_ITEMS.map((i) => (
            <ChallengeItemCard
              key={i.key}
              label={todayInfo?.restDay && i.key !== 'yoga' ? `${i.label}（${canMakeUpToday ? '振替' : '自由'}）` : i.label}
              icon={i.icon}
              menus={menus.filter((m) => m.menu_name.includes(i.keyword))}
              done={Boolean(todayInfo?.done.includes(i.key))}
              canRecord={Boolean(todayInfo)}
              storageKey={`challenge_menu_${userId}_${i.key}`}
              onRecord={(menu) => record(menu, i.key)}
            />
          ))}
        </div>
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
      {/* 末尾に置く：先頭だと表示・消去のたびに space-y の余白で画面がずれる */}
      <SuccessToast message={toast} />
      {errorBox}
    </div>
  );
};
