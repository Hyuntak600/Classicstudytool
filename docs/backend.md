# 백엔드 (Cloudflare Worker + D1)

설계: Claude Doc "Cloudflare 백엔드·로그인·결제 설계 리뷰". 1단계(D1·동기화 API)·2단계(로그인)·3단계(Paddle 결제)가 모두 main 에 들어 있다. 아래 "운영 값"이 지금 기준이다.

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
cp .env.example .env                    # SUBJECT_KEY 등 비밀값을 채운다(git 에 안 올라감)
npx wrangler dev                        # http://localhost:8787/api/health
```

## 미리보기 D1
미리보기 `unstolen-preview`, 운영 `unstolen-prod` (대시보드 Storage & databases → D1). ID 는 `wrangler.jsonc` 에 있다.
표 만들기는 D1 화면의 Console 에서 한다. Console 은 줄바꿈을 없애므로 `--` 주석을 뺀 SQL 을 붙여 넣는다(2026-12-21 두 DB 모두 0001 적용).

## 2단계 로그인 (Google · Facebook)
- `worker/auth.js` — 라이브러리 없이 fetch·Web Crypto 로 OAuth. Google 은 scope `openid` 만(PKCE), Facebook 은 `public_profile` 만 요청하고 `/me?fields=id` 로 고유 ID 만 받는다. 이메일·이름은 받지도 저장하지도 않는다.
- `migrations/0002_auth.sql` — identities(provider, subject → user_id). `0003_activity.sql` — users.last_active_at(재방문율, 하루 한 번 갱신).
- 주소: `/api/auth/{google|facebook}/start?return=/경로`, 돌아오는 주소 `/api/auth/{google|facebook}/callback`, 앱으로 돌아갈 때 `?sjLogin=ok|fail`.
- 계정 삭제 `DELETE /api/account`, Facebook 데이터 삭제 요청 `POST /api/auth/facebook/deletion`.
- 설정: vars `GOOGLE_CLIENT_ID`, `FACEBOOK_APP_ID` / 비밀값 `GOOGLE_CLIENT_SECRET`, `FACEBOOK_APP_SECRET`. 넷 다 있어야 그 공급자가 켜진다(`/api/health` 의 login 칸).
- 앱: 콘솔에서 `SJ_sync.login('google')`. 화면 버튼은 다음 단계(10개 언어 문구와 같이).

## 3단계 결제 (Paddle, 2026-12-21)
- 판매자(Merchant of Record)는 Paddle. 출시 상품은 전체 서재 하나(월·연), 통화별 가격은 BUSINESS.md 표 — `node scripts/paddle_setup.mjs`(샌드박스) / `--live`(출시 때)로 만든다.
- 비밀값은 Secrets Store(같은 store): `PADDLE_API_KEY`, `PADDLE_WEBHOOK_SECRET`. 공개 값은 wrangler.jsonc vars: `PADDLE_ENV`, `PADDLE_CLIENT_TOKEN`, `PADDLE_PRICE_MONTH`, `PADDLE_PRICE_YEAR`.
- Secrets Store 에 없는 이름을 묶으면 배포가 code 10182 로 실패한다 — 비밀값을 먼저 만들고 바인딩을 넣는다.
- 웹훅 `/api/paddle/webhook` 은 Paddle-Signature 를 확인(5초)하고 subscription.* 만 기록. 구독 중인 계정은 해지 전 삭제 불가(409).

동기화가 언제 돌고 오프라인에서 어떻게 하는지, 닉네임(아이디)·개발자 계정 규칙은 docs/sync-rules.md 를 본다.

## 운영 값 (2026-12-22)
- 로그인 유지: 세션·쿠키 90일, 쓰는 동안 남은 기간이 절반 아래면 DB 만료일과 쿠키를 같이 늘린다.
- 요청 한도(`wrangler.jsonc` ratelimits, 운영·미리보기 같음): IP 당 10초 300회, 로그인 분당 60회, 계정당 10초 30회. 바꾼 값은 Worker 를 다시 배포해야 반영된다.
- 서버 저장 한도: 계정당 30만 행·50MB, 하루 올리기 6,000행(넘으면 429/413, 앱은 멈추지 않고 "내일 이어서 올라가요"). 마이그레이션 0008 은 Worker 보다 먼저 적용한다.
- 결제 표식: custom_data 의 계정 번호는 서버가 /api/me 로 준 서명(payTag)이 맞을 때만 믿는다(남의 계정에 구독 붙이기 막음).
- 개발자 계정은 구독 칸·구독 관리가 보이지 않는다. 비밀값은 어떤 문서·파일에도 적지 않는다.

## 운영자 전용 사용자 목록 /admin (2026-12-28)
- `worker/admin.js`. 계정 하나를 한 줄로: 가입 순 번호(표시용, 저장 안 함)·가입일·마지막 접속·요금·로그인 방식·단어/메모/번역/북마크 개수·DB ID 앞 8자.
- 개발자 계정(dev=1)만 연다. `ADMIN_USER_ID`(vars 또는 비밀값)를 두면 그 계정만. 로그인 안 함 401, 다른 계정 404. 읽기만.
- 학습 자료 내용·닉네임·로그인 식별값·결제 번호는 읽어 오지 않는다. DB 마이그레이션 없음.

## 백업과 복구 (운영자 결정 2026-12-23)

- **이중으로 둔다.** ① D1 의 시점 복구(Time Travel, 기간은 요금제마다 다르니 Cloudflare 문서로 확인) ② 운영자가 주 1회 `node scripts/backup_d1.mjs` 로 내려받는 SQL 파일(저장소 밖 `~/unstolen-backups/`, 최근 8개만 보관).
- 백업 파일에는 계정 자료가 들어 있다. 저장소(git)에 넣지 않고, 클라우드 동기화 폴더에도 두지 않는다. 스크립트는 저장소 안 경로를 거부한다.
- 스크립트는 파일이 2KB 미만이면 백업으로 치지 않고 지운다. 내용은 화면에 찍지 않는다.
- **되돌릴 때**: 새 D1 데이터베이스를 만들어 `wrangler d1 execute <새 DB> --remote --file=<백업.sql>` 로 먼저 시험하고, 확인한 뒤 운영 연결(`wrangler.jsonc` 의 database_id)을 바꾼다. 운영 DB 에 바로 덮어쓰지 않는다.
- 개인정보 처리방침의 "삭제 후 백업에서는 최대 8주 안에 사라진다"는 보관 개수 8개(주 1회)와 맞춘 문장이다. 보관 개수나 주기를 바꾸면 `privacy.html` 도 같이 고친다.
