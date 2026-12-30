import React, { useState } from 'react';
import { Snowflake, Gift, Sparkles, ArrowRight, Flame, Trophy, CheckCircle2, Calculator } from 'lucide-react';

type CourseId = '100pt' | '300pt';

interface CourseDetail {
  id: CourseId;
  label: string;
  subLabel: string;
  rows: Array<{ label: string; points: string; note?: string }>;
  guaranteedTotal: string;
  upsideNote: string;
}

const COURSES: Record<CourseId, CourseDetail> = {
  '300pt': {
    id: '300pt',
    label: '1日300pt おすすめコース',
    subLabel: '米500g＋運動2種＋お手伝い1個＋クイズで余裕達成！',
    rows: [
      { label: '① 毎日の活動ポイント（300pt × 10日）', points: '3,000 pt' },
      { label: '② 毎日300pt達成ボーナス（50pt × 10日）', points: '+500 pt' },
      { label: '③ 10日連続「神」ボーナス（節目計37日分×100）', points: '+3,700 pt' },
      { label: '④ おかえり10日間ミッション（7日以上ぶり限定）', points: '+5,000 pt' },
    ],
    guaranteedTotal: '12,200 pt',
    upsideNote: '＋全6カテゴリ制覇＆確率2倍スロット当選で【最大15,000pt〜20,000pt超】も狙える！',
  },
  '100pt': {
    id: '100pt',
    label: '1日100pt お手軽コース',
    subLabel: 'まずは運動1回＋食事だけでOK！',
    rows: [
      { label: '① 毎日の活動ポイント（100pt × 10日）', points: '1,000 pt' },
      { label: '② 10日連続「中級」ボーナス（節目計37日分×30）', points: '+1,110 pt' },
      { label: '③ おかえり10日間ミッション（7日以上ぶり限定）', points: '+5,000 pt' },
    ],
    guaranteedTotal: '7,110 pt',
    upsideNote: '＋確率2倍スロットが当たればさらに上乗せ！',
  },
};

const COMEBACK_MILESTONES = [
  { day: '1日目', pts: '+1,000', desc: '今日1回やるだけ！' },
  { day: '3日目', pts: '+500', desc: '3日連続' },
  { day: '5日目', pts: '+1,000', desc: '折り返し' },
  { day: '7日目', pts: '+1,000', desc: '1週間クリア' },
  { day: '10日目', pts: '+1,500', desc: '完走フィニッシュ' },
];

export const WinterCampaignLP: React.FC = () => {
  const [courseId, setCourseId] = useState<CourseId>('300pt');
  const activeCourse = COURSES[courseId];

  return (
    <div className="min-h-screen bg-gradient-to-b from-sky-50 via-white to-amber-50/40 text-slate-900">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-3xl mx-auto px-4 h-14 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-sky-600 to-indigo-600 flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4 text-white keep-white" aria-hidden="true" />
            </div>
            <span className="font-mono font-black text-sm sm:text-base text-sky-900 truncate">
              INCENTI QUEST
            </span>
          </div>
          <a
            href="/"
            className="px-3.5 py-1.5 rounded-xl bg-sky-700 hover:bg-sky-800 text-white keep-white text-xs font-black shrink-0 inline-flex items-center gap-1 shadow-sm"
          >
            <span>アプリを開く</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </a>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 py-6 sm:py-10 space-y-8">
        {/* Hero */}
        <section className="rounded-3xl bg-white border border-sky-200 shadow-lg p-6 sm:p-8 text-center space-y-4">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sky-100 border border-sky-300 text-sky-900 text-xs font-black">
            <Snowflake className="w-4 h-4 text-sky-700" aria-hidden="true" />
            <span>12/9〜1/11 冬休み大還元キャンペーン</span>
          </div>

          <h1 className="text-2xl sm:text-4xl font-black tracking-tight text-slate-900 leading-tight">
            10日がんばれば<br />
            <span className="text-amber-700">最大15,000pt以上</span> 貯まる！！
          </h1>

          <p className="text-xs sm:text-sm text-slate-700 max-w-xl mx-auto leading-relaxed">
            <strong>「おかえり10日間ミッション（計+5,000pt）」</strong>と
            <strong>「全員対象・スロット確率2倍（60%で2〜10倍）」</strong>のダブル企画がスタート！
          </p>

          <div className="pt-1">
            <a
              href="/"
              className="inline-flex items-center justify-center gap-2 w-full sm:w-auto px-7 py-3.5 rounded-2xl bg-gradient-to-r from-sky-700 to-indigo-700 hover:brightness-110 text-white keep-white font-black text-sm shadow-glow-cyan transition-all"
            >
              <span>🚀 今すぐログインして＋1,000pt狙う</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </a>
          </div>
        </section>

        {/* Section 1: Comeback Mission */}
        <section className="rounded-3xl bg-white border border-amber-200 shadow-md p-5 sm:p-7 space-y-4">
          <div className="flex items-center gap-2">
            <Gift className="w-6 h-6 text-amber-700 shrink-0" aria-hidden="true" />
            <h2 className="text-lg sm:text-xl font-black text-slate-900">
              ① おかえり10日間ミッション（計+5,000pt）
            </h2>
          </div>

          <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
            7日以上お休みしていた人が今日から毎日1回記録すると、通常ポイントとは別にボーナスが入ります！
            <strong className="text-rose-700">（※途中で1日でも休むとミッション終了になるので注意）</strong>
          </p>

          <div className="grid grid-cols-5 gap-1.5 sm:gap-2.5">
            {COMEBACK_MILESTONES.map((m) => (
              <div
                key={m.day}
                className="rounded-2xl bg-amber-50 border border-amber-300 p-2 sm:p-3 text-center space-y-1"
              >
                <div className="text-[11px] sm:text-xs font-black text-slate-800">{m.day}</div>
                <div className="text-xs sm:text-base font-mono font-black text-amber-800">{m.pts}</div>
                <div className="text-[10px] text-slate-700 leading-tight hidden sm:block">{m.desc}</div>
              </div>
            ))}
          </div>

          <p className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-xl p-2.5">
            ※7日以上未活動以外（継続中）の方は、毎日の連続記録ボーナス＋下の「冬休みスロット確率2倍」が対象になります。
          </p>
        </section>

        {/* Section 2: Interactive 10-Day Simulation */}
        <section className="rounded-3xl bg-white border border-slate-200 shadow-md p-5 sm:p-7 space-y-5">
          <div className="flex items-center gap-2">
            <Calculator className="w-6 h-6 text-sky-700 shrink-0" aria-hidden="true" />
            <h2 className="text-lg sm:text-xl font-black text-slate-900">
              ② 10日間でどれくらい貯まる？シミュレーション
            </h2>
          </div>

          <div className="grid grid-cols-2 gap-2" role="group" aria-label="10日間コース選択">
            {(['300pt', '100pt'] as CourseId[]).map((id) => {
              const selected = courseId === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setCourseId(id)}
                  className={`p-3 rounded-2xl border-2 text-left transition-all ${
                    selected
                      ? 'bg-sky-700 border-sky-800 text-white keep-white shadow-sm'
                      : 'bg-slate-50 border-slate-300 text-slate-800 hover:bg-sky-50'
                  }`}
                >
                  <div className="text-xs sm:text-sm font-black">{COURSES[id].label}</div>
                  <div className={`text-[11px] mt-0.5 ${selected ? 'text-sky-100' : 'text-slate-600'}`}>
                    {COURSES[id].subLabel}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-2.5">
            {activeCourse.rows.map((r) => (
              <div key={r.label} className="flex items-center justify-between gap-2 text-xs sm:text-sm border-b border-slate-200 pb-2 last:border-b-0 last:pb-0">
                <span className="text-slate-800 font-medium">{r.label}</span>
                <span className="font-mono font-black text-slate-900 shrink-0">{r.points}</span>
              </div>
            ))}
            <div className="pt-2 border-t-2 border-amber-300 flex items-center justify-between gap-2">
              <span className="text-sm sm:text-base font-black text-slate-900">スロット抜き確定合計</span>
              <span className="text-xl sm:text-2xl font-mono font-black text-amber-700">{activeCourse.guaranteedTotal}</span>
            </div>
            <p className="text-xs font-bold text-sky-900 bg-sky-100 border border-sky-300 rounded-xl p-2.5 flex items-start gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-sky-700 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{activeCourse.upsideNote}</span>
            </p>
          </div>

          {/* 300pt/day concrete examples */}
          <div className="space-y-3">
            <h3 className="text-sm sm:text-base font-black text-slate-900">
              😎 実はカンタン！1日300pt達成レシピ
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 flex items-start justify-between gap-2">
                <div>
                  <div className="font-black text-amber-900">🍚 米 500g（1日の合計）</div>
                  <p className="text-slate-700 mt-0.5">中1: 100g=10pt（お肉200gなら+30pt ※高3は3%）</p>
                </div>
                <span className="font-mono font-black text-amber-800 shrink-0 text-sm">50 pt</span>
              </div>
              <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-start justify-between gap-2">
                <div>
                  <div className="font-black text-emerald-900">💪 運動 2種目</div>
                  <p className="text-slate-700 mt-0.5">プランク(50pt)＋自重の腕立て(100pt) / HIITなら1発100pt</p>
                </div>
                <span className="font-mono font-black text-emerald-800 shrink-0 text-sm">150 pt</span>
              </div>
              <div className="p-3 rounded-2xl bg-orange-50 border border-orange-200 flex items-start justify-between gap-2">
                <div>
                  <div className="font-black text-orange-900">🧺 お手伝い 1個</div>
                  <p className="text-slate-700 mt-0.5">洗濯物干し・畳む・料理1品（※晩飯作りは1発300pt！）</p>
                </div>
                <span className="font-mono font-black text-orange-800 shrink-0 text-sm">100 pt</span>
              </div>
              <div className="p-3 rounded-2xl bg-sky-50 border border-sky-200 flex items-start justify-between gap-2">
                <div>
                  <div className="font-black text-sky-900">🧠 残りはクイズ・模試</div>
                  <p className="text-slate-700 mt-0.5">定期テスト模試1回合格(40pt) または 4択クイズ30問</p>
                </div>
                <span className="font-mono font-black text-sky-800 shrink-0 text-sm">30〜40 pt</span>
              </div>
            </div>
            <div className="rounded-xl bg-amber-100/80 border border-amber-300 px-3 py-2 text-xs font-bold text-slate-900 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
              <span>👉 50 + 150 + 100 + 30 ＝ 330pt！ <strong className="text-amber-800">これで1日 300pt 余裕で達成！</strong></span>
              <span className="text-[11px] text-sky-900">＋漫画レビュー(30pt)＆大喜利1答足せば全6カテゴリ制覇で毎日+100pt！</span>
            </div>
          </div>
        </section>

        {/* Section 3: Winter 2x Bonus Slot */}
        <section className="rounded-3xl bg-white border border-indigo-200 shadow-md p-5 sm:p-7 space-y-4">
          <div className="flex items-center gap-2">
            <Flame className="w-6 h-6 text-rose-700 shrink-0" aria-hidden="true" />
            <h2 className="text-lg sm:text-xl font-black text-slate-900">
              ③ 【全員対象】冬休みスロット確率2倍！（1/11まで）
            </h2>
          </div>

          <p className="text-xs sm:text-sm text-slate-700">
            クイズ・運動・ごはんなどを記録するたび回るボーナススロットの当選率が<strong>通常の2倍（計60%）</strong>！
          </p>

          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="p-3 rounded-2xl bg-amber-50 border border-amber-300">
              <div className="text-xs font-black text-amber-900">🎰 10倍</div>
              <div className="text-lg sm:text-xl font-mono font-black text-amber-700">3%</div>
            </div>
            <div className="p-3 rounded-2xl bg-purple-50 border border-purple-300">
              <div className="text-xs font-black text-purple-900">⚡ 3倍</div>
              <div className="text-lg sm:text-xl font-mono font-black text-purple-700">17%</div>
            </div>
            <div className="p-3 rounded-2xl bg-sky-50 border border-sky-300">
              <div className="text-xs font-black text-sky-900">🔥 2倍</div>
              <div className="text-lg sm:text-xl font-mono font-black text-sky-700">40%</div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200">
              <div className="font-black text-slate-900 mb-1">🚗 りょーたろ向け</div>
              <p className="text-slate-700">自動車学校の仮免・本免クイズや模試も2倍スロット対象！合格ボーナスと一緒に大量ゲット！</p>
            </div>
            <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200">
              <div className="font-black text-slate-900 mb-1">📚 シュンタロウ向け</div>
              <p className="text-slate-700">中1・全9教科の定期テスト模試＋ごはん・運動で1日300pt＆カムバック完走を狙おう！</p>
            </div>
          </div>
        </section>

        {/* Bottom CTA */}
        <section className="text-center pb-6">
          <a
            href="/"
            className="inline-flex items-center justify-center gap-2 w-full sm:w-auto px-8 py-4 rounded-2xl bg-gradient-to-r from-amber-700 to-orange-700 hover:brightness-110 text-white keep-white font-black text-sm sm:text-base shadow-lg transition-all"
          >
            <Trophy className="w-5 h-5" aria-hidden="true" />
            <span>クエストをはじめる（ログイン画面へ）</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </a>
        </section>
      </main>

      <footer className="text-center text-xs text-slate-600 pb-8">
        INCENTI QUEST &copy; Winter Campaign 2026-2027
      </footer>
    </div>
  );
};
