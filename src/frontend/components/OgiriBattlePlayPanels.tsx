import React, { useEffect, useState } from 'react';
import { OgiriBattleDetail } from '../../shared/ogiriBattleTypes';
import { CheckCircle2, Laugh, Loader2, Send, Sparkles, UserPlus } from 'lucide-react';
import { findViolatedSealedWord, OgiriBetaSealBox } from './OgiriBetaSealBox';

interface OpenPhaseProps {
  detail: OgiriBattleDetail;
  answerText: string;
  onChangeAnswerText: (val: string) => void;
  submitting: boolean;
  advancing: boolean;
  joining: boolean;
  onJoin: () => void;
  onSubmit: (e: React.FormEvent) => void;
  onAdvance: () => void;
}

export const OgiriBattleOpenPanel: React.FC<OpenPhaseProps> = ({
  detail,
  answerText,
  onChangeAnswerText,
  submitting,
  advancing,
  joining,
  onJoin,
  onSubmit,
  onAdvance,
}) => {
  const { battle } = detail;
  const allSubmitted = battle.participantCount > 0 && battle.submittedCount >= battle.participantCount;
  const [betaSealEnabled, setBetaSealEnabled] = useState<boolean>(false);
  const [sealedBetaText, setSealedBetaText] = useState<string>('');

  useEffect(() => {
    setSealedBetaText('');
  }, [battle.battleId]);

  const violatedSealedWord = betaSealEnabled
    ? findViolatedSealedWord(sealedBetaText, answerText)
    : null;

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-sm space-y-4">
      {!detail.isParticipant ? (
        <div className="text-center py-4 space-y-2">
          <p className="text-sm font-bold text-slate-800">この対決にはまだ参戦していません</p>
          <button
            type="button"
            disabled={joining}
            onClick={onJoin}
            className="px-5 py-2.5 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white keep-white font-black text-sm inline-flex items-center gap-2"
          >
            <UserPlus className="w-4 h-4" />
            <span>🙋 この対決に参戦する！</span>
          </button>
        </div>
      ) : detail.hasSubmitted ? (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-300 space-y-2">
          <div className="text-sm font-black text-emerald-900 flex items-center gap-1.5">
            <CheckCircle2 className="w-5 h-5 text-emerald-700" />
            <span>提出完了！開票まで回答と点数は秘密です</span>
          </div>
          <p className="text-sm font-bold text-slate-900 bg-white border border-emerald-200 rounded-lg px-3 py-2">
            あなたの回答：「{detail.myAnswerText}」
          </p>
          <p className="text-xs text-emerald-800 font-medium">
            みんなが提出し終わったら下のボタンから開票しよう！（全員揃わなくても提出済みメンバーだけで開票できます）
          </p>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="space-y-3">
          <OgiriBetaSealBox
            enabled={betaSealEnabled}
            onToggle={() => setBetaSealEnabled((v) => !v)}
            sealedText={sealedBetaText}
            onChangeSealedText={setSealedBetaText}
            answerText={answerText}
            disabled={submitting}
          />
          <div className="space-y-1.5">
            <textarea
              rows={3}
              maxLength={200}
              value={answerText}
              onChange={(e) => onChangeAnswerText(e.target.value)}
              placeholder="せーので披露する渾身のボケを入力..."
              disabled={submitting}
              className="w-full rounded-xl border border-slate-300 bg-slate-50 focus:bg-white p-3 text-sm sm:text-base font-bold text-slate-900 focus:outline-none focus:border-indigo-600"
            />
            <div className="flex justify-between text-[11px] text-slate-600">
              <span>※提出すると裏側でAI採点され、開票時に全員一斉オープン＆ポイント付与されます</span>
              <span className="font-mono font-bold">目安 40字 / {answerText.length}字</span>
            </div>
          </div>
          <button
            type="submit"
            disabled={submitting || !answerText.trim() || Boolean(violatedSealedWord)}
            className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-sky-700 hover:bg-sky-800 text-white keep-white font-black text-sm flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <Send className="w-4 h-4" />
            <span>{submitting ? '回答を送信＆裏でAI採点中...' : '回答を提出する（秘密ロック）'}</span>
          </button>
        </form>
      )}

      {battle.submittedCount > 0 && (
        <div className="pt-3 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <span className="text-xs font-bold text-slate-700">
            {allSubmitted
              ? '🎉 参戦メンバー全員が提出しました！'
              : `現在 ${battle.submittedCount}/${battle.participantCount} 人が提出済みです`}
          </span>
          <button
            type="button"
            disabled={advancing}
            onClick={onAdvance}
            className={`px-5 py-2.5 rounded-xl font-black text-sm flex items-center justify-center gap-2 shadow-sm transition-all ${
              allSubmitted
                ? 'bg-amber-600 hover:bg-amber-700 text-white keep-white'
                : 'bg-slate-700 hover:bg-slate-600 text-white keep-white'
            } disabled:opacity-50`}
          >
            <Sparkles className="w-4 h-4" />
            <span>
              {advancing
                ? '開票中...'
                : battle.isBlind
                ? '🥁 匿名お披露目へ進む！'
                : '🥁 せーの、開票する！'}
            </span>
          </button>
        </div>
      )}
    </div>
  );
};

interface VotingPhaseProps {
  detail: OgiriBattleDetail;
  reactingId: string | null;
  advancing: boolean;
  onToggleLaugh: (answerId: string) => void;
  onAdvance: () => void;
}

export const OgiriBattleVotingPanel: React.FC<VotingPhaseProps> = ({
  detail,
  reactingId,
  advancing,
  onToggleLaugh,
  onAdvance,
}) => (
  <div className="bg-white border-2 border-amber-300 rounded-2xl p-4 sm:p-5 shadow-sm space-y-4">
    <div className="space-y-1">
      <h4 className="text-base font-black text-amber-900">
        🙈 匿名ブラインドお披露目＆「😂 笑った」投票！
      </h4>
      <p className="text-xs text-slate-700 font-bold">
        誰の回答かとAI点数はまだ秘密！読み上げて面白いと思った回答に「笑った」を押してから発表しよう。
      </p>
    </div>

    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
      {detail.votingEntries.map((entry) => (
        <div
          key={entry.answerId}
          className="bg-slate-50 border border-slate-300 rounded-2xl p-4 flex flex-col justify-between gap-3"
        >
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="px-2.5 py-0.5 rounded-md bg-white border border-slate-300 font-mono text-xs font-black text-slate-800">
                {entry.label}
              </span>
              {entry.isMine && (
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-sky-100 text-sky-900">
                  あなたの回答
                </span>
              )}
            </div>
            <p className="text-base sm:text-lg font-black text-slate-900 leading-snug">
              「{entry.answerText}」
            </p>
          </div>

          {entry.isMine ? (
            <span className="text-xs font-bold text-slate-500">
              😂 笑った票: {entry.laughCount}
            </span>
          ) : (
            <button
              type="button"
              disabled={reactingId === entry.answerId}
              onClick={() => onToggleLaugh(entry.answerId)}
              className={`self-start px-3.5 py-1.5 rounded-xl text-xs font-black flex items-center gap-1.5 border transition-all ${
                entry.userReacted
                  ? 'bg-amber-600 text-white keep-white border-amber-700 shadow-sm'
                  : 'bg-white text-amber-900 border-amber-300 hover:bg-amber-50'
              } disabled:opacity-50`}
            >
              <Laugh className="w-4 h-4" />
              <span>笑った</span>
              <span className="font-mono">{entry.laughCount}</span>
            </button>
          )}
        </div>
      ))}
    </div>

    <div className="pt-2 border-t border-slate-200 flex justify-end">
      <button
        type="button"
        disabled={advancing}
        onClick={onAdvance}
        className="w-full sm:w-auto px-5 py-3 rounded-xl bg-fuchsia-700 hover:bg-fuchsia-800 text-white keep-white font-black text-sm flex items-center justify-center gap-2 shadow-sm disabled:opacity-50"
      >
        <Sparkles className="w-4 h-4" />
        <span>{advancing ? 'AI司会が集計中...' : '🎉 作者＆AI採点を一斉発表！'}</span>
      </button>
    </div>
  </div>
);

export const OgiriBattleRevealingPanel: React.FC<{ detail: OgiriBattleDetail }> = ({
  detail,
}) => (
  <div className="bg-gradient-to-br from-fuchsia-50 via-white to-indigo-50 border-2 border-fuchsia-300 rounded-2xl p-6 sm:p-8 shadow-sm text-center space-y-4">
    <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-fuchsia-100 border border-fuchsia-300 text-fuchsia-700 animate-pulse mx-auto">
      <Loader2 className="w-8 h-8 animate-spin" />
    </div>
    <div className="space-y-1.5">
      <h4 className="text-lg sm:text-xl font-black text-fuchsia-900">
        🥁✨ ただいま開票・AI司会が集計中…
      </h4>
      <p className="text-xs sm:text-sm font-bold text-slate-700 max-w-md mx-auto leading-relaxed">
        誰かが開票ボタンを押しました！AI司会の総評とみんなのスコアをまとめて準備しています。まもなく全員の画面に結果が発表されます…
      </p>
    </div>
    <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1">
      {detail.battle.participants.map((p) => (
        <span
          key={p.userId}
          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-bold border ${
            p.hasSubmitted
              ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
              : 'bg-slate-50 text-slate-600 border-slate-200'
          }`}
        >
          <span>{p.userAvatar}</span>
          <span>{p.userName}</span>
          <span>{p.hasSubmitted ? '✅' : '—'}</span>
        </span>
      ))}
    </div>
  </div>
);
