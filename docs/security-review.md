# 보안 검토

검토 기준: 초기 정적 검토는 `8ed4206`, XSS 수정 브랜치 기준은 `3282cb5`다. 수정은 main 에 반영됐다(PR #54 단어 패널, PR #60 단어장·플래시카드·시험 화면과 보안 헤더). 코파일럿 브랜치의 전면 이스케이프 대신, 데이터가 쓰는 `<sup>` 등 서식 태그는 남기고 나머지 `<`만 글자로 바꾸는 `SJ_safeRich`/`SJ_safeWord`를 썼다. Git 이력에서 알려진 API 키·토큰·개인키 형식을 검색했으며, 문자열 패턴 검색은 난독화되었거나 미지의 형식인 비밀 값까지 없다고 보장하지 않는다.

## 위험도 순 발견 사항

| 위험도 | 상태 | 위치 | 문제 | 영향 | 조치 |
|---|---|---|---|---|---|
| 중간 | 수정됨 | `shell.html:12457-12486` 입력·저장; `shell.html:6258-6334` 패널 렌더링 | 검토 당시 JSON 가져오기로 저장된 단어 필드가 `innerHTML`에 직접 연결됐다. | 수정 전에는 공격자가 만든 JSON을 가져와 해당 단어 패널을 열 때 저장형 XSS가 발생할 수 있었다. | `renderInfo` 첫 줄 `SJ_safeWord`로 단어 필드 정제(허용: sup·sub·i·b·em·strong·br). 단어장 목록·범위 선택·플래시카드·시험 답에도 `SJ_safeRich` 적용. |
| 낮음 | 일부 조치 | `.github/workflows/pages.yml:5-40` 배포 설정 | 저장소에서 CSP 또는 보안 응답 헤더 설정을 찾지 못했다. | 별도 결함의 영향을 줄 추가 방어 계층이 확인되지 않았다. 실제 GitHub Pages 응답 헤더는 검증하지 않았다. | 배포 때 `_headers`로 nosniff·Referrer-Policy·X-Frame-Options·Permissions-Policy 와 CSP 를 보낸다(2026-12-22). CSP 는 `scripts/csp.mjs` 한 곳에서 정하고, 인라인 스크립트가 66개라 `'unsafe-inline'` 은 남기되 나가는 길(connect-src·form-action·img-src·frame-src)과 스크립트 출처를 이 앱이 쓰는 곳(자기 자신·Gemini·GitHub API·Paddle)으로 좁혔다. 로컬에서 위반 0건, 외부 스크립트·fetch 차단 확인. `tests/csp.test.mjs` 가 앱의 외부 주소와 어긋나면 실패한다. |

## 요청 항목 확인

- **커밋 기록의 비밀 값:** 알려진 비밀 키·토큰·개인키 패턴 검색에서 일치 항목이 발견되지 않았다. 실제 비밀 값은 이 문서에 기록하지 않았다. 패턴 검색이 모든 형식을 포괄하지는 않는다.
- **서버·배포:** 저장소에는 애플리케이션 서버 코드가 없고 GitHub Pages Actions로 정적 배포한다. 배포 때 `_headers` 로 CSP 등 보안 응답 헤더를 보낸다(`scripts/build_public.mjs`, `scripts/csp.mjs`). 실제 운영 응답 헤더는 아직 확인하지 않았다.
- **외부 스크립트:** `shell.html`은 외부 JavaScript 파일을 불러오지 않는다. 다만 추적 중인 `graphify-out/graph.html:6`은 unpkg의 버전 고정 `vis-network` 스크립트를 SRI와 함께 불러온다. 이 파일은 공개 빌드 목록에 포함되지 않아 앱 배포물에는 들어가지 않는다.

## Worker·결제 (2026-12-22 추가)

위 표는 정적 앱 시기의 검토다. 지금은 `worker/` 에 로그인·동기화·결제 서버가 있다.

- **결제 표식:** Paddle custom_data 의 user_id 는 브라우저가 정하는 값이라, 서버가 그 계정에만 준 서명(payTag)이 맞을 때만 믿는다. 틀린 표식·남의 표식은 무시하고 피해자 구독 기록은 그대로다(tests/billing.test.mjs).
- **세션:** HttpOnly·Secure·SameSite=Lax 쿠키, 90일, 토큰은 해시만 DB 에 둔다.
- **한도:** IP·로그인·계정별 요청 한도, 계정당 저장 행·바이트·하루 올리기 한도. 질의는 모두 바인딩(`?`)을 쓴다.
- **비밀값:** DEV_CODE·SUBJECT_KEY·Paddle 키는 Secrets Store 에만 두고 저장소·문서에 적지 않는다.
- 의존성 자동 점검: `.github/dependabot.yml` 로 GitHub Actions 버전을 주 1회 본다(npm 패키지는 없음).
- 아직 하지 않은 것: 배포 뒤 실제 운영 응답 헤더 확인(`curl -I`), 운영 결제 창을 열어 CSP 위반이 없는지 확인(Paddle 허용 목록은 공식 문서가 없어 `*.paddle.com` 로 넉넉히 열었다), `script-src` 에서 `'unsafe-inline'` 걷어내기(인라인 핸들러 52개·스크립트 66개를 파일·해시로 옮겨야 함).

## 확인 범위와 한계

XSS는 JSON 가져오기에서 저장된 문자열이 단어 정보 패널의 HTML sink에 도달하는 경로에 대한 정적 분석 결과다. 임의의 입력 파일을 실행하는 동적 검증은 하지 않았다. 비밀 값 검색은 이력의 알려진 문자열 패턴 검사이며, 미지의 형식이나 인코딩·난독화된 값까지 없다는 보증은 아니다. 외부 서버의 실제 헤더 설정도 검증하지 않았다.
