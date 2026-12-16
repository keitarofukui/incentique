import React, { useState, useEffect, useCallback, useRef } from 'react';
import confetti from 'canvas-confetti';
import { OgiriBattleDetail } from '../../shared/ogiriBattleTypes';
import { OGIRI_GENRES, OGIRI_TECHNIQUES } from '../../shared/ogiriTypes';
import { User } from '../types';
import {
  advanceOgiriBattle,
  closeOgiriBattle,
  fetchOgiriBattleDetail,
  joinOgiriBattle,
  leaveOgiriBattle,
  rematchOgiriBattle,
  submitOgiriBattleAnswer,
  toggleOgiriBattleReaction,
} from './ogiriBattleApi';
import {
  OgiriBattleOpenPanel,
  OgiriBattleRevealingPanel,
  OgiriBattleVotingPanel,
} from './OgiriBattlePlayPanels';
import { OgiriBattleResults } from './OgiriBattleResults';
import {
  AlertCircle,
  ArrowLeft,
  LogOut,
  RefreshCw,
  UserPlus,
  XCircle,
} from 'lucide-react';

interface OgiriBattleRoomProps {
  battleId: string;
  currentUser: User;
  onBack: () => void;
  onSelectBattle: (battleId: string) => void;
  onBattleRevealed: () => void;
  onOpenHallOfFame: () => void;
}

const TECHNIQUE_MAP = new Map(OGIRI_TECHNIQUES.map((t) => [t.id, t]));

const ROOM_POLL_CONFIG = {
  revealing: [2_000, 2 * 60_000],
  active: [4_000, 10 * 60_000],
  revealed: [5_000, 60_000],
  nextPending: [2_000, 30_000],
} as const;
const RECENT_REVEAL_GRACE_MS = 2 * 60_000;

function isRecentlyRevealed(revealedAt: string | null): boolean {
  if (!revealedAt) return false;
  const iso = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/.test(revealedAt) && !revealedAt.endsWith('Z')
    ? revealedAt.replace(' ', 'T') + 'Z' : revealedAt;
  const ts = Date.parse(iso);
  return Number.isFinite(ts) && Date.now() - ts <= RECENT_REVEAL_GRACE_MS;
}

export const OgiriBattleRoom: React.FC<OgiriBattleRoomProps> = ({
  battleId,
  currentUser,
  onBack,
  onSelectBattle,
  onBattleRevealed,
  onOpenHallOfFame,
}) => {
  const [detail, setDetail] = useState<OgiriBattleDetail | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [answerText, setAnswerText] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [advancing, setAdvancing] = useState<boolean>(false);
  const [joining, setJoining] = useState<boolean>(false);
  const [closing, setClosing] = useState<boolean>(false);
  const [reactingId, setReactingId] = useState<string | null>(null);
  const [creatingNext, setCreatingNext] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [pollEpoch, setPollEpoch] = useState<number>(0);
  const [isPageVisible, setIsPageVisible] = useState<boolean>(() => typeof document === 'undefined' ? true : !document.hidden);

  const prevStatusRef = useRef<string | null>(null);
  const onBattleRevealedRef = useRef(onBattleRevealed);
  const pollStartedAtRef = useRef<number>(Date.now());
  const inFlightRef = useRef<boolean>(false);
  const detailRef = useRef<OgiriBattleDetail | null>(null);
  useEffect(() => { onBattleRevealedRef.current = onBattleRevealed; }, [onBattleRevealed]);
  useEffect(() => { detailRef.current = detail; }, [detail]);

  const resetPollingWindow = useCallback(() => {
    pollStartedAtRef.current = Date.now();
    setPollEpoch((n) => n + 1);
  }, []);

  const fireRevealEffects = useCallback((next: OgiriBattleDetail) => {
    onBattleRevealedRef.current();
    const mine = next.revealedEntries.find((e) => e.isMine);
    if (mine && (mine.scoreTotal >= 90 || next.topScoreAnswerIds.includes(mine.answerId))) {
      try {
        confetti({ particleCount: 80, spread: 70, origin: { y: 0.6 } });
      } catch (err) {
        console.error('[OGIRI_BATTLE_CONFETTI] error', err);
      }
    }
  }, []);

  const loadDetail = useCallback(async (silent = false) => {
    if (silent && inFlightRef.current) return;
    inFlightRef.current = true;
    if (!silent) setLoading(true);
    try {
      const next = await fetchOgiriBattleDetail(battleId, currentUser.id);
      if (prevStatusRef.current && prevStatusRef.current !== 'revealed' && next.battle.status === 'revealed') {
        fireRevealEffects(next);
      }
      prevStatusRef.current = next.battle.status;
      setDetail(next);
      if (!silent) setErrorMsg('');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ルーム情報の取得に失敗しました';
      if (msg.includes('見つかりません')) {
        setDetail(null);
        setErrorMsg('この対決ルームはクローズされました');
        return;
      }
      if (!silent) setErrorMsg(msg);
    } finally {
      inFlightRef.current = false;
      if (!silent) setLoading(false);
    }
  }, [battleId, currentUser.id, fireRevealEffects]);

  useEffect(() => { prevStatusRef.current = null; setAnswerText(''); }, [battleId]);
  useEffect(() => { loadDetail(false); }, [loadDetail]);

  useEffect(() => {
    const onVisibility = () => {
      const visible = !document.hidden;
      setIsPageVisible(visible);
      if (!visible) return;
      resetPollingWindow();
      const cur = detailRef.current;
      const skip = cur?.battle.status === 'revealed' && (Boolean(cur.nextBattleId) || (!cur.nextBattlePending && !isRecentlyRevealed(cur.battle.revealedAt)));
      if (!skip) loadDetail(true);
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [loadDetail, resetPollingWindow]);

  useEffect(() => {
    if (!detail || !isPageVisible) return;
    const status = detail.battle.status;
    if (status === 'revealed' && detail.nextBattleId) return;

    const cfg =
      status === 'revealing' ? ROOM_POLL_CONFIG.revealing
      : status === 'open' || status === 'voting' ? ROOM_POLL_CONFIG.active
      : detail.nextBattlePending ? ROOM_POLL_CONFIG.nextPending
      : isRecentlyRevealed(detail.battle.revealedAt) ? ROOM_POLL_CONFIG.revealed
      : null;
    if (!cfg) return;
    const [intervalMs, maxDurationMs] = cfg;

    pollStartedAtRef.current = Date.now();
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      if (Date.now() - pollStartedAtRef.current >= maxDurationMs) {
        window.clearInterval(timer);
        return;
      }
      loadDetail(true);
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [detail?.battle.battleId, detail?.battle.status, detail?.battle.revealedAt, detail?.nextBattleId, detail?.nextBattlePending, isPageVisible, pollEpoch, loadDetail]);

  const handleJoin = async () => {
    if (joining) return;
    resetPollingWindow();
    setJoining(true);
    setErrorMsg('');
    try {
      setDetail(await joinOgiriBattle(battleId, currentUser.id));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '参戦に失敗しました');
    } finally {
      setJoining(false);
    }
  };

  const handleLeave = async () => {
    if (joining) return;
    resetPollingWindow();
    setJoining(true);
    setErrorMsg('');
    try {
      const next = await leaveOgiriBattle(battleId, currentUser.id);
      if (!next) {
        onBack();
        return;
      }
      setDetail(next);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '参戦取り消しに失敗しました');
    } finally {
      setJoining(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = answerText.trim();
    if (!trimmed || submitting) return;
    resetPollingWindow();
    setSubmitting(true);
    setErrorMsg('');
    try {
      const next = await submitOgiriBattleAnswer(battleId, currentUser.id, trimmed);
      prevStatusRef.current = next.battle.status;
      setDetail(next);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '提出に失敗しました。回答は残っているので再試行できます。');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdvance = async () => {
    if (advancing || !detail) return;
    if (
      detail.battle.status === 'open' &&
      detail.battle.submittedCount < detail.battle.participantCount
    ) {
      const ok = window.confirm(
        `まだ提出していないメンバーがいます（現在 ${detail.battle.submittedCount}/${detail.battle.participantCount}人提出）。このまま進みますか？`
      );
      if (!ok) return;
    }
    resetPollingWindow();
    setAdvancing(true);
    setErrorMsg('');
    try {
      const next = await advanceOgiriBattle(battleId, currentUser.id);
      if (prevStatusRef.current !== 'revealed' && next.battle.status === 'revealed') {
        fireRevealEffects(next);
      }
      prevStatusRef.current = next.battle.status;
      setDetail(next);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '開票処理に失敗しました');
    } finally {
      setAdvancing(false);
    }
  };

  const handleToggleLaugh = async (answerId: string) => {
    if (reactingId) return;
    resetPollingWindow();
    setReactingId(answerId);
    setErrorMsg('');
    try {
      const res = await toggleOgiriBattleReaction(battleId, currentUser.id, answerId);
      setDetail((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          votingEntries: prev.votingEntries.map((e) =>
            e.answerId === answerId ? { ...e, laughCount: res.laughCount, userReacted: res.userReacted } : e
          ),
          revealedEntries: prev.revealedEntries.map((e) =>
            e.answerId === answerId ? { ...e, laughCount: res.laughCount, userReacted: res.userReacted } : e
          ),
        };
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'スタンプ更新に失敗しました');
    } finally {
      setReactingId(null);
    }
  };

  const handleRematchSameMembers = async () => {
    if (!detail || creatingNext || detail.nextBattlePending) return;
    setCreatingNext(true);
    setErrorMsg('');
    try {
      const nextDetail = await rematchOgiriBattle(battleId, currentUser.id);
      onSelectBattle(nextDetail.battle.battleId);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '次の対決ルーム作成に失敗しました');
    } finally {
      setCreatingNext(false);
    }
  };

  const handleCloseBattle = async () => {
    if (!detail || closing) return;
    const msg = detail.battle.submittedCount > 0
      ? `すでに ${detail.battle.submittedCount} 件の回答が提出されています（開票されずに破棄されます）。\nこの対決ルームをクローズしますか？`
      : 'この対決ルームをクローズ（終了）しますか？';
    if (!window.confirm(msg)) return;

    setClosing(true);
    setErrorMsg('');
    try {
      await closeOgiriBattle(battleId, currentUser.id);
      onBack();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ルームのクローズに失敗しました');
    } finally {
      setClosing(false);
    }
  };

  if (loading && !detail) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-600">
        対決ルームを読み込み中...
      </div>
    );
  }

  if (!detail) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-3">
        <p className="text-sm font-bold text-rose-800">{errorMsg || '対決ルームが見つかりません'}</p>
        <button
          type="button"
          onClick={onBack}
          className="px-4 py-2 rounded-xl bg-slate-700 hover:bg-slate-600 text-white keep-white text-xs font-black"
        >
          対決ロビーへ戻る
        </button>
      </div>
    );
  }

  const { battle } = detail;
  const tech = battle.modeType ? TECHNIQUE_MAP.get(battle.modeType) : null;

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <button
            type="button"
            onClick={onBack}
            className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-black flex items-center gap-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>ロビーへ</span>
          </button>

          <div className="flex items-center gap-2 flex-wrap">
            {battle.status !== 'revealed' && battle.status !== 'revealing' && (
              <button
                type="button"
                onClick={() => { resetPollingWindow(); loadDetail(false); }}
                className="px-2.5 py-1.5 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-700 flex items-center gap-1"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>状況更新</span>
              </button>
            )}
            {(battle.status === 'open' || battle.status === 'voting') &&
              (battle.createdBy === currentUser.id || detail.isParticipant) && (
              <button
                type="button"
                disabled={closing}
                onClick={handleCloseBattle}
                className="px-2.5 py-1.5 rounded-xl bg-white hover:bg-rose-50 border border-rose-300 text-xs font-bold text-rose-700 flex items-center gap-1 disabled:opacity-50"
              >
                <XCircle className="w-3.5 h-3.5" />
                <span>{closing ? '終了中...' : 'ルームを閉じる'}</span>
              </button>
            )}
            <span className="px-2.5 py-1 rounded-full bg-indigo-100 text-indigo-900 text-xs font-black font-mono">
              提出 {battle.submittedCount}/{battle.participantCount}人
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {battle.participants.map((p) => (
            <span
              key={p.userId}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-bold border ${
                p.hasSubmitted
                  ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
                  : 'bg-slate-50 text-slate-700 border-slate-200'
              }`}
            >
              <span>{p.userAvatar}</span>
              <span>{p.userName}</span>
              <span className="text-[11px]">{p.hasSubmitted ? '✅ 提出済み' : '🤔 考え中…'}</span>
            </span>
          ))}

          {battle.status === 'open' && !detail.isParticipant && (
            <button
              type="button"
              disabled={joining}
              onClick={handleJoin}
              className="px-3 py-1 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white keep-white text-xs font-black flex items-center gap-1"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>{joining ? '参加中...' : '🙋 参戦する！'}</span>
            </button>
          )}

          {battle.status === 'open' && detail.isParticipant && !detail.hasSubmitted && (
            <button
              type="button"
              disabled={joining}
              onClick={handleLeave}
              className="px-2.5 py-1 rounded-xl bg-white hover:bg-rose-50 border border-slate-300 text-slate-600 hover:text-rose-700 text-xs font-bold flex items-center gap-1"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>参加をやめる</span>
            </button>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-300 text-rose-900 text-xs font-bold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="bg-white border-2 border-indigo-300 rounded-2xl p-4 sm:p-6 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="px-2.5 py-0.5 rounded-full bg-indigo-700 text-white keep-white text-xs font-black">
            家族対決お題
          </span>
          {tech && (
            <span className="px-2.5 py-0.5 rounded-full bg-fuchsia-100 text-fuchsia-900 border border-fuchsia-200 text-xs font-bold">
              型指定: {tech.shortName}
            </span>
          )}
          <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 text-xs font-bold">
            {OGIRI_GENRES.find((g) => g.id === battle.genre)?.label || 'おまかせ'}
          </span>
          {battle.isBlind && (
            <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-200 text-xs font-bold">
              🙈 匿名ブラインド開票
            </span>
          )}
        </div>
        <p className="text-lg sm:text-2xl font-black text-slate-900 leading-snug">
          {battle.promptText}
        </p>
      </div>

      {battle.status === 'open' && (
        <OgiriBattleOpenPanel
          detail={detail}
          answerText={answerText}
          onChangeAnswerText={setAnswerText}
          submitting={submitting}
          advancing={advancing}
          joining={joining}
          onJoin={handleJoin}
          onSubmit={handleSubmit}
          onAdvance={handleAdvance}
        />
      )}

      {battle.status === 'voting' && (
        <OgiriBattleVotingPanel
          detail={detail}
          reactingId={reactingId}
          advancing={advancing}
          onToggleLaugh={handleToggleLaugh}
          onAdvance={handleAdvance}
        />
      )}

      {battle.status === 'revealing' && (
        <OgiriBattleRevealingPanel detail={detail} />
      )}

      {battle.status === 'revealed' && (
        <OgiriBattleResults
          detail={detail}
          currentUser={currentUser}
          reactingId={reactingId}
          creatingNext={creatingNext}
          onToggleLaugh={handleToggleLaugh}
          onRematchSameMembers={handleRematchSameMembers}
          onBackToLobby={onBack}
          onRefreshBattle={() => loadDetail(false)}
          onOpenHallOfFame={onOpenHallOfFame}
        />
      )}
    </div>
  );
};
