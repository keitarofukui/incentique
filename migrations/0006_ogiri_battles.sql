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

ALTER TABLE ogiri_answers ADD COLUMN battle_id TEXT;
CREATE INDEX IF NOT EXISTS idx_ogiri_answers_battle ON ogiri_answers (battle_id, created_at ASC);
