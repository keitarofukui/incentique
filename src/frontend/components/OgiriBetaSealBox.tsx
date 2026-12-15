import React from 'react';
import { Ban, Lock } from 'lucide-react';

interface OgiriBetaSealBoxProps {
  enabled: boolean;
  onToggle: () => void;
  sealedText: string;
  onChangeSealedText: (val: string) => void;
  answerText: string;
  disabled?: boolean;
}

/**
 * 封印した1歩目ワード（「、」や空白区切りで最大3つ）を抽出する。
 */
export function parseSealedWords(sealedText: string): string[] {
  const seen = new Set<string>();
  const words: string[] = [];
  for (const part of sealedText.split(/[\s\u3000、,・/／]+/)) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const key = trimmed.normalize('NFKC').toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    words.push(trimmed);
    if (words.length >= 3) break;
  }
  return words;
}

/**
 * 回答本文に封印ワードが含まれていれば最初にヒットした語を返す。
 */
export function findViolatedSealedWord(sealedText: string, answerText: string): string | null {
  const normAns = answerText.normalize('NFKC').toLowerCase();
  if (!normAns) return null;
  for (const word of parseSealedWords(sealedText)) {
    const normWord = word.normalize('NFKC').toLowerCase();
    if (normWord && normAns.includes(normWord)) {
      return word;
    }
  }
  return null;
}

/**
 * 試合しながら使える「🔒 1歩目封印モード」任意オプションUI。
 */
export const OgiriBetaSealBox: React.FC<OgiriBetaSealBoxProps> = ({
  enabled,
  onToggle,
  sealedText,
  onChangeSealedText,
  answerText,
  disabled = false,
}) => {
  const sealedWords = parseSealedWords(sealedText);
  const violatedWord = enabled ? findViolatedSealedWord(sealedText, answerText) : null;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <button
          type="button"
          onClick={onToggle}
          disabled={disabled}
          aria-pressed={enabled}
          className={`px-3 py-1.5 rounded-xl border text-xs font-black flex items-center gap-1.5 transition-colors disabled:opacity-50 ${
            enabled
              ? 'bg-amber-100 border-amber-400 text-amber-950'
              : 'bg-slate-50 hover:bg-slate-100 border-slate-300 text-slate-700'
          }`}
        >
          <Lock className="w-3.5 h-3.5" />
          <span>🔒 1歩目封印モード: {enabled ? 'ON' : 'OFF'}</span>
        </button>
        {!enabled && (
          <span className="text-[11px] text-slate-500">
            最初に浮かんだベタ案をNGワードにして2歩目を鍛える練習オプション
          </span>
        )}
      </div>

      {enabled && (
        <div className="bg-amber-50/70 border border-amber-300 rounded-xl p-3 space-y-2">
          <label className="block text-[11px] font-black text-amber-950">
            最初に浮かんだ1歩目（NGワード・最大3つまで「、」やスペース区切りで封印）
          </label>
          <input
            type="text"
            maxLength={80}
            value={sealedText}
            onChange={(e) => onChangeSealedText(e.target.value)}
            disabled={disabled}
            placeholder="例：きつい、走る、合宿"
            className="w-full rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-900 focus:outline-none focus:border-amber-500 disabled:opacity-60"
          />
          {sealedWords.length > 0 ? (
            <div className="flex items-center gap-1.5 flex-wrap">
              {sealedWords.map((w) => (
                <span
                  key={w}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white border border-amber-300 text-[11px] font-black text-amber-900"
                >
                  <Ban className="w-3 h-3 text-rose-600" />
                  <span>{w}</span>
                </span>
              ))}
            </div>
          ) : (
            <p className="text-[11px] text-amber-900">
              ※1〜3個書いて封印してから、それを使わずに2歩目の回答を書こう！
            </p>
          )}

          {violatedWord && (
            <div className="p-2 rounded-lg bg-rose-50 border border-rose-300 text-rose-900 text-xs font-black">
              🚫 封印ワード「{violatedWord}」が回答に入っています！別の切り口・具体語に言い換えよう
            </div>
          )}
        </div>
      )}
    </div>
  );
};
