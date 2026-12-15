import React, { useState, useRef } from 'react';
import confetti from 'canvas-confetti';
import {
  OgiriAnswerResult,
  OgiriGenreId,
  OgiriPromptRecord,
  OgiriTechniqueId,
} from '../../shared/ogiriTypes';
import { User } from '../types';
import { OgiriBattleLobby } from './OgiriBattleLobby';
import { OgiriBattleRoom } from './OgiriBattleRoom';
import { OgiriHallOfFame } from './OgiriHallOfFame';
import { OgiriMyHistory } from './OgiriMyHistory';
import { OgiriPromptCard } from './OgiriPromptCard';
import { OgiriPromptControls } from './OgiriPromptControls';
import { OgiriResultCard } from './OgiriResultCard';
import { OgiriScoringGuide } from './OgiriScoringGuide';
import {
  publishOgiriHallOfFame,
  requestOgiriPrompt,
  revealOgiriHint,
  submitOgiriScore,
  submitOgiriSecondReview,
} from './ogiriApi';
import { AlertCircle, BookOpen, RefreshCw } from 'lucide-react';

interface OgiriQuestProps {
  currentUser: User;
  onPointsUpdate: (newPoints: number) => void;
  onActionSuccess: () => void;
}

export const OgiriQuest: React.FC<OgiriQuestProps> = ({
  currentUser,
  onPointsUpdate,
  onActionSuccess,
}) => {
  const [subTab, setSubTab] = useState<'play' | 'battle' | 'hall_of_fame' | 'history'>('play');
  const [activeBattleId, setActiveBattleId] = useState<string | null>(null);
  const [selectedModeType, setSelectedModeType] = useState<OgiriTechniqueId | 'random'>('random');
  const [selectedGenre, setSelectedGenre] = useState<OgiriGenreId>('random');
  const [showTechniqueGuide, setShowTechniqueGuide] = useState<boolean>(false);
  const [showScoringGuide, setShowScoringGuide] = useState<boolean>(false);

  const [currentPrompt, setCurrentPrompt] = useState<OgiriPromptRecord | null>(null);
  const [answerText, setAnswerText] = useState<string>('');
  const [betaSealEnabled, setBetaSealEnabled] = useState<boolean>(false);
  const [sealedBetaText, setSealedBetaText] = useState<string>('');
  const [parentAnswerId, setParentAnswerId] = useState<string | null>(null);

  const [isGeneratingPrompt, setIsGeneratingPrompt] = useState<boolean>(false);
  const [isScoring, setIsScoring] = useState<boolean>(false);
  const [pendingSecondReview, setPendingSecondReview] = useState<{
    answerId: string;
    primaryScore: number;
  } | null>(null);

  const [result, setResult] = useState<OgiriAnswerResult | null>(null);
  const [revealedBrushup, setRevealedBrushup] = useState<string | null>(null);
  const [isRevealingHint, setIsRevealingHint] = useState<boolean>(false);
  const [isPostingHof, setIsPostingHof] = useState<boolean>(false);
  const [hofRefreshTrigger, setHofRefreshTrigger] = useState<number>(0);

  const [errorMsg, setErrorMsg] = useState<string>('');
  const [errorAction, setErrorAction] = useState<'prompt' | 'score' | 'second_review' | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const applyCompletedResult = (resObj: OgiriAnswerResult) => {
    setResult(resObj);
    setRevealedBrushup(resObj.brushupText);
    setPendingSecondReview(null);
    if (resObj.newTotalPoints !== undefined) {
      onPointsUpdate(resObj.newTotalPoints);
    }
    if (resObj.pointsAwarded > 0) {
      onActionSuccess();
    }
    if (resObj.scoreTotal >= 90) {
      try {
        confetti({ particleCount: 90, spread: 75, origin: { y: 0.6 } });
      } catch (err) {
        console.error('[OGIRI_CONFETTI] animation error', err);
      }
    }
  };

  const handleGeneratePrompt = async () => {
    if (isGeneratingPrompt || isScoring) return;
    setIsGeneratingPrompt(true);
    setErrorMsg('');
    setErrorAction(null);
    try {
      const prompt = await requestOgiriPrompt({
        userId: currentUser.id,
        modeType: selectedModeType === 'random' ? null : selectedModeType,
        genre: selectedGenre,
      });
      setCurrentPrompt(prompt);
      setAnswerText('');
      setSealedBetaText('');
      setParentAnswerId(null);
      setResult(null);
      setRevealedBrushup(null);
      setPendingSecondReview(null);
    } catch (err) {
      console.error('[OGIRI_PROMPT] error', err);
      setErrorMsg(err instanceof Error ? err.message : '通信に失敗しました。再試行してください。');
      setErrorAction('prompt');
    } finally {
      setIsGeneratingPrompt(false);
    }
  };

  const runSecondReview = async (answerId: string) => {
    setIsScoring(true);
    setErrorMsg('');
    setErrorAction(null);
    try {
      const completed = await submitOgiriSecondReview(answerId);
      applyCompletedResult(completed);
    } catch (err) {
      console.error('[OGIRI_SECOND_REVIEW] error', err);
      setErrorMsg(
        err instanceof Error
          ? err.message
          : '二段審査中に通信エラーが発生しました。回答は保存されているので再審査できます。'
      );
      setErrorAction('second_review');
    } finally {
      setIsScoring(false);
    }
  };

  const handleSubmitAnswer = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!currentPrompt || isScoring) return;
    const trimmed = answerText.trim();
    if (!trimmed) {
      setErrorMsg('回答を入力してください。');
      setErrorAction(null);
      return;
    }

    setIsScoring(true);
    setErrorMsg('');
    setErrorAction(null);
    try {
      const outcome = await submitOgiriScore({
        userId: currentUser.id,
        promptId: currentPrompt.id,
        answerText: trimmed,
        parentAnswerId,
        sealedBetaText: betaSealEnabled && sealedBetaText.trim() ? sealedBetaText.trim() : undefined,
      });
      if (outcome.pendingSecondReview) {
        setPendingSecondReview({
          answerId: outcome.answerId,
          primaryScore: outcome.primaryScore,
        });
        await runSecondReview(outcome.answerId);
        return;
      }
      applyCompletedResult(outcome.result);
    } catch (err) {
      console.error('[OGIRI_SCORE] error', err);
      setErrorMsg(
        err instanceof Error
          ? err.message
          : '通信に失敗しました。回答は保持されているのでそのまま再試行できます。'
      );
      setErrorAction('score');
    } finally {
      setIsScoring(false);
    }
  };

  const handleRevealHint = async () => {
    if (!result || isRevealingHint) return;
    setIsRevealingHint(true);
    setErrorMsg('');
    try {
      const brushup = await revealOgiriHint(result.answerId, currentUser.id);
      setRevealedBrushup(brushup);
      setCurrentPrompt((prev) => (prev ? { ...prev, hintRevealed: true } : prev));
    } catch (err) {
      console.error('[OGIRI_HINT] error', err);
      setErrorMsg(err instanceof Error ? err.message : 'ヒントの取得中に通信エラーが発生しました。');
    } finally {
      setIsRevealingHint(false);
    }
  };

  const handleAddToHallOfFame = async () => {
    if (!result || isPostingHof) return;
    setIsPostingHof(true);
    setErrorMsg('');
    try {
      await publishOgiriHallOfFame(result.answerId, currentUser.id);
      setResult((prev) => (prev ? { ...prev, isHallOfFame: true } : prev));
      setHofRefreshTrigger((n) => n + 1);
    } catch (err) {
      console.error('[OGIRI_HOF_ADD] error', err);
      setErrorMsg(err instanceof Error ? err.message : '殿堂入り掲載中に通信エラーが発生しました。');
    } finally {
      setIsPostingHof(false);
    }
  };

  const handleAnotherAnswer = () => {
    if (currentPrompt?.hintRevealed || revealedBrushup !== null) return;
    setResult(null);
    setRevealedBrushup(null);
    setParentAnswerId(null);
    setAnswerText('');
    setErrorMsg('');
    setTimeout(() => textareaRef.current?.focus(), 50);
  };

  const handleRewriteWithFeedback = () => {
    if (!result || currentPrompt?.hintRevealed || revealedBrushup !== null) return;
    setParentAnswerId(result.answerId);
    setAnswerText(result.answerText);
    setResult(null);
    setRevealedBrushup(null);
    setErrorMsg('');
    setTimeout(() => textareaRef.current?.focus(), 50);
  };

  return (
    <div className="space-y-5 animate-fade-in">
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="space-y-0.5">
          <h2 className="text-lg sm:text-xl font-black text-slate-900 flex items-center gap-2 flex-wrap">
            <span>🎭 大喜利道場</span>
            <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-fuchsia-100 text-fuchsia-800 border border-fuchsia-200">
              AI採点 Ver.2.0
            </span>
            <button
              type="button"
              onClick={() => setShowScoringGuide((v) => !v)}
              aria-expanded={showScoringGuide}
              className="text-[11px] font-black px-2.5 py-1 rounded-full bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 flex items-center gap-1 transition-colors"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>{showScoringGuide ? 'ガイド・指南書を閉じる' : '採点基準・トレーニング指南書'}</span>
            </button>
          </h2>
          <p className="text-xs text-slate-600">
            正解のない発想を鍛えよう！80点以上でボーナス、90点以上で殿堂入り＆50〜100pt！
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 bg-slate-100 p-1 rounded-xl border border-slate-300 w-full lg:w-auto lg:shrink-0">
          <button
            type="button"
            onClick={() => setSubTab('play')}
            className={`px-2.5 py-2 rounded-lg text-xs font-black transition-all whitespace-nowrap flex items-center justify-center gap-1 min-w-0 ${
              subTab === 'play'
                ? 'bg-fuchsia-700 text-white keep-white shadow-sm'
                : 'text-slate-700 hover:text-slate-900'
            }`}
          >
            🎯 ひとりで挑む
          </button>
          <button
            type="button"
            onClick={() => setSubTab('battle')}
            className={`px-2.5 py-2 rounded-lg text-xs font-black transition-all whitespace-nowrap flex items-center justify-center gap-1 min-w-0 ${
              subTab === 'battle'
                ? 'bg-indigo-700 text-white keep-white shadow-sm'
                : 'text-slate-700 hover:text-slate-900'
            }`}
          >
            ⚔️ 家族対決
          </button>
          <button
            type="button"
            onClick={() => setSubTab('hall_of_fame')}
            className={`px-2.5 py-2 rounded-lg text-xs font-black transition-all whitespace-nowrap flex items-center justify-center gap-1 min-w-0 ${
              subTab === 'hall_of_fame'
                ? 'bg-amber-700 text-white keep-white shadow-sm'
                : 'text-slate-700 hover:text-slate-900'
            }`}
          >
            🏆 殿堂入り
          </button>
          <button
            type="button"
            onClick={() => setSubTab('history')}
            className={`px-2.5 py-2 rounded-lg text-xs font-black transition-all whitespace-nowrap flex items-center justify-center gap-1 min-w-0 ${
              subTab === 'history'
                ? 'bg-slate-700 text-white keep-white shadow-sm'
                : 'text-slate-700 hover:text-slate-900'
            }`}
          >
            📜 自分の履歴
          </button>
        </div>
      </div>

      {showScoringGuide && (
        <OgiriScoringGuide onClose={() => setShowScoringGuide(false)} />
      )}

      {subTab === 'hall_of_fame' ? (
        <OgiriHallOfFame currentUser={currentUser} refreshTrigger={hofRefreshTrigger} />
      ) : subTab === 'history' ? (
        <OgiriMyHistory
          currentUser={currentUser}
          onOpenHallOfFame={() => {
            setHofRefreshTrigger((n) => n + 1);
            setSubTab('hall_of_fame');
          }}
          onPublishedHallOfFame={() => setHofRefreshTrigger((n) => n + 1)}
        />
      ) : subTab === 'battle' ? (
        activeBattleId ? (
          <OgiriBattleRoom
            battleId={activeBattleId}
            currentUser={currentUser}
            onBack={() => setActiveBattleId(null)}
            onSelectBattle={setActiveBattleId}
            onBattleRevealed={onActionSuccess}
            onOpenHallOfFame={() => {
              setHofRefreshTrigger((n) => n + 1);
              setSubTab('hall_of_fame');
            }}
          />
        ) : (
          <OgiriBattleLobby
            currentUser={currentUser}
            onOpenBattle={(id) => setActiveBattleId(id)}
          />
        )
      ) : (
        <div className="space-y-5">
          <OgiriPromptControls
            selectedModeType={selectedModeType}
            onChangeModeType={(v) => {
              setSelectedModeType(v);
              setShowTechniqueGuide(false);
            }}
            selectedGenre={selectedGenre}
            onChangeGenre={setSelectedGenre}
            showTechniqueGuide={showTechniqueGuide}
            onToggleTechniqueGuide={() => setShowTechniqueGuide((v) => !v)}
            hasCurrentPrompt={Boolean(currentPrompt)}
            isBusy={isGeneratingPrompt || isScoring}
            isGeneratingPrompt={isGeneratingPrompt}
            onGeneratePrompt={handleGeneratePrompt}
          />

          {errorMsg && (
            <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-300 text-rose-900 text-xs font-bold flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-700 shrink-0" />
                <span>{errorMsg}</span>
              </div>
              {errorAction && (
                <button
                  type="button"
                  onClick={() => {
                    if (errorAction === 'prompt') handleGeneratePrompt();
                    else if (errorAction === 'score') handleSubmitAnswer();
                    else if (errorAction === 'second_review' && pendingSecondReview) {
                      runSecondReview(pendingSecondReview.answerId);
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg bg-rose-700 text-white keep-white font-black text-xs flex items-center gap-1 shrink-0 self-start sm:self-auto"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{errorAction === 'second_review' ? '再審査をやり直す' : '再試行する'}</span>
                </button>
              )}
            </div>
          )}

          <OgiriPromptCard
            currentPrompt={currentPrompt}
            answerText={answerText}
            onChangeAnswerText={setAnswerText}
            betaSealEnabled={betaSealEnabled}
            onToggleBetaSeal={() => setBetaSealEnabled((v) => !v)}
            sealedBetaText={sealedBetaText}
            onChangeSealedBetaText={setSealedBetaText}
            parentAnswerId={parentAnswerId}
            onCancelRewrite={() => setParentAnswerId(null)}
            isScoring={isScoring}
            hasResult={Boolean(result)}
            pendingSecondReview={pendingSecondReview}
            textareaRef={textareaRef}
            onSubmitAnswer={handleSubmitAnswer}
          />

          {result && (
            <OgiriResultCard
              result={result}
              hintRevealed={Boolean(currentPrompt?.hintRevealed)}
              revealedBrushup={revealedBrushup}
              isRevealingHint={isRevealingHint}
              isPostingHof={isPostingHof}
              isGeneratingPrompt={isGeneratingPrompt}
              onRevealHint={handleRevealHint}
              onAddToHallOfFame={handleAddToHallOfFame}
              onOpenHallOfFame={() => setSubTab('hall_of_fame')}
              onNextPrompt={handleGeneratePrompt}
              onAnotherAnswer={handleAnotherAnswer}
              onRewriteWithFeedback={handleRewriteWithFeedback}
            />
          )}
        </div>
      )}
    </div>
  );
};
