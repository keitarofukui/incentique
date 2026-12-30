import React from 'react';
import { User } from '../types';
import { Trophy, ShieldCheck, UserPlus, LogIn } from 'lucide-react';
import { CHALLENGE, shiftDate } from '../../shared/challenge';
import { TOTALS } from '../../shared/challengeSimulation';
import { todayLogicalDateStr } from '../dateUtils';

interface LoginSelectScreenProps {
  users: User[];
  onSelectUser: (user: User) => void;
  onToggleParentMode: () => void;
  onOpenRegisterModal: () => void;
}

export const LoginSelectScreen: React.FC<LoginSelectScreenProps> = ({
  users,
  onSelectUser,
  onToggleParentMode,
  onOpenRegisterModal,
}) => {
  return (
    <div className="min-h-screen bg-gradient-to-b from-sky-50 via-white to-indigo-50/40 text-slate-900 flex flex-col justify-between p-4 sm:p-8 pt-[max(1rem,env(safe-area-inset-top))] sm:pt-[max(2rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] sm:pb-[max(2rem,env(safe-area-inset-bottom))]">
      
      {/* Background Glow Elements */}
      <div className="fixed top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-96 h-96 rounded-full bg-sky-200/40 blur-3xl pointer-events-none"></div>
      <div className="fixed bottom-1/4 right-10 w-80 h-80 rounded-full bg-indigo-200/30 blur-3xl pointer-events-none"></div>

      <div className="max-w-4xl mx-auto w-full my-auto space-y-6 relative z-10 py-6">
        
        {/* App Branding */}
        <div className="text-center space-y-3">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-gradient-to-tr from-sky-600 to-indigo-600 p-0.5 shadow-glow-cyan">
            <div className="w-full h-full bg-white rounded-[0.875rem] flex items-center justify-center">
              <Trophy className="w-9 h-9 text-sky-700" aria-hidden="true" />
            </div>
          </div>

          <h1 className="text-3xl sm:text-5xl font-black tracking-wider uppercase gradient-text-cyan font-mono">
            INCENTI QUEST
          </h1>
        </div>

        {/* 1か月チャレンジの特設ページへの入口（最終日の分を取り返せる翌日まで） */}
        {todayLogicalDateStr() <= shiftDate(CHALLENGE.end, 1) && (
          <a
            href="/challenge/"
            className="block rounded-2xl bg-gradient-to-r from-amber-50 via-white to-rose-50 border border-amber-400 hover:border-amber-600 p-3.5 sm:px-5 shadow-sm hover:shadow-md transition-all group"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-sm font-black text-rose-900">🎍 1か月チャレンジ</p>
                <p className="text-xs text-slate-800 mt-0.5">
                  全力なら<strong className="text-rose-800">{TOTALS.max.toLocaleString()}pt</strong>！1/1〜1/31
                </p>
              </div>
              <span className="px-3 py-1.5 rounded-xl bg-rose-700 group-hover:bg-rose-800 text-white keep-white text-xs font-black shrink-0">
                見る ➔
              </span>
            </div>
          </a>
        )}

        {/* User Selection Box */}
        <div className="bg-white/95 p-6 sm:p-8 rounded-3xl border border-slate-200 shadow-xl space-y-6">
          <div className="text-center space-y-1">
            <h2 className="text-xl font-black text-slate-900 flex items-center justify-center gap-2">
              <LogIn className="w-5 h-5 text-sky-700" aria-hidden="true" />
              <span>誰としてログインしますか？</span>
            </h2>
            <p className="text-xs text-slate-600">自分のプロフィールを選択すると、ワンタップで即座にスタートできます。</p>
          </div>

          {users.length === 0 ? (
            <div className="py-8 text-center space-y-4">
              <p className="text-sm text-slate-600">まだユーザーが登録されていません。</p>
              <button
                type="button"
                onClick={onOpenRegisterModal}
                className="px-6 py-3 rounded-2xl bg-gradient-to-r from-sky-700 to-indigo-700 text-white keep-white font-black text-sm hover:opacity-90 transition-all shadow-glow-cyan inline-flex items-center gap-2"
              >
                <UserPlus className="w-5 h-5" aria-hidden="true" />
                <span>新規ユーザーを登録してスタート！</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 sm:gap-4">
              {users.map((user) => (
                <button
                  type="button"
                  key={user.id}
                  onClick={() => onSelectUser(user)}
                  className="bg-slate-50 hover:bg-sky-50/70 p-3.5 sm:p-4 rounded-2xl border border-slate-200 hover:border-sky-500 cursor-pointer text-center space-y-2 sm:space-y-2.5 group transition-all transform hover:-translate-y-1 active:scale-95 shadow-sm flex flex-col justify-between w-full"
                >
                  <div className="w-12 h-12 sm:w-14 sm:h-14 mx-auto rounded-2xl bg-white border border-slate-200 flex items-center justify-center text-2xl sm:text-3xl group-hover:scale-105 transition-transform shadow-sm shrink-0">
                    {user.avatar || '⚡'}
                  </div>

                  <div className="space-y-1 min-w-0 w-full">
                    <h3 className="text-sm sm:text-base font-black text-slate-900 group-hover:text-sky-700 transition-colors truncate">
                      {user.name}
                    </h3>
                    <div className="flex items-center justify-center gap-1 flex-wrap">
                      <span className="text-[10px] bg-slate-200/80 text-slate-800 font-mono font-bold px-1.5 py-0.5 rounded border border-slate-300 inline-block">
                        {user.grade_level === 'high_3' ? '高3' : user.grade_level === 'junior_1' ? '中1' : 'その他'}
                      </span>
                      {user.comebackEligible && (
                        <span className="text-[10px] bg-amber-100 text-amber-800 font-black px-1.5 py-0.5 rounded border border-amber-400 inline-block animate-pulse">
                          🎁 復帰+5,000pt
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-200 flex items-center justify-between text-[11px] sm:text-xs text-slate-600 font-mono w-full">
                    <span className="text-[10px] text-slate-600">所持</span>
                    <span className="font-mono font-black text-amber-700 truncate ml-1">
                      {user.current_points.toLocaleString()} <span className="text-[9px] text-amber-700 font-normal">pt</span>
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}

          {/* Additional Actions (Add User / Parent Mode) */}
          <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3">
            <button
              type="button"
              onClick={onOpenRegisterModal}
              className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-slate-100 border border-slate-300 text-slate-800 hover:bg-slate-200 font-bold text-xs flex items-center justify-center gap-2 transition-all"
            >
              <UserPlus className="w-4 h-4 text-sky-700" aria-hidden="true" />
              <span>+ 新しいユーザーを追加登録</span>
            </button>

            <button
              type="button"
              onClick={onToggleParentMode}
              className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-800 hover:bg-amber-100 font-bold text-xs flex items-center justify-center gap-2 transition-all"
            >
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
              <span>⚙️ 管理者モード</span>
            </button>
          </div>

        </div>

      </div>

      <footer className="text-center text-xs text-slate-600 py-4">
        QUEST HABIT &copy; Cloudflare Workers &amp; D1 Autonomous System
      </footer>
    </div>
  );
};
