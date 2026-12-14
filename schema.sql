DROP TABLE IF EXISTS training_menus;
DROP TABLE IF EXISTS point_rules;
DROP TABLE IF EXISTS user_goals;
DROP TABLE IF EXISTS action_logs;
DROP TABLE IF EXISTS wish_items;
DROP TABLE IF EXISTS quiz_questions;
DROP TABLE IF EXISTS users;

-- ポイントルール管理テーブル
CREATE TABLE IF NOT EXISTS point_rules (
  category TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  points INTEGER NOT NULL,
  description TEXT,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- トレーニングメニュー (YouTube動画URL対応)
CREATE TABLE IF NOT EXISTS training_menus (
  id TEXT PRIMARY KEY,
  menu_name TEXT NOT NULL,
  default_points INTEGER DEFAULT 50,
  video_url TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 家事メニュー (家事で稼ぐ対応)
CREATE TABLE IF NOT EXISTS housework_menus (
  id TEXT PRIMARY KEY,
  menu_name TEXT NOT NULL,
  default_points INTEGER DEFAULT 30,
  icon TEXT DEFAULT '🧹',
  description TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- ユーザーテーブル
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  grade_level TEXT NOT NULL,
  avatar TEXT DEFAULT '⚡',
  pin_code TEXT DEFAULT '1234',
  current_points INTEGER DEFAULT 0,
  last_action_date TEXT,
  current_streak_days INTEGER DEFAULT 0,
  last_50pt_date TEXT,
  current_50pt_streak_days INTEGER DEFAULT 0,
  last_100pt_date TEXT,
  current_100pt_streak_days INTEGER DEFAULT 0,
  last_300pt_bonus_date TEXT,
  last_500pt_bonus_date TEXT,
  last_1000pt_bonus_date TEXT,
  last_all_category_date TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 目標＆期間プランニングテーブル
CREATE TABLE IF NOT EXISTS user_goals (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  target_title TEXT NOT NULL,
  target_points INTEGER NOT NULL,
  target_date DATE NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- クイズ問題プール
CREATE TABLE IF NOT EXISTS quiz_questions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  grade_level TEXT NOT NULL,
  category TEXT NOT NULL,
  question_text TEXT NOT NULL,
  options_json TEXT NOT NULL,
  correct_index INTEGER NOT NULL,
  difficulty INTEGER DEFAULT 1,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_quiz_category_grade ON quiz_questions (category, grade_level);

-- 欲しいもの（ウィッシュリスト）
CREATE TABLE IF NOT EXISTS wish_items (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  image_url TEXT,
  product_url TEXT,
  required_points INTEGER NOT NULL,
  item_type TEXT DEFAULT 'goods',
  is_approved BOOLEAN DEFAULT FALSE,
  is_claimed BOOLEAN DEFAULT FALSE,
  -- 実際に引き落としたポイントと承認日時（申請額と異なる場合があるため別に持つ）
  approved_points INTEGER,
  approved_at DATETIME,
  -- 差し戻し時の保護者コメントと日時
  parent_comment TEXT,
  returned_at DATETIME,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- アプリ設定・キャッシュ（保護者PIN、通知メール、クイズ件数の24時間キャッシュ）
-- ※ DROP しない: 保護者PINなど再作成できない設定が入るため
CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT
);

-- 申請＆行動ログ
CREATE TABLE IF NOT EXISTS action_logs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  category TEXT NOT NULL,
  title_or_menu TEXT NOT NULL,
  review_text TEXT,
  earned_points INTEGER NOT NULL,
  -- ガチャ倍率・ボーナスを含まない素点。1日ボリュームボーナスの判定はこちらを使う
  base_points INTEGER,
  status TEXT DEFAULT 'pending',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_action_logs_user_cat_date ON action_logs (user_id, category, created_at);
CREATE INDEX IF NOT EXISTS idx_action_logs_user_date ON action_logs (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_action_logs_created_at ON action_logs (created_at DESC);

-- ポイントルール初期投入 (映画120pt, 読書300pt, 漫画50pt, トレーニング50pt, クイズ1pt, 300pt突破200pt, 600pt突破300pt)
INSERT OR IGNORE INTO point_rules (category, title, points, description) VALUES
('input_book', '読書インプット', 300, '本を1冊読んで感想レビューを提出'),
('input_movie', '映画インプット', 120, '映画やドキュメンタリーを観てレビューを提出'),
('input_drama', 'ドラマインプット', 5, 'ドラマを観て感想メモ・レビューを提出'),
('input_manga', '漫画', 50, '漫画を読んで感想メモを提出'),
('training', 'トレーニング', 50, '筋トレ・HIIT・動画トレーニング成果を報告'),
('study_quiz', '暗記クイズ1問正解', 1, '4択クイズ1問正解につき1ポイント'),
('bonus_300pt',  '🎉 1日300pt突破ボーナス',  200, 'ボーナス・ガチャ倍率を除いた1日の素点が300ptを超えた時の単発ボーナス'),
('bonus_500pt',  '🔥 1日500pt突破ボーナス',  300, 'ボーナス・ガチャ倍率を除いた1日の素点が500ptを超えた時の単発ボーナス'),
('bonus_1000pt', '🤯 1日1000pt突破ボーナス', 500, 'ボーナス・ガチャ倍率を除いた1日の素点が1000ptを超えた時の単発ボーナス'),
('bonus_all_category', '🎯 全カテゴリ制覇ボーナス', 100, '1日でクイズ・大喜利・インプット・運動・家事・食事の6カテゴリすべてを記録した時の単発ボーナス（0で無効化）');

-- 指定のYouTube動画トレーニングメニュー初期登録 (各 50 pt)
INSERT OR IGNORE INTO training_menus (id, menu_name, default_points, video_url) VALUES
('menu_hiit', 'HIIT トレーニング', 50, 'https://youtu.be/VFywKvvNuWE?si=_BKuQ94p88T8i26q'),
('menu_plank', 'プランク トレーニング', 50, 'https://youtu.be/4scc_lxw6L8?si=BtuMJBGMZF9OvqO4'),
('menu_pushup', '腕立て トレーニング', 50, 'https://youtu.be/kUNR0pDlOok?si=RPgNQsqO17vWCBnB');

-- 家事メニュー初期登録
INSERT OR IGNORE INTO housework_menus (id, menu_name, default_points, icon, description) VALUES
('hw_laundry_hang', '洗濯物を干す', 30, '🧺', '洗濯物を干す作業を行う'),
('hw_laundry_fold', '洗濯物を畳む', 30, '👕', '畳んでたたんで収納する'),
('hw_cook_one', 'ご飯を作る（1品）', 30, '🍳', '料理を1品作る'),
('hw_plan_menu', '献立を考える', 20, '💡', '1日または1食の献立を提案する'),
('hw_trash', 'ゴミを捨てる', 10, '🗑️', '家中のゴミを集めて集積所へ出す');

-- クイズ初期プール (英語・社会・理科)
INSERT OR IGNORE INTO quiz_questions (id, grade_level, category, question_text, options_json, correct_index, difficulty) VALUES
(1, 'high_3', 'english', '単語「ubiquitous」の最も適切な意味を選べ。', '["偏執的な", "至る所にある・普遍的な", "過酷な", "一時的な"]', 1, 1),
(2, 'high_3', 'english', '「meticulous」の意味として最もふさわしいものはどれか？', '["細部まで細やかな・几帳面な", "あやふやな", "急進的な", "攻撃的な"]', 0, 1),
(3, 'high_3', 'social_studies', '1689年、イギリスの名誉革命の際に制定された権利の宣言を元にした文書は？', '["マグナ・カルタ", "権利の請願", "権利の章典", "大抗議書"]', 2, 1),
(4, 'junior_1', 'english', '「私は放課後サッカーをします」の正しい英語表現は？', '["I play soccer after school.", "I am play soccer after school.", "I played soccer after school.", "I plays soccer after school."]', 0, 1),
(5, 'junior_1', 'science', '植物が光を受けて二酸化炭素と水から養分と酸素をつくる働きを何というか？', '["呼吸", "蒸散", "光合成", "吸収"]', 2, 1);

-- 外部API用レート制限カウンタ
CREATE TABLE IF NOT EXISTS rate_limit_counters (
  bucket_key TEXT PRIMARY KEY,
  hits INTEGER NOT NULL DEFAULT 0,
  window_start INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_rate_limit_window ON rate_limit_counters (window_start);

-- 大喜利機能（お題・回答/採点・リアクション）
CREATE TABLE IF NOT EXISTS ogiri_prompts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  prompt_text TEXT NOT NULL,
  mode_type TEXT,
  genre TEXT,
  hint_revealed INTEGER NOT NULL DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_ogiri_prompts_user_date ON ogiri_prompts (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS ogiri_answers (
  id TEXT PRIMARY KEY,
  prompt_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  parent_answer_id TEXT,
  answer_text TEXT NOT NULL,
  normalized_answer TEXT NOT NULL,
  score_total INTEGER NOT NULL DEFAULT 0,
  score_breakdown_json TEXT NOT NULL,
  rank TEXT NOT NULL,
  logic_analysis TEXT NOT NULL DEFAULT '',
  logic_types_json TEXT NOT NULL DEFAULT '[]',
  one_line_comment TEXT NOT NULL DEFAULT '',
  feedback_json TEXT NOT NULL DEFAULT '[]',
  brushup_text TEXT NOT NULL DEFAULT '',
  beta_example TEXT NOT NULL DEFAULT '',
  mode_type_matched INTEGER NOT NULL DEFAULT 0,
  assist_flag INTEGER NOT NULL DEFAULT 0,
  points_awarded INTEGER NOT NULL DEFAULT 0,
  point_breakdown_json TEXT NOT NULL DEFAULT '{}',
  is_hall_of_fame INTEGER NOT NULL DEFAULT 0,
  hall_of_fame_at DATETIME,
  scored_model TEXT NOT NULL,
  primary_score INTEGER,
  review_status TEXT NOT NULL DEFAULT 'completed',
  sealed_beta_text TEXT,
  battle_id TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_ogiri_answers_user_date ON ogiri_answers (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ogiri_answers_prompt_user ON ogiri_answers (prompt_id, user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ogiri_answers_hof ON ogiri_answers (is_hall_of_fame, hall_of_fame_at DESC);
CREATE INDEX IF NOT EXISTS idx_ogiri_answers_battle ON ogiri_answers (battle_id, created_at ASC);

CREATE TABLE IF NOT EXISTS ogiri_reactions (
  id TEXT PRIMARY KEY,
  answer_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  reaction_type TEXT NOT NULL DEFAULT 'laugh',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(answer_id, user_id, reaction_type)
);
CREATE INDEX IF NOT EXISTS idx_ogiri_reactions_answer ON ogiri_reactions (answer_id);

-- 大喜利 任意参加型「家族せーの開票バトル」
CREATE TABLE IF NOT EXISTS ogiri_battles (
  id TEXT PRIMARY KEY,
  prompt_id TEXT NOT NULL,
  created_by TEXT NOT NULL,
  mode_type TEXT,
  genre TEXT NOT NULL DEFAULT 'random',
  is_blind INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'open',
  ai_summary TEXT NOT NULL DEFAULT '',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  revealed_at DATETIME
);
CREATE INDEX IF NOT EXISTS idx_ogiri_battles_status_date ON ogiri_battles (status, created_at DESC);

CREATE TABLE IF NOT EXISTS ogiri_battle_participants (
  id TEXT PRIMARY KEY,
  battle_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  joined_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(battle_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_ogiri_battle_participants_battle ON ogiri_battle_participants (battle_id, joined_at ASC);
