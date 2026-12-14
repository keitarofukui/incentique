import React from 'react';
import {
  OGIRI_GENRES,
  OGIRI_TECHNIQUES,
  OgiriGenreId,
  OgiriTechniqueId,
} from '../../shared/ogiriTypes';
import { BookOpen, Dices } from 'lucide-react';

interface OgiriPromptControlsProps {
  selectedModeType: OgiriTechniqueId | 'random';
  onChangeModeType: (val: OgiriTechniqueId | 'random') => void;
  selectedGenre: OgiriGenreId;
  onChangeGenre: (val: OgiriGenreId) => void;
  showTechniqueGuide: boolean;
  onToggleTechniqueGuide: () => void;
  hasCurrentPrompt: boolean;
  isBusy: boolean;
  isGeneratingPrompt: boolean;
  onGeneratePrompt: () => void;
}

const TECHNIQUE_MAP = new Map(OGIRI_TECHNIQUES.map((t) => [t.id, t]));

export const OgiriPromptControls: React.FC<OgiriPromptControlsProps> = ({
  selectedModeType,
  onChangeModeType,
  selectedGenre,
  onChangeGenre,
  showTechniqueGuide,
  onToggleTechniqueGuide,
  hasCurrentPrompt,
  isBusy,
  isGeneratingPrompt,
  onGeneratePrompt,
}) => {
  const activeTechnique =
    selectedModeType !== 'random' ? TECHNIQUE_MAP.get(selectedModeType) || null : null;

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-sm space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* 型指定 */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label htmlFor="ogiri-mode-select" className="text-xs font-black text-slate-700">
              発想の型（任意・型縛り成功で +5pt）
            </label>
            {activeTechnique && (
              <button
                type="button"
                onClick={onToggleTechniqueGuide}
                className="text-[11px] font-bold text-fuchsia-700 hover:underline flex items-center gap-1"
              >
                <BookOpen className="w-3 h-3" />
                <span>{showTechniqueGuide ? '解説を閉じる' : '型の解説＆例文を見る'}</span>
              </button>
            )}
          </div>
          <select
            id="ogiri-mode-select"
            value={selectedModeType}
            onChange={(e) => onChangeModeType(e.target.value as OgiriTechniqueId | 'random')}
            className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 focus:outline-none focus:border-fuchsia-600"
          >
            <option value="random">🎲 ランダム（おまかせ）</option>
            {OGIRI_TECHNIQUES.map((t) => (
              <option key={t.id} value={t.id}>
                🎯 {t.name}（+5pt）
              </option>
            ))}
          </select>
        </div>

        {/* ジャンル指定 */}
        <div className="space-y-1.5">
          <span className="text-xs font-black text-slate-700 block">お題ジャンル</span>
          <div className="flex flex-wrap gap-1.5">
            {OGIRI_GENRES.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => onChangeGenre(g.id)}
                className={`px-2.5 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                  selectedGenre === g.id
                    ? 'bg-fuchsia-700 text-white keep-white border-fuchsia-800 shadow-sm'
                    : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                }`}
              >
                {g.icon} {g.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {activeTechnique && showTechniqueGuide && (
        <div className="p-3.5 rounded-xl bg-fuchsia-50 border border-fuchsia-200 text-xs space-y-1.5">
          <div className="font-black text-fuchsia-900">{activeTechnique.name}</div>
          <p className="text-slate-700">{activeTechnique.description}</p>
          <div className="bg-white border border-fuchsia-200 rounded-lg p-2.5 space-y-1">
            <div className="text-slate-600 font-bold">例題：{activeTechnique.examplePrompt}</div>
            <div className="text-slate-900 font-black">回答例：「{activeTechnique.exampleAnswer}」</div>
          </div>
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
        <div className="text-[11px] text-slate-600 font-medium">
          60点未満 1pt / 60点台 3pt / 70点台 5pt / 80点台 10pt / 90〜94点 50pt / 95点以上 100pt（89点以下 1日最大200pt／90点以上は上限外）
        </div>
        <button
          type="button"
          onClick={onGeneratePrompt}
          disabled={isBusy}
          className="px-4 py-2.5 rounded-xl bg-fuchsia-700 hover:bg-fuchsia-800 text-white keep-white font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-sm transition-all disabled:opacity-50 shrink-0"
        >
          <Dices className={`w-4 h-4 ${isGeneratingPrompt ? 'animate-spin' : ''}`} />
          <span>{isGeneratingPrompt ? 'お題を考え中...' : hasCurrentPrompt ? '次のお題を出す' : 'お題を出す'}</span>
        </button>
      </div>
    </div>
  );
};
