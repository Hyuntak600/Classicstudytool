-- 0004_terms.sql — 동의한 약관 버전(날짜 문자열, 예: 2026-12-21). 개인정보가 아닌 버전 표시만 둔다.
ALTER TABLE users ADD COLUMN terms_ver TEXT;
