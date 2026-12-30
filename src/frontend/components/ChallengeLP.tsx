import React from 'react';
import { CHALLENGE_ITEMS, CHALLENGE_MILESTONES } from '../../shared/challenge';
import { IPHONE_YEN, PLANS, TARGET_YEN, TOTALS } from '../../shared/challengeSimulation';

const ITEM_POINTS: Record<string, number> = { yoga: 50, hiit: 100, abs: 50, pushup: 100 };
const pt = (n: number): string => `${n.toLocaleString()}pt`;

const COURSES = [
  { name: 'まずは完走', how: '月〜土は4種、日曜は骨盤ヨガだけ', total: TOTALS.basic, note: '連続ボーナスは別にもらえる' },
  { name: 'コンプリート', how: '日曜も休まず、31日ぜんぶ4種', total: TOTALS.complete, note: `スロットが平均どおり当たれば約${Math.floor(TOTALS.completeWithSlot / 1000) * 1000 / 10000}万pt` },
  { name: '全力', how: 'コンプリート＋毎日あと200pt＋全6カテゴリ', total: TOTALS.max, note: 'スロットの当たりなしでも、この合計' },
];

const man = (yen: number): string => `約${(yen / 10000).toFixed(1)}万円`;
const PHONES = [{ name: 'Pixel 8', yen: TARGET_YEN }, ...IPHONE_YEN];

const Cta: React.FC = () => (
  <a href="/?tab=challenge" className="block w-full py-4 rounded-2xl bg-rose-700 hover:bg-rose-800 text-white keep-white text-center text-base font-black shadow-md">
    チャレンジを見る
  </a>
);

const Rows: React.FC<{ rows: Array<{ label: string; points: number }> }> = ({ rows }) => (
  <>
    {rows.map((r) => (
      <div key={r.label} className="flex items-baseline justify-between gap-3 py-2 border-b border-slate-200 text-sm">
        <span className="text-slate-800">{r.label}</span>
        <span className="font-black shrink-0">{pt(r.points)}</span>
      </div>
    ))}
  </>
);

export const ChallengeLP: React.FC = () => (
  <main className="max-w-xl mx-auto px-5 pt-10 pb-12 space-y-12 text-slate-900">
    <section className="space-y-5">
      <p className="text-sm font-black text-rose-800">🎍 1か月チャレンジ　1/1〜1/31</p>
      <h1 className="text-3xl sm:text-5xl font-black leading-tight">新年、<br />己を進化させろ。</h1>
      <p className="text-base leading-relaxed">
        毎日4つの運動で、体は強くなり、ポイントも貯まる。全力で1か月やりきれば、<strong>Google Pixel 8が買えるくらい</strong>貯められる。
      </p>
      <div className="rounded-3xl bg-white border-2 border-amber-400 p-5 shadow-md">
        <p className="text-sm font-bold text-slate-700">全力でやりきった合計</p>
        <p className="text-5xl font-black text-rose-800">{TOTALS.max.toLocaleString()}<span className="text-2xl">pt</span></p>
        <p className="mt-2 text-sm font-bold">📱 Pixel 8の中古相場 約{(TARGET_YEN / 10000).toFixed(1)}万円に手が届く</p>
      </div>
      <Cta />
    </section>

    <section className="space-y-3">
      <h2 className="text-2xl font-black">なぜ、いまやるのか</h2>
      <p className="text-base leading-relaxed">
        新年は、新しい習慣を始める絶好のタイミング。いちばんの目的はポイントではなく、<strong>1か月後に、きのうまでの自分を超えていること</strong>。やった分だけ自分が成長して、ポイントまで貯まる。神のような仕組みを用意した。
      </p>
    </section>

    <section className="space-y-3">
      <h2 className="text-2xl font-black">やることは毎日4つ</h2>
      <div className="grid grid-cols-2 gap-2.5">
        {CHALLENGE_ITEMS.map((i) => (
          <div key={i.key} className="rounded-2xl bg-white border border-slate-300 p-3.5">
            <div className="font-black">{i.icon} {i.label}</div>
            <div className="text-lg font-black text-rose-800">{ITEM_POINTS[i.key]}pt</div>
          </div>
        ))}
      </div>
      <p className="text-sm leading-relaxed text-slate-800">
        アプリの動画を見ながらやればOK。日曜は骨盤ヨガだけでも達成になる。腕立ては「初級」（60pt）や「膝突き」（50pt）でも達成。
      </p>
    </section>

    <section className="space-y-3">
      <h2 className="text-2xl font-black">続けるほど、増える</h2>
      <div className="grid grid-cols-4 gap-2 text-center">
        {CHALLENGE_MILESTONES.map((m) => (
          <div key={m.days} className="rounded-2xl bg-white border border-amber-400 py-3">
            <div className="text-sm font-bold">{m.days}日</div>
            <div className="font-black text-rose-800">+{m.points.toLocaleString()}</div>
          </div>
        ))}
      </div>
      <p className="text-sm leading-relaxed text-slate-800">
        達成日数は合計で数えるので、1日休んでも0には戻らない。休んだ分は翌日に取り返せるし、予定がある日の分は前の日に先にできる。さらに、記録するたびに回る<strong>スロットの当たる確率2倍を1/31まで延長</strong>。60%で2〜10倍になる。
      </p>
    </section>

    <section className="space-y-4">
      <h2 className="text-2xl font-black">1か月でいくら貯まる？</h2>
      <div className="space-y-3">
        {COURSES.map((c) => (
          <div key={c.name} className="rounded-2xl bg-white border border-slate-300 p-4">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="font-black">{c.name}</h3>
              <span className="text-2xl font-black text-rose-800 shrink-0">{pt(c.total)}</span>
            </div>
            <p className="text-sm">{c.how}</p>
            <div className="mt-2 h-2.5 rounded-full bg-slate-200 overflow-hidden" aria-hidden="true">
              <div className="h-full bg-amber-500" style={{ width: `${Math.min(100, (c.total / TARGET_YEN) * 100)}%` }} />
            </div>
            <p className="mt-1.5 text-xs text-slate-700">Pixel 8まで {Math.min(100, Math.floor((c.total / TARGET_YEN) * 100))}%　／　{c.note}</p>
          </div>
        ))}
      </div>
      <details className="rounded-2xl bg-white border border-slate-300 p-4">
        <summary className="font-black cursor-pointer">「全力」{pt(TOTALS.max)}の内訳</summary>
        <div className="mt-2"><Rows rows={[...PLANS.complete, ...PLANS.extra]} /></div>
        <p className="mt-3 text-sm leading-relaxed">
          あと200ptの例：お手伝い1つ（100pt）＋ごはん・読書や漫画の感想・クイズ・大喜利で100pt。これで全6カテゴリもそろう。
        </p>
      </details>
      <p className="text-xs leading-relaxed text-slate-700">
        1/1から31日間、毎日続けて連続記録も1/1から数えた場合の計算。腕立てを初級や膝突きにすると、そのぶん合計は減る。Pixel 8は128GBの中古相場（2026年12月調べ）で、値段は変わることがある。物との交換は1pt＝1円、現金は70%で、どちらも保護者の承認が必要。
      </p>
    </section>

    <section className="space-y-3">
      <h2 className="text-2xl font-black">Pixel 8のレベルは？</h2>
      <p className="text-base leading-relaxed">
        iPhoneでいうと、<strong>だいたい14と15の間</strong>。画面は最大120Hzで、iPhone 14・15（60Hz）よりなめらかに動く。処理の速さはiPhone 15が上。
      </p>
      <div className="rounded-2xl bg-white border border-slate-300 px-4 py-2">
        {PHONES.map((p) => (
          <div key={p.name} className="flex items-baseline justify-between gap-3 py-2 border-b border-slate-200 last:border-b-0">
            <span className="font-black">{p.name}</span>
            <span className="text-right">
              <span className="block font-black text-rose-800">{man(p.yen)}</span>
              <span className="block text-xs text-slate-700">{p.yen <= TOTALS.max ? '「全力」で届く！' : `「全力」でも${man(p.yen - TOTALS.max)}足りない`}</span>
            </span>
          </div>
        ))}
      </div>
      <p className="text-xs leading-relaxed text-slate-700">
        128GBの中古相場（2026年12月調べ）。店や状態で値段は変わる。「14と15の間」は、発売時期と性能から見た目安。
      </p>
    </section>

    <section className="space-y-4">
      <h2 className="text-2xl font-black">1か月後の自分に、<br />会いにいこう。</h2>
      <Cta />
    </section>
  </main>
);
