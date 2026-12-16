import React, { useState, useEffect, useCallback, useRef } from 'react';
import { OgiriBattleSummaryItem } from '../../shared/ogiriBattleTypes';
import {
  OGIRI_GENRES,
  OGIRI_TECHNIQUES,
  OgiriGenreId,
  OgiriTechniqueId,
} from '../../shared/ogiriTypes';
import { User } from '../types';
import { formatLogDateTime } from '../dateUtils';
import {
  closeOgiriBattle,
  createOgiriBattle,
  fetchOgiriBattles,
  joinOgiriBattle,
} from './ogiriBattleApi';
import {
  AlertCircle,
  DoorOpen,
  EyeOff,
  PlusCircle,
  RefreshCw,
  Swords,
  UserPlus,
  XCircle,
} from 'lucide-react';

interface OgiriBattleLobbyProps {
  currentUser: User;
  onOpenBattle: (battleId: string) => void;
}

const TECHNIQUE_MAP = new Map(OGIRI_TECHNIQUES.map((t) => [t.id, t]));

const LOBBY_POLL_ACTIVE_MS = 10_000;
const LOBBY_POLL_IDLE_MS = 15_000;
const LOBBY_ACTIVE_MAX_MS = 10 * 60_000;
const LOBBY_IDLE_MAX_MS = 2 * 60_000;

export const OgiriBattleLobby: React.FC<OgiriBattleLobbyProps> = ({
  currentUser,
  onOpenBattle,
}) => {
  const [battles, setBattles] = useState<OgiriBattleSummaryItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [creating, setCreating] = useState<boolean>(false);
  const [joiningId, setJoiningId] = useState<string | null>(null);
  const [closingId, setClosingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [pollEpoch, setPollEpoch] = useState<number>(0);
  const [isPageVisible, setIsPageVisible] = useState<boolean>(() =>
    typeof document === 'undefined' ? true : !document.hidden
  );

  const [modeType, setModeType] = useState<OgiriTechniqueId | 'random'>('random');
  const [genre, setGenre] = useState<OgiriGenreId>('random');
  const [isBlind, setIsBlind] = useState<boolean>(true);

  const lastActiveAtRef = useRef<number>(Date.now());
  const inFlightRef = useRef<boolean>(false);

  const loadBattles = useCallback(async (silent = false, forceRefresh = false) => {
    if (silent && inFlightRef.current) return;
    inFlightRef.current = true;
    if (!silent) setLoading(true);
    try {
      const list = await fetchOgiriBattles(forceRefresh);
      setBattles(list);
      if (!silent) setErrorMsg('');
    } catch (err) {
      if (!silent) setErrorMsg(err instanceof Error ? err.message : '対決一覧の取得に失敗しました');
    } finally {
      inFlightRef.current = false;
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => { loadBattles(false); }, [loadBattles]);

  useEffect(() => {
    const onVisibility = () => {
      const visible = !document.hidden;
      setIsPageVisible(visible);
      if (!visible) return;
      lastActiveAtRef.current = Date.now();
      setPollEpoch((n) => n + 1);
      loadBattles(true);
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [loadBattles]);

  const hasActiveBattles = battles.some((b) => b.status !== 'revealed');

  useEffect(() => {
    if (!isPageVisible) return;
    const intervalMs = hasActiveBattles ? LOBBY_POLL_ACTIVE_MS : LOBBY_POLL_IDLE_MS;
    const maxDurationMs = hasActiveBattles ? LOBBY_ACTIVE_MAX_MS : LOBBY_IDLE_MAX_MS;
    const id = window.setInterval(() => {
      if (document.hidden) return;
      if (Date.now() - lastActiveAtRef.current >= maxDurationMs) {
        window.clearInterval(id);
        return;
      }
      loadBattles(true);
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [isPageVisible, hasActiveBattles, pollEpoch, loadBattles]);

  const handleManualRefresh = () => {
    lastActiveAtRef.current = Date.now();
    setPollEpoch((n) => n + 1);
    loadBattles(false, true);
  };

  const handleCreateBattle = async () => {
    if (creating) return;
    setCreating(true);
    setErrorMsg('');
    try {
      const detail = await createOgiriBattle({
        userId: currentUser.id,
        modeType: modeType === 'random' ? null : modeType,
        genre,
        isBlind,
      });
      onOpenBattle(detail.battle.battleId);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '対決ルームの作成に失敗しました');
    } finally {
      setCreating(false);
    }
  };

  const handleJoinAndEnter = async (battle: OgiriBattleSummaryItem) => {
    if (joiningId) return;
    const alreadyJoined = battle.participants.some((p) => p.userId === currentUser.id);
    if (alreadyJoined || battle.status !== 'open') {
      onOpenBattle(battle.battleId);
      return;
    }
    setJoiningId(battle.battleId);
    setErrorMsg('');
    try {
      await joinOgiriBattle(battle.battleId, currentUser.id);
      onOpenBattle(battle.battleId);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '参戦に失敗しました');
    } finally {
      setJoiningId(null);
    }
  };

  const handleCloseBattle = async (battle: OgiriBattleSummaryItem) => {
    if (closingId) return;
    const msg = battle.submittedCount > 0
      ? `すでに ${battle.submittedCount} 件の回答が提出されています（開票されずに破棄されます）。\nこの対決ルームをクローズしますか？`
      : 'この対決ルームをクローズ（終了）しますか？';
    if (!window.confirm(msg)) return;

    setClosingId(battle.battleId);
    setErrorMsg('');
    try {
      await closeOgiriBattle(battle.battleId, currentUser.id);
      setBattles((prev) => prev.filter((item) => item.battleId !== battle.battleId));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ルームのクローズに失敗しました');
    } finally {
      setClosingId(null);
    }
  };

  const activeBattles = battles.filter((b) => b.status !== 'revealed');
  const revealedBattles = battles.filter((b) => b.status === 'revealed');

  return (
    <div className="space-y-5">
      {/* 新規対決ルーム作成カード */}
      <div className="bg-white border-2 border-indigo-200 rounded-2xl p-4 sm:p-5 shadow-sm space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-base sm:text-lg font-black text-slate-900 flex items-center gap-2">
              <Swords className="w-5 h-5 text-indigo-700" />
              <span>家族せーの開票バトル</span>
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              やりたい人だけ参戦して同じお題で勝負！開票するまで他の人の答えと点数は完全ロックされます。
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          <div className="space-y-1">
            <label htmlFor="battle-mode-select" className="text-xs font-black text-slate-700 block">
              発想の型（任意）
            </label>
            <select
              id="battle-mode-select"
              value={modeType}
              onChange={(e) => setModeType(e.target.value as OgiriTechniqueId | 'random')}
              className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 focus:outline-none focus:border-indigo-600"
            >
              <option value="random">🎲 ランダム（おまかせ）</option>
              {OGIRI_TECHNIQUES.map((t) => (
                <option key={t.id} value={t.id}>
                  🎯 {t.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <span className="text-xs font-black text-slate-700 block">お題ジャンル</span>
            <div className="flex flex-wrap gap-1.5">
              {OGIRI_GENRES.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setGenre(g.id)}
                  className={`px-2.5 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                    genre === g.id
                      ? 'bg-indigo-700 text-white keep-white border-indigo-800 shadow-sm'
                      : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  {g.icon} {g.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1 border-t border-slate-100">
          <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-800">
            <input
              type="checkbox"
              checked={isBlind}
              onChange={(e) => setIsBlind(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 text-indigo-700 focus:ring-indigo-600"
            />
            <EyeOff className="w-4 h-4 text-indigo-700 shrink-0" />
            <span>匿名ブラインド開票（作者を隠して「笑った」投票してから発表）</span>
          </label>

          <button
            type="button"
            onClick={handleCreateBattle}
            disabled={creating}
            className="px-4 py-2.5 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white keep-white font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-sm disabled:opacity-50 shrink-0"
          >
            <PlusCircle className="w-4 h-4" />
            <span>{creating ? 'お題を作成中...' : '対決ルームを作る'}</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-300 text-rose-900 text-xs font-bold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* 募集中・進行中のルーム */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="text-sm font-black text-slate-900">
            🔥 開催中の対決ルーム（{activeBattles.length}件）
          </h4>
          <button
            type="button"
            onClick={handleManualRefresh}
            disabled={loading}
            className="px-2.5 py-1 rounded-lg bg-white border border-slate-300 text-xs font-bold text-slate-700 flex items-center gap-1 hover:bg-slate-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>更新</span>
          </button>
        </div>

        {activeBattles.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center text-xs text-slate-600">
            いま募集中の対決ルームはありません。「対決ルームを作る」で家族を誘ってみよう！
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {activeBattles.map((b) => {
              const joined = b.participants.some((p) => p.userId === currentUser.id);
              const tech = b.modeType ? TECHNIQUE_MAP.get(b.modeType) : null;
              return (
                <div
                  key={b.battleId}
                  className="bg-white border-2 border-indigo-200 rounded-2xl p-4 shadow-sm flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-black border ${
                          b.status === 'revealing'
                            ? 'bg-fuchsia-100 text-fuchsia-900 border-fuchsia-300'
                            : b.status === 'voting'
                            ? 'bg-amber-100 text-amber-900 border-amber-300'
                            : 'bg-emerald-100 text-emerald-900 border-emerald-300'
                        }`}
                      >
                        {b.status === 'revealing'
                          ? '🥁 開票・集計中...'
                          : b.status === 'voting'
                          ? '😂 匿名投票中'
                          : '🟢 回答受付中'}
                      </span>
                      <span className="text-[11px] font-bold text-slate-600">
                        {b.creatorAvatar} {b.creatorName} が作成
                      </span>
                    </div>

                    <p className="text-sm sm:text-base font-black text-slate-900 leading-snug">
                      {b.promptText}
                    </p>

                    <div className="flex flex-wrap gap-1.5 text-[11px] font-bold">
                      {tech && (
                        <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200">
                          {tech.shortName}
                        </span>
                      )}
                      {b.isBlind && (
                        <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                          🙈 匿名ブラインド
                        </span>
                      )}
                      <span className="px-2 py-0.5 rounded-full bg-sky-50 text-sky-900 border border-sky-200 font-mono">
                        提出 {b.submittedCount}/{b.participantCount}人
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {b.participants.map((p) => (
                        <span
                          key={p.userId}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-bold border ${
                            p.hasSubmitted
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : 'bg-slate-50 text-slate-700 border-slate-200'
                          }`}
                        >
                          <span>{p.userAvatar}</span>
                          <span>{p.userName}</span>
                          <span>{p.hasSubmitted ? '✅' : '🤔'}</span>
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={joiningId === b.battleId || closingId === b.battleId}
                      onClick={() => handleJoinAndEnter(b)}
                      className={`flex-1 py-2 px-3 rounded-xl font-black text-xs flex items-center justify-center gap-1.5 transition-all ${
                        joined || b.status !== 'open'
                          ? 'bg-slate-700 hover:bg-slate-600 text-white keep-white'
                          : 'bg-indigo-700 hover:bg-indigo-800 text-white keep-white'
                      } disabled:opacity-50`}
                    >
                      {joined || b.status !== 'open' ? (
                        <>
                          <DoorOpen className="w-4 h-4" />
                          <span>ルームを開く</span>
                        </>
                      ) : (
                        <>
                          <UserPlus className="w-4 h-4" />
                          <span>{joiningId === b.battleId ? '参加中...' : '🙋 参戦する！'}</span>
                        </>
                      )}
                    </button>
                    {(b.createdBy === currentUser.id || joined) && b.status !== 'revealing' && (
                      <button
                        type="button"
                        disabled={closingId === b.battleId}
                        onClick={() => handleCloseBattle(b)}
                        className="py-2 px-3 rounded-xl bg-white hover:bg-rose-50 text-rose-700 border border-rose-300 font-black text-xs flex items-center justify-center gap-1 shrink-0 disabled:opacity-50"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>{closingId === b.battleId ? '終了中...' : '閉じる'}</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 最近の開票済み対決 */}
      {revealedBattles.length > 0 && (
        <div className="space-y-2.5">
          <h4 className="text-sm font-black text-slate-900">📜 最近の開票済み対決</h4>
          <div className="space-y-2">
            {revealedBattles.map((b) => (
              <button
                key={b.battleId}
                type="button"
                onClick={() => onOpenBattle(b.battleId)}
                className="w-full text-left bg-white hover:bg-slate-50 border border-slate-200 rounded-xl p-3.5 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="min-w-0 space-y-1">
                  <div className="text-xs font-black text-slate-900 truncate">{b.promptText}</div>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600 font-bold">
                    <span>参加者: {b.participants.map((p) => `${p.userAvatar}${p.userName}`).join('・')}</span>
                    <span className="font-mono">{formatLogDateTime(b.revealedAt || b.createdAt, true)}</span>
                  </div>
                </div>
                <span className="text-xs font-black text-indigo-700 shrink-0">結果を見る →</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
