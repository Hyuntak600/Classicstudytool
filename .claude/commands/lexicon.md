---
description: 이미 완성된 그리스어 코퍼스에서 고품질 표제어 어원·동사 6슬롯·어형 매핑을 무료 추출해 data/lexicons/lexicon-greek.json을 갱신하고 Git Push합니다.
---

1. `node scripts/build_greek_lexicon.mjs`를 실행해 `data/lexicons/lexicon-greek.json`을 무료 리빌드합니다.
2. `node --test scripts/test_master_builder.mjs`로 단위 테스트가 전부 통과하는지 확인합니다.
3. 변경 사항이 있으면 `data/lexicons/lexicon-greek.json`만 스테이징해 커밋·`git push origin main`하고, 증가한 표제어·동사 6슬롯·어형 매핑 수를 보고하세요.
