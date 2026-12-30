import React, { useCallback, useEffect, useState } from 'react';
import { API_ROUTES } from '../../shared/apiRoutes';
import { CHALLENGE, CHALLENGE_ITEMS, CHALLENGE_MILESTONES, ChallengeProgress, requiredItems, shiftDate } from '../../shared/challenge';
import { TrainingMenu } from '../types';
import { ChallengeItemCard, RecordFor } from './ChallengeItemCard';
import { ChallengeStatus } from './ChallengeStatus';
import { GachaResult } from './LuckyGachaModal';
import { SuccessToast } from './SuccessToast';

interface ChallengeViewProps {
  userId: string;
  onSuccess: () => void;
  onGachaResult: (result: GachaResult) => void;
}

const menuStorageKey = (userId: string, itemKey: string): string => `challenge_menu_${userId}_${itemKey}`;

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
  const [menuIds, setMenuIds] = useState<Record<string, string | null>>(() =>
    Object.fromEntries(CHALLENGE_ITEMS.map((i) => [i.key, localStorage.getItem(menuStorageKey(userId, i.key))])));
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

  const record = async (menu: TrainingMenu, itemKey: string, recordFor: RecordFor) => {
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
    setToast(`✅「${menu.menu_name}」を${recordFor === 'advance' ? '明日の分として' : ''}記録しました！(+${data.finalEarnedPoints}pt)${data.challengeBonus > 0 ? ` 📅チャレンジボーナス+${data.challengeBonus}pt！` : ''}`);
    if (data.multiplier > 1) onGachaResult({ ...data, actionTitle: menu.menu_name });
    // 直後の再取得に失敗しても二重に記録できないよう、先に手元で済みにする
    setProgress((p) => {
      if (!p) return p;
      const filled = recordFor === 'advance' ? shiftDate(p.today, 1) : p.today;
      const usedToday = requiredItems(p.today).includes(itemKey) && !p.days.some((d) => d.date === p.today && d.done.includes(itemKey));
      return {
        ...p,
        days: p.days.map((d) => (d.date === filled && !d.done.includes(itemKey) ? { ...d, done: [...d.done, itemKey] } : d)),
        rescue: p.rescue && !usedToday ? { ...p.rescue, left: p.rescue.left.filter((key) => key !== itemKey) } : p.rescue,
      };
    });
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

  const { today, days, completedDays, awardedDays, rescue } = progress;
  const todayInfo = days.find((d) => d.date === today);
  const itemMenus = (keyword: string) => menus.filter((m) => m.menu_name.includes(keyword));
  const selectedMenu = (key: string, keyword: string) => itemMenus(keyword).find((m) => m.id === menuIds[key]) ?? itemMenus(keyword)[0];
  const itemPoints = Object.fromEntries(CHALLENGE_ITEMS.map((i) => [i.key, selectedMenu(i.key, i.keyword)?.default_points ?? 0]));
  const rescueLeft = rescue?.left ?? [];
  const rescueDate = rescue?.needed ? rescue.date : '';
  const rescueLabels = CHALLENGE_ITEMS.filter((i) => rescueLeft.includes(i.key)).map((i) => i.label).join('・');
  const doneToday = (key: string) => Boolean(todayInfo?.done.includes(key));
  // 今日も必要な種目は、今日の分を先に済ませてから「きのうの分」のボタンを出す
  const canRescue = (key: string) => rescueLeft.includes(key) && (doneToday(key) || !requiredItems(today).includes(key));
  const tomorrow = days.find((d) => d.date === shiftDate(today, 1));
  // 前借りは、きのうの取り返しが残っていないときだけ。余った1回は取り返しに先に使われるため
  const canAdvance = (key: string) => Boolean(tomorrow && requiredItems(tomorrow.date).includes(key) && !tomorrow.done.includes(key)) && !rescueDate;
  const recordFor = (key: string): RecordFor | null =>
    canRescue(key) ? 'rescue' : todayInfo && !doneToday(key) ? 'today' : canAdvance(key) ? 'advance' : null;
  const todayDone = requiredItems(today).every(doneToday);
  // きのうより前に休んだ日は、残りの日曜に4種すべてやれば1日ずつ取り返せる
  const missedCount = days.filter((d) => !d.complete && d.date < today && d.date !== rescueDate).length;
  const makeupLeft = days.filter((d) => d.restDay && d.date >= today && d.done.length < CHALLENGE_ITEMS.length).length;
  const reachable = completedDays + days.filter((d) => !d.complete && d.date >= today).length + (rescueDate ? 1 : 0) + Math.min(missedCount, makeupLeft);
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
            const canSave = d.date === rescueDate;
            const missed = d.date < today && !d.complete && !canSave;
            const tone = d.complete ? 'bg-emerald-50 border-emerald-400 text-emerald-900'
              : canSave ? 'bg-orange-50 border-orange-400 text-orange-900'
              : d.advanced ? 'bg-sky-50 border-sky-400 text-sky-900'
              : missed ? 'bg-slate-100 border-slate-300 text-slate-600'
              : d.restDay ? 'bg-rose-50 border-rose-200 text-rose-900' : 'bg-white border-slate-300 text-slate-800';
            const mark = d.madeUp || d.rescued ? '🔁' : d.complete ? '💮' : d.advanced ? '⏩' : canSave ? '⏰' : missed ? '－' : d.restDay ? '🧘' : d.done.length > 0 ? `${d.done.length}/4` : '・';
            return (
              <div
                key={d.date}
                style={i === 0 ? { gridColumnStart: new Date(`${d.date}T00:00:00Z`).getUTCDay() + 1 } : undefined}
                aria-label={`${Number(d.date.slice(8))}日 ${d.madeUp || d.rescued ? '取り返して達成' : d.complete ? '達成' : d.advanced ? '前借り済み' : canSave ? '今日中なら取り返せる' : missed ? '未達成' : d.restDay ? 'ヨガのみ' : `${d.done.length}/4`}`}
                className={`rounded-lg border py-1 ${tone} ${d.date === today ? 'ring-2 ring-sky-600' : ''}`}
              >
                <div className="text-[11px] font-bold">{Number(d.date.slice(8))}</div>
                <div className={`font-black leading-6 ${d.complete ? 'stamp-pop text-lg' : 'text-sm'}`}>{mark}</div>
              </div>
            );
          })}
        </div>
        <p className="text-xs text-slate-700">
          4つやると💮がつきます。日曜はオフ（🧘骨盤ヨガだけで💮）。できなかった種目は、翌日にもう1回やれば取り返せます（🔁）。過ぎてしまった日も、日曜に4つ全部やると1日取り返せます。予定がある日の分は、前の日に先にできます（⏩）。
          <a href="/challenge/" className="ml-1 font-bold text-sky-800 underline">目的といくら貯まるかを見る</a>
        </p>
        {rescueLabels && (
          <p className="px-3 py-2 rounded-xl bg-orange-50 border border-orange-300 text-sm font-bold text-orange-900">
            {rescue?.needed
              ? `⏰ きのうの「${rescueLabels}」が残ってるよ。今日の分とは別にやれば、きのうも達成！（あさ4時まで）`
              : `🔗 きのうの日曜が300pt未満なら、「${rescueLabels}」をもう1回ずつやって300ptに届けば「神」の連続がつながるよ（やらなくても日曜は達成）`}
            {rescue?.needed && <span className="block text-xs mt-1">{todayInfo?.restDay ? '「神」の連続もつなぐなら、その種目を2回ずつやろう。' : ''}連続記録が途切れても、7日続ければまた連続ボーナスがもらえるよ。</span>}
          </p>
        )}
        {missedCount > 0 && makeupLeft > 0 && (
          <p className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-300 text-sm font-bold text-amber-900">
            {canMakeUpToday ? '🔁 今日4つ全部やれば、休んだ日を1日取り返せる！' : `💪 まだ間に合う！ 休んだ${missedCount}日のうち${Math.min(missedCount, makeupLeft)}日は、日曜の振替で取り返せるよ`}
          </p>
        )}
      </section>

      <ChallengeStatus progress={progress} itemPoints={itemPoints} />

      <section className="p-4 rounded-2xl bg-white border border-emerald-300 shadow-md space-y-2">
        <h3 className="text-sm font-black text-emerald-900">
          {todayInfo ? '今日のメニュー' : today < CHALLENGE.start ? '1/1スタート！ 毎日のメニュー' : 'チャレンジは終了しました'}
        </h3>
        {today < CHALLENGE.start && (
          <p className="text-xs text-slate-700">1/1の分を、今日のうちに先にできます（あさ4時まで）。ポイントは今日入り、💮は1/1になるとつきます。</p>
        )}
        {tomorrow && todayDone && !rescueDate && (
          <p className="px-3 py-2 rounded-xl bg-sky-50 border border-sky-300 text-xs font-bold text-sky-900">
            {tomorrow.advanced ? '⏩ 明日の分は完了！ 明日になると💮がつくよ。' : '⏩ 明日が忙しいなら、明日の分を先にやっておけるよ（1日分だけ）。'}
            連続記録は前借りできないので、明日も何か1つ記録しよう。
          </p>
        )}
        <div className="space-y-2">
          {CHALLENGE_ITEMS.map((i) => (
            <ChallengeItemCard
              key={i.key}
              label={todayInfo?.restDay && i.key !== 'yoga' ? `${i.label}（${canMakeUpToday ? '振替' : '自由'}）` : i.label}
              icon={i.icon}
              menus={itemMenus(i.keyword)}
              done={todayInfo ? doneToday(i.key) : Boolean(tomorrow?.done.includes(i.key))}
              recordFor={recordFor(i.key)}
              menu={selectedMenu(i.key, i.keyword)}
              onSelect={(menuId) => {
                setMenuIds((ids) => ({ ...ids, [i.key]: menuId }));
                localStorage.setItem(menuStorageKey(userId, i.key), menuId);
              }}
              onRecord={(menu) => record(menu, i.key, recordFor(i.key) ?? 'today')}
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
