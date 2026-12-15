import React from 'react';
import {
  OGIRI_GENRES,
  OGIRI_TECHNIQUES,
  OgiriPromptRecord,
} from '../../shared/ogiriTypes';
import { Crown, Send } from 'lucide-react';
import { findViolatedSealedWord, OgiriBetaSealBox } from './OgiriBetaSealBox';

interface OgiriPromptCardProps {
  currentPrompt: OgiriPromptRecord | null;
  answerText: string;
  onChangeAnswerText: (val: string) => void;
  betaSealEnabled: boolean;
  onToggleBetaSeal: () => void;
  sealedBetaText: string;
  onChangeSealedBetaText: (val: string) => void;
  parentAnswerId: string | null;
  onCancelRewrite: () => void;
  isScoring: boolean;
  hasResult: boolean;
  pendingSecondReview: { answerId: string; primaryScore: number } | null;
  textareaRef: React.RefObject<HTMLTextAreaElement>;
  onSubmitAnswer: (e?: React.FormEvent) => void;
}

const TECHNIQUE_MAP = new Map(OGIRI_TECHNIQUES.map((t) => [t.id, t]));

export const OgiriPromptCard: React.FC<OgiriPromptCardProps> = ({
  currentPrompt,
  answerText,
  onChangeAnswerText,
  betaSealEnabled,
  onToggleBetaSeal,
  sealedBetaText,
  onChangeSealedBetaText,
  parentAnswerId,
  onCancelRewrite,
  isScoring,
  hasResult,
  pendingSecondReview,
  textareaRef,
  onSubmitAnswer,
}) => {
  const violatedSealedWord = betaSealEnabled
    ? findViolatedSealedWord(sealedBetaText, answerText)
    : null;
  if (!currentPrompt) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-3 shadow-sm">
        <div className="text-4xl">🎤</div>
        <h3 className="text-base font-black text-slate-900">まずは「お題を出す」を押してみよう！</h3>
        <p className="text-xs text-slate-600 max-w-md mx-auto leading-relaxed">
          1日何問でも挑戦できます。まずは思いついたボケを出して、AIのロジック解剖と添削から2歩目・3歩目のズラし方をつかもう。
        </p>
      </div>
    );
  }

  return (
    <div className="bg-white border-2 border-fuchsia-300 rounded-2xl p-4 sm:p-6 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="px-2.5 py-0.5 rounded-full bg-fuchsia-700 text-white keep-white text-xs font-black">
          お題
        </span>
        {currentPrompt.modeType && TECHNIQUE_MAP.get(currentPrompt.modeType) && (
          <span className="px-2.5 py-0.5 rounded-full bg-indigo-100 text-indigo-900 border border-indigo-200 text-xs font-bold">
            型指定: {TECHNIQUE_MAP.get(currentPrompt.modeType)!.shortName}（成功+5pt）
          </span>
        )}
        <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 text-xs font-bold">
          {OGIRI_GENRES.find((g) => g.id === currentPrompt.genre)?.label || 'おまかせ'}
        </span>
        {currentPrompt.hintRevealed && (
          <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-xs font-bold">
            お手本確認済（このお題は終了）
          </span>
        )}
      </div>

      <p className="text-lg sm:text-2xl font-black text-slate-900 leading-snug">
        {currentPrompt.promptText}
      </p>

      {pendingSecondReview && isScoring && (
        <div className="p-4 rounded-2xl bg-gradient-to-r from-amber-50 to-fuchsia-50 border-2 border-amber-400 text-center space-y-1.5">
          <div className="text-sm font-black text-amber-900 flex items-center justify-center gap-2">
            <Crown className="w-5 h-5 text-amber-700 animate-bounce" />
            <span>80点以上！上位AI最終審査中（一次採点 {pendingSecondReview.primaryScore}点）</span>
          </div>
          <p className="text-xs font-bold text-slate-700">
            上位AIが最終スコアを厳正に再審査しています...
          </p>
        </div>
      )}

      {!hasResult && !pendingSecondReview && !currentPrompt.hintRevealed && (
        <form onSubmit={onSubmitAnswer} className="space-y-3">
          {parentAnswerId && (
            <div className="p-2.5 rounded-xl bg-sky-50 border border-sky-200 text-xs font-bold text-sky-900 flex items-center justify-between gap-2">
              <span>✏️ 添削を見て書き直し中（前回スコアを超えると差分pt付与！）</span>
              <button
                type="button"
                onClick={onCancelRewrite}
                className="text-sky-700 hover:underline shrink-0"
              >
                通常回答に戻す
              </button>
            </div>
          )}

          <OgiriBetaSealBox
            enabled={betaSealEnabled}
            onToggle={onToggleBetaSeal}
            sealedText={sealedBetaText}
            onChangeSealedText={onChangeSealedBetaText}
            answerText={answerText}
            disabled={isScoring}
          />

          <div className="space-y-1.5">
            <textarea
              ref={textareaRef}
              rows={3}
              maxLength={200}
              value={answerText}
              onChange={(e) => onChangeAnswerText(e.target.value)}
              placeholder="ここに面白い回答を入力..."
              disabled={isScoring}
              className="w-full rounded-xl border border-slate-300 bg-slate-50 focus:bg-white p-3 text-sm sm:text-base font-bold text-slate-900 focus:outline-none focus:border-fuchsia-600 disabled:opacity-60"
            />
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-[11px] text-slate-600">
              <span>
                ※語感・言い換え系は数文字、情景・人間観察系は20〜30字が適正。短くても正当に評価されます！
              </span>
              <span
                className={`font-mono font-bold shrink-0 ${
                  answerText.length > 40 ? 'text-amber-700' : 'text-slate-600'
                }`}
              >
                目安 40字 / {answerText.length}字
              </span>
            </div>
          </div>

          <button
            type="submit"
            disabled={isScoring || !answerText.trim() || Boolean(violatedSealedWord)}
            className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-sky-700 hover:bg-sky-800 text-white keep-white font-black text-sm flex items-center justify-center gap-2 shadow-sm transition-all disabled:opacity-50"
          >
            <Send className={`w-4 h-4 ${isScoring ? 'animate-pulse' : ''}`} />
            <span>{isScoring ? 'AI審査員が採点中...' : 'AIに採点してもらう'}</span>
          </button>
        </form>
      )}
    </div>
  );
};
