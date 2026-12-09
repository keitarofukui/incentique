ALTER TABLE users ADD COLUMN comeback_started_date TEXT;
ALTER TABLE users ADD COLUMN comeback_last_date TEXT;
ALTER TABLE users ADD COLUMN comeback_days INTEGER DEFAULT 0;
