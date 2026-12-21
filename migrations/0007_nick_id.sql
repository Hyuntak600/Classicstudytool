-- 0007_nick_id.sql — 닉네임을 겹치지 않는 아이디로(2026-12-22), 개발자 계정
-- nick_key: 겹침 검사용(NFKC·소문자·공백 없앰). 아이디를 정한 계정만 값이 있다(NULL 은 여럿이어도 됨).
--           기존 계정은 모두 NULL → 다음에 내 계정을 열 때 아이디를 한 번 정한다(예전 닉네임은 입력칸에 미리 채움)
-- dev:      개발자 계정(늘 Pro, 결제 없음). 가입 때 아이디 칸에 비밀값 DEV_CODE 를 넣으면 1
ALTER TABLE users ADD COLUMN nick_key TEXT;
ALTER TABLE users ADD COLUMN dev INTEGER NOT NULL DEFAULT 0;
CREATE UNIQUE INDEX users_nick_key ON users(nick_key);
