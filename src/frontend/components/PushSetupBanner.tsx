import React, { useState, useEffect } from 'react';
import { Bell, X, Send, CheckCircle2, AlertCircle, Smartphone } from 'lucide-react';
import { detectPushSupport, fetchPushStatus, subscribePush, sendTestPush } from './pushClient';

interface PushSetupBannerProps {
  userId: string;
  refreshKey: number;
  onSubscribed: () => void;
}

function readDismissed(userId: string): boolean {
  try {
    return typeof sessionStorage !== 'undefined' && sessionStorage.getItem(`push_banner_dismissed_${userId}`) === '1';
  } catch (err) {
    console.error('[PUSH_BANNER] storage read error', err);
    return false;
  }
}

export const PushSetupBanner: React.FC<PushSetupBannerProps> = ({ userId, refreshKey, onSubscribed }) => {
  const [support, setSupport] = useState(() => detectPushSupport());
  const [checking, setChecking] = useState(true);
  const [subscribed, setSubscribed] = useState(false);
  const [justCompleted, setJustCompleted] = useState(false);
  const [dismissed, setDismissed] = useState(() => readDismissed(userId));
  const [busy, setBusy] = useState(false);
  const [testNotice, setTestNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    let active = true;
    const info = detectPushSupport();
    setSupport(info);
    setDismissed(readDismissed(userId));
    setTestNotice('');
    setErrorMsg('');
    if (!info.supported || !userId) {
      setSubscribed(false);
      setChecking(false);
      return;
    }
    setChecking(true);
    fetchPushStatus(userId)
      .then((st) => {
        if (active) setSubscribed(st.subscribed);
      })
      .catch((err) => {
        console.error('[PUSH_BANNER] status error', err);
      })
      .finally(() => {
        if (active) setChecking(false);
      });
    return () => { active = false; };
  }, [userId, refreshKey]);

  const handleDismiss = () => {
    if (justCompleted) {
      setJustCompleted(false);
      return;
    }
    try {
      sessionStorage.setItem(`push_banner_dismissed_${userId}`, '1');
    } catch (err) {
      console.error('[PUSH_BANNER] storage write error', err);
    }
    setDismissed(true);
  };

  const handleEnable = async () => {
    if (busy || !userId) return;
    setBusy(true);
    setErrorMsg('');
    try {
      await subscribePush(userId);
      setSubscribed(true);
      setJustCompleted(true);
      onSubscribed();
    } catch (err) {
      console.error('[PUSH_BANNER] subscribe error', err);
      setErrorMsg(err instanceof Error ? err.message : '通知の設定に失敗しました');
    } finally {
      setBusy(false);
      setSupport(detectPushSupport());
    }
  };

  const handleTest = async () => {
    if (busy || !subscribed) return;
    setBusy(true);
    setErrorMsg('');
    setTestNotice('');
    try {
      await sendTestPush(userId);
      setTestNotice('テスト通知を送信しました！数秒以内に届きます。');
    } catch (err) {
      console.error('[PUSH_BANNER] test error', err);
      setErrorMsg(err instanceof Error ? err.message : 'テスト通知の送信に失敗しました');
    } finally {
      setBusy(false);
    }
  };

  if (dismissed || checking) return null;
  if (subscribed && !justCompleted) return null;
  if (!support.supported && !support.needsIosHomeScreen) return null;

  if (justCompleted) {
    return (
      <div className="p-4 rounded-3xl bg-emerald-50 border-2 border-emerald-300 shadow-sm space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-2.5 text-emerald-900">
            <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-0.5">
              <div className="text-sm font-black">通知の設定が完了しました！</div>
              <p className="text-xs font-medium text-emerald-800">20:00に連続ピンチ・失効予告、1か月チャレンジ中は朝7:00の応援も届きます（閉じるとこの案内は消えます）。</p>
            </div>
          </div>
          <button type="button" onClick={handleDismiss} className="px-2.5 py-1 rounded-xl bg-white border border-emerald-300 text-xs font-bold text-emerald-800 hover:bg-emerald-100 shrink-0">閉じる</button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" disabled={busy} onClick={handleTest} className="px-3.5 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white keep-white text-xs font-black flex items-center gap-1.5 disabled:opacity-50">
            <Send className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{busy ? '送信中...' : 'テスト通知を送る'}</span>
          </button>
          {testNotice && <span className="text-xs font-bold text-emerald-800">{testNotice}</span>}
        </div>
        {errorMsg && <div className="p-2 rounded-xl bg-rose-50 border border-rose-300 text-xs font-bold text-rose-900 flex items-center gap-1.5"><AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" /><span>{errorMsg}</span></div>}
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-5 rounded-3xl bg-gradient-to-r from-sky-50 via-white to-indigo-50 border-2 border-sky-300 shadow-sm relative space-y-2.5">
      <button type="button" onClick={handleDismiss} aria-label="あとで設定する" title="今回は閉じる" className="absolute top-3 right-3 p-1 rounded-full text-slate-500 hover:text-slate-800 hover:bg-slate-200/70 transition-all">
        <X className="w-4 h-4" aria-hidden="true" />
      </button>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pr-6">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-2xl bg-sky-100 border border-sky-300 flex items-center justify-center shrink-0">
            {support.needsIosHomeScreen ? <Smartphone className="w-5 h-5 text-sky-700" aria-hidden="true" /> : <Bell className="w-5 h-5 text-sky-700" aria-hidden="true" />}
          </div>
          <div className="space-y-0.5">
            <div className="text-sm font-black text-slate-900">
              {support.needsIosHomeScreen ? '連続が途切れそうな時・失効前に通知でお知らせできるよ！' : '連続ピンチ・ポイント失効を通知でお知らせ！'}
            </div>
            <p className="text-xs text-slate-700 leading-relaxed">
              {support.needsIosHomeScreen
                ? 'iPhone / iPad の設定：① 下の共有ボタン（□↑）→ ②「ホーム画面に追加」→ ③ ホーム画面のアイコンから開いて通知をON！'
                : '20:00 にピンチのお知らせ、1か月チャレンジ中は朝7:00の応援も届くよ（1タップで設定完了・設定が終わるとこの案内は消えます）'}
            </p>
          </div>
        </div>
        {!support.needsIosHomeScreen && support.permission !== 'denied' && (
          <button type="button" disabled={busy} onClick={handleEnable} className="w-full sm:w-auto px-4 py-2.5 rounded-2xl bg-sky-700 hover:bg-sky-800 text-white keep-white text-xs font-black flex items-center justify-center gap-1.5 shadow-sm shrink-0 disabled:opacity-50 whitespace-nowrap">
            <Bell className="w-4 h-4" aria-hidden="true" />
            <span>{busy ? '設定中...' : '通知をONにする'}</span>
          </button>
        )}
      </div>
      {!support.needsIosHomeScreen && support.permission === 'denied' && (
        <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-300 text-xs font-bold text-rose-900">
          ブラウザで通知がブロックされています。アドレスバー左や端末の設定から「通知を許可」にしてください。
        </div>
      )}
      {errorMsg && <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-300 text-xs font-bold text-rose-900 flex items-center gap-1.5"><AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" /><span>{errorMsg}</span></div>}
    </div>
  );
};
