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
        <div className="px-3 py-2 rounded-xl bg-gradient-to-r from-sky-50 via-blue-50 to-indigo-50 border border-sky-300 flex items-center justify-between gap-2 text-xs shadow-sm">
          <div className="flex items-center gap-1.5 min-w-0">
            <Snowflake className="w-4 h-4 text-sky-700 shrink-0 animate-spin" style={{ animationDuration: '8s' }} aria-hidden="true" />
            <span className="font-black text-sky-900 truncate">
              冬休み確率2倍中！<span className="font-normal text-sky-800 ml-1">(1/11まで・60%で2〜10倍!)</span>
            </span>
          </div>
          <a
            href="/winter/"
            className="px-2.5 py-0.5 rounded-full bg-sky-700 hover:bg-sky-800 text-white keep-white font-black text-[11px] shrink-0"
          >
            詳細
          </a>
        </div>
      )}

      {/* 🎁 おかえり10日間カムバックミッション */}
      {showComeback && comeback && (
        <div className="p-3 rounded-2xl bg-gradient-to-r from-amber-50 via-white to-orange-50 border border-amber-300 space-y-2 shadow-md">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <Gift className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
              <span className="text-xs sm:text-sm font-black text-amber-900 truncate">
                おかえり10日間ミッション (計+5,000pt)
              </span>
            </div>
            <span className="px-2 py-0.5 rounded-full bg-amber-100 border border-amber-400 text-amber-900 text-[11px] font-mono font-black shrink-0">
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
                      ? 'bg-emerald-50 border-emerald-400 text-emerald-900'
                      : 'bg-slate-50 border-slate-300 text-slate-700'
                  }`}
                >
                  <div className="text-[10px] font-bold flex items-center justify-center gap-0.5">
                    {reached && <CheckCircle2 className="w-2.5 h-2.5 text-emerald-700" aria-hidden="true" />}
                    <span>{m.day}日目</span>
                  </div>
                  <div className={`text-[10px] font-mono font-black ${reached ? 'text-emerald-800' : 'text-amber-800'}`}>
                    +{m.pts}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-800">
            <span className="leading-snug">
              毎日1回記録で計<strong className="text-amber-800">+5,000pt</strong>！
              「<strong className="text-sky-800">1日300pt(メシ+運動+クイズ)×10日</strong>」なら<strong className="text-amber-800">確定12,200pt（スロット等で15,000pt超！）</strong>
            </span>
            {!comeback.doneToday && comeback.status !== 'completed' && (
              <button
                type="button"
                onClick={() => onNavigate('quiz')}
                className="px-2.5 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white keep-white font-black text-[11px] shrink-0 flex items-center gap-1"
              >
                <Zap className="w-3 h-3" aria-hidden="true" />
                <span>挑戦</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
