import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { TOTALS } from '../../shared/challengeSimulation';
import { todayLogicalDateStr } from '../dateUtils';

const LAST_DAY = '2027-01-10';
const storageKey = (userId: string): string => `challenge_launch_seen_${userId}`;

/** 新企画のお知らせ。1人1回だけ、アプリを開いたときに出す */
export const ChallengeAnnouncement: React.FC<{ userId: string }> = ({ userId }) => {
  const [open, setOpen] = useState(() => todayLogicalDateStr() <= LAST_DAY && !localStorage.getItem(storageKey(userId)));

  const close = () => {
    localStorage.setItem(storageKey(userId), '1');
    setOpen(false);
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!open) return null;
  return createPortal(
    <div className="no-swipe fixed inset-0 z-50 flex items-center justify-center p-5" style={{ backgroundColor: 'rgba(15, 23, 42, 0.6)' }}>
      <div role="dialog" aria-modal="true" aria-labelledby="challenge-launch-title" className="w-full max-w-sm rounded-3xl bg-white border-2 border-amber-400 p-6 space-y-4 shadow-2xl text-slate-900">
        <p className="text-sm font-black text-rose-800">🎍 新年の新企画　1/1〜1/31</p>
        <h2 id="challenge-launch-title" className="text-2xl font-black leading-snug">1か月で、<br />己を進化させろ。</h2>
        <p className="text-sm leading-relaxed">
          毎日4つの運動で、体もポイントも積み上がる。全力なら<strong className="text-rose-800">{TOTALS.max.toLocaleString()}pt</strong>。中古のPixel 8が買えるくらい貯まる！
        </p>
        <a href="/challenge/" autoFocus onClick={close} className="block w-full py-3.5 rounded-2xl bg-rose-700 hover:bg-rose-800 text-white keep-white text-center font-black">しくみを見る</a>
        <button type="button" onClick={close} className="block w-full py-2 text-sm font-bold text-slate-700">あとで</button>
      </div>
    </div>,
    document.body,
  );
};
