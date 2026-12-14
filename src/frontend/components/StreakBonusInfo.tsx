import React, { useState, useEffect } from 'react';
import { Flame, Star, Zap, TrendingUp, Calendar, CheckCircle2, ArrowRight, PartyPopper, Target, Sparkles } from 'lucide-react';
import { fetchPointRules } from '../pointRulesCache';

interface Props {
  onNavigate: (tab: string) => void;
}

export const StreakBonusInfo: React.FC<Props> = ({ onNavigate }) => {
  const [rulePoints, setRulePoints] = useState<{ [cat: string]: number }>({});
  const [milestoneStr, setMilestoneStr] = useState<string>('2, 3, 4, 5, 6, 7, 10, 14, 21, 30, 50, 100, 150, 200, 250, 300, 365');

  useEffect(() => {
    fetchPointRules()
      .then((rules) => {
        const map: { [cat: string]: number } = {};
        rules.forEach((r) => {
          map[r.category] = r.points;
          if (r.category === 'streak_milestones' && r.description) {
            setMilestoneStr(r.description);
          }
        });
        setRulePoints(map);
      })
      .catch((err) => {
        console.error('[StreakBonusInfo] Failed to load point rules', err);
      });
  }, []);

  const dailyMultiplier = Number.isFinite(rulePoints.streak_daily_multiplier) ? rulePoints.streak_daily_multiplier : 10;
  const midThreshold = Number.isFinite(rulePoints.streak_mid_threshold) ? rulePoints.streak_mid_threshold : 100;
  const midMultiplier = Number.isFinite(rulePoints.streak_mid_multiplier) ? rulePoints.streak_mid_multiplier : 30;
  const godThreshold = Number.isFinite(rulePoints.streak_god_threshold) ? rulePoints.streak_god_threshold : 250;
  const godMultiplier = Number.isFinite(rulePoints.streak_god_multiplier) ? rulePoints.streak_god_multiplier : 100;

  const bonus300pt = Number.isFinite(rulePoints.bonus_300pt) ? rulePoints.bonus_300pt : 200;
  const bonus500pt = Number.isFinite(rulePoints.bonus_500pt) ? rulePoints.bonus_500pt : 300;
  const bonus1000pt = Number.isFinite(rulePoints.bonus_1000pt) ? rulePoints.bonus_1000pt : 500;
  const bonusAllCategory = Number.isFinite(rulePoints.bonus_all_category) ? rulePoints.bonus_all_category : 100;

  return (
    <div className="space-y-6 sm:space-y-8 pb-12 animate-fade-in pt-4 px-2">
      
      {/* Header Area */}
      <div className="relative overflow-hidden rounded-3xl p-6 sm:p-10 bg-gradient-to-br from-indigo-900 via-purple-900 to-slate-900 border border-purple-500/30 shadow-2xl">
        <div className="absolute top-0 right-0 -mt-10 -mr-10 w-64 h-64 rounded-full bg-rose-500/20 blur-3xl pointer-events-none"></div>
        <div className="absolute bottom-0 left-0 -mb-10 -ml-10 w-64 h-64 rounded-full bg-cyan-500/20 blur-3xl pointer-events-none"></div>
        
        <div className="relative z-10 text-center space-y-4">
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-gradient-to-r from-rose-500/20 to-orange-500/20 border border-rose-500/30 text-rose-300 text-sm font-black tracking-wide uppercase shadow-glow-rose">
            <Flame className="w-4 h-4" />
            <span>NEW FEATURE</span>
          </div>
          
          <h2 className="text-3xl sm:text-5xl font-black tracking-tight text-transparent bg-clip-text bg-gradient-to-r from-rose-400 via-fuchsia-300 to-indigo-300 leading-tight">
            継続は力なり！<br className="sm:hidden" />連続記録ボーナス
          </h2>
          <p className="text-sm sm:text-base text-slate-300 max-w-2xl mx-auto font-medium leading-relaxed">
            毎日コツコツ続けることで、獲得ポイントがどんどん増えていく新システムが実装されました。
            毎日の積み重ねをボーナスポイントで応援します！
          </p>
        </div>
      </div>

      {/* Main Contents */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        
        {/* 通常ストリーク */}
        <div className="glass-card p-6 rounded-3xl border-2 border-indigo-500/30 bg-gradient-to-b from-indigo-900/40 to-transparent space-y-5">
          <div className="flex items-center gap-3 border-b border-indigo-500/30 pb-4">
            <div className="w-12 h-12 rounded-2xl bg-indigo-500/20 flex items-center justify-center border border-indigo-500/50 shadow-glow-indigo shrink-0">
              <Calendar className="w-6 h-6 text-indigo-300" />
            </div>
            <div>
              <h3 className="text-xl font-black text-white">🔥 デイリー連続ボーナス</h3>
              <p className="text-xs text-indigo-300 font-bold">1日1アクションでもOK！</p>
            </div>
          </div>
          
          <p className="text-sm text-slate-300 leading-relaxed">
            クイズ、大喜利、読書、運動、家事、食事など、<strong className="text-indigo-300">何でも良いので1日に1回以上記録</strong>するだけで連続日数がカウントされます。
            節目の日数に到達すると、ボーナスポイントを獲得できます！
          </p>
          
          <div className="bg-slate-900/60 rounded-2xl p-4 border border-indigo-500/20 space-y-3">
            <div className="text-xs font-bold text-slate-400 text-center mb-2">ボーナス計算式</div>
            <div className="flex items-center justify-center gap-3 text-2xl font-black font-mono">
              <span className="text-white">日数</span>
              <span className="text-indigo-400">×</span>
              <span className="text-amber-400">{dailyMultiplier} pt</span>
            </div>
            
            <ul className="text-xs text-slate-300 space-y-2 pt-2 border-t border-slate-700/50">
              <li className="flex justify-between items-center"><span className="flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5 text-indigo-400"/>3日連続</span> <span className="font-mono font-bold text-amber-400">+{3 * dailyMultiplier} pt</span></li>
              <li className="flex justify-between items-center"><span className="flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5 text-indigo-400"/>10日連続</span> <span className="font-mono font-bold text-amber-400">+{10 * dailyMultiplier} pt</span></li>
              <li className="flex justify-between items-center"><span className="flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5 text-indigo-400"/>50日連続</span> <span className="font-mono font-bold text-amber-400">+{50 * dailyMultiplier} pt</span></li>
              <li className="flex justify-between items-center text-indigo-300"><span className="flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5 text-indigo-400"/>100日連続</span> <span className="font-mono font-bold text-amber-400">+{(100 * dailyMultiplier).toLocaleString()} pt</span></li>
            </ul>
          </div>
        </div>

        {/* 中級ストリーク */}
        <div className="glass-card p-6 rounded-3xl border-2 border-rose-500/30 bg-gradient-to-b from-rose-900/40 to-transparent space-y-5 relative overflow-hidden">
          <div className="absolute top-4 right-4 bg-rose-500 text-white text-xs font-black px-2 py-1 rounded-full uppercase shadow-glow-rose rotate-12">
            Super Bonus!
          </div>
          <div className="flex items-center gap-3 border-b border-rose-500/30 pb-4">
            <div className="w-12 h-12 rounded-2xl bg-rose-500/20 flex items-center justify-center border border-rose-500/50 shadow-glow-rose shrink-0">
              <TrendingUp className="w-6 h-6 text-rose-300" />
            </div>
            <div>
              <h3 className="text-xl font-black text-white">💥 {midThreshold}pt超え 連続ボーナス</h3>
              <p className="text-xs text-rose-300 font-bold">本気で頑張る人への特大ボーナス！</p>
            </div>
          </div>
          
          <p className="text-sm text-slate-300 leading-relaxed">
            1日の合計獲得ポイントが<strong className="text-rose-300">{midThreshold}pt以上</strong>（素点）に達した日が連続すると、デイリーボーナスとは<strong className="text-rose-300 underline">別枠で</strong>さらに強力な超ボーナスが発動します！
          </p>
          
          <div className="bg-slate-900/60 rounded-2xl p-4 border border-rose-500/20 space-y-3">
            <div className="text-xs font-bold text-slate-400 text-center mb-2">ボーナス計算式</div>
            <div className="flex items-center justify-center gap-3 text-2xl font-black font-mono">
              <span className="text-white">日数</span>
              <span className="text-rose-400">×</span>
              <span className="text-amber-400">{midMultiplier} pt</span>
            </div>
            
            <ul className="text-xs text-slate-300 space-y-2 pt-2 border-t border-slate-700/50">
              <li className="flex justify-between items-center"><span className="flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5 text-rose-400"/>3日連続</span> <span className="font-mono font-bold text-amber-400">+{3 * midMultiplier} pt</span></li>
              <li className="flex justify-between items-center"><span className="flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5 text-rose-400"/>10日連続</span> <span className="font-mono font-bold text-amber-400">+{10 * midMultiplier} pt</span></li>
              <li className="flex justify-between items-center"><span className="flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5 text-rose-400"/>50日連続</span> <span className="font-mono font-bold text-amber-400">+{ (50 * midMultiplier).toLocaleString() } pt</span></li>
              <li className="flex justify-between items-center text-rose-300"><span className="flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5 text-rose-400"/>100日連続</span> <span className="font-mono font-bold text-amber-400">+{ (100 * midMultiplier).toLocaleString() } pt</span></li>
            </ul>
          </div>
        </div>

        {/* 神ストリーク */}
        <div className="glass-card p-6 rounded-3xl border-2 border-amber-500/30 bg-gradient-to-b from-amber-900/40 to-transparent space-y-5 md:col-span-2 relative overflow-hidden">
          <div className="absolute top-4 right-4 bg-amber-500 text-slate-900 text-xs font-black px-2 py-1 rounded-full uppercase shadow-glow-gold rotate-12">
            Legendary!
          </div>
          <div className="flex items-center gap-3 border-b border-amber-500/30 pb-4">
            <div className="w-12 h-12 rounded-2xl bg-amber-500/20 flex items-center justify-center border border-amber-500/50 shadow-glow-gold shrink-0">
              <Star className="w-6 h-6 text-amber-300 fill-amber-300" />
            </div>
            <div>
              <h3 className="text-xl font-black text-white">👑 {godThreshold}pt超え 神ボーナス</h3>
              <p className="text-xs text-amber-300 font-bold">限界を超えた勇者への最強ボーナス！</p>
            </div>
          </div>
          
          <p className="text-sm text-slate-300 leading-relaxed">
            1日の合計獲得ポイントが<strong className="text-amber-300">{godThreshold}pt以上</strong>（素点）に達した日が連続すると、究極の神ボーナスが発動します！
          </p>
          
          <div className="bg-slate-900/60 rounded-2xl p-4 border border-amber-500/20 space-y-3">
            <div className="text-xs font-bold text-slate-400 text-center mb-2">ボーナス計算式</div>
            <div className="flex items-center justify-center gap-3 text-2xl font-black font-mono">
              <span className="text-white">日数</span>
              <span className="text-amber-400">×</span>
              <span className="text-amber-400">{godMultiplier} pt</span>
            </div>
            
            <ul className="text-xs text-slate-300 space-y-2 pt-2 border-t border-slate-700/50">
              <li className="flex justify-between items-center"><span className="flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5 text-amber-400"/>3日連続</span> <span className="font-mono font-bold text-amber-400">+{3 * godMultiplier} pt</span></li>
              <li className="flex justify-between items-center"><span className="flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5 text-amber-400"/>10日連続</span> <span className="font-mono font-bold text-amber-400">+{ (10 * godMultiplier).toLocaleString() } pt</span></li>
              <li className="flex justify-between items-center"><span className="flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5 text-amber-400"/>50日連続</span> <span className="font-mono font-bold text-amber-400">+{ (50 * godMultiplier).toLocaleString() } pt</span></li>
              <li className="flex justify-between items-center text-amber-300"><span className="flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5 text-amber-400"/>100日連続</span> <span className="font-mono font-bold text-amber-400">+{ (100 * godMultiplier).toLocaleString() } pt</span></li>
            </ul>
          </div>
        </div>
      </div>

      {/* 300pt/500pt/1000pt 単発特大ボーナス */}
      <div className="glass-card p-6 rounded-3xl border-2 border-fuchsia-500/40 bg-gradient-to-br from-fuchsia-900/30 via-purple-900/20 to-transparent space-y-4">
        <h4 className="text-lg font-black text-white flex items-center gap-2 border-b border-fuchsia-500/30 pb-3">
          <PartyPopper className="w-5 h-5 text-fuchsia-400" />
          🎉 1日 特大突破ボーナス
        </h4>
        <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
          1日の獲得ポイントが特定のラインを突破すると、連続記録に関係なく<strong className="text-fuchsia-300">その日限定の特大単発ボーナス</strong>が即座に付与されます！（それぞれ1日1回まで）
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
          <div className="bg-slate-900/70 p-4 rounded-2xl border border-fuchsia-500/20 text-center space-y-1">
            <div className="text-xs text-slate-400 font-bold">1日 <span className="text-fuchsia-400 text-sm">300pt</span> 突破で</div>
            <div className="text-2xl font-black font-mono text-fuchsia-400">+ {bonus300pt} pt</div>
          </div>
          <div className="bg-slate-900/70 p-4 rounded-2xl border border-fuchsia-500/20 text-center space-y-1">
            <div className="text-xs text-slate-400 font-bold">1日 <span className="text-fuchsia-400 text-sm">500pt</span> 突破で</div>
            <div className="text-2xl font-black font-mono text-fuchsia-400">+ {bonus500pt} pt</div>
          </div>
          <div className="bg-slate-900/70 p-4 rounded-2xl border border-fuchsia-500/20 text-center space-y-1">
            <div className="text-xs text-slate-400 font-bold">1日 <span className="text-fuchsia-400 text-sm">1000pt</span> 突破で</div>
            <div className="text-2xl font-black font-mono text-fuchsia-400">+ {bonus1000pt} pt</div>
          </div>
        </div>

        <div className="p-3 rounded-2xl bg-slate-950/80 border border-fuchsia-500/25 text-xs sm:text-xs text-slate-300 leading-relaxed">
          <strong className="text-fuchsia-300">判定に使うのは「素点」です。</strong>
          ラッキーガチャの倍率（2倍・3倍・10倍）で増えた分と、突破ボーナス自体は
          この合計に含めません。運ではなく、実際にやった量で決まります。
        </div>
      </div>

      {/* 全6カテゴリ制覇ボーナス & 大喜利連携ルール */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="glass-card p-6 rounded-3xl border-2 border-cyan-500/30 bg-gradient-to-br from-cyan-900/20 to-transparent space-y-4">
          <h4 className="text-lg font-black text-white flex items-center gap-2 border-b border-cyan-500/30 pb-3">
            <Target className="w-5 h-5 text-cyan-400" />
            <span>🎯 全6カテゴリ制覇ボーナス</span>
          </h4>
          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
            1日（朝4:00区切り）のうちに、次の <strong className="text-cyan-300">6カテゴリすべて</strong> を1回ずつ記録すると、単発ボーナスが自動付与されます！
          </p>
          <div className="grid grid-cols-3 gap-2 text-center text-xs font-bold text-slate-200">
            <div className="p-2 rounded-xl bg-slate-900/70 border border-slate-800">🧠 クイズ</div>
            <div className="p-2 rounded-xl bg-slate-900/70 border border-slate-800">🎭 大喜利</div>
            <div className="p-2 rounded-xl bg-slate-900/70 border border-slate-800">📚 インプット</div>
            <div className="p-2 rounded-xl bg-slate-900/70 border border-slate-800">🏋️ 運動</div>
            <div className="p-2 rounded-xl bg-slate-900/70 border border-slate-800">🧹 家事</div>
            <div className="p-2 rounded-xl bg-slate-900/70 border border-slate-800">🍚 食事</div>
          </div>
          <div className="p-3 rounded-2xl bg-slate-950/70 border border-cyan-500/30 flex items-center justify-between text-xs">
            <span className="text-slate-300 font-bold">6種コンプリート達成（1日1回）</span>
            <span className="font-mono font-black text-amber-400 text-base">+{bonusAllCategory.toLocaleString()} pt</span>
          </div>
        </div>

        <div className="glass-card p-6 rounded-3xl border-2 border-fuchsia-500/30 bg-gradient-to-br from-fuchsia-900/20 to-transparent space-y-4">
          <h4 className="text-lg font-black text-white flex items-center gap-2 border-b border-fuchsia-500/30 pb-3">
            <Sparkles className="w-5 h-5 text-fuchsia-400" />
            <span>🎭 大喜利のポイント・ボーナス連携</span>
          </h4>
          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
            大喜利はAI採点 Ver.2.0 のスコアに応じた段階制（59点以下1pt／60点台3pt／70点台5pt／80点台10pt／90〜94点50pt／95〜100点100pt）でポイントが獲得できます。
          </p>
          <ul className="text-xs text-slate-300 space-y-1.5 list-disc list-inside leading-relaxed">
            <li>獲得ポイントはガチャ倍率なしの<strong className="text-fuchsia-300">全額「素点」扱い</strong>となり、中級・神ストリークや突破ボーナスの達成にそのままカウントされます。</li>
            <li>89点以下の積み上げは1日最大 <strong className="text-white">200pt</strong>、90点以上は上限外のジャックポットです（回数無制限・同じ回答の連投は0pt）。</li>
          </ul>
        </div>
      </div>

      {/* Inactivity Penalty Rules (ポイント失効ルール) */}
      <div className="glass-card p-6 sm:p-8 rounded-3xl border border-rose-500/40 space-y-4 bg-gradient-to-br from-rose-950/30 via-slate-900 to-slate-950 shadow-2xl relative overflow-hidden">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-rose-500/20 border border-rose-500/40 flex items-center justify-center text-rose-400 shrink-0">
            <span className="text-xl">⚠️</span>
          </div>
          <div>
            <h3 className="text-lg font-black text-rose-300">
              毎日続けよう！ポイント失効（インアクティビティ）ルール
            </h3>
            <p className="text-xs text-slate-400">
              コツコツ習慣化を促すため、1ポイントも獲得しない日が続くと所持ポイントが段階的に失効します。
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
          <div className="p-4 rounded-2xl bg-slate-950/80 border border-rose-500/30 text-center space-y-1">
            <span className="text-xs font-bold text-rose-300 block">3日連続 0pt</span>
            <div className="text-lg font-black text-rose-400 font-mono">1/3 失効</div>
            <p className="text-[0.6875rem] text-slate-400">所持ポイントの約33.3%が失効</p>
          </div>

          <div className="p-4 rounded-2xl bg-slate-950/80 border border-rose-500/40 text-center space-y-1">
            <span className="text-xs font-bold text-rose-300 block">5日連続 0pt</span>
            <div className="text-lg font-black text-rose-400 font-mono">さらに 50% 失効</div>
            <p className="text-[0.6875rem] text-slate-400">残ったポイントの半分が失効</p>
          </div>

          <div className="p-4 rounded-2xl bg-slate-950/80 border border-rose-500/60 text-center space-y-1 shadow-glow-rose">
            <span className="text-xs font-bold text-rose-300 block">10日連続 0pt</span>
            <div className="text-lg font-black text-red-500 font-mono">全額 0 pt に</div>
            <p className="text-[0.6875rem] text-slate-400">すべての所持ポイントが失効</p>
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-emerald-950/40 border border-emerald-500/30 flex items-center gap-2.5 text-xs text-emerald-300">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
          <span>
            <strong>阻止方法：</strong>その日に<strong>たった1ポイント</strong>でも獲得（クイズ1問正解、大喜利1答、読書、運動、家事など）すれば、連続未達成は即座にリセットされます！
          </span>
        </div>
      </div>

      {/* Rules & Notes */}
      <div className="glass-card p-6 rounded-3xl border border-slate-700/50 space-y-4">
        <h4 className="text-sm font-black text-white flex items-center gap-2">
          <Zap className="w-4 h-4 text-amber-400" />
          知っておくべきルール
        </h4>
        <div className="space-y-2 text-xs sm:text-sm text-slate-300">
          <div className="flex gap-2">
            <span className="text-amber-400 font-bold shrink-0">1.</span>
            <p><strong className="text-white">1日の区切りは「朝4:00」です。</strong>深夜0時を過ぎても、朝3:59までの記録は「前日」としてカウントされるので安心です。</p>
          </div>
          <div className="flex gap-2">
            <span className="text-amber-400 font-bold shrink-0">2.</span>
            <p>ボーナスの節目となる日数は <strong className="font-mono text-indigo-300 bg-indigo-500/10 px-1 rounded">{milestoneStr}</strong> 日です。習慣化のため最初の一週間は毎日ボーナスがもらえます！</p>
          </div>
          <div className="flex gap-2">
            <span className="text-amber-400 font-bold shrink-0">3.</span>
            <p>1日に高い目標（{midThreshold}pt / {godThreshold}pt）を達成すると、すでにもらったボーナスとの<strong>差額がステップアップボーナスとして追加付与</strong>されます！（ポイントが減少することはありません）</p>
          </div>
        </div>
      </div>

      {/* Action Button */}
      <div className="flex justify-center pt-4">
        <button
          onClick={() => onNavigate('dashboard')}
          className="group relative px-8 py-3.5 rounded-2xl bg-gradient-to-r from-indigo-500 to-purple-500 text-white text-sm font-black hover:brightness-110 transition-all shadow-lg hover:shadow-indigo-500/25 flex items-center justify-center gap-2 border border-indigo-400/50"
        >
          <span>ダッシュボードに戻って記録を始める</span>
          <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
        </button>
      </div>

    </div>
  );
};
