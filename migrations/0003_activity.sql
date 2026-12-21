-- 0003_activity.sql — 재방문율: 로그인한 계정의 마지막 활동 일시 (설계 문서 5장, 2026-12-21 운영자 확정)
-- 하루 한 번만 갱신한다(UTC 날짜 기준). 비로그인·Free 기기는 서버를 쓰지 않으므로 여기에 없다.
ALTER TABLE users ADD COLUMN last_active_at INTEGER;
