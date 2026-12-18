# 히브리어 성경 테아밈(악센트) 층 — 출처와 이용 조건

| 항목 | 내용 |
|---|---|
| 자료 | Open Scriptures Hebrew Bible (OSHB), 저장소 https://github.com/openscriptures/morphhb 의 `wlc/*.xml` 39개 파일 (Gen.xml … Mal.xml) |
| 판본 | Westminster Leningrad Codex 4.20 (파일 안 기록: "Updated to WLC version 4.20", 마지막 개정 기록 2018.12.14 "Release of full morphology") |
| 받은 곳 | https://raw.githubusercontent.com/openscriptures/morphhb/master/wlc/<책>.xml (master 가지) |
| 받은 날 | 2026-12-18 |
| 파일 확인값 | 39개 xml 의 sha256 목록을 다시 sha256 한 값: 받을 때마다 `sha256sum *.xml \| sha256sum` 으로 비교 |
| 본문 라이선스 | WLC 본문은 퍼블릭 도메인 (OSHB LICENSE.md: "This work is based on The Westminster Leningrad Codex, which is in the public domain.") |
| OSHB 라이선스 | CC BY 4.0 (lemma·morphology 와 OSHB 의 작업물). 요구 문구: "Original work of the Open Scriptures Hebrew Bible available at https://github.com/openscriptures/morphhb" |
| 우리가 쓰는 것 | 악센트(U+0591–U+05AF)와 메텍·실룩(U+05BD)이 붙은 **본문 글자만**. `lemma`·`morph`·`id`·`n`(악센트 위계) 속성은 쓰지 않는다 |
| 바꾼 것 | 형태소 구분 `/` 를 지움. 마켑(־)으로 이어진 토큰은 우리 데이터처럼 한 낱말로 이음. 우리 낱말 순서에 맞춰 줄 세움(맞추지 못한 낱말 0.04%는 `_`). OSHB 안내대로 NFC 정규화는 하지 않음 |
| 맞춘 결과 | 262,926 낱말 중 262,818 (99.959%). 못 맞춘 것은 대부분 케티브·케레 차이 — 앱은 그 낱말만 악센트 없이 보인다. 악센트를 새로 만들어 넣지 않는다 |
| 만드는 법 | `node scripts/build_teamim.mjs <wlc 폴더>` → `data/hebrew/<책>/teamim.js` |
| 표기 | 각 `teamim.js` 머리, About 페이지 '원문 출처와 이용 조건' 표(10개 언어) |

앱에서 쓰는 방식: 기본은 숨김. 읽기 막대의 '테아밈'에서 고른다.
- 악센트 모두 보기: OSHB 의 악센트 붙은 형태를 그대로 보인다.
- 큰 끊김과 강세: 아트나흐(U+0591)가 있는 낱말 뒤에 가는 세로줄, 절 끝에 ׃, 강세 음절(자리로만 붙는 악센트를 뺀 첫 악센트가 있는 글자)에 색.
- 끊김 맞히기: 아트나흐가 있는 절에서 처음 누른 낱말을 답으로 받아 맞는 자리를 보인다.
