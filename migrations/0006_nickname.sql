-- 0006_nickname.sql — 내 계정 닉네임(사용자가 직접 정함, 20자까지, 비워 두면 NULL). 2026-12-21
ALTER TABLE users ADD COLUMN nickname TEXT;
