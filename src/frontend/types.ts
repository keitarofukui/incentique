export interface TrainingMenu {
  id: string;
  menu_name: string;
  default_points: number;
  video_url?: string;
  created_at?: string;
}

export interface HouseworkMenu {
  id: string;
  menu_name: string;
  default_points: number;
  icon?: string;
  description?: string;
  created_at?: string;
}

export interface PointRule {
  category: string;
  title: string;
  points: number;
  description?: string;
  updated_at?: string;
}

export interface User {
  id: string;
  name: string;
  grade_level: 'high_3' | 'junior_1' | 'other';
  avatar?: string;
  current_points: number;
  last_action_date?: string;
  current_streak_days?: number;
  last_50pt_date?: string;
  current_50pt_streak_days?: number;
  last_100pt_date?: string;
  current_100pt_streak_days?: number;
  // その日にどの1日ボリュームボーナスを付与済みか（論理日 YYYY-MM-DD、朝4時区切り）
  last_300pt_bonus_date?: string | null;
  last_500pt_bonus_date?: string | null;
  last_1000pt_bonus_date?: string | null;
  /** 全カテゴリ制覇ボーナスを付与した論理日 */
  last_all_category_date?: string | null;
  inactivity_penalty_stage?: number;
  last_penalty_date?: string | null;
  penalty_base_date?: string | null;
  comebackEligible?: boolean;
  created_at: string;
}

export interface UserGoal {
  id: string;
  user_id: string;
  target_title: string;
  target_points: number;
  target_date: string; // 'YYYY-MM-DD'
  created_at?: string;
}

export type MockExamType = 'karimen' | 'honmen' | 'school';

export interface QuizQuestion {
  id: number;
  grade_level: string;
  category:
    | 'english'
    | 'social_studies'
    | 'science'
    | 'music'
    | 'art'
    | 'pe'
    | 'tech_home'
    | 'driving_karimen'
    | 'driving_honmen'
    | 'driving_hazard'
    | 'driving_aptitude'
    | string;
  question_text: string;
  options: string[];
  correct_index: number;
  difficulty: number;
  explanation?: string | null;
  image_key?: string | null;
  created_at: string;
}

export interface MockExamQuestion extends QuizQuestion {
  points: number;
}

export interface MockExamAnswer {
  questionId: number;
  selectedIndex: number | null;
}

export interface MockSubmitRequest {
  userId: string;
  examType: MockExamType;
  schoolLabel?: string;
  answers: MockExamAnswer[];
}

export interface MockSubmitResponse {
  success: boolean;
  score: number;
  correctCount: number;
  totalCount: number;
  passed: boolean;
  pointsEarned: number;
  newTotalPoints: number;
  error?: string;
}

export interface MockExamResponse {
  success: boolean;
  examType: MockExamType;
  timeLimitMinutes: number;
  passScore: number;
  totalScore: number;
  questions: MockExamQuestion[];
  error?: string;
}

export interface WishItem {
  id: string;
  user_id: string;
  user_name?: string;
  title: string;
  image_url: string;
  product_url?: string;
  required_points: number;
  item_type?: 'goods' | 'cash';
  is_approved: boolean;
  is_claimed: boolean;
  /** 実際に引き落としたポイント（申請額と異なる場合がある） */
  approved_points?: number | null;
  /** 承認日時（UTC） */
  approved_at?: string | null;
  /** 差し戻し時に保護者が残したコメント */
  parent_comment?: string | null;
  returned_at?: string | null;
  created_at: string;
}

export interface ActionLog {
  id: string;
  user_id: string;
  user_name?: string;
  // 'quiz' is written by POST /api/quizzes/answer, 'bonus' by the streak /
  // volume milestone payouts in updateStreaks; 'study' is legacy data; 'parent_adjustment' is parent manual adjustment
  category: 'quiz' | 'bonus' | 'study' | 'input_book' | 'input_manga' | 'input_movie' | 'input_drama' | 'training' | 'housework' | 'eat_rice' | 'eat_meat' | 'ogiri' | 'parent_adjustment';
  title_or_menu: string;
  review_text?: string;
  earned_points: number;
  /** ガチャ倍率・ボーナスを含まない素点。1日ボリュームボーナスの判定に使う（旧ログは未設定） */
  base_points?: number | null;
  status: 'pending' | 'approved' | 'rejected';
  created_at: string;
}

export interface InsightCategoryItem {
  group: 'quiz' | 'training' | 'housework' | 'input' | 'meal' | 'ogiri' | 'bonus';
  label: string;
  points: number;
  count: number;
}

export interface InsightActivityItem {
  category: string;
  title: string;
  count: number;
  points: number;
}

export interface InsightClaimedWish {
  id: string;
  title: string;
  points: number;
  itemType: string;
  approvedAt: string;
}

export interface InsightPenaltyItem {
  id: string;
  title: string;
  reason: string;
  points: number;
  createdAt: string;
}

export interface UserInsights {
  categoryBreakdown: InsightCategoryItem[];
  topActivities: InsightActivityItem[];
  claimedWishes: InsightClaimedWish[];
  penaltyHistory: InsightPenaltyItem[];
}

export interface ComebackStatus {
  status: 'none' | 'eligible' | 'active' | 'completed';
  currentDays: number;
  doneToday: boolean;
  totalBonusMax: number;
  earnedBonusTotal: number;
  nextMilestoneDay: number | null;
  nextMilestonePoints: number | null;
}

export interface WinterCampaignInfo {
  active: boolean;
  endDate: string;
}

export interface UserSummary {
  /** 所持pt（= users.current_points）。交換承認で減る。既存キー名・意味は変更しない */
  totalPoints: number;
  /**
   * 累計獲得pt。status='approved' の action_logs.earned_points 合計。
   * 交換では減らない（ログ削除時のみ減る）。ガチャ倍率適用後の実付与額とボーナスを含む。
   */
  lifetimeEarnedPoints: number;
  /** 交換に使ったpt = lifetimeEarnedPoints - totalPoints（0 未満は 0 にクランプ） */
  spentPoints: number;
  todayEarnedPoints: number;
  quizTotalCount: number;
  todayCategories: { [key: string]: boolean };
  inactiveDays?: number;
  penaltyWarning?: {
    inactiveDays: number;
    daysUntilPenalty: number;
    penaltyLabel: string;
  } | null;
  insights?: UserInsights;
  winterCampaign?: WinterCampaignInfo;
  comeback?: ComebackStatus;
}

export interface DailyStatItem {
  dateStr: string;
  quiz: number;
  input: number;
  training: number;
  housework?: number;
  meal: number;
  ogiri?: number;
  bonus: number;
  total: number;
}
