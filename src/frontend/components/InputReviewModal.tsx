import React, { useState, useEffect } from 'react';
import { User } from '../types';
import { BookOpen, Film, Tv, BookMarked, Send, AlertCircle } from 'lucide-react';

import { GachaResult } from './LuckyGachaModal';
import { SuccessToast } from './SuccessToast';
import { fetchPointRules } from '../pointRulesCache';

interface InputReviewModalProps {
  currentUser: User | null;
  initialType?: 'input_book' | 'input_movie' | 'input_drama' | 'input_manga';
  onSuccess: () => void;
  onGachaResult?: (result: GachaResult) => void;
}

export const InputReviewModal: React.FC<InputReviewModalProps> = ({
  currentUser,
  initialType = 'input_book',
  onSuccess,
  onGachaResult,
}) => {
  if (!currentUser) return null;

  const [category, setCategory] = useState<'input_book' | 'input_movie' | 'input_drama' | 'input_manga'>(initialType);
  const [title, setTitle] = useState<string>('');
  const [reviewText, setReviewText] = useState<string>('');
  const [rulePoints, setRulePoints] = useState<{ [cat: string]: number }>({
    input_book: 300,
    input_movie: 120,
    input_drama: 5,
    input_manga: 50,
  });
  const [loading, setLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [successMsg, setSuccessMsg] = useState<string>('');

  useEffect(() => {
    if (initialType) {
      setCategory(initialType);
    }
  }, [initialType]);

  useEffect(() => {
    fetchPointRules()
      .then((rules) => {
        const map: { [cat: string]: number } = {};
        rules.forEach((r) => { map[r.category] = r.points; });
        setRulePoints((prev) => ({ ...prev, ...map }));
      })
      .catch((err) => {
        console.error('[InputReviewModal] Failed to load point rules', err);
      });
  }, []);

  const handleCategoryChange = (newCat: 'input_book' | 'input_movie' | 'input_drama' | 'input_manga') => {
    setCategory(newCat);
    setTitle('');
    setErrorMsg('');
    setSuccessMsg('');
  };

  const getPointsForCat = (cat: string) => {
    const rawPts = rulePoints[cat] || (cat === 'input_book' ? 300 : cat === 'input_movie' ? 120 : cat === 'input_drama' ? 5 : 50);
    const isHigh = (currentUser.grade_level || '').startsWith('high');
    if (cat === 'input_manga' && isHigh) {
      return Math.floor(rawPts / 10);
    }
    return rawPts;
  };

  const getPoints = () => {
    return getPointsForCat(category);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    if (loading || !title.trim()) {
      setErrorMsg('タイトルを入力してください');
      return;
    }

    setLoading(true);
    const earnedPoints = getPoints();
    const actionTitle = title.trim();

    try {
      const res = await fetch('/api/action-logs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: currentUser.id,
          category,
          titleOrMenu: actionTitle,
          reviewText: reviewText.trim() || undefined,
          earnedPoints,
        }),
      });

      const data = await res.json();
      if (data.success) {
        // Reset form for continuous input
        setTitle('');
        setReviewText('');
        onSuccess();

        // Show success toast
        const pts = data.finalEarnedPoints || earnedPoints;
        setSuccessMsg(`✅「${actionTitle}」を登録しました！(+${pts}pt)`);
        setTimeout(() => setSuccessMsg(''), 4000);

        if (data.multiplier && data.multiplier > 1 && onGachaResult) {
          onGachaResult({
            basePoints: data.basePoints || earnedPoints,
            multiplier: data.multiplier,
            finalEarnedPoints: data.finalEarnedPoints || earnedPoints * data.multiplier,
            bonusTier: data.bonusTier,
            bonusLabel: data.bonusLabel,
            actionTitle: actionTitle,
          });
        }
      } else {
        setErrorMsg(data.error || '記録の保存に失敗しました');
      }
    } catch (err) {
      console.error('Failed to submit review log', err);
      setErrorMsg('通信エラーが発生しました');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-3 max-w-3xl mx-auto">
      <div className="glass-card w-full rounded-2xl p-4 sm:p-6 border border-slate-700/80 shadow-xl space-y-4">
        
        {/* Header */}
        <div className="flex items-center gap-2.5 border-b border-slate-800 pb-2.5">
          <div className="p-2 rounded-xl bg-purple-500/20 text-purple-400 border border-purple-500/30">
            <BookOpen className="w-5 h-5" />
          </div>
          <h3 className="text-base sm:text-lg font-black text-white">📚 インプット報告（読書・映画・漫画）</h3>
        </div>



        {errorMsg && (
          <div className="p-3.5 rounded-2xl bg-red-950/80 border border-red-500/40 text-red-300 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          
          {/* Category Tabs */}
          <div className="space-y-1.5">
            <label className="text-xs font-extrabold text-slate-300">ジャンル</label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <button
                type="button"
                onClick={() => handleCategoryChange('input_book')}
                className={`p-2 rounded-xl border text-center text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                  category === 'input_book'
                    ? 'bg-purple-500/25 border-purple-400 text-purple-200 shadow-glow-purple font-black'
                    : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:border-slate-700'
                }`}
              >
                <BookOpen className="w-5 h-5 text-purple-400" />
                <span>読書 (+{getPointsForCat('input_book')}pt)</span>
              </button>

              <button
                type="button"
                onClick={() => handleCategoryChange('input_movie')}
                className={`p-3 rounded-2xl border text-center text-xs font-bold flex flex-col items-center gap-1.5 transition-all ${
                  category === 'input_movie'
                    ? 'bg-blue-500/25 border-blue-400 text-blue-200 shadow-glow-cyan font-black'
                    : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:border-slate-700'
                }`}
              >
                <Film className="w-5 h-5 text-blue-400" />
                <span>映画 (+{getPointsForCat('input_movie')}pt)</span>
              </button>

              <button
                type="button"
                onClick={() => handleCategoryChange('input_drama')}
                className={`p-3 rounded-2xl border text-center text-xs font-bold flex flex-col items-center gap-1.5 transition-all ${
                  category === 'input_drama'
                    ? 'bg-teal-500/25 border-teal-400 text-teal-200 shadow-glow-cyan font-black'
                    : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:border-slate-700'
                }`}
              >
                <Tv className="w-5 h-5 text-teal-400" />
                <span>ドラマ (+{getPointsForCat('input_drama')}pt/話)</span>
              </button>

              <button
                type="button"
                onClick={() => handleCategoryChange('input_manga')}
                className={`p-3 rounded-2xl border text-center text-xs font-bold flex flex-col items-center gap-1.5 transition-all ${
                  category === 'input_manga'
                    ? 'bg-amber-500/25 border-amber-400 text-amber-200 shadow-glow-gold font-black'
                    : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:border-slate-700'
                }`}
              >
                <BookMarked className="w-5 h-5 text-amber-400" />
                <span>漫画 (+{getPointsForCat('input_manga')}pt)</span>
              </button>
            </div>
          </div>

          {/* Title Input Field */}
          <div className="space-y-1.5">
            <label className="text-xs font-extrabold text-slate-300">
              {category === 'input_book' ? '本のタイトル' : category === 'input_movie' ? '映画・ドキュメンタリー名' : category === 'input_drama' ? 'ドラマタイトル・回' : '漫画の題名'}
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                category === 'input_book'
                  ? '例: 『思考の整理学』'
                  : category === 'input_movie'
                  ? '例: 『トップガン マーヴェリック』'
                  : category === 'input_drama'
                  ? '例: 『VIVANT』第1話'
                  : '例: 『ONE PIECE 第1巻』'
              }
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-purple-400 no-swipe"
            />
          </div>

          {/* Review text field */}
          <div className="space-y-1">
            <label className="text-xs font-extrabold text-slate-300">
              感想メモ・学んだこと
            </label>
            <textarea
              rows={3}
              required
              value={reviewText}
              onChange={(e) => setReviewText(e.target.value)}
              placeholder="面白かったシーンや学んだ感想を書いて親にアピールしよう！"
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-purple-400 no-swipe"
            ></textarea>
          </div>

          {/* Footer Submit */}
          <div className="pt-2.5 border-t border-slate-800 flex items-center justify-between gap-2">
            <div className="text-xs text-slate-400 shrink-0">
              素点: <span className="text-base font-black text-amber-400 font-mono">+{getPoints()} pt</span>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-purple-500 to-indigo-500 text-white font-black text-xs sm:text-sm hover:opacity-90 transition-all flex items-center gap-1.5 shadow-lg shadow-purple-500/20 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Send className="w-4 h-4" />
              <span>{loading ? '獲得処理中...' : `📚 感想を記録して +${getPoints()}pt 獲得！`}</span>
            </button>
          </div>

        </form>

      </div>

      <SuccessToast message={successMsg} />
    </div>
  );
};
