import React, { useState, useEffect, useCallback } from 'react';
import { Bell, BellOff, Send, AlertCircle, CheckCircle2, Smartphone } from 'lucide-react';
import {
  detectPushSupport,
  fetchPushStatus,
  sendTestPush,
  subscribePush,
  unsubscribePush,
  updatePushPreferences,
} from './pushClient';

interface PushNotificationCardProps {
  userId: string;
  mode: 'user' | 'parent';
  refreshKey?: number;
  onStatusChanged?: () => void;
}

export const PushNotificationCard: React.FC<PushNotificationCardProps> = ({ userId, mode, refreshKey, onStatusChanged }) => {
  const [support, setSupport] = useState(() => detectPushSupport());
  const [subscribed, setSubscribed] = useState(false);
  const [includeFamily, setIncludeFamily] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const isParent = mode === 'parent';

  const refreshStatus = useCallback(async () => {
    const info = detectPushSupport();
    setSupport(info);
    if (!info.supported || !userId) {
      setSubscribed(false);
      setIncludeFamily(false);
      return;
    }
    try {
      const st = await fetchPushStatus(userId);
      setSubscribed(st.subscribed);
      setIncludeFamily(st.includeFamilyAlerts);
    } catch (err) {
      console.error('[PUSH_CARD] status error', err);
      setErrorMsg(err instanceof Error ? err.message : '通知状態の確認に失敗しました');
    }
  }, [userId]);

  useEffect(() => {
    setNotice('');
    setErrorMsg('');
    refreshStatus();
  }, [refreshStatus, refreshKey]);

  const handleToggle = async () => {
    if (busy || !userId) return;
    setBusy(true);
    setErrorMsg('');
    setNotice('');
    try {
      if (subscribed) {
        await unsubscribePush();
        setSubscribed(false);
        setIncludeFamily(false);
        setNotice('この端末のプッシュ通知をOFFにしました。');
      } else {
        const res = await subscribePush(userId, isParent ? includeFamily : undefined);
        setSubscribed(res.subscribed);
        setIncludeFamily(res.includeFamilyAlerts);
        setNotice('通知をONにしました！毎日20:00のピンチと、1か月チャレンジの応援をお知らせします。');
      }
      setSupport(detectPushSupport());
      onStatusChanged?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '通知設定の変更に失敗しました');
    } finally {
      setBusy(false);
    }
  };

  const handleFamilyChange = async (checked: boolean) => {
    if (busy || !subscribed) return;
    setBusy(true);
    setErrorMsg('');
    setNotice('');
    try {
      const updated = await updatePushPreferences(userId, checked);
      setIncludeFamily(updated);
      setNotice(updated ? '家族全員のピンチ通知をONにしました。' : '本人のピンチ通知のみに変更しました。');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '通知設定の更新に失敗しました');
    } finally {
      setBusy(false);
    }
  };

  const handleTest = async () => {
    if (busy || !subscribed) return;
    setBusy(true);
    setErrorMsg('');
    setNotice('');
    try {
      await sendTestPush(userId);
      setNotice('テスト通知を送信しました！数秒以内に端末へ届きます。');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'テスト通知の送信に失敗しました');
    } finally {
      setBusy(false);
    }
  };

  const cardCls = isParent
    ? 'glass-card p-6 rounded-3xl space-y-4 border border-sky-500/30 bg-slate-900/60 shadow-2xl'
    : 'bg-white border border-sky-200 rounded-3xl p-4 sm:p-5 shadow-sm space-y-3';
  const titleCls = isParent ? 'text-lg font-extrabold text-white' : 'text-sm sm:text-base font-black text-slate-900';
  const subCls = isParent ? 'text-xs text-slate-300' : 'text-xs text-slate-600';

  return (
    <div className={cardCls}>
      <div className={`flex flex-wrap items-center justify-between gap-2 ${isParent ? 'border-b border-slate-800 pb-3' : ''}`}>
        <div>
          <h3 className={`${titleCls} flex items-center gap-2`}>
            <Bell className={`w-5 h-5 ${isParent ? 'text-sky-400' : 'text-sky-700'}`} aria-hidden="true" />
            <span>連続ピンチ・失効のプッシュ通知</span>
          </h3>
          <p className={`${subCls} mt-0.5`}>
            毎日 20:00 に、連続記録が途切れそうな時や翌朝4時にポイント失効が迫っている時にお知らせします。1か月チャレンジ中（1/1〜1/31）は、朝7:00の応援と 20:00 の残り種目も届きます。
          </p>
        </div>
        <span
          className={`px-2.5 py-1 rounded-full text-xs font-black border shrink-0 ${
            subscribed
              ? isParent ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' : 'bg-emerald-50 text-emerald-800 border-emerald-300'
              : isParent ? 'bg-slate-800 text-slate-300 border-slate-700' : 'bg-slate-100 text-slate-700 border-slate-300'
          }`}
        >
          {subscribed ? '🔔 通知ON' : '🔕 通知OFF'}
        </span>
      </div>

      {support.needsIosHomeScreen ? (
        <div className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${isParent ? 'bg-amber-500/10 border-amber-500/30 text-amber-200' : 'bg-amber-50 border-amber-300 text-amber-900'}`}>
          <Smartphone className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>iPhone / iPad で通知を受け取るには、Safari の共有ボタン（□↑）→「ホーム画面に追加」してから、ホーム画面のアイコンより開いて ON にしてください。</span>
        </div>
      ) : !support.supported ? (
        <div className={`p-3 rounded-xl border text-xs ${isParent ? 'bg-slate-800/80 border-slate-700 text-slate-300' : 'bg-slate-50 border-slate-200 text-slate-600'}`}>
          このブラウザではプッシュ通知に対応していません（Chrome / Safari / Edge 等で開いてください）。
        </div>
      ) : (
        <div className="space-y-3">
          {support.permission === 'denied' && (
            <div className={`p-3 rounded-xl border text-xs ${isParent ? 'bg-rose-500/10 border-rose-500/30 text-rose-200' : 'bg-rose-50 border-rose-300 text-rose-900'}`}>
              ブラウザ側で通知がブロックされています。アドレスバー左のアイコンや端末の設定から「通知を許可」に変更してください。
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy || !userId}
              onClick={handleToggle}
              className={`px-4 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 transition-all disabled:opacity-50 ${
                subscribed
                  ? isParent ? 'bg-slate-700 hover:bg-slate-600 text-white' : 'bg-slate-200 hover:bg-slate-300 text-slate-900'
                  : 'bg-sky-700 hover:bg-sky-800 text-white keep-white shadow-sm'
              }`}
            >
              {subscribed ? <BellOff className="w-4 h-4" aria-hidden="true" /> : <Bell className="w-4 h-4" aria-hidden="true" />}
              <span>{busy ? '処理中...' : subscribed ? 'この端末の通知をOFFにする' : '通知をONにする'}</span>
            </button>

            {subscribed && (
              <button
                type="button"
                disabled={busy}
                onClick={handleTest}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold border flex items-center gap-1.5 disabled:opacity-50 ${
                  isParent ? 'bg-slate-800 hover:bg-slate-700 text-sky-300 border-sky-500/40' : 'bg-sky-50 hover:bg-sky-100 text-sky-800 border-sky-300'
                }`}
              >
                <Send className="w-3.5 h-3.5" aria-hidden="true" />
                <span>テスト通知を送る</span>
              </button>
            )}
          </div>

          {isParent && subscribed && (
            <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-200">
              <input
                type="checkbox"
                checked={includeFamily}
                disabled={busy}
                onChange={(e) => handleFamilyChange(e.target.checked)}
                className="w-4 h-4 rounded border-slate-600 text-sky-500 focus:ring-sky-500"
              />
              <span>家族全員の連続ピンチ・失効予告もこの端末にまとめて受け取る</span>
            </label>
          )}
        </div>
      )}

      {notice && (
        <div className={`p-2.5 rounded-xl border text-xs font-bold flex items-center gap-2 ${isParent ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300' : 'bg-emerald-50 border-emerald-300 text-emerald-900'}`}>
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}
      {errorMsg && (
        <div className={`p-2.5 rounded-xl border text-xs font-bold flex items-center gap-2 ${isParent ? 'bg-rose-500/10 border-rose-500/30 text-rose-300' : 'bg-rose-50 border-rose-300 text-rose-900'}`}>
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{errorMsg}</span>
        </div>
      )}
    </div>
  );
};
