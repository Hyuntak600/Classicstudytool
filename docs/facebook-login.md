# Facebook 로그인 켜기 (준비 끝, 운영에서는 꺼짐)

> 상태(2026-12-23): 코드와 개인정보 문구는 준비됐다. **기능 플래그 `FACEBOOK_LOGIN_ENABLED` 가 `"true"` 가 아니면 운영에서 꺼져 있다.**
> 켜는 시점은 Meta 비즈니스 인증(ABN)이 끝난 뒤다. 아래 순서대로 한다.

## 1. 지금 코드가 하는 일

- 요청 권한은 `public_profile` 하나. 받는 값은 Facebook 사용자 고유 번호(ID) 하나(`/me?fields=id`). 이메일·이름·사진·친구는 받지 않는다.
- 계정은 그 번호를 `SUBJECT_KEY` 로 HMAC 한 값으로만 식별한다(Google 과 같은 방식). 원래 번호는 저장하지 않는다.
- 플래그가 꺼져 있으면
  - `/api/health` 의 `login` 목록에 `facebook` 이 없어 화면에 단추가 보이지 않는다.
  - `/api/auth/facebook/start`, `/api/auth/facebook/callback` 은 로그인시키지 않는다(`login not configured`, 503).
  - **데이터 삭제 콜백 `/api/auth/facebook/deletion` 은 플래그와 상관없이 동작한다.** Meta 앱 설정이 이 주소를 확인하고, 이미 가입한 사람의 삭제 요청도 받아야 하기 때문이다.
- 개인정보 처리방침(`privacy.html`, 10개 언어)에 Facebook 로그인 문단이 있다.

## 2. 설정 이름 (값은 여기에 적지 않는다)

| 이름 | 어디에 | 비고 |
|---|---|---|
| `FACEBOOK_APP_ID` | `wrangler.jsonc` 의 `vars` | 비밀이 아니다(로그인 주소에 그대로 나온다) |
| `FACEBOOK_APP_SECRET` | Cloudflare **Secrets Store** (`secrets_store_secrets` 바인딩) | 앱 시크릿. 채팅·파일·커밋에 붙이지 않는다 |
| `FACEBOOK_LOGIN_ENABLED` | `wrangler.jsonc` 의 `vars` | `"true"` 일 때만 켜진다. 없거나 다른 값이면 꺼짐 |
| `SUBJECT_KEY` | Secrets Store | 이미 있음. 바꾸면 모든 계정 식별이 바뀌므로 건드리지 않는다 |

## 3. 켜는 순서

1. **Meta 비즈니스 포트폴리오 인증** — Meta Business Suite → 보안 센터 → 비즈니스 인증. 호주 사업자 번호(ABN) 증빙(ABR 등록 기록 또는 사업자 명의 공과금·은행 서류)과 표기가 같은 사업체 이름·주소·전화·웹사이트로 신청한다. 인증 방법은 이메일·전화·도메인 중 Meta 가 고른다.
2. **도메인 인증** — Meta 비즈니스 설정 → 브랜드 안전 → 도메인 → 도메인 추가(`unstolenclassics.com`) → **DNS TXT** 방식. 안내에 나온 `facebook-domain-verification=…` 값을 Cloudflare DNS 에 TXT 레코드(이름 `@`)로 넣고 인증을 누른다. 전파에 몇 분~몇 시간 걸린다.
3. **앱 설정 확인** (개발자 콘솔 → 앱 → 설정)
   - 앱 도메인: `unstolenclassics.com`
   - 개인정보처리방침 URL: `https://unstolenclassics.com/privacy`
   - 이용약관 URL: `https://unstolenclassics.com/terms`
   - 사용자 데이터 삭제: **데이터 삭제 요청 콜백 URL** = `https://unstolenclassics.com/api/auth/facebook/deletion`
   - 유효한 OAuth 리디렉션 URI: `https://unstolenclassics.com/api/auth/facebook/callback`
   - 앱 아이콘 1024×1024, 카테고리(교육)
4. **`public_profile` 고급 액세스** — 앱 검수 → 권한 및 기능 → `public_profile`. 기본 액세스만으로는 앱 역할이 없는 일반 사용자가 로그인할 수 없다. 데이터 사용 점검(Data Use Checkup)의 답은 사실대로: 처리 목적 = 로그인·계정 식별, 보관 = Facebook ID 의 비밀 키 변환값만, 처리자 = Cloudflare, 이용자 삭제 경로 = 삭제 콜백·계정 삭제.
5. **앱 게시(Live)** — 앱 대시보드 상단 스위치를 개발 중 → 라이브로. 앱 역할이 없는 사람도 로그인할 수 있게 되는 단계다. 되돌리려면 같은 스위치를 다시 개발 중으로.
6. **시크릿 확인** — Cloudflare → Secrets Store 에 `FACEBOOK_APP_SECRET` 이 있는지 목록만 본다(값은 보지 않는다). 없으면 운영자가 직접 넣는다.
7. **플래그 켜기** — `wrangler.jsonc` 의 `vars` 에 `"FACEBOOK_LOGIN_ENABLED": "true"` 를 넣고 `main` 에 합친다(배포는 `main` 이 올라가면 자동). 합치기·배포는 운영자 확인 뒤에 한다.
8. **테스트** (아래).

되돌리기: `vars` 에서 `FACEBOOK_LOGIN_ENABLED` 를 지우거나 `"false"` 로 바꿔 다시 배포하면 단추가 사라지고 시작·돌아오기가 막힌다. 이미 가입한 사람의 자료는 그대로다.

## 4. 테스트 방법

- 자동 검사: `npm test` 의 `tests/auth.test.mjs` — 플래그가 꺼졌을 때 health 목록에서 빠지고 start·callback 이 막히는지, 켰을 때 로그인되는지, 삭제 콜백이 플래그와 상관없이 동작하는지.
- 켠 직후 수동 확인(운영자 본인 계정과 **앱 역할이 없는 다른 Facebook 계정** 둘 다):
  1. 시크릿 창에서 `https://unstolenclassics.com/shell` → ⋯ → 내 계정 → "Facebook으로 로그인" 단추가 보인다.
  2. 동의 화면 → Facebook 권한 창에 "공개 프로필" 하나만 나온다(이메일 항목이 없어야 한다).
  3. 돌아온 뒤 닉네임 정하기 → 내 계정이 열린다. D1 의 `users` 에 새 행(식별 값은 해시)이 생기고 이메일·이름 열이 없는지 확인한다(읽기 전용 질의).
  4. 로그아웃 후 같은 Facebook 계정으로 다시 로그인하면 같은 계정으로 들어온다.
  5. Facebook 설정 → 앱 및 웹사이트 → Unstolen 제거 → 삭제 콜백이 오면 계정과 서버 자료가 지워지고, 같은 계정으로 다시 들어오면 새 계정이 된다.
- 플래그를 켜기 전에도 개발 모드에서 **앱 역할(관리자·테스터)이 있는 계정**은 로그인 흐름을 시험할 수 있다. 단, 이 코드는 플래그가 꺼져 있으면 단추 자체를 숨기므로, 그 시험을 하려면 미리보기(preview) 환경의 `vars` 에서만 `FACEBOOK_LOGIN_ENABLED` 를 `"true"` 로 둔다.

## 5. 알려둘 것

- 지금 운영 `main` 에는 `FACEBOOK_APP_ID` 와 `FACEBOOK_APP_SECRET` 이 이미 들어 있어(2026-12-23 운영자 시험 로그인 확인) **이 브랜치를 합치는 순간 플래그가 없어 Facebook 단추가 사라진다.** 그것이 의도(인증 전에는 끔)다. 운영자 본인 시험을 이어가려면 미리보기 환경을 쓴다.
- `pricing.html` 의 로그인 안내 문단이 "Google 또는 Facebook으로 로그인하면…" 이라고 말한다(10개 언어판 포함). 플래그가 꺼진 동안은 사실과 다르다. 켜기 전까지 두려면 이 사실을 알고 두고, 고치려면 한국어 원본을 바꾼 뒤 `node scripts/i18n_harvest_pages.mjs` 로 키를 다시 뽑아 `i18n/pages/<언어>.json` 9개를 채운다(켜는 날 되돌리면 번역이 그대로 쓰인다).
