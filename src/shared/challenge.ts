/** 1か月チャレンジの定義と達成判定（フロント・バック共通） */
export const CHALLENGE = {
  id: '202701',
  title: '1か月チャレンジ',
  start: '2027-01-01',
  end: '2027-01-31',
} as const;

/** keyword は運動ログのタイトルとの部分一致（「初級腕立て伏せ」等の軽い版も達成に数える） */
export const CHALLENGE_ITEMS = [
  { key: 'yoga', label: '骨盤ヨガ', icon: '🧘', keyword: '骨盤' },
  { key: 'hiit', label: 'HIIT', icon: '🔥', keyword: 'HIIT' },
  { key: 'abs', label: '腹筋', icon: '⚡', keyword: '腹筋' },
  { key: 'pushup', label: '腕立て', icon: '💪', keyword: '腕立て' },
] as const;

/** 達成日数の累計で付与。31日はすべての日の達成が必要 */
export const CHALLENGE_MILESTONES = [
  { days: 7, points: 1000 },
  { days: 14, points: 2000 },
  { days: 21, points: 2000 },
  { days: 31, points: 5000 },
] as const;

export interface ChallengeDay {
  date: string;
  restDay: boolean;
  done: string[];
  complete: boolean;
  /** 日曜の振替で取り返した日 */
  madeUp: boolean;
  /** 翌日中に、足りない種目をやって取り返した日 */
  rescued: boolean;
  /** 前の日までに前借りで済ませた、これから来る日（complete はその日が来てから true） */
  advanced: boolean;
}

/** 今日中なら間に合う、きのうの分。needed=false は達成済みの日曜に休んだ種目（連続記録をつなぐ用） */
export interface ChallengeRescue {
  date: string;
  needed: boolean;
  left: string[];
}

export interface ChallengeProgress {
  today: string;
  days: ChallengeDay[];
  completedDays: number;
  awardedDays: number[];
  rescue: ChallengeRescue | null;
  /** 対象4種の獲得ポイント（スロット倍率込み）と達成ボーナスの合計 */
  earnedPoints: number;
}

interface ItemLog {
  date: string;
  title: string;
}

/** 日曜はオフ（骨盤ヨガのみで達成） */
export const isRestDay = (date: string): boolean => new Date(`${date}T00:00:00Z`).getUTCDay() === 0;

export const shiftDate = (date: string, days: number): string =>
  new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10);

export const inChallenge = (date: string): boolean => date >= CHALLENGE.start && date <= CHALLENGE.end;

/** その日に達成のために必要な種目 */
export const requiredItems = (date: string): string[] =>
  !inChallenge(date) ? [] : isRestDay(date) ? ['yoga'] : CHALLENGE_ITEMS.map((i) => i.key);

export const itemLogs = <T extends ItemLog>(logs: T[], date: string, key: string): T[] => {
  const item = CHALLENGE_ITEMS.find((i) => i.key === key);
  return item ? logs.filter((l) => l.date === date && l.title.includes(item.keyword)) : [];
};

/** date の記録のうち、その日の達成に使わず前の日へ回せる回数 */
const spareCount = (logs: ItemLog[], date: string, key: string): number =>
  itemLogs(logs, date, key).length - (requiredItems(date).includes(key) ? 1 : 0);

/** 前の日に無かった種目について、date の2回目の記録（連続記録では前の日の点として数える）。期間明けの 2/1 は今日の分が無いので1回目から */
export const lentLogs = <T extends ItemLog>(logs: T[], date: string): T[] => {
  const prev = shiftDate(date, -1);
  if (!inChallenge(prev)) return [];
  const own = inChallenge(date) ? 1 : 0;
  return CHALLENGE_ITEMS.filter((i) => itemLogs(logs, prev, i.key).length === 0)
    .flatMap((i) => itemLogs(logs, date, i.key).slice(own, own + 1));
};

/** 12/31 のうち、1/1 の前借りになる記録（種目ごとに1回目だけ） */
export const eveLogs = <T extends ItemLog>(logs: T[]): T[] =>
  requiredItems(CHALLENGE.start).flatMap((key) => itemLogs(logs, shiftDate(CHALLENGE.start, -1), key).slice(0, 1));

/**
 * 日付順に、その日の記録を「その日の分 → きのうの取り返し → 日曜の振替 → 翌日の前借り」の順に割り当てる。
 * 前借りした日は前の日の記録を使うので、その日にやった分はさらに翌日へ回せる。回せるのは種目ごとに1日1回分。
 */
export function buildChallengeDays(logs: ItemLog[], today: string): ChallengeDay[] {
  const days: ChallengeDay[] = [];
  const keys = CHALLENGE_ITEMS.map((i) => i.key as string);
  let advance: string[] = [];
  for (let date = shiftDate(CHALLENGE.start, -1); date <= shiftDate(CHALLENGE.end, 1); date = shiftDate(date, 1)) {
    const required = requiredItems(date);
    const own = keys.filter((key) => itemLogs(logs, date, key).length > 0);
    const spare = new Map(keys.map((key) => [
      key, itemLogs(logs, date, key).length + (advance.includes(key) ? 1 : 0) - (required.includes(key) ? 1 : 0),
    ]));
    const hasSpare = (key: string) => (spare.get(key) ?? 0) > 0;
    const use = (key: string) => spare.set(key, (spare.get(key) ?? 0) - 1);

    const prev = days[days.length - 1];
    if (prev && !prev.complete) {
      const missing = requiredItems(prev.date).filter((key) => !prev.done.includes(key));
      if (missing.every(hasSpare)) {
        missing.forEach(use);
        prev.complete = true;
        prev.rescued = true;
      }
    }

    if (inChallenge(date)) {
      const done = keys.filter((key) => (required.includes(key) ? own.includes(key) || advance.includes(key) : hasSpare(key)));
      const complete = required.every((key) => done.includes(key));
      // 4種すべてやった日曜1回につき、それより前の未達成日を1日だけ達成に変える
      const missed = isRestDay(date) && done.length === keys.length ? days.find((d) => !d.complete) : undefined;
      if (missed) {
        missed.complete = true;
        missed.madeUp = true;
        keys.filter((key) => !required.includes(key)).forEach(use);
      }
      const advanced = complete && !required.every((key) => own.includes(key));
      days.push({ date, restDay: isRestDay(date), done, complete, madeUp: false, rescued: false, advanced });
    }
    advance = requiredItems(shiftDate(date, 1)).filter(hasSpare);
  }
  // 前借りした日は、その日が来てから達成に数える
  return days.map((d) => (d.advanced ? { ...d, complete: d.date <= today, advanced: d.date > today } : d));
}

/** 連続達成日数。今日がまだ途中なら、きのうまでを数える。きのうの分が取り返せる間は、途切れる前の日数を返す */
export function challengeRun({ days, today, rescue }: Pick<ChallengeProgress, 'days' | 'today' | 'rescue'>): number {
  const rescueDate = rescue?.needed && rescue.left.length > 0 ? rescue.date : null;
  const settled = days.filter((d) => (rescueDate ? d.date < rescueDate : d.date < today || (d.date === today && d.complete)));
  return settled.length - 1 - settled.map((d) => d.complete).lastIndexOf(false);
}

export function findRescue(days: ChallengeDay[], logs: ItemLog[], today: string): ChallengeRescue | null {
  const day = days.find((d) => d.date < today && shiftDate(d.date, 1) === today);
  if (!day) return null;
  const needed = !day.complete;
  if (!needed && !day.restDay) return null;
  // 連続記録は前借りの対象外なので、日曜に休んだ種目は実際の記録で見る
  const missing = needed
    ? requiredItems(day.date).filter((key) => !day.done.includes(key))
    : CHALLENGE_ITEMS.map((i) => i.key as string).filter((key) => itemLogs(logs, day.date, key).length === 0);
  const left = missing.filter((key) => spareCount(logs, today, key) <= 0);
  return left.length > 0 ? { date: day.date, needed, left } : null;
}
