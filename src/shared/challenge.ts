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
}

export interface ChallengeProgress {
  today: string;
  days: ChallengeDay[];
  completedDays: number;
  awardedDays: number[];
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

export function buildChallengeDays(logs: Array<{ date: string; title: string }>): ChallengeDay[] {
  const days: ChallengeDay[] = [];
  const end = Date.parse(CHALLENGE.end);
  for (let t = Date.parse(CHALLENGE.start); t <= end; t += 86_400_000) {
    const date = new Date(t).toISOString().slice(0, 10);
    const titles = logs.filter((l) => l.date === date).map((l) => l.title);
    const done = CHALLENGE_ITEMS.filter((i) => titles.some((s) => s.includes(i.keyword))).map((i) => i.key as string);
    const restDay = isRestDay(date);
    days.push({ date, restDay, done, complete: restDay ? done.includes('yoga') : done.length === CHALLENGE_ITEMS.length, madeUp: false });
  }
  applyMakeups(days);
  return days;
}
