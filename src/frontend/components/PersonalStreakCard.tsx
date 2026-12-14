import React, { useState, useEffect, useMemo } from 'react';
import { User, ActionLog, UserSummary } from '../types';
import { Flame, CheckCircle2, ArrowRight, Zap, AlertTriangle } from 'lucide-react';
import { logLogicalDateStr, todayLogicalDateStr, getLogicalDaysDiff } from '../dateUtils';
import { fetchPointRules } from '../pointRulesCache';

interface PersonalStreakCardProps {
  currentUser: User;
  actionLogs: ActionLog[];
  userSummary?: UserSummary | null;
  onNavigate: (tab: string) => void;
}

const DEFAULT_STREAK_MILESTONES = [2, 3, 4, 5, 6, 7, 10, 14, 21, 30, 50, 100, 150, 200, 250, 300, 365];

export const PersonalStreakCard: React.FC<PersonalStreakCardProps> = ({
  currentUser,
  actionLogs,
  userSummary,
  onNavigate,
}) => {
  const [rulePoints, setRulePoints] = useState<{ [cat: string]: number }>({});
  const [ruleDescriptions, setRuleDescriptions] = useState<{ [cat: string]: string }>({});

  useEffect(() => {
    fetchPointRules()
      .then((rules) => {
        const map: { [cat: string]: number } = {};
        const descMap: { [cat: string]: string } = {};
        rules.forEach((r) => {
          map[r.category] = r.points;
          if (r.description) descMap[r.category] = r.description;
        });
        setRulePoints(map);
        setRuleDescriptions(descMap);
      })
      .catch((err) => {
        console.error('[PersonalStreakCard] Failed to load point rules', err);
      });
  }, []);

  const dynamicMilestones = useMemo(() => {
    const str = ruleDescriptions.streak_milestones || '2,3,4,5,6,7,10,14,21,30,50,100,150,200,250,300,365';
    const parsed = str.split(',').map((s) => parseInt(s.trim(), 10)).filter((n) => !isNaN(n) && n > 0);
    return parsed.length > 0 ? parsed : DEFAULT_STREAK_MILESTONES;
  }, [ruleDescriptions.streak_milestones]);

  const dailyMultiplier = Number.isFinite(rulePoints.streak_daily_multiplier) ? rulePoints.streak_daily_multiplier : 10;
  const midThreshold = Number.isFinite(rulePoints.streak_mid_threshold) ? rulePoints.streak_mid_threshold : 100;
  const midMultiplier = Number.isFinite(rulePoints.streak_mid_multiplier) ? rulePoints.streak_mid_multiplier : 30;
  const godThreshold = Number.isFinite(rulePoints.streak_god_threshold) ? rulePoints.streak_god_threshold : 250;
  const godMultiplier = Number.isFinite(rulePoints.streak_god_multiplier) ? rulePoints.streak_god_multiplier : 100;

  const todayStr = todayLogicalDateStr();

  // 本日の獲得素点・ボーナス・記録件数・カテゴリ達成を判定
  const { todayBase, todayBonus, todayTotal, todayCount, categoryStatus } = useMemo(() => {
    let baseSum = 0;
    let bonusSum = 0;
    let count = 0;
    const catMap: { [key: string]: boolean } = {
      quiz: false,
      ogiri: false,
      training: false,
      housework: false,
      eat_rice: false,
      input: false,
    };

    if (userSummary && userSummary.todayCategories) {
      catMap.quiz = !!userSummary.todayCategories.quiz || !!userSummary.todayCategories.study;
      catMap.ogiri = !!userSummary.todayCategories.ogiri;
      catMap.training = !!userSummary.todayCategories.training;
      catMap.housework = !!userSummary.todayCategories.housework;
      catMap.eat_rice = !!userSummary.todayCategories.eat_rice || !!userSummary.todayCategories.eat_meat;
      catMap.input = !!userSummary.todayCategories.input_book || !!userSummary.todayCategories.input_manga || !!userSummary.todayCategories.input_movie || !!userSummary.todayCategories.input_drama;
    }

    actionLogs.forEach((log) => {
      if (log.user_id !== currentUser.id || log.status === 'rejected') return;
      const day = logLogicalDateStr(log.created_at);
      if (day !== todayStr) return;

      const earned = Number(log.earned_points || 0);
      const cat = log.category || '';

      if (cat === 'bonus' || cat === 'parent_adjustment') {
        bonusSum += earned;
      } else {
        const base = Number(log.base_points ?? log.earned_points) || 0;
        baseSum += base;
        bonusSum += Math.max(0, earned - base);
        count += 1;

        if (!userSummary) {
          if (cat === 'quiz' || cat === 'study') catMap.quiz = true;
          if (cat === 'ogiri') catMap.ogiri = true;
          if (cat === 'training') catMap.training = true;
          if (cat === 'housework') catMap.housework = true;
          if (cat === 'eat_rice' || cat === 'eat_meat') catMap.eat_rice = true;
          if (cat.startsWith('input_')) catMap.input = true;
        }
      }
    });

    if (userSummary && userSummary.todayEarnedPoints > 0 && count === 0) {
      count = 1;
    }

    return {
      todayBase: baseSum,
      todayBonus: bonusSum,
      todayTotal: baseSum + bonusSum,
      todayCount: count,
      categoryStatus: catMap,
    };
  }, [actionLogs, userSummary, currentUser.id, todayStr]);

  const doneToday = todayCount > 0;

  const categories = [
    { key: 'quiz', label: 'クイズ/勉強', icon: '🧠', done: categoryStatus.quiz },
    { key: 'ogiri', label: '大喜利', icon: '🎭', done: categoryStatus.ogiri },
    { key: 'input', label: 'インプット', icon: '📖', done: categoryStatus.input },
    { key: 'training', label: '運動', icon: '💪', done: categoryStatus.training },
    { key: 'housework', label: '家事', icon: '🧹', done: categoryStatus.housework },
    { key: 'eat_rice', label: '食事/水分', icon: '🍚', done: categoryStatus.eat_rice },
  ];

  const allCategoryPoints = Number.isFinite(rulePoints.bonus_all_category) ? rulePoints.bonus_all_category : 100;
  const completedCategoriesCount = categories.filter((c) => c.done).length;
  const allCategoryAwarded = currentUser.last_all_category_date === todayStr || completedCategoriesCount === categories.length;
  const missingCategories = categories.filter((c) => !c.done);

  // DB確定の連続日数（最終活動日から2日以上経過している場合は失効して0日として動的補正）
  const diffDaily = getLogicalDaysDiff(currentUser.last_action_date);
  const diffMid = getLogicalDaysDiff(currentUser.last_50pt_date);
  const diffGod = getLogicalDaysDiff(currentUser.last_100pt_date);

  const rawStreakDaily = currentUser.current_streak_days || 0;
  const rawStreakMid = currentUser.current_50pt_streak_days || 0;
  const rawStreakGod = currentUser.current_100pt_streak_days || 0;

  // 最終活動日が今日または昨日（diff <= 1）であれば有効。diff >= 2 であれば失効（0日）
  const streakDaily = diffDaily <= 1 ? rawStreakDaily : 0;
  const streakMid = diffMid <= 1 ? rawStreakMid : 0;
  const streakGod = diffGod <= 1 ? rawStreakGod : 0;

  const streakIfRecorded = doneToday ? streakDaily : (diffDaily <= 1 ? streakDaily + 1 : 1);
  const streakMidIfRecorded = todayBase >= midThreshold ? streakMid : (diffMid <= 1 ? streakMid + 1 : 1);
  const streakGodIfRecorded = todayBase >= godThreshold ? streakGod : (diffGod <= 1 ? streakGod + 1 : 1);


  const dailyBonusPayout = streakIfRecorded * dailyMultiplier;
  const midBonusPayout = streakMidIfRecorded * midMultiplier;
  const godBonusPayout = streakGodIfRecorded * godMultiplier;

  const reachedMilestone = !doneToday && dynamicMilestones.includes(streakIfRecorded) ? streakIfRecorded : undefined;
  const upcomingMilestone = dynamicMilestones.find((m) => m > streakIfRecorded);

  // これまでの累計獲得pt。交換承認で減る current_points とは別指標で、
  // 「これまでどれくらい稼いだか」を示す（サーバ側で action_logs から集計）。
  //
  // summary 未取得（500 / 通信断 / 初回ロード中）のときは 0 へフォールバックせず
  // バー自体を出さない。累計 0pt の表示は事実と異なるうえ、「今まで何も稼げて
  // いない」という最も強い逆モチベーションになるため。
  const lifetimeEarned = typeof userSummary?.lifetimeEarnedPoints === 'number' ? userSummary.lifetimeEarnedPoints : undefined;
  const lifetimeSpent = typeof userSummary?.spentPoints === 'number' ? userSummary.spentPoints : undefined;
  const lifetimeBalance = typeof userSummary?.totalPoints === 'number' ? userSummary.totalPoints : undefined;
  // 3 値すべてが同一レスポンス由来なので、揃って揃わないときは表示しない。
  // こうしておけば「累計 - 使った = 使える」が画面上で必ず成立する。
  const hasLifetime = lifetimeEarned !== undefined && lifetimeSpent !== undefined && lifetimeBalance !== undefined;

  // 節目の到達表示（大きい方を優先）。演出は既存クラスのみで、新規アニメは足さない。
  const lifetimeMilestone = lifetimeEarned !== undefined
    ? [100000, 50000, 10000].find((m) => lifetimeEarned >= m)
    : undefined;

  return (
    <div className="glass-card p-5 sm:p-6 rounded-3xl border-2 border-orange-500/40 bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950/60 space-y-5 shadow-2xl relative overflow-hidden">
      {/* Background glow decoration */}
      <div className="absolute top-0 right-0 -mt-8 -mr-8 w-44 h-44 rounded-full bg-orange-500/15 blur-3xl pointer-events-none" />

      {/* 👑 TOP STATUS BAR: 本日の成果サマリー (素点 / ボーナス / 本日合計) */}
      <div className="p-3 sm:p-4 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-2.5 shadow-inner">
        <div className="flex items-center justify-between text-xs">
          <span className="font-extrabold text-slate-300">本日の獲得成果</span>
          <span className="text-[10px] text-slate-500 font-mono">当日分</span>
        </div>
        <div className="grid grid-cols-3 divide-x divide-slate-800/80 bg-slate-950/80 rounded-xl border border-slate-800/90 overflow-hidden">
          <div className="py-2 px-1 text-center">
            <span className="text-[10px] font-bold text-slate-400 block whitespace-nowrap">実力素点</span>
            <span className="text-xs sm:text-sm font-mono font-black text-cyan-300 whitespace-nowrap block mt-0.5">
              +{todayBase.toLocaleString()} <span className="text-[9px] font-normal text-slate-400">pt</span>
            </span>
          </div>
          <div className="py-2 px-1 text-center">
            <span className="text-[10px] font-bold text-slate-400 block whitespace-nowrap">ボーナス等</span>
            <span className="text-xs sm:text-sm font-mono font-black text-purple-300 whitespace-nowrap block mt-0.5">
              +{todayBonus.toLocaleString()} <span className="text-[9px] font-normal text-slate-400">pt</span>
            </span>
          </div>
          <div className="py-2 px-1 text-center bg-amber-500/10">
            <span className="text-[10px] font-black text-amber-300 block whitespace-nowrap">本日合計</span>
            <span className="text-xs sm:text-sm font-mono font-black text-amber-300 whitespace-nowrap block mt-0.5">
              +{todayTotal.toLocaleString()} <span className="text-[9px] font-normal text-amber-300/80">pt</span>
            </span>
          </div>
        </div>
      </div>

      {/* ⚠️ ポイント失効警告バナー（未活動日が続いている場合） */}
      {userSummary?.penaltyWarning && userSummary.penaltyWarning.inactiveDays >= 1 && (
        <div
          className={`p-3.5 sm:p-4 rounded-2xl border flex flex-col sm:flex-row items-center justify-between gap-3 shadow-xl transition-all ${
            userSummary.penaltyWarning.daysUntilPenalty <= 1
              ? 'bg-rose-950/80 border-rose-500/60 text-rose-200 animate-pulse shadow-rose-900/30'
              : 'bg-amber-950/60 border-amber-500/40 text-amber-200'
          }`}
        >
          <div className="flex items-center gap-3 text-center sm:text-left">
            <div className="w-10 h-10 rounded-2xl bg-rose-500/20 border border-rose-500/40 flex items-center justify-center text-rose-300 shrink-0">
              <AlertTriangle className="w-5 h-5 text-rose-400" />
            </div>
            <div>
              <div className="text-xs font-black flex items-center gap-2 flex-wrap justify-center sm:justify-start">
                <span className="text-sm font-bold text-white">
                  ⚠️ {userSummary.penaltyWarning.inactiveDays}日間ポイント未獲得！
                </span>
                <span className="px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/40 text-xs font-bold">
                  あと{userSummary.penaltyWarning.daysUntilPenalty}日で【{userSummary.penaltyWarning.penaltyLabel}】
                </span>
              </div>
              <p className="text-xs text-slate-300 mt-0.5">
                本日1ポイントでもアクションを獲得すれば、連続未達成はリセットされて失効を阻止できます！
              </p>
            </div>
          </div>
          <button
            onClick={() => onNavigate('quiz')}
            className="shrink-0 px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-slate-950 font-black text-xs shadow-lg shadow-cyan-500/20 hover:scale-105 transition-all flex items-center gap-1.5"
          >
            <span>🧠 クイズで即阻止！</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 🏆 これまでの累計獲得: 本日バーと対をなす3分割バー */}
      {hasLifetime && (
        <div className="p-3 sm:p-4 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-2.5 shadow-inner">
          <div className="flex items-center justify-between text-xs">
            <div className="flex items-center gap-2">
              <span className="font-extrabold text-slate-300">これまでの累計獲得</span>
              {lifetimeMilestone !== undefined && (
                <span className="text-[10px] font-black px-2 py-0.2 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40 whitespace-nowrap">
                  {(lifetimeMilestone / 10000).toLocaleString()}万pt達成
                </span>
              )}
            </div>
            <span className="text-[10px] text-slate-500 font-mono">通算</span>
          </div>
          <div className="grid grid-cols-3 divide-x divide-slate-800/80 bg-slate-950/80 rounded-xl border border-slate-800/90 overflow-hidden">
            <div className="py-2 px-1 text-center bg-amber-500/10">
              <span className="text-[10px] font-black text-amber-300 block whitespace-nowrap">累計獲得</span>
              <span className="text-xs sm:text-sm font-mono font-black text-amber-300 whitespace-nowrap block mt-0.5">
                {lifetimeEarned.toLocaleString()} <span className="text-[9px] font-normal text-amber-300/80">pt</span>
              </span>
            </div>
            <div className="py-2 px-1 text-center">
              <span className="text-[10px] font-bold text-slate-400 block whitespace-nowrap">交換済み</span>
              <span className="text-xs sm:text-sm font-mono font-black text-slate-300 whitespace-nowrap block mt-0.5">
                {lifetimeSpent.toLocaleString()} <span className="text-[9px] font-normal text-slate-400">pt</span>
              </span>
            </div>
            <div className="py-2 px-1 text-center">
              <span className="text-[10px] font-bold text-emerald-400 block whitespace-nowrap">いま使える</span>
              <span className="text-xs sm:text-sm font-mono font-black text-emerald-300 whitespace-nowrap block mt-0.5">
                {lifetimeBalance.toLocaleString()} <span className="text-[9px] font-normal text-slate-400">pt</span>
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Header Row */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <Flame className="w-5 h-5 text-orange-400 shrink-0" />
          <h2 className="text-base sm:text-lg font-black text-white tracking-tight truncate">📊 ダッシュボード</h2>
          <span className={`text-[11px] font-black px-2 py-0.5 rounded-full border shrink-0 ${
            doneToday
              ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
              : 'bg-rose-500/20 text-rose-300 border-rose-500/40 animate-pulse'
          }`}>
            {doneToday ? '✅ 記録済' : '❌ 未記録'}
          </span>
        </div>
        <button
          onClick={() => onNavigate('streak_bonus_info')}
          className="px-2.5 py-1 rounded-lg bg-purple-500/20 hover:bg-purple-500/30 border border-purple-500/40 text-purple-300 text-[11px] font-bold shrink-0 flex items-center gap-1"
        >
          <span>ルール</span>
          <ArrowRight className="w-3 h-3" />
        </button>
      </div>

      {/* 3段階ストリーク（スマホでも横3列コンパクト表示） */}
      <div className="grid grid-cols-3 gap-2">
        {[
          {
            title: '🔥デイリー',
            req: '1pt+',
            streak: streakDaily,
            done: doneToday,
            remainText: 'あと1pt',
            progress: doneToday ? 100 : 0,
            bonus: dailyBonusPayout,
            activeCls: 'bg-indigo-950/50 border-indigo-500/40',
            accentCls: 'text-indigo-300',
            barCls: 'from-indigo-500 to-cyan-400',
          },
          {
            title: '💥中級',
            req: `${midThreshold}pt`,
            streak: streakMid,
            done: todayBase >= midThreshold,
            remainText: `あと${Math.max(0, midThreshold - todayBase)}`,
            progress: Math.min(100, (todayBase / midThreshold) * 100),
            bonus: midBonusPayout,
            activeCls: 'bg-rose-950/50 border-rose-500/40',
            accentCls: 'text-rose-300',
            barCls: 'from-rose-500 to-amber-400',
          },
          {
            title: '👑神',
            req: `${godThreshold}pt`,
            streak: streakGod,
            done: todayBase >= godThreshold,
            remainText: `あと${Math.max(0, godThreshold - todayBase)}`,
            progress: Math.min(100, (todayBase / godThreshold) * 100),
            bonus: godBonusPayout,
            activeCls: 'bg-amber-950/50 border-amber-500/40',
            accentCls: 'text-amber-300',
            barCls: 'from-amber-500 to-amber-300',
          },
        ].map((s) => (
          <div
            key={s.title}
            className={`p-2 sm:p-3 rounded-xl border flex flex-col justify-between gap-1 ${
              s.done ? s.activeCls : 'bg-slate-900/80 border-slate-800'
            }`}
          >
            <div className="flex items-center justify-between gap-0.5">
              <span className={`text-[11px] sm:text-xs font-black truncate ${s.accentCls}`}>{s.title}</span>
              <span className="text-[10px] font-mono font-black text-amber-300 shrink-0">{s.streak}日</span>
            </div>
            <div className="text-[10px] sm:text-xs leading-tight">
              {s.done ? (
                <span className="text-emerald-400 font-bold flex items-center gap-0.5">
                  <CheckCircle2 className="w-3 h-3 shrink-0" />
                  <span>達成!</span>
                </span>
              ) : (
                <span className="text-slate-300 font-mono">{s.remainText}</span>
              )}
            </div>
            {!s.done && (
              <div className="w-full h-1 bg-slate-800 rounded-full overflow-hidden">
                <div className={`h-full bg-gradient-to-r ${s.barCls}`} style={{ width: `${s.progress}%` }} />
              </div>
            )}
            <div className="text-[10px] font-mono font-black text-amber-300 text-right">
              +{s.bonus}pt
            </div>
          </div>
        ))}
      </div>

      {/* 今日の行動・リスク・ネクストアクションバー */}
      {!doneToday ? (
        <div className="p-3.5 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-2">
          <div className="flex items-start gap-2 text-xs">
            <span className="text-emerald-400 font-black shrink-0">記録すれば</span>
            <span className="text-slate-200">
              → <strong className="text-white">{streakIfRecorded}日連続</strong>
              {reachedMilestone ? (
                <> 達成！ <strong className="text-emerald-300 font-mono">+{(reachedMilestone * dailyMultiplier).toLocaleString()}pt</strong></>
              ) : upcomingMilestone ? (
                <span className="text-slate-400 font-normal"> · あと{upcomingMilestone - streakIfRecorded}日で +{(upcomingMilestone * dailyMultiplier).toLocaleString()}pt</span>
              ) : null}
            </span>
          </div>

          {streakDaily >= 1 && (
            <div className="flex items-start gap-2 text-xs">
              <span className="text-rose-400 font-black shrink-0">しなければ</span>
              <span className="text-rose-200">
                → <strong className="text-rose-100">0日に戻る</strong>
              </span>
            </div>
          )}

          <button
            onClick={() => onNavigate('quiz')}
            className="w-full mt-1.5 py-2.5 rounded-xl bg-gradient-to-r from-rose-500 to-orange-500 text-white font-black text-xs hover:brightness-110 transition-all shadow-md flex items-center justify-center gap-1.5"
          >
            <Zap className="w-4 h-4" />
            <span>クイズ1問正解で今日の記録を即確保する ➔</span>
          </button>
        </div>
      ) : (
        <div className="p-3 rounded-2xl bg-emerald-950/40 border border-emerald-500/30 text-xs font-bold text-emerald-300 flex items-center justify-between gap-2">
          <span>🎉 本日の日常アクション記録完了！連続記録継続中！</span>
          {upcomingMilestone && (
            <span className="text-slate-400 font-normal text-xs shrink-0">
              次の節目 {upcomingMilestone}日目まであと{upcomingMilestone - streakDaily}日
            </span>
          )}
        </div>
      )}

      {/* 全カテゴリ制覇（コンパクト6カテゴリ＋タップで即遷移） */}
      {allCategoryPoints > 0 && (
        <div className={`p-2.5 rounded-xl border space-y-2 transition-all ${
          allCategoryAwarded ? 'bg-emerald-950/40 border-emerald-500/40' : 'bg-slate-900/80 border-slate-800'
        }`}>
          <div className="flex items-center justify-between text-[11px] gap-2">
            <span className="font-black text-white">
              👑 本日全6制覇ボーナス <span className="font-mono text-amber-300">(+{allCategoryPoints.toLocaleString()}pt)</span>
            </span>
            <span className={`font-bold px-2 py-0.5 rounded-full border shrink-0 ${
              allCategoryAwarded
                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                : 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40'
            }`}>
              {allCategoryAwarded ? '🏆 達成!' : `${completedCategoriesCount}/${categories.length} タップで挑戦`}
            </span>
          </div>

          <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
            {categories.map((c) => {
              const targetTab = c.key === 'input' ? 'input_book' : c.key;
              return (
                <button
                  key={c.key}
                  onClick={() => onNavigate(targetTab)}
                  className={`py-1.5 px-1 rounded-lg border flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold transition-all ${
                    c.done
                      ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200'
                      : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:border-cyan-500/40 hover:text-white'
                  }`}
                >
                  <span className="text-sm leading-none">{c.icon}</span>
                  <span className="truncate w-full text-center leading-tight">{c.label.split('/')[0]}</span>
                  <span className="text-[9px] leading-none">{c.done ? '✅' : '挑戦'}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
