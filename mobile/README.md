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

## 시험판에서 아직 안 되는 것

- 로그인·동기화·구독(앱에서는 숨김), 워크시트 인쇄
- 스토어 등록 전에 정할 것: 앱 ID(`com.unstolenclassics.app`), 데이터 크기(지금 약 600MB, 앱에 전부 담음)
