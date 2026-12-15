export type OgiriTechniqueId =
  | 'blend'
  | 'shift'
  | 'rhythm'
  | 'reality'
  | 'scene'
  | 'inversion';

export type OgiriGenreId = 'random' | 'school' | 'rugby' | 'daily' | 'fantasy';

export interface OgiriTechniqueDefinition {
  id: OgiriTechniqueId;
  name: string;
  shortName: string;
  description: string;
  examplePrompt: string;
  exampleAnswer: string;
}

/**
 * 大喜利6技法（例文はすべてオリジナル・中高生向け年齢配慮済）
 */
export const OGIRI_TECHNIQUES: readonly OgiriTechniqueDefinition[] = [
  {
    id: 'blend',
    name: '要素の調合・二重掛け',
    shortName: '調合・二重掛け',
    description: 'お題の複数条件を1つのフレーズで同時に満たし、別の文脈と掛け合わせる型。',
    examplePrompt: 'テスト前夜にだけ開く秘密のコンビニ。何が売ってる？',
    exampleAnswer: '「まだ大丈夫」とだけ書いてある無地の参考書（賞味期限：今夜中）',
  },
  {
    id: 'shift',
    name: '視点・時制のズラし',
    shortName: '視点・時制ズラし',
    description: '主語・当事者・時間軸（過去や未来、モノ側の目線）をずらして意外性を生む型。',
    examplePrompt: 'AIがクラスの席替えを担当したら、どうなりそう？',
    exampleAnswer: '窓際だけ陽当たり課金制になり、掃除用具ロッカー横が「隠れ家プラン」になる',
  },
  {
    id: 'rhythm',
    name: '語感・リズム・言い換え',
    shortName: '語感・言い換え',
    description: '音の気持ちよさ、語呂、言い切りや漢字変換などの言葉のキレで笑わせる型。',
    examplePrompt: '「宿題を忘れた」をかっこよく言い換えてください',
    exampleAnswer: '「提出予定ファイルの現地生成に切り替えました」',
  },
  {
    id: 'reality',
    name: 'リアリティ・人間観察',
    shortName: '人間観察',
    description: '大袈裟な空想ではなく「確かにやりそう」な人間の細かな心理や仕草を突く型。',
    examplePrompt: '「この人、今日が初バイトだな」なぜそう思った？',
    exampleAnswer: 'レジ袋を開けられなくて、いったんお客さんと一緒に無言で指をこすった',
  },
  {
    id: 'scene',
    name: '情景喚起・ストーリー圧縮',
    shortName: '情景・物語圧縮',
    description: '短いセリフや決定的な1カットだけで、前後の映像や物語を一瞬で浮かばせる型。',
    examplePrompt: '運動会の前日、てるてる坊主に書かれていた一言とは？',
    exampleAnswer: '「明日の朝、全員の集合写真を撮るまで絶対に溶けるな」',
  },
  {
    id: 'inversion',
    name: '前提の逆転',
    shortName: '前提の逆転',
    description: 'お題の当たり前・常識・優劣や立場をまるごとひっくり返す型。',
    examplePrompt: '絶対に迷子にならないショッピングモール。どんな工夫がある？',
    exampleAnswer: '入り口から一歩入ると出口しかなく、全店舗がその一本道に並んでいる',
  },
] as const;

export const OGIRI_GENRES: readonly { id: OgiriGenreId; label: string; icon: string }[] = [
  { id: 'random', label: 'おまかせ', icon: '🎲' },
  { id: 'school', label: '学校', icon: '🏫' },
  { id: 'rugby', label: 'ラグビー', icon: '🏉' },
  { id: 'daily', label: '日常', icon: '🏠' },
  { id: 'fantasy', label: 'もしも・非日常', icon: '✨' },
] as const;

export interface OgiriScoreBreakdown {
  chakuganten: number; // 着眼点とフリの活用 (0-20)
  hikyori: number;     // 最大飛距離（ズレ） (0-20)
  nattokukan: number;  // 納得感（論理結合） (0-20)
  hikizan: number;     // 引き算と語順（キレ） (0-20)
  tango: number;       // 単語の強度（解像度） (0-20)
}

export interface OgiriFeedbackItem {
  item: string;
  score: number;
  advice: string;
}

export interface OgiriPointBreakdown {
  stagePoints: number;
  rewriteDiffApplied: boolean;
  modeTypeBonus: number;
  first80Bonus: number;
  dailyCapApplied: boolean;
  dailyUnder90UsedBefore: number;
  dailyUnder90Limit: number;
  isDuplicate: boolean;
  isJackpot: boolean;
  totalAwarded: number;
  reason: string;
}

export interface OgiriPromptRecord {
  id: string;
  promptText: string;
  modeType: OgiriTechniqueId | null;
  genre: OgiriGenreId;
  hintRevealed: boolean;
  createdAt: string;
}

export interface OgiriAnswerResult {
  answerId: string;
  promptId: string;
  promptText: string;
  answerText: string;
  scoreTotal: number;
  primaryScore: number | null;
  scoreBreakdown: OgiriScoreBreakdown;
  rank: string;
  oneLineComment: string;
  logicAnalysis: string;
  logicTypes: OgiriTechniqueId[];
  modeTypeMatched: boolean;
  feedback: OgiriFeedbackItem[];
  betaExample: string;
  brushupText: string | null; // 完成文は条件を満たすまでnullで隠す
  assistFlag: boolean;
  pointsAwarded: number;
  pointBreakdown: OgiriPointBreakdown;
  isHallOfFame: boolean;
  scoredModel: string;
  reviewStatus: 'pending_second_review' | 'completed';
  newTotalPoints?: number;
  createdAt?: string;
}

export interface OgiriHallOfFameItem {
  answerId: string;
  promptId: string;
  promptText: string;
  answerText: string;
  userId: string;
  userName: string;
  userAvatar: string;
  scoreTotal: number;
  rank: string;
  logicTypes: OgiriTechniqueId[];
  oneLineComment: string;
  hallOfFameAt: string;
  laughCount: number;
  userReacted: boolean;
}

export interface OgiriHallOfFameStats {
  allTimeHighScore: number;
  pointsToHallOfFame: number;
  userBestScore: number;
  totalEntries: number;
}

export interface OgiriHistoryItem {
  answerId: string;
  promptId: string;
  promptText: string;
  answerText: string;
  scoreTotal: number;
  scoreBreakdown: OgiriScoreBreakdown;
  rank: string;
  oneLineComment: string;
  logicAnalysis: string;
  logicTypes: OgiriTechniqueId[];
  feedback: OgiriFeedbackItem[];
  betaExample: string;
  pointsAwarded: number;
  assistFlag: boolean;
  isHallOfFame: boolean;
  scoredModel: string;
  battleId: string | null;
  createdAt: string;
}

export interface OgiriHistoryStats {
  totalCount: number;
  avgScore: number;
  bestScore: number;
  assistBestScore?: number;
  count80Plus: number;
}
