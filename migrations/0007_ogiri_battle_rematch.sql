-- 同じメンバー次戦ルームの同期リンク（複数端末の同時リマッチで別お題になるのを防止）
ALTER TABLE ogiri_battles ADD COLUMN next_battle_id TEXT;
