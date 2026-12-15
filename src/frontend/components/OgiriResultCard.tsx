import React from 'react';
import {
  OGIRI_TECHNIQUES,
  OgiriAnswerResult,
  OgiriScoreBreakdown,
} from '../../shared/ogiriTypes';
import {
  ArrowRight,
  CheckCircle2,
  Crown,
  Edit3,
  Lightbulb,
  RotateCcw,
  Sparkles,
} from 'lucide-react';

interface OgiriResultCardProps {
  result: OgiriAnswerResult;
  hintRevealed: boolean;
  revealedBrushup: string | null;
  isRevealingHint: boolean;
  isPostingHof: boolean;
  isGeneratingPrompt: boolean;
  onRevealHint: () => void;
  onAddToHallOfFame: () => void;
  onOpenHallOfFame: () => void;
  onNextPrompt: () => void;
  onAnotherAnswer: () => void;
  onRewriteWithFeedback: () => void;
}

const SCORE_ITEMS: Array<{ key: keyof OgiriScoreBreakdown; label: string }> = [
  { key: 'chakuganten', label: '着眼点とフリの活用' },
  { key: 'hikyori', label: '最大飛距離（ズレ）' },
  { key: 'nattokukan', label: '納得感（論理結合）' },
  { key: 'hikizan', label: '引き算と語順（キレ）' },
  { key: 'tango', label: '単語の強度（解像度）' },
];

const TECHNIQUE_MAP = new Map(OGIRI_TECHNIQUES.map((t) => [t.id, t]));

const getScoreBarColor = (score: number) => {
  if (score >= 16) return 'bg-emerald-600';
  if (score >= 12) return 'bg-sky-600';
  return 'bg-amber-600';
};

export const OgiriResultCard: React.FC<OgiriResultCardProps> = ({
  result,
  hintRevealed,
  revealedBrushup,
  isRevealingHint,
  isPostingHof,
  isGeneratingPrompt,
  onRevealHint,
  onAddToHallOfFame,
  onOpenHallOfFame,
  onNextPrompt,
  onAnotherAnswer,
  onRewriteWithFeedback,
}) => {
  const isPromptEnded = hintRevealed || revealedBrushup !== null;
  const rankBadgeClass =
    result.scoreTotal >= 90
      ? 'bg-amber-100 text-amber-900 border-amber-400'
      : result.scoreTotal >= 80
      ? 'bg-fuchsia-100 text-fuchsia-900 border-fuchsia-300'
      : result.scoreTotal >= 70
      ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
      : 'bg-slate-100 text-slate-800 border-slate-300';

  return (
    <div className="bg-white border-2 border-slate-300 rounded-2xl p-4 sm:p-6 shadow-sm space-y-5">
      {/* スコア & 獲得ポイントヘッダー */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div className="flex items-center gap-4">
          <div className="text-center px-4 py-2 rounded-2xl bg-slate-100 border border-slate-300">
            <div className="text-[11px] font-bold text-slate-600">総合スコア</div>
            <div className="text-3xl sm:text-4xl font-black font-mono text-slate-900">
              {result.scoreTotal}
              <span className="text-sm font-bold ml-0.5">点</span>
            </div>
          </div>
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className={`px-3 py-1 rounded-xl text-sm font-black border ${rankBadgeClass}`}>
                {result.rank}
              </span>
              {result.assistFlag && (
                <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-bold">
                  📝 参考記録（アシスト有）
                </span>
              )}
            </div>
            <div className="text-xs font-bold text-slate-700">「{result.answerText}」</div>
            <div className="text-[11px] text-slate-500 font-mono">
              採点モデル: {result.scoredModel}
              {result.primaryScore !== null && result.primaryScore !== result.scoreTotal
                ? `（一次採点 ${result.primaryScore}点 → 最終 ${result.scoreTotal}点）`
                : ''}
            </div>
          </div>
        </div>

        {/* 獲得ポイント */}
        <div className="bg-amber-50 border border-amber-300 rounded-2xl px-4 py-3 text-right shrink-0">
          <div className="text-[11px] font-bold text-amber-900">獲得ポイント</div>
          <div className="text-2xl font-black font-mono text-amber-800">
            +{result.pointsAwarded} pt
          </div>
          <div className="text-[11px] text-amber-900 space-y-0.5 mt-0.5">
            {result.pointBreakdown.isDuplicate ? (
              <span>同一・類似回答のため対象外</span>
            ) : (
              <>
                {result.pointBreakdown.stagePoints > 0 && (
                  <div>
                    段階pt: +{result.pointBreakdown.stagePoints}pt
                    {result.pointBreakdown.rewriteDiffApplied ? ' (差分)' : ''}
                  </div>
                )}
                {result.pointBreakdown.modeTypeBonus > 0 && (
                  <div>型縛り成功: +{result.pointBreakdown.modeTypeBonus}pt</div>
                )}
                {result.pointBreakdown.first80Bonus > 0 && (
                  <div>本日初80点+: +{result.pointBreakdown.first80Bonus}pt</div>
                )}
                {result.pointBreakdown.isJackpot && (
                  <div className="font-bold text-fuchsia-800">🎰 90点+ 殿堂級ジャックポット（上限外）！</div>
                )}
                {result.pointBreakdown.dailyCapApplied && result.pointBreakdown.dailyUnder90Limit > 0 && (
                  <div className="font-bold text-rose-700">
                    89点以下日次上限({result.pointBreakdown.dailyUnder90Limit}pt)適用（※90点以上は上限外）
                  </div>
                )}
                {!result.pointBreakdown.isJackpot && result.pointBreakdown.dailyUnder90Limit > 0 && (
                  <div className="text-[10px] text-amber-800/80 font-mono">
                    本日通常枠: {Math.min(result.pointBreakdown.dailyUnder90Limit, result.pointBreakdown.dailyUnder90UsedBefore + result.pointsAwarded)} / {result.pointBreakdown.dailyUnder90Limit}pt
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* 90点以上 特別演出 & 殿堂に飾るボタン */}
      {result.scoreTotal >= 90 && (
        <div className="p-4 rounded-2xl bg-gradient-to-r from-amber-50 via-yellow-50 to-fuchsia-50 border-2 border-amber-400 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="text-sm sm:text-base font-black text-amber-900 flex items-center gap-1.5">
              <Crown className="w-5 h-5 text-amber-700" />
              <span>90点以上の殿堂級回答が出ました！</span>
            </div>
            <p className="text-xs text-slate-700 font-bold">
              {result.assistFlag
                ? '※ヒント（完成文）閲覧後の「参考記録」のため、自己ベスト・殿堂入り対象外です。'
                : '家族みんなが見られる殿堂入りページに飾ることができます！'}
            </p>
          </div>
          {!result.assistFlag && (
            result.isHallOfFame ? (
              <button
                type="button"
                onClick={onOpenHallOfFame}
                className="px-4 py-2 rounded-xl bg-emerald-700 text-white keep-white font-black text-xs flex items-center gap-1.5 shrink-0"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>殿堂に飾りました（見に行く）</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onAddToHallOfFame}
                disabled={isPostingHof}
                className="px-4 py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white keep-white font-black text-xs sm:text-sm flex items-center gap-1.5 shadow-sm shrink-0 disabled:opacity-50"
              >
                <Crown className="w-4 h-4" />
                <span>{isPostingHof ? '掲載中...' : '🏆 殿堂に飾る'}</span>
              </button>
            )
          )}
        </div>
      )}

      {/* 一言講評 & ロジック解剖 */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
          <div className="text-xs font-black text-slate-700">💬 一言講評</div>
          <p className="text-sm font-bold text-slate-900 leading-relaxed">{result.oneLineComment}</p>
        </div>
        <div className="p-3.5 rounded-xl bg-indigo-50/70 border border-indigo-200 space-y-1.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-xs font-black text-indigo-900">🔬 ロジック解剖</span>
            <div className="flex flex-wrap gap-1">
              {result.logicTypes.map((tid) => (
                <span
                  key={tid}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white border border-indigo-200 text-[11px] font-bold text-indigo-800"
                >
                  <Sparkles className="w-3 h-3" />
                  {TECHNIQUE_MAP.get(tid)?.shortName || tid}
                </span>
              ))}
            </div>
          </div>
          <p className="text-xs font-medium text-slate-800 leading-relaxed">{result.logicAnalysis}</p>
        </div>
      </div>

      {/* 5項目スコアバー */}
      <div className="space-y-2.5">
        <div className="text-xs font-black text-slate-700">📊 5項目評価（各20点満点）</div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {SCORE_ITEMS.map(({ key, label }) => {
            const val = result.scoreBreakdown[key];
            const pct = Math.round((val / 20) * 100);
            return (
              <div key={key} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span className="text-slate-800">{label}</span>
                  <span className="font-mono font-black text-slate-900">{val} / 20</span>
                </div>
                <div className="w-full h-2 rounded-full bg-slate-200 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${getScoreBarColor(val)}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 添削アドバイス & 1歩目対比 */}
      <div className="p-4 rounded-xl bg-sky-50 border border-sky-200 space-y-2.5">
        <div className="text-xs font-black text-sky-900">✏️ 伸ばしポイント（具体的な添削）</div>
        <div className="space-y-2">
          {result.feedback.map((fb, idx) => (
            <div key={idx} className="bg-white border border-sky-200 rounded-lg p-2.5 text-xs space-y-0.5">
              <div className="font-black text-sky-900">
                {fb.item}（{fb.score}/20点）
              </div>
              <p className="text-slate-800 leading-relaxed">{fb.advice}</p>
            </div>
          ))}
        </div>
        {result.betaExample && (
          <div className="text-xs text-slate-700 font-medium pt-1">
            <span className="font-black text-slate-900">💡 ありがちな1歩目との対比: </span>
            {result.betaExample}
          </div>
        )}
      </div>

      {/* ブラッシュアップ完成文（デフォルト非表示、閲覧後はそのお題は終了） */}
      {revealedBrushup !== null ? (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 space-y-1">
          <div className="text-xs font-black text-amber-900 flex items-center gap-1.5">
            <Lightbulb className="w-4 h-4 text-amber-700" />
            <span>✨ ブラッシュアップ完成文</span>
          </div>
          <p className="text-sm font-black text-slate-900">「{revealedBrushup}」</p>
          <p className="text-[11px] text-amber-900 font-bold pt-1">
            ※お手本を確認したため、このお題は終了です。「次のお題」に挑戦しよう！
          </p>
        </div>
      ) : (
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="text-xs text-slate-700">
            <span className="font-black text-slate-900">ブラッシュアップ完成文（ヒント）</span>
            <span className="block text-[11px] text-slate-600">
              ※完成文（お手本）を見ると、このお題は終了となり「次のお題」へ進みます。先に自分で書き直したい場合は下のボタンを使ってね！
            </span>
          </div>
          <button
            type="button"
            onClick={onRevealHint}
            disabled={isRevealingHint}
            className="px-3.5 py-2 rounded-xl bg-white hover:bg-amber-50 border border-amber-400 text-amber-900 font-black text-xs flex items-center gap-1.5 shrink-0 disabled:opacity-50"
          >
            <Lightbulb className="w-3.5 h-3.5" />
            <span>{isRevealingHint ? '読み込み中...' : 'ヒント（完成文）を見る'}</span>
          </button>
        </div>
      )}

      {/* 次アクションボタン */}
      <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-slate-200">
        <button
          type="button"
          onClick={onNextPrompt}
          disabled={isGeneratingPrompt}
          className="px-4 py-2.5 rounded-xl bg-fuchsia-700 hover:bg-fuchsia-800 text-white keep-white font-black text-xs sm:text-sm flex items-center gap-1.5 shadow-sm disabled:opacity-50"
        >
          <ArrowRight className="w-4 h-4" />
          <span>次のお題</span>
        </button>
        {!isPromptEnded && (
          <>
            <button
              type="button"
              onClick={onAnotherAnswer}
              className="px-4 py-2.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 font-black text-xs sm:text-sm flex items-center gap-1.5"
            >
              <RotateCcw className="w-4 h-4" />
              <span>同じお題でもう一答</span>
            </button>
            <button
              type="button"
              onClick={onRewriteWithFeedback}
              className="px-4 py-2.5 rounded-xl bg-sky-50 hover:bg-sky-100 border border-sky-300 text-sky-900 font-black text-xs sm:text-sm flex items-center gap-1.5"
            >
              <Edit3 className="w-4 h-4" />
              <span>添削を見て書き直す</span>
            </button>
          </>
        )}
      </div>
    </div>
  );
};
