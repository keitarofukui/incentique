import React, { useState, useEffect, useCallback } from 'react';
import {
  OGIRI_TECHNIQUES,
  OgiriHallOfFameItem,
  OgiriHallOfFameStats,
} from '../../shared/ogiriTypes';
import { API_ROUTES } from '../../shared/apiRoutes';
import { User } from '../types';
import { formatLogDateTime } from '../dateUtils';
import { Crown, Laugh, RefreshCw, Trash2, Sparkles, AlertCircle } from 'lucide-react';

interface OgiriHallOfFameProps {
  currentUser: User | null;
  isParentMode?: boolean;
  refreshTrigger?: number;
}

const TECHNIQUE_MAP = new Map(OGIRI_TECHNIQUES.map((t) => [t.id, t]));

export const OgiriHallOfFame: React.FC<OgiriHallOfFameProps> = ({
  currentUser,
  isParentMode = false,
  refreshTrigger = 0,
}) => {
  const [entries, setEntries] = useState<OgiriHallOfFameItem[]>([]);
  const [stats, setStats] = useState<OgiriHallOfFameStats | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const fetchHallOfFame = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const qs = currentUser ? `?user_id=${encodeURIComponent(currentUser.id)}` : '';
      const res = await fetch(`${API_ROUTES.OGIRI_HALL_OF_FAME}${qs}`);
      if (!res.ok) {
        const body = await res.text();
        console.error('[OGIRI_HOF] fetch failed', res.status, body);
        setErrorMsg(`殿堂入りの読み込みに失敗しました (${res.status})`);
        return;
      }
      const data = await res.json();
      if (data.success) {
        setEntries(Array.isArray(data.entries) ? data.entries : []);
        setStats(data.stats || null);
      } else {
        console.error('[OGIRI_HOF] api error', data.error);
        setErrorMsg(data.error || '殿堂入りの読み込みに失敗しました');
      }
    } catch (err) {
      console.error('[OGIRI_HOF] network error', err);
      setErrorMsg('通信エラーが発生しました。再試行してください。');
    } finally {
      setLoading(false);
    }
  }, [currentUser?.id]);

  useEffect(() => {
    fetchHallOfFame();
  }, [fetchHallOfFame, refreshTrigger]);

  const handleToggleLaugh = async (answerId: string) => {
    if (!currentUser || busyId) return;
    setBusyId(answerId);
    setErrorMsg('');
    try {
      const res = await fetch(`${API_ROUTES.OGIRI_ANSWERS}/${answerId}/reactions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: currentUser.id, reactionType: 'laugh' }),
      });
      if (!res.ok) {
        const body = await res.text();
        console.error('[OGIRI_REACTION] failed', res.status, body);
        setErrorMsg(`スタンプの更新に失敗しました (${res.status})`);
        return;
      }
      const data = await res.json();
      if (data.success) {
        setEntries((prev) =>
          prev.map((item) =>
            item.answerId === answerId
              ? {
                  ...item,
                  laughCount: Number(data.laughCount) || 0,
                  userReacted: Boolean(data.userReacted),
                }
              : item
          )
        );
      } else {
        setErrorMsg(data.error || 'スタンプの更新に失敗しました');
      }
    } catch (err) {
      console.error('[OGIRI_REACTION] network error', err);
      setErrorMsg('スタンプ更新中に通信エラーが発生しました。');
    } finally {
      setBusyId(null);
    }
  };

  const handleRemoveFromHallOfFame = async (entry: OgiriHallOfFameItem) => {
    if (busyId) return;
    if (!window.confirm('この回答を殿堂入りから取り下げますか？（獲得済みポイントは減りません）')) {
      return;
    }
    setBusyId(entry.answerId);
    setErrorMsg('');
    try {
      const res = await fetch(`${API_ROUTES.OGIRI_ANSWERS}/${entry.answerId}/hall-of-fame`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: currentUser?.id || '',
          isParent: isParentMode,
        }),
      });
      if (!res.ok) {
        const body = await res.text();
        console.error('[OGIRI_HOF_REMOVE] failed', res.status, body);
        setErrorMsg(`取り下げに失敗しました (${res.status})`);
        return;
      }
      const data = await res.json();
      if (data.success) {
        setEntries((prev) => prev.filter((item) => item.answerId !== entry.answerId));
      } else {
        setErrorMsg(data.error || '取り下げに失敗しました');
      }
    } catch (err) {
      console.error('[OGIRI_HOF_REMOVE] network error', err);
      setErrorMsg('取り下げ中に通信エラーが発生しました。');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* 上部ステータスバー：歴代最高記録と殿堂入り(90点)までの距離 */}
      <div className="bg-gradient-to-r from-amber-50 via-white to-fuchsia-50 border border-amber-300 rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-amber-100 border border-amber-300 flex items-center justify-center text-amber-700 shrink-0">
            <Crown className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-base sm:text-lg font-black text-slate-900 flex items-center gap-2 flex-wrap">
              <span>🏆 大喜利 殿堂入りギャラリー（90点以上）</span>
            </h3>
            {stats ? (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-bold text-slate-700 mt-1">
                <span>
                  歴代最高記録:{' '}
                  <strong className="text-amber-800 font-mono text-sm">
                    {stats.allTimeHighScore}点
                  </strong>
                </span>
                {stats.pointsToHallOfFame > 0 ? (
                  <span className="bg-amber-100 text-amber-900 border border-amber-300 px-2 py-0.5 rounded-full">
                    あと {stats.pointsToHallOfFame}点 で殿堂入り！
                  </span>
                ) : (
                  <span className="bg-fuchsia-100 text-fuchsia-900 border border-fuchsia-300 px-2 py-0.5 rounded-full">
                    🎉 殿堂入り達成！
                  </span>
                )}
                {currentUser && (
                  <span className="text-slate-600">
                    あなたの最高: <strong className="font-mono text-slate-900">{stats.userBestScore}点</strong>
                  </span>
                )}
              </div>
            ) : (
              <p className="text-xs text-slate-600 mt-0.5">90点以上の名回答を家族みんなで飾れます</p>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={fetchHallOfFame}
          disabled={loading}
          className="self-start sm:self-auto px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-xs font-bold text-slate-700 flex items-center gap-1.5 transition-colors disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>更新</span>
        </button>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-300 text-rose-800 text-xs font-bold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {loading && entries.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-600">
          殿堂入り作品を読み込み中...
        </div>
      ) : entries.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-2 shadow-sm">
          <div className="text-3xl">👑</div>
          <p className="text-sm font-black text-slate-900">まだ殿堂入り作品はありません</p>
          <p className="text-xs text-slate-600 max-w-md mx-auto leading-relaxed">
            アシストなしで <strong>90点以上</strong> を取ると「殿堂に飾る」ボタンが登場します！
            {stats && stats.pointsToHallOfFame > 0
              ? `（現在の最高 ${stats.allTimeHighScore}点 → 90点まであと ${stats.pointsToHallOfFame}点）`
              : ''}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {entries.map((entry) => {
            const canRemove = isParentMode || (currentUser && entry.userId === currentUser.id);
            const isBusy = busyId === entry.answerId;
            return (
              <div
                key={entry.answerId}
                className="bg-white border-2 border-amber-300 rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col justify-between gap-3"
              >
                <div className="space-y-3">
                  {/* Header: Author + Score */}
                  <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-lg shrink-0" aria-hidden="true">{entry.userAvatar}</span>
                      <div className="min-w-0">
                        <div className="text-xs font-black text-slate-900 truncate">{entry.userName}</div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          {formatLogDateTime(entry.hallOfFameAt, true)}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="px-2.5 py-1 rounded-xl bg-amber-100 border border-amber-300 text-amber-900 font-mono font-black text-sm">
                        {entry.scoreTotal}点
                      </span>
                      <span className="px-2 py-1 rounded-xl bg-fuchsia-100 border border-fuchsia-300 text-fuchsia-900 font-black text-xs">
                        {entry.rank}
                      </span>
                    </div>
                  </div>

                  {/* Prompt */}
                  <div className="text-xs font-bold text-slate-600 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
                    <span className="text-fuchsia-700 font-black mr-1.5">お題</span>
                    {entry.promptText}
                  </div>

                  {/* Answer */}
                  <div className="text-base sm:text-lg font-black text-slate-900 leading-snug px-1">
                    「{entry.answerText}」
                  </div>

                  {/* Technique badges */}
                  {entry.logicTypes.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {entry.logicTypes.map((tid) => {
                        const tech = TECHNIQUE_MAP.get(tid);
                        return (
                          <span
                            key={tid}
                            className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200"
                          >
                            <Sparkles className="w-3 h-3" />
                            {tech ? tech.shortName : tid}
                          </span>
                        );
                      })}
                    </div>
                  )}

                  {/* AI Comment */}
                  {entry.oneLineComment && (
                    <p className="text-xs text-slate-700 bg-amber-50/70 border border-amber-200 rounded-xl px-3 py-2 leading-relaxed">
                      <span className="font-black text-amber-900 mr-1">AI講評:</span>
                      {entry.oneLineComment}
                    </p>
                  )}
                </div>

                {/* Actions: Laugh stamp & Withdraw */}
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    disabled={!currentUser || isBusy}
                    onClick={() => handleToggleLaugh(entry.answerId)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black flex items-center gap-1.5 border transition-all ${
                      entry.userReacted
                        ? 'bg-amber-600 text-white keep-white border-amber-700 shadow-sm'
                        : 'bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100'
                    } disabled:opacity-60`}
                    title={currentUser ? '笑ったスタンプを押す' : 'ログインすると押せます'}
                  >
                    <Laugh className="w-4 h-4" />
                    <span>笑った</span>
                    <span className="font-mono">{entry.laughCount}</span>
                  </button>

                  {canRemove && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleRemoveFromHallOfFame(entry)}
                      className="px-2.5 py-1.5 rounded-xl text-xs font-bold text-slate-600 hover:text-rose-700 hover:bg-rose-50 border border-slate-200 hover:border-rose-300 flex items-center gap-1 transition-colors disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>取り下げる</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
