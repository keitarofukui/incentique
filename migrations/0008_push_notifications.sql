-- Web Push 通知購読管理・送信履歴テーブル
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  include_family_alerts INTEGER NOT NULL DEFAULT 0,
  user_agent TEXT NOT NULL DEFAULT '',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user ON push_subscriptions (user_id);
CREATE INDEX IF NOT EXISTS idx_push_subscriptions_family ON push_subscriptions (include_family_alerts);

CREATE TABLE IF NOT EXISTS push_notification_logs (
  id TEXT PRIMARY KEY,
  subscription_id TEXT NOT NULL,
  target_user_id TEXT NOT NULL,
  logical_date TEXT NOT NULL,
  alert_type TEXT NOT NULL,
  sent_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(subscription_id, target_user_id, logical_date, alert_type)
);
CREATE INDEX IF NOT EXISTS idx_push_logs_date ON push_notification_logs (logical_date);
