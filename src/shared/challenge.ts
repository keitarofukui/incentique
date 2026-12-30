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

/** 日付順の days に対し、4種すべてやった日曜1回につき、それより前の未達成日を1日だけ達成に変える */
function applyMakeups(days: ChallengeDay[]): void {
  for (const sunday of days.filter((d) => d.restDay && d.done.length === CHALLENGE_ITEMS.length)) {
    const missed = days.find((d) => d.date < sunday.date && !d.complete);
    if (missed) {
      missed.complete = true;
      missed.madeUp = true;
    }
  }
}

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

export function buildChallengeDays(logs: ItemLog[]): ChallengeDay[] {
  const days: ChallengeDay[] = [];
  for (let date: string = CHALLENGE.start; date <= CHALLENGE.end; date = shiftDate(date, 1)) {
    const done = CHALLENGE_ITEMS.map((i) => i.key as string).filter((key) => itemLogs(logs, date, key).length > 0);
    const complete = requiredItems(date).every((key) => done.includes(key));
    days.push({ date, restDay: isRestDay(date), done, complete, madeUp: false, rescued: false });
  }
  days.forEach((day, i) => {
    if (day.complete) return;
    const nextDate = shiftDate(day.date, 1);
    const missing = requiredItems(day.date).filter((key) => !day.done.includes(key));
    if (!missing.every((key) => spareCount(logs, nextDate, key) > 0)) return;
    day.complete = true;
    day.rescued = true;
    // 土曜の分に使った日曜の記録は、日曜の振替には数えない
    const next = days[i + 1];
    if (next) next.done = next.done.filter((key) => !missing.includes(key) || itemLogs(logs, nextDate, key).length > 1);
  });
  applyMakeups(days);
  return days;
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
  const left = (needed ? requiredItems(day.date) : CHALLENGE_ITEMS.map((i) => i.key as string))
    .filter((key) => itemLogs(logs, day.date, key).length === 0 && spareCount(logs, today, key) <= 0);
  return left.length > 0 ? { date: day.date, needed, left } : null;
}
