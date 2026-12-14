/**
 * 大喜利機能の設定値（モデルID・温度・ポイント表・日次上限（89点以下 200pt/日・90点以上は上限外）・ランク）
 * latest系エイリアスは使わず、公式ドキュメント及びAPI実測で確認済みのモデルIDを固定する。
 */
export const OGIRI_MODELS = {
  PROMPT: 'gemini-3.1-flash-lite',
  SCORE_PRIMARY: 'gemini-3.5-flash-lite',
  SCORE_SECOND_REVIEW: 'gemini-3.8-flash',
} as const;

export const OGIRI_INFERENCE_CONFIG = {
  PROMPT_TEMPERATURE: 1.0,
  PRIMARY_SCORE_TEMPERATURE: 0.25,
  // 採点コスト削減のため thinking なし（既定）で運用。必要時のみ 'LOW' | 'MEDIUM' | 'HIGH' を指定
  PRIMARY_THINKING_LEVEL: undefined as 'LOW' | 'MEDIUM' | 'HIGH' | undefined,
  SECOND_REVIEW_TEMPERATURE: 0.2,
  SECOND_REVIEW_THINKING_LEVEL: 'LOW' as const,
  SECOND_REVIEW_THRESHOLD: 80,
} as const;

export const OGIRI_RULES = {
  /** 89点以下の1日あたりポイント上限（90点以上の殿堂級ジャックポットは上限外、0で無制限） */
  DAILY_UNDER_90_CAP: 200,
  MODE_TYPE_BONUS: 5,
  FIRST_80_DAILY_BONUS: 10,
  HALL_OF_FAME_MIN_SCORE: 90,
  MAX_SCORE_PER_ITEM: 20,
} as const;

export const OGIRI_SCORE_ITEM_LABELS = {
  chakuganten: '着眼点とフリの活用',
  hikyori: '最大飛距離（ズレ）',
  nattokukan: '納得感（論理結合）',
  hikizan: '引き算と語順（キレ）',
  tango: '単語の強度（解像度）',
} as const;

/**
 * 総合スコアから基本段階ポイントを返す（分布や期待値で調整しない確定仕様）。
 */
export function getStagePoints(score: number): number {
  if (score >= 95) return 100;
  if (score >= 90) return 50;
  if (score >= 80) return 10;
  if (score >= 70) return 5;
  if (score >= 60) return 3;
  return 1;
}

/**
 * 総合スコアからランク名を返す（59点以下は「伸びしろ」）。
 */
export function getOgiriRank(score: number): string {
  if (score >= 90) return '殿堂級';
  if (score >= 80) return '鮮やか';
  if (score >= 70) return '良回答';
  if (score >= 60) return 'あと一歩';
  return '伸びしろ';
}
