import React from 'react';
import { UserSummary } from '../types';
import { Snowflake, Gift, Zap, CheckCircle2 } from 'lucide-react';

interface ComebackCampaignBannerProps {
  userSummary?: UserSummary | null;
  onNavigate: (tab: string) => void;
}

const MILESTONE_STEPS = [
  { day: 1, pts: 1000 },
  { day: 3, pts: 500 },
  { day: 5, pts: 1000 },
  { day: 7, pts: 1000 },
  { day: 10, pts: 1500 },
];

export const ComebackCampaignBanner: React.FC<ComebackCampaignBannerProps> = ({
  userSummary,
  onNavigate,
}) => {
  const winterActive = userSummary?.winterCampaign?.active === true;
  const comeback = userSummary?.comeback;
  const showComeback = Boolean(comeback && comeback.status !== 'none');

  if (!winterActive && !showComeback) return null;

  return (
    <div className="space-y-2">
      {/* ❄️ 全員対象：年末・冬休みボーナススロット確率2倍（1行コンパクト帯） */}
      {winterActive && (
        <div className="px-3 py-2 rounded-xl bg-gradient-to-r from-sky-950/90 via-indigo-950/80 to-cyan-950/90 border border-sky-400/40 flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5 min-w-0">
            <Snowflake className="w-4 h-4 text-sky-300 shrink-0 animate-spin" style={{ animationDuration: '8s' }} />
            <span className="font-black text-sky-200 truncate">
              冬休み確率2倍中！<span className="font-normal text-sky-300/90 ml-1">(1/11まで・60%で2〜10倍スロット!)</span>
            </span>
          </div>
          <span className="px-2 py-0.5 rounded-full bg-sky-500/20 text-sky-200 border border-sky-400/40 font-mono font-black text-[10px] shrink-0">
            🎰2倍
          </span>
        </div>
      )}

      {/* 🎁 おかえり10日間カムバックミッション */}
      {showComeback && comeback && (
        <div className="p-3 rounded-2xl bg-gradient-to-r from-amber-950/70 via-slate-900 to-rose-950/60 border border-amber-400/50 space-y-2 shadow-lg">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <Gift className="w-4 h-4 text-amber-400 shrink-0" />
              <span className="text-xs sm:text-sm font-black text-amber-300 truncate">
                おかえり10日間ミッション (計+5,000pt)
              </span>
            </div>
            <span className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-200 text-[11px] font-mono font-black shrink-0">
              {comeback.status === 'completed'
                ? '🏆 10日完走!'
                : comeback.status === 'eligible'
                ? '今日1問で+1,000pt'
                : `${comeback.currentDays}/10日目`}
            </span>
          </div>

          {/* 5つの節目（横5列コンパクト） */}
          <div className="grid grid-cols-5 gap-1">
            {MILESTONE_STEPS.map((m) => {
              const reached = comeback.currentDays >= m.day;
              return (
                <div
                  key={m.day}
                  className={`py-1 px-1 rounded-lg border text-center ${
                    reached
                      ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                      : 'bg-slate-950/70 border-slate-800 text-slate-400'
                  }`}
                >
                  <div className="text-[10px] font-bold flex items-center justify-center gap-0.5">
                    {reached && <CheckCircle2 className="w-2.5 h-2.5 text-emerald-400" />}
                    <span>{m.day}日目</span>
                  </div>
                  <div className={`text-[10px] font-mono font-black ${reached ? 'text-emerald-300' : 'text-amber-300'}`}>
                    +{m.pts}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-200">
            <span className="leading-snug">
              毎日1回記録で計<strong className="text-amber-300">+5,000pt</strong>！
              「<strong className="text-cyan-300">1日300pt(メシ+運動+クイズ)×10日</strong>」なら合計<strong className="text-amber-300">約13,680pt</strong>！
            </span>
            {!comeback.doneToday && comeback.status !== 'completed' && (
              <button
                onClick={() => onNavigate('quiz')}
                className="px-2.5 py-1.5 rounded-lg bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 font-black text-[11px] shrink-0 flex items-center gap-1"
              >
                <Zap className="w-3 h-3" />
                <span>挑戦</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
