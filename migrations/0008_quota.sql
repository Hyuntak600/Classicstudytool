-- 0008_quota.sql — 계정별 저장 한도·하루 쓰기 한도 (2026-12-22)
-- kv_rows·kv_bytes: 이 계정의 user_kv 행 수(삭제 표시 포함)와 값 바이트(UTF-8) 합. 올릴 때마다 차이만 더한다
-- kv_checked_at: 한도에 닿아 정확히 다시 센 시각 / wr_day·wr_rows: 오늘(UTC 날짜 번호) 올린 행 수
-- Worker 를 배포하기 전에 먼저 적용한다(새 Worker 가 이 칸을 읽는다). 칸을 더하기만 하므로 옛 Worker 는 그대로 돈다
ALTER TABLE users ADD COLUMN kv_rows INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN kv_bytes INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN kv_checked_at INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN wr_day INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN wr_rows INTEGER NOT NULL DEFAULT 0;
UPDATE users SET
  kv_rows = (SELECT COUNT(*) FROM user_kv WHERE user_kv.user_id = users.id),
  kv_bytes = (SELECT COALESCE(SUM(length(CAST(v AS BLOB))), 0) FROM user_kv WHERE user_kv.user_id = users.id);
