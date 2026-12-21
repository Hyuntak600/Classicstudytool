-- 0001_init.sql — 계정·세션·동기화 자료 (설계 문서 1.3)
-- 이메일·이름 칸은 어디에도 없다. 공급자 ID 는 0002_auth.sql 의 identities 에 둔다.
-- 시각은 모두 UTC epoch ms.

CREATE TABLE users (
  id            TEXT PRIMARY KEY,            -- 무작위 ID
  created_at    INTEGER NOT NULL,
  trial_ends_at INTEGER,                     -- 첫 계정 생성 + 14일
  rev           INTEGER NOT NULL DEFAULT 0,  -- 이 사용자 자료의 마지막 변경 번호
  mig           TEXT NOT NULL DEFAULT '[]'   -- 서버 사본에 적용된 sjMig_* 표시 (JSON 배열)
);

CREATE TABLE sessions (
  id_hash    TEXT PRIMARY KEY,               -- 쿠키 토큰의 SHA-256 (토큰 자체는 저장하지 않음)
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
) WITHOUT ROWID;
CREATE INDEX sessions_user ON sessions(user_id);

-- localStorage 키(또는 그 안의 한 항목)를 한 행으로. v 는 원래 값 문자열 그대로.
CREATE TABLE user_kv (
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  k          TEXT NOT NULL,
  v          TEXT,                           -- 삭제면 NULL
  rev        INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted    INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, k)
) WITHOUT ROWID;
CREATE INDEX user_kv_rev ON user_kv(user_id, rev);
