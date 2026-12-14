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
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_ogiri_answers_user_date ON ogiri_answers (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ogiri_answers_prompt_user ON ogiri_answers (prompt_id, user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ogiri_answers_hof ON ogiri_answers (is_hall_of_fame, hall_of_fame_at DESC);

CREATE TABLE IF NOT EXISTS ogiri_reactions (
  id TEXT PRIMARY KEY,
  answer_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  reaction_type TEXT NOT NULL DEFAULT 'laugh',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(answer_id, user_id, reaction_type)
);
CREATE INDEX IF NOT EXISTS idx_ogiri_reactions_answer ON ogiri_reactions (answer_id);
