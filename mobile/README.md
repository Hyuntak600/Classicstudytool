# Unstolen 휴대폰 앱 (시험판)

웹 코드는 하나(저장소 뿌리)이고, 여기서는 그것을 Capacitor 9 로 감싸기만 한다.

- `build.mjs` — 웹사이트 빌드를 돌려 `www/` 를 만들고 `src/` 를 앱용 `shell.html` 에만 넣는다
- `src/` — 휴대폰 화면 조정(아래 탭 막대), 안드로이드 뒤로 단추, 상태 막대 색, 내보내기 공유 창
- `android/`, `ios/` — 네이티브 프로젝트
- `preview.html` — 브랜치 미리보기에서 앱 화면 보기

## 안드로이드

GitHub 의 Actions → "휴대폰 앱 시험판" 실행에서 `unstolen-android-test` 를 받아 압축을 풀고 `app-debug.apk` 를 휴대폰에 설치한다(출처를 알 수 없는 앱 허용 필요).

## 아이폰 (Mac + Xcode 27 필요, Node 24)

    cd mobile && npm ci && npm run ios

Xcode 에서 Signing 의 Team 을 본인 Apple ID 로 고르고 연결한 아이폰에서 실행한다. 무료 Apple ID 는 7일 뒤 다시 설치해야 한다.

## 로그인 (안드로이드)

기기 브라우저에서 Google 로그인한 뒤 앱 주소(`com.unstolenclassics.app://login`)로 돌아온다(앱 안 웹 화면은 Google 이 막음). 서버는 `worker/` 의 `/api/app/token` 과 앱 출처용 CORS·Bearer. 앱에서는 팔지 않는다(구독 단추 없음, 웹 구독자는 Pro 동기화를 쓴다).

- 기본 서버는 브랜치 미리보기(시험 DB). 실제 계정으로 쓰려면 서버 변경을 운영에 올리고 `APP_SERVER=https://unstolenclassics.com node build.mjs` 로 만든다(workflow 의 `APP_SERVER`)
- 미리보기에서 Google 로그인을 쓰려면 Google 콘솔의 승인된 리디렉션 URI 에 `<미리보기 주소>/api/auth/google/callback` 이 있어야 한다. 없으면 앱의 "시험 계정으로 로그인"(미리보기 전용)

## 시험판에서 아직 안 되는 것

- 구독 결제, 아이폰 로그인(애플 로그인이 함께 필요해 숨김), 워크시트 인쇄
- 스토어 등록 전에 정할 것: 앱 ID(`com.unstolenclassics.app`), 데이터 크기(지금 약 600MB, 앱에 전부 담음)

## 스토어에 내기 전에 남은 일

- 로그인 돌아오는 길을 커스텀 주소(`com.unstolenclassics.app://`)에서 확인된 HTTPS App Links 로 바꾼다(다른 앱이 같은 주소를 가로챌 수 있다).
- 구독 중인 계정은 앱에서 계정 삭제가 409 로 막히는데 '구독 관리'는 앱에서 숨겨져 있다. 앱용 안내가 필요하다.
- 로그인 토큰이 기기 백업에 들어갈 수 있다(`allowBackup`). 보관 방식이나 백업 규칙을 정한다.
- 앱에 안 맞는 웹 문구: "이 브라우저에만 저장", "14일 … Pro", "구독하면 다시 올릴 수 있어요".
- 출시 빌드는 `APP_SERVER` 를 꼭 정한다(기본값은 미리보기 서버라 시험 계정 단추가 나온다).
