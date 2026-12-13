---
description: 배포 전 미입력 항목(sitemap·robots, CFG 값, 연락처 이메일, 출처 확인 칸)을 읽기 전용으로 점검해 목록으로 보여준다.
---

# /pre-deploy — 배포 전 점검

1. `node scripts/pre_deploy_check.mjs` 실행 (읽기 전용, 파일을 고치지 않는다).
2. 결과의 "미완료" 목록을 그대로 보여준다. 값을 임의로 채우지 않는다.
3. 운영자가 직접 해야 하는 항목은 따로 표시한다.
   - Ko-fi 주소, Amazon Associates 태그: 운영자 계정에서 확인 후 `shell.html`의 `CFG`에 입력.
   - 연락처 이메일: `contact.html`의 `YOUR_EMAIL@example.com` (3곳 + 6곳).
   - 출처·판본: `about.html`의 `todo` 칸 (원문 판본을 확인해야 함). 추측으로 채우지 않는다.
4. `sitemap.xml`, `robots.txt`가 없으면 "정적 URL 생성이 선행 과제"라고 함께 알린다(CLAUDE.md 1단계 참고).
5. 모든 항목이 통과하면 "배포 점검 통과"라고만 보고한다.
