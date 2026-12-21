# 백엔드 (Cloudflare Worker + D1) — feat/backend-payment

설계: Claude Doc "Cloudflare 백엔드·로그인·결제 설계 리뷰". 이 브랜치는 1단계(D1·동기화 API)까지.

## 구조
- `wrangler.jsonc` — Worker 이름 classicstudytool, 정적 파일은 저장소 뿌리(운영과 같게, 내부 파일은 .assetsignore 로 뺌), `/api/*` 만 Worker 로. 빈 칸이라도 `previews` 가 있어야 브랜치 미리보기(`npx wrangler preview`)가 돈다.
- `worker/index.js` — `/api/health`, `/api/me`, `/api/sync`(GET 받기·POST 올리기), `/api/auth/logout`, 시험용 `/api/dev/login`(미리보기·localhost 전용).
- `worker/sync-keys.js` — localStorage·IndexedDB 키 ↔ D1 행. 키 이름과 JSON 필드명은 그대로.
- `migrations/0001_init.sql` — users, sessions, user_kv. 이메일·이름 칸 없음.
- `tests/sync.test.mjs`, `tests/sync-client.test.mjs` — `npm test`. node:sqlite 로 D1 을 흉내 내 API 와 shell.html 동기화 모듈(기기 두 대)을 검사한다.
- shell.html `<script id="sj-sync-js">` — 앱 쪽 동기화. `localStorage.sjSyncOn` 이 1 인 기기만 동작. 키 규칙은 `node scripts/sync_inline.mjs` 로 worker/sync-keys.js 에서 복사.

## 정한 것
- Free 는 서버 저장 없음(로컬만). 올리기는 체험 14일(이후 구독) 동안만, 끝나면 읽기·내려받기만(Archive Freeze).
- 서버가 이미 거친 ref 이동(`sjMig_*`)을 안 거친 기기의 올리기는 409.

## 로컬에서
```
node scripts/build_public.mjs          # public/ 만들기
npx wrangler d1 migrations apply DB --local   # D1 바인딩을 넣은 뒤
npx wrangler dev                        # http://localhost:8787/api/health
```

## 미리보기 D1
미리보기 `unstolen-preview`, 운영 `unstolen-prod` (대시보드 Storage & databases → D1). ID 는 `wrangler.jsonc` 에 있다.
표 만들기는 D1 화면의 Console 에서 한다. Console 은 줄바꿈을 없애므로 `--` 주석을 뺀 SQL 을 붙여 넣는다(2026-12-21 두 DB 모두 0001 적용).
