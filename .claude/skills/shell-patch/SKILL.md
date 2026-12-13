---
name: shell-patch
description: 1.2MB 단일 파일 shell.html(Unstolen 앱)을 고칠 때의 작업 순서와 검사. shell.html의 CSS·JS·마크업을 바꾸는 모든 작업(디자인 수정, 기능 추가, 버그 수정, 문구 변경) 전에 읽고, 바꾼 뒤에는 이 스킬의 인라인 스크립트 문법 검사와 ui-shot 화면 확인까지 마친다. localStorage 키나 데이터의 ref를 건드리는 변경이면 특히 꼭 쓴다.
---

# shell-patch — shell.html 고치기

## 원칙 (CLAUDE.md §7을 실제로 해 보며 다듬은 것)
- 통째로 다시 쓰지 않는다. 위치는 Grep로 찾고, Read는 offset/limit로 그 부분만 읽는다(1만 5천 줄이 넘는다).
- Edit의 old_string은 파일 안에서 하나뿐이어야 한다. 애매하면 앞뒤 한 줄을 더 붙인다. `</style>`처럼 흔한 줄은 바로 앞의 고유한 규칙과 함께 잡는다.
- 새 코드는 맨 아래 패치 블록에 모은다.
  - 홈(허브) 디자인: CSS `<style id="sj-patch-unstolen-css">`, JS `sj-patch-unstolen-js`
  - 허브 열고 닫기·접기·카메라 순서: `sj-patch-ux-js` (`place`, `placeSubs`, `fold`, `reserve`)
  - 학습 아웃풋·신뢰도: `sj-patch-css` / `sj-patch-js`, 레이아웃: `sj-layout-js`
  - 원본 함수는 덮어쓰지 말고 감싸는 훅 한 줄로 건다(`renderInfo` → `SJ_decoratePanel` 식).
- 화면 문구는 짧고 담백하게. 안내문을 늘어놓지 않는다.

## 동작 줄이기 함정
- 2200줄 부근 전역 규칙이 reduce 환경에서 `*{animation-duration:.001ms!important; transition-duration:.001ms!important}`로 모든 움직임을 없앤다.
- 운영자 PC가 reduce다. 움직임을 아예 꺼 버리는 reduce 분기를 새로 만들지 말고, 필요한 선택자에 `!important`로 짧은 시간을 되살린다(`sj-patch-unstolen-css` 끝의 `@media (prefers-reduced-motion:reduce)` 묶음이 그 방식).

## 저장 키를 건드릴 때
- 사용자 기록 키는 행의 `ref` 문자열을 그대로 쓴다: `mytrans::<containerId>::<ref>`, `memoc::<containerId>::<ref>::<wIdx>`, 옛 `memo::<ref>::<wIdx>`, 덮어쓰기 `sjov::<memoKey>::<field>`. 단어장 `vocabData`도 `ref`를 담는다. 읽던 자리는 `readState`(`ch[viewId].idx`).
- 그래서 데이터의 `ref`를 고치거나 키 모양을 바꾸면 같은 변경 안에 마이그레이션(옛 키 → 새 키 복사, 백업 가져오기 뒤에도 실행)을 넣는다. 그 전에는 ref를 바꾸지 않는다.
- 비동기 저장은 시작 시점의 작품·권 값을 고정해서 쓴다(`autoRun`의 `RUN` / `moved()` 패턴). 저장 순간에 `S.*`를 다시 읽지 않는다.

## 검사 (바꾼 뒤 매번)
```bash
node .claude/skills/shell-patch/scripts/check-inline.cjs shell.html
```
- 마지막 줄이 `인라인 스크립트 N개, 오류 0`이어야 한다(2026-12 기준 18개). HTML 주석 속 `<script>` 글자는 건너뛰므로 예전의 "동적으로 / 그때그때" 가짜 오류는 나오지 않는다. 오류가 나면 파일 줄 번호가 함께 찍힌다.
- 화면은 ui-shot 스킬로 확인한다: 휴대폰 390×844와 데스크톱 1280×900, reduce와 full, 페이지 오류 0.

## 커밋
- 사용자가 요청할 때만. 기본 브랜치면 먼저 브랜치를 판다. 메시지는 한국어, 끝에 시스템이 알려 주는 Co-Authored-By 줄.
- 스크린샷·임시 스크립트는 커밋하지 않는다(scratchpad에 둔다).
