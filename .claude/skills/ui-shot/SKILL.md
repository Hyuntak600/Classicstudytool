---
name: ui-shot
description: Unstolen 앱(shell.html)을 헤드리스 Edge로 직접 열어 화면을 찍고 재는 확인 도구. shell.html의 디자인·레이아웃·애니메이션·카메라(스크롤) 이동·휴대폰 화면을 바꾼 뒤, 또는 "화면 확인", "찍어 봐", "스크린샷", "모바일에서 어때", "애니메이션이 안 나와", "튀어", "대비", "누르는 칸" 같은 말이 나오면, 사용자에게 확인을 부탁하기 전에 이 스킬로 먼저 직접 본다. 운영자 PC는 동작 줄이기 환경이라 두 동작 모드를 모두 찍는다.
---

# ui-shot — 화면 찍기·재기

## 왜 필요한가
- 운영자 PC는 Windows "애니메이션 효과"가 꺼져 있어 브라우저가 `prefers-reduced-motion: reduce`를 보고한다. shell.html의 전역 규칙이 이 환경에서 모든 동작을 0.001ms로 줄이므로, 일반 환경에서 멀쩡해도 운영자에게는 "애니메이션 없음 / 튐"으로 보인다. 그래서 **두 모드를 다 찍는다**: 기본(=이 PC, reduce)과 `"motion":"full"`(일반 사용자).
- CSS만 읽고 판단하면 자주 틀린다. 바꾼 뒤에는 찍어서 Read 도구로 PNG를 직접 본다.

## 실행
```bash
node .claude/skills/ui-shot/scripts/shot.mjs <plan.json> <출력폴더>
```
- 출력폴더와 plan 파일은 scratchpad처럼 저장소 밖에 둔다(스크린샷은 커밋하지 않는다).
- Edge 위치가 다르면 `EDGE_PATH`, 포트가 겹치면 `SHOT_PORT`, 다른 페이지(about.html 등)는 `SHOT_URL`.
- 페이지 오류는 `[page error]`로 출력된다. 하나라도 나오면 화면보다 그 원인을 먼저 본다.

## plan.json
배열이고, 항목 하나가 한 장이다.

| 키 | 뜻 |
|---|---|
| name | 파일 이름(name.png) |
| w, h | 뷰포트. 데스크톱 1280×900, 휴대폰 390×844 |
| mobile | true면 휴대폰 흉내 |
| motion | "full"이면 동작 켠 일반 환경. 생략하면 이 PC 설정(reduce) |
| reducedMotion | true면 reduce 강제 |
| full | true = 문서 전체(고정 헤더가 중간에 찍히는 착시가 있음), false = 지금 보이는 화면 그대로 |
| maxH | full일 때 최대 높이(기본 3600) |
| hash | URL 뒤에 붙일 `#…` |
| settle | 로드 후 기다릴 ms(기본 1600) |
| actions | 문자열 = 페이지 안에서 await로 평가하는 JS(값이 있으면 300자까지 출력), 숫자 = 그만큼 ms 대기 |

예시: 그리스어 칸을 열고 1.7초 뒤의 휴대폰 화면.
```json
[{"name":"grc-mobile","w":390,"h":844,"mobile":true,"motion":"full",
  "actions":["document.querySelector('#langGrc > .lang-head').click(),null",1700]}]
```

## 자주 쓰는 측정
- `scripts/measure.js` 내용을 JSON 문자열로 읽어 첫 action에 끼우면(예: `node -e 'process.stdout.write(JSON.stringify(require("fs").readFileSync(f,"utf8")))'`) 다음 함수가 생긴다.
  - `__cr(선택자|요소, '이름')` → 글자 대비(예 `4.6:1`), 글자 크기·굵기, 실제로 잡힌 배경색. 배경이 그라데이션·그림이면 부모 배경을 잡으니 값이 이상하면 화면으로 확인한다. 본문 4.5:1, 큰 글자 3:1 이상.
  - `__tt(선택자, '이름')` → 보이는 요소들의 높이·폭 범위. 휴대폰에서 누르는 칸은 44px 권장, 24px 미만이면 WCAG 2.5.8 위반.
  - `__find('글자')` → 그 글자로 시작하는 허브 안 요소.
- 애니메이션 한순간 멈춰 찍기: `document.getAnimations().forEach(a=>{a.pause();a.currentTime=120})` (120ms 지점).
- 카메라(스크롤) 궤적: 클릭 직후 rAF마다 `scrollY`를 모아 한 프레임 최대 이동량을 본다. 40px을 넘으면 "튄다"고 느낀다.
  ```js
  (async()=>{const ys=[],t0=performance.now();document.querySelector('#langLa > .lang-head').click();while(performance.now()-t0<1300){ys.push(Math.round(scrollY));await new Promise(r=>requestAnimationFrame(r));}let mx=0;for(let i=1;i<ys.length;i++)mx=Math.max(mx,Math.abs(ys[i]-ys[i-1]));return ys[0]+'→'+ys.at(-1)+' 최대 '+mx+'px/프레임'})()
  ```

## 허브 선택자
`#view-hub .bookshelf` 안: 언어 칸 `#langHe #langGrc #langLa …`의 `> .lang-head`, 갈래 `#grcHomer #grcAttic …`의 `> .lang-head`, 책 `.shelf > .shelf-head`(예 `#shelfGenesis`). 열린 상태는 `.open`, 접히는 중은 `.uv-closing`.

## 순서
1. 바꾸기 전 화면을 한 장 찍어 둔다(비교 기준).
2. 바꾼 뒤 최소 두 장: 휴대폰 reduce, 데스크톱 full. 움직임을 바꿨으면 네 조합 모두.
3. Read로 PNG를 보고, 숫자(대비·크기·궤적)로 판단을 받친다.
4. 사용자에게는 무엇을 확인했는지 한두 줄로 알린다.
