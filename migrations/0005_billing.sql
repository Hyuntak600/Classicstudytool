-- 0005_billing.sql — Paddle 구독 상태(계정당 하나). 카드·이메일은 Paddle 에만 있고 여기엔 Paddle 번호와 상태만 둔다.
CREATE TABLE subscriptions (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, paddle_sub_id TEXT NOT NULL UNIQUE, paddle_customer_id TEXT NOT NULL, status TEXT NOT NULL, price_id TEXT, period_end INTEGER, cancel_at INTEGER, event_at INTEGER NOT NULL) WITHOUT ROWID;
