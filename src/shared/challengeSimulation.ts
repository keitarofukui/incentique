import { CHALLENGE, CHALLENGE_MILESTONES, isRestDay, shiftDate } from './challenge';

/** 冬休みスロット確率2倍の期間（1日の区切りは朝4時） */
export const WINTER_SLOT = { start: '2026-12-09', end: '2027-01-31' } as const;

/** 期間中のスロットの平均倍率（10倍3%・3倍17%・2倍40%・等倍40%） */
const SLOT_AVERAGE = 10 * 0.03 + 3 * 0.17 + 2 * 0.4 + 0.4;

/** 本番の point_rules と同じ値。設定を変えたらここも直す */
const RULES = { all4: 300, yoga: 50, over300: 50, over500: 300, allCategory: 100, god: 100 };
const STREAK_DAYS = [2, 3, 4, 5, 6, 7, 10, 14, 21, 30];

/** 目標の例：Google Pixel 8（128GB）の中古相場。2026年12月調べ */
export const TARGET_YEN = 49_000;

/** Pixel 8 と比べる iPhone（128GB）の、お店の中古相場。2026年12月調べ */
export const IPHONE_YEN = [
  { name: 'iPhone 14', yen: 63_000 },
  { name: 'iPhone 15', yen: 87_000 },
];

const sum = (values: number[]): number => values.reduce((a, b) => a + b, 0);
const dates = Array.from({ length: 31 }, (_, i) => shiftDate(CHALLENGE.start, i));
const milestones = sum(CHALLENGE_MILESTONES.map((m) => m.points));
const godStreak = sum(STREAK_DAYS) * RULES.god;

/** 1/1から31日間続けた場合の合計。スロットの当たりは含めない */
export const PLANS = {
  basic: [
    { label: '毎日の記録（日曜は骨盤ヨガだけ）', points: sum(dates.map((d) => (isRestDay(d) ? RULES.yoga : RULES.all4))) },
    { label: '達成ボーナス（7・14・21・31日）', points: milestones },
  ],
  complete: [
    { label: '毎日4種 300pt × 31日', points: RULES.all4 * 31 },
    { label: '達成ボーナス（7・14・21・31日）', points: milestones },
    { label: '「神」連続ボーナス（2〜30日の節目）', points: godStreak },
    { label: '1日300pt突破 50pt × 31日', points: RULES.over300 * 31 },
  ],
  extra: [
    { label: 'あと200pt × 31日', points: 200 * 31 },
    { label: '1日500pt突破 300pt × 31日', points: RULES.over500 * 31 },
    { label: '全6カテゴリ制覇 100pt × 31日', points: RULES.allCategory * 31 },
  ],
};

export const TOTALS = {
  basic: sum(PLANS.basic.map((r) => r.points)),
  complete: sum(PLANS.complete.map((r) => r.points)),
  max: sum([...PLANS.complete, ...PLANS.extra].map((r) => r.points)),
  /** 毎日4種の記録に、スロットが平均どおり当たった場合 */
  completeWithSlot: sum(PLANS.complete.map((r) => r.points)) + Math.round(RULES.all4 * 31 * (SLOT_AVERAGE - 1)),
};
