-- 0002_auth.sql — 소셜 로그인 공급자 계정 ↔ 사용자 (설계 문서 3.2)
-- 공급자의 고유 ID(Google sub, Facebook 앱 전용 id, Apple sub)만 저장한다. 이메일·이름은 받지도 않는다.
CREATE TABLE identities (
  provider   TEXT NOT NULL,                -- google | facebook | apple
  subject    TEXT NOT NULL,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (provider, subject)
) WITHOUT ROWID;
CREATE INDEX identities_user ON identities(user_id);
