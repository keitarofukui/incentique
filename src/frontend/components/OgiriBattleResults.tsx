import React, { useState } from 'react';
import {
  OgiriBattleDetail,
  OgiriBattleRevealedEntry,
} from '../../shared/ogiriBattleTypes';
import { OGIRI_TECHNIQUES, OgiriScoreBreakdown } from '../../shared/ogiriTypes';
import { User } from '../types';
import { publishOgiriHallOfFame } from './ogiriApi';
import {
  ArrowLeft,
  CheckCircle2,
  Crown,
  Flame,
  Laugh,
  Mic,
  Sparkles,
  Trophy,
} from 'lucide-react';

interface OgiriBattleResultsProps {
  detail: OgiriBattleDetail;
  currentUser: User;
  reactingId: string | null;
  creatingNext: boolean;
  onToggleLaugh: (answerId: string) => void;
  onRematchSameMembers: () => void;
  onBackToLobby: () => void;
  onRefreshBattle: () => void;
  onOpenHallOfFame: () => void;
}

const SCORE_ITEMS: Array<{ key: keyof OgiriScoreBreakdown; label: string }> = [
  { key: 'chakuganten', label: '着眼点' },
  { key: 'hikyori', label: '飛距離' },
  { key: 'nattokukan', label: '納得感' },
  { key: 'hikizan', label: '引き算' },
  { key: 'tango', label: '単語強度' },
];

const TECHNIQUE_MAP = new Map(OGIRI_TECHNIQUES.map((t) => [t.id, t]));

export const OgiriBattleResults: React.FC<OgiriBattleResultsProps> = ({
  detail,
  currentUser,
  reactingId,
  creatingNext,
  onToggleLaugh,
  onRematchSameMembers,
  onBackToLobby,
  onRefreshBattle,
  onOpenHallOfFame,
}) => {
  const [postingHofId, setPostingHofId] = useState<string | null>(null);
  const [hofError, setHofError] = useState<string>('');

  const sortedEntries = [...detail.revealedEntries].sort((a, b) => b.scoreTotal - a.scoreTotal);
  const topScoreSet = new Set(detail.topScoreAnswerIds);
  const topLaughSet = new Set(detail.topLaughAnswerIds);

  const handlePublishHof = async (entry: OgiriBattleRevealedEntry) => {
    if (postingHofId) return;
    setPostingHofId(entry.answerId);
    setHofError('');
    try {
      await publishOgiriHallOfFame(entry.answerId, currentUser.id);
      onRefreshBattle();
    } catch (err) {
      setHofError(err instanceof Error ? err.message : '殿堂入りへの掲載に失敗しました');
    } finally {
      setPostingHofId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* AI司会の対決総評 */}
      {detail.aiSummary && (
        <div className="bg-gradient-to-r from-indigo-50 via-white to-fuchsia-50 border-2 border-indigo-200 rounded-2xl p-4 sm:p-5 shadow-sm space-y-1.5">
          <div className="text-xs font-black text-indigo-900 flex items-center gap-1.5">
            <Mic className="w-4 h-4 text-indigo-700" />
            <span>🎙 AI司会の対決総評</span>
          </div>
          <p className="text-sm font-bold text-slate-900 leading-relaxed">{detail.aiSummary}</p>
        </div>
      )}

      {hofError && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-300 text-rose-900 text-xs font-bold">
          {hofError}
        </div>
      )}

      {/* 開票結果カード一覧 */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {sortedEntries.map((entry) => {
          const isAiTop = topScoreSet.has(entry.answerId);
          const isLaughTop = topLaughSet.has(entry.answerId);

          return (
            <div
              key={entry.answerId}
              className={`bg-white rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col justify-between gap-3 border-2 ${
                isAiTop
                  ? 'border-amber-400'
                  : entry.isMine
                  ? 'border-sky-300'
                  : 'border-slate-200'
              }`}
            >
              <div className="space-y-3">
                {/* 賞バッジ + 作者 + スコア */}
                <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2.5">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-mono text-[11px] font-black">
                        {entry.label}
                      </span>
                      {isAiTop && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-black">
                          <Trophy className="w-3 h-3" /> AI採点トップ
                        </span>
                      )}
                      {isLaughTop && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-fuchsia-100 text-fuchsia-900 border border-fuchsia-300 text-[11px] font-black">
                          😂 笑った賞
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-base">{entry.userAvatar}</span>
                      <span className="text-sm font-black text-slate-900">{entry.userName}</span>
                      {entry.isMine && (
                        <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-sky-100 text-sky-900">
                          あなた
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="text-2xl font-black font-mono text-slate-900">
                      {entry.scoreTotal}
                      <span className="text-xs font-bold ml-0.5">点</span>
                    </div>
                    <div className="flex items-center justify-end gap-1">
                      <span className="text-[11px] font-black text-fuchsia-800">{entry.rank}</span>
                      {entry.pointsAwarded > 0 && (
                        <span className="text-[11px] font-mono font-black text-amber-800 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded">
                          +{entry.pointsAwarded}pt
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* 回答本文 */}
                <div className="text-base sm:text-lg font-black text-slate-900 leading-snug">
                  「{entry.answerText}」
                </div>

                {/* 検出技法 */}
                {entry.logicTypes.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {entry.logicTypes.map((tid) => (
                      <span
                        key={tid}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-50 border border-indigo-200 text-[11px] font-bold text-indigo-800"
                      >
                        <Sparkles className="w-3 h-3" />
                        {TECHNIQUE_MAP.get(tid)?.shortName || tid}
                      </span>
                    ))}
                  </div>
                )}

                {/* 5項目ミニスコア */}
                <div className="grid grid-cols-5 gap-1 text-center bg-slate-50 border border-slate-200 rounded-xl p-2">
                  {SCORE_ITEMS.map(({ key, label }) => (
                    <div key={key}>
                      <div className="text-[10px] font-bold text-slate-600 truncate">{label}</div>
                      <div className="text-xs font-black font-mono text-slate-900">
                        {entry.scoreBreakdown[key]}
                      </div>
                    </div>
                  ))}
                </div>

                {/* 一言講評 */}
                {entry.oneLineComment && (
                  <p className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 leading-relaxed">
                    <span className="font-black text-slate-900 mr-1">AI講評:</span>
                    {entry.oneLineComment}
                  </p>
                )}
              </div>

              {/* 笑った投票 & 90点以上殿堂ボタン */}
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 flex-wrap">
                {entry.isMine ? (
                  <span className="text-xs font-bold text-slate-600">
                    😂 笑った獲得: <strong className="font-mono text-slate-900">{entry.laughCount}</strong>
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={reactingId === entry.answerId}
                    onClick={() => onToggleLaugh(entry.answerId)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black flex items-center gap-1.5 border transition-all ${
                      entry.userReacted
                        ? 'bg-amber-600 text-white keep-white border-amber-700 shadow-sm'
                        : 'bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100'
                    } disabled:opacity-50`}
                  >
                    <Laugh className="w-4 h-4" />
                    <span>笑った</span>
                    <span className="font-mono">{entry.laughCount}</span>
                  </button>
                )}

                {entry.isMine && entry.scoreTotal >= 90 && !entry.assistFlag && (
                  entry.isHallOfFame ? (
                    <button
                      type="button"
                      onClick={onOpenHallOfFame}
                      className="px-3 py-1.5 rounded-xl bg-emerald-700 text-white keep-white font-black text-xs flex items-center gap-1"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>殿堂入り済み</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={postingHofId === entry.answerId}
                      onClick={() => handlePublishHof(entry)}
                      className="px-3 py-1.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white keep-white font-black text-xs flex items-center gap-1 disabled:opacity-50"
                    >
                      <Crown className="w-3.5 h-3.5" />
                      <span>{postingHofId === entry.answerId ? '掲載中...' : '🏆 殿堂に飾る'}</span>
                    </button>
                  )
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* 次戦ループ & 戻る */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackToLobby}
          className="px-4 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 font-black text-xs sm:text-sm flex items-center gap-1.5"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>対決ロビーへ戻る</span>
        </button>

        <button
          type="button"
          disabled={creatingNext || Boolean(detail.nextBattlePending)}
          onClick={onRematchSameMembers}
          className={`px-4 py-2.5 rounded-xl font-black text-xs sm:text-sm flex items-center gap-1.5 shadow-sm disabled:opacity-50 ${
            detail.nextBattleId
              ? 'bg-emerald-700 hover:bg-emerald-800 text-white keep-white'
              : 'bg-indigo-700 hover:bg-indigo-800 text-white keep-white'
          }`}
        >
          <Flame className="w-4 h-4" />
          <span>
            {creatingNext
              ? '次のお題へ移動中...'
              : detail.nextBattlePending
              ? '⏳ 他のメンバーが次のお題を作成中...'
              : detail.nextBattleId
              ? '👉 次の1問へ合流する！（作成済み）'
              : '🔥 同じメンバーで次の1問！'}
          </span>
        </button>
      </div>
    </div>
  );
};
