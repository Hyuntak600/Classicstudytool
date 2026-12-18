# 검색에 쓰는 외부 자료

| 자료 | 어디에 | 출처 | 라이선스 | 받은 날 | 바꾼 것 |
|---|---|---|---|---|---|
| 간체·번체 글자 대응표 | `data/zh-fold.js` (빠른 검색에서 한자 검색 때만 불러옴) | OpenCC — Open Chinese Convert, `data/dictionary/TSCharacters.txt` (https://github.com/BYVoid/OpenCC, master) | Apache License 2.0 — 전문 `licenses/OpenCC-LICENSE.txt` (배포본에도 같이 올림). 저장소에 NOTICE 파일 없음 | 2026-12-18, 원본 sha256 9ff46a7d…1642d | 번체(이체자 포함)마다 간체 첫 번째 값만 남겨 3,221쌍을 한 줄로 이음. `node scripts/build_zh_fold.mjs <폴더>` 로 다시 만든다 |
