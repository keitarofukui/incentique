import React, { useRef, useLayoutEffect } from 'react';
import { User } from '../types';
import { Sparkles, Trophy, LogOut, ShieldCheck } from 'lucide-react';

interface HeaderProps {
  currentUser: User | null;
  isParentMode: boolean;
  onLogout: () => void;
  onToggleParentMode: () => void;
  activeTab: string;
  setActiveTab: (tab: string) => void;
  onOpenTrainingModal: () => void;
  onOpenInputReviewModal: (type?: 'input_book' | 'input_movie' | 'input_drama' | 'input_manga') => void;
  onOpenEatRiceModal?: () => void;
  onOpenHouseworkModal?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  currentUser,
  isParentMode,
  onLogout,
  onToggleParentMode,
  activeTab,
  setActiveTab,
  onOpenTrainingModal,
  onOpenInputReviewModal,
  onOpenEatRiceModal,
  onOpenHouseworkModal,
}) => {
  const activeBtnRef = useRef<HTMLButtonElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  // Set when the user scrolls the strip by hand, so the correction below never
  // yanks the strip back out from under their finger.
  const userTouchedStripRef = useRef<boolean>(false);

  // Keep the nav strip scrolled to the active tab.
  //
  // The strip's scrollLeft is uncontrolled DOM state, so a fire-and-forget
  // smooth scroll is not enough to keep it in sync with activeTab: smooth
  // scrolling is cancellable (a competing gesture, or a second tab change
  // before the first animation settles), and nothing would re-assert the
  // position afterwards — the strip would stay stuck until the *next* tab
  // change. That is the "menu doesn't follow the swipe" bug. So: compute the
  // target ourselves, then verify it actually landed.
  useLayoutEffect(() => {
    const container = containerRef.current;
    const btn = activeBtnRef.current;
    if (!container || !btn) return;

    const maxScroll = container.scrollWidth - container.clientWidth;
    if (maxScroll <= 0) return; // everything already fits, nothing to scroll

    // Measure with rects rather than offsetLeft: the sticky <header> is a
    // positioned ancestor, so offsetLeft is not relative to this container.
    const containerRect = container.getBoundingClientRect();
    const btnRect = btn.getBoundingClientRect();
    const delta = (btnRect.left - containerRect.left) - (containerRect.width - btnRect.width) / 2;

    // Centre the active tab, clamped. The first tab clamps to 0 and the last to
    // maxScroll on its own, so ホーム / ライバル need no special-casing.
    const target = Math.max(0, Math.min(maxScroll, container.scrollLeft + delta));

    userTouchedStripRef.current = false;
    container.scrollTo({ left: target, behavior: 'smooth' });

    // Snap into place if the smooth scroll was interrupted and never arrived.
    const verifyId = window.setTimeout(() => {
      if (userTouchedStripRef.current) return;
      if (Math.abs(container.scrollLeft - target) > 2) {
        container.scrollTo({ left: target, behavior: 'auto' });
      }
    }, 700);

    return () => window.clearTimeout(verifyId);
  }, [activeTab]);

  return (
    <header className="bg-white/95 border-b border-slate-200 sticky top-0 z-40 backdrop-blur-md shadow-sm pt-[env(safe-area-inset-top)]">
      <div className="max-w-7xl mx-auto px-2.5 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-1.5 sm:gap-3">

        {/* Brand — owns the left side. Kept shrink-0 so title never truncates on mobile */}
        <button
          type="button"
          onClick={() => setActiveTab('dashboard')}
          className="flex items-center gap-1.5 sm:gap-2 cursor-pointer group shrink-0 text-left"
        >
          <div className="w-7 h-7 sm:w-9 sm:h-9 rounded-xl bg-gradient-to-tr from-sky-600 to-indigo-600 flex items-center justify-center shadow-glow-cyan group-hover:scale-105 transition-transform shrink-0">
            <Sparkles className="w-3.5 h-3.5 sm:w-5 sm:h-5 text-white keep-white" aria-hidden="true" />
          </div>
          <span className="font-mono font-black text-xs min-[390px]:text-sm sm:text-xl tracking-tight sm:tracking-wider text-transparent bg-clip-text bg-gradient-to-r from-sky-700 via-blue-700 to-indigo-700 whitespace-nowrap">
            INCENTI QUEST
          </span>
        </button>

        {/* Controls: user badge, points badge, parent mode, logout */}
        <div className="flex items-center gap-1 sm:gap-2.5 shrink-0 min-w-0">
          {currentUser && !isParentMode && (
            <>
              {/* User Name Badge */}
              <button
                type="button"
                onClick={() => setActiveTab('dashboard')}
                className="bg-slate-100 hover:bg-slate-200 px-1.5 sm:px-2.5 py-1 rounded-2xl border border-slate-300 flex items-center gap-1 cursor-pointer transition-all shrink-0 max-w-[55px] min-[390px]:max-w-[70px] sm:max-w-[130px]"
                title={`ログイン中: ${currentUser.name}`}
              >
                <span className="text-xs shrink-0" aria-hidden="true">{currentUser.avatar || '⚡'}</span>
                <span className="text-xs font-bold text-slate-900 truncate">{currentUser.name}</span>
              </button>

              {/* Points Badge */}
              <button
                type="button"
                onClick={() => setActiveTab('wishlist')}
                className="bg-amber-50 hover:bg-amber-100 px-1.5 sm:px-3 py-1 rounded-2xl border border-amber-400 flex items-center gap-1 sm:gap-1.5 cursor-pointer transition-all shadow-glow-gold shrink-0 text-left"
                title="交換所を開く"
              >
                <Trophy className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-700 shrink-0" aria-hidden="true" />
                <div className="flex flex-col">
                  <span className="hidden sm:block text-xs text-slate-600 font-bold leading-none">ポイント</span>
                  <span className="text-xs sm:text-base font-black font-mono text-amber-700 leading-tight whitespace-nowrap">
                    {currentUser.current_points.toLocaleString()}<span className="text-xs font-normal ml-0.5">pt</span>
                  </span>
                </div>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={onToggleParentMode}
            className={`p-1.5 sm:px-2.5 sm:py-1 rounded-xl text-xs font-bold transition-all flex items-center gap-1 shrink-0 ${
              isParentMode
                ? 'bg-amber-700 text-white keep-white shadow-glow-gold'
                : 'bg-slate-100 text-slate-700 border border-slate-300 hover:bg-slate-200 hover:text-slate-900'
            }`}
            title={isParentMode ? '保護者モードを終了' : '保護者モードに切り替え'}
          >
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            {/* Icon-only on mobile while the points badge is competing for width;
                in parent mode the badge is hidden, so the label always fits. */}
            <span className={`whitespace-nowrap ${isParentMode ? '' : 'hidden sm:inline'}`}>
              {isParentMode ? '保護者モード中' : '保護者切り替え'}
            </span>
          </button>

          <button
            type="button"
            onClick={onLogout}
            className="flex items-center gap-1 p-1.5 sm:px-2.5 sm:py-1 rounded-xl text-xs font-bold text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-300 transition-all shrink-0"
            title="ログアウト"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">ログアウト</span>
          </button>
        </div>
      </div>

      {/* Horizontal Scrollable Navigation Action Bar (Hidden in Parent Mode) */}
      {!isParentMode && (
        <div className="bg-slate-50/95 border-t border-slate-200 px-2 sm:px-4">
          {/* no-swipe: this strip scrolls horizontally itself. Without it a
              swipe here would scroll the strip natively *and* change tabs, and
              the momentum scroll would then fight the programmatic scroll above. */}
          <div
            ref={containerRef}
            onTouchStart={() => { userTouchedStripRef.current = true; }}
            className="max-w-7xl mx-auto flex items-center gap-1.5 overflow-x-auto py-2 scrollbar-none no-swipe"
          >
            
            <button
              ref={activeTab === 'dashboard' ? activeBtnRef : null}
              onClick={() => setActiveTab('dashboard')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap shrink-0 ${
                activeTab === 'dashboard'
                  ? 'bg-slate-700 text-white keep-white border-2 border-slate-900 shadow-sm font-black'
                  : 'text-slate-700 hover:text-slate-900 hover:bg-slate-200/70'
              }`}
            >
              📊 ホーム
            </button>

            <button
              ref={activeTab === 'quiz' ? activeBtnRef : null}
              onClick={() => setActiveTab('quiz')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap flex items-center gap-1 shrink-0 ${
                activeTab === 'quiz'
                  ? 'bg-sky-700 text-white keep-white border-2 border-sky-800 shadow-glow-cyan font-black'
                  : 'text-sky-800 hover:bg-sky-100 bg-sky-50 border border-sky-300'
              }`}
            >
              <span>🧠 クイズ</span>
            </button>

            <button
              ref={activeTab === 'ogiri' ? activeBtnRef : null}
              onClick={() => setActiveTab('ogiri')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap flex items-center gap-1 shrink-0 ${
                activeTab === 'ogiri'
                  ? 'bg-fuchsia-700 text-white keep-white border-2 border-fuchsia-800 shadow-sm font-black'
                  : 'text-fuchsia-800 hover:bg-fuchsia-100 bg-fuchsia-50 border border-fuchsia-300'
              }`}
            >
              <span>🎭 大喜利</span>
            </button>

            <button
              ref={activeTab === 'input_book' ? activeBtnRef : null}
              onClick={() => onOpenInputReviewModal('input_book')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap flex items-center gap-1 shrink-0 ${
                activeTab === 'input_book'
                  ? 'bg-purple-700 text-white keep-white border-2 border-purple-800 shadow-glow-purple font-black'
                  : 'text-purple-800 hover:bg-purple-100 bg-purple-50 border border-purple-300'
              }`}
            >
              <span>📚 読書・映画</span>
            </button>

            <button
              ref={activeTab === 'training' ? activeBtnRef : null}
              onClick={onOpenTrainingModal}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap flex items-center gap-1 shrink-0 ${
                activeTab === 'training'
                  ? 'bg-emerald-700 text-white keep-white border-2 border-emerald-800 shadow-glow-emerald font-black'
                  : 'text-emerald-800 hover:bg-emerald-100 bg-emerald-50 border border-emerald-300'
              }`}
            >
              <span>🏋️‍♂️ 運動</span>
            </button>

            {onOpenEatRiceModal && (
              <button
                ref={activeTab === 'eat_rice' ? activeBtnRef : null}
                onClick={onOpenEatRiceModal}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap flex items-center gap-1 shrink-0 ${
                  activeTab === 'eat_rice'
                    ? 'bg-amber-700 text-white keep-white border-2 border-amber-800 shadow-glow-gold font-black'
                    : 'text-amber-800 hover:bg-amber-100 bg-amber-50 border border-amber-300'
                }`}
              >
                <span>🍚🥩 食べて稼ぐ</span>
              </button>
            )}

            {onOpenHouseworkModal && (
              <button
                ref={activeTab === 'housework' ? activeBtnRef : null}
                onClick={onOpenHouseworkModal}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap flex items-center gap-1 shrink-0 ${
                  activeTab === 'housework'
                    ? 'bg-amber-700 text-white keep-white border-2 border-amber-800 shadow-glow-gold font-black'
                    : 'text-amber-800 hover:bg-amber-100 bg-amber-50 border border-amber-300'
                }`}
              >
                <span>🧹 家事で稼ぐ</span>
              </button>
            )}

            <button
              ref={activeTab === 'streak_bonus_info' ? activeBtnRef : null}
              onClick={() => setActiveTab('streak_bonus_info')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap flex items-center gap-1 shrink-0 ${
                activeTab === 'streak_bonus_info'
                  ? 'bg-rose-700 text-white keep-white border-2 border-rose-800 shadow-sm font-black'
                  : 'text-rose-800 hover:bg-rose-100 bg-rose-50 border border-rose-300'
              }`}
            >
              <span>🔥 連続ボーナス</span>
            </button>

            <button
              ref={activeTab === 'action-logs' ? activeBtnRef : null}
              onClick={() => setActiveTab('action-logs')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap shrink-0 ${
                activeTab === 'action-logs'
                  ? 'bg-slate-700 text-white keep-white border-2 border-slate-900 shadow-sm font-black'
                  : 'text-slate-700 hover:text-slate-900 hover:bg-slate-200/70'
              }`}
            >
              📅 履歴
            </button>

            <button
              ref={activeTab === 'wishlist' ? activeBtnRef : null}
              onClick={() => setActiveTab('wishlist')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap shrink-0 ${
                activeTab === 'wishlist'
                  ? 'bg-amber-700 text-white keep-white border-2 border-amber-800 shadow-glow-gold font-black'
                  : 'text-slate-700 hover:text-slate-900 hover:bg-amber-50'
              }`}
            >
              🎁 交換所
            </button>

            <button
              ref={activeTab === 'rivals' ? activeBtnRef : null}
              onClick={() => setActiveTab('rivals')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap shrink-0 ${
                activeTab === 'rivals'
                  ? 'bg-indigo-700 text-white keep-white border-2 border-indigo-800 shadow-glow-cyan font-black'
                  : 'text-slate-700 hover:text-slate-900 hover:bg-indigo-50'
              }`}
            >
              ⚔️ ライバル
            </button>

          </div>
        </div>
      )}
    </header>
  );
};
