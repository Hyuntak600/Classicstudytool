---
description: 목표(작품·권 범위)가 끝날 때까지 data-fill 사이클을 반복한다. A$0, 외부 API 호출 없음. 사이클 = 추출 → 작성 → 점검 → 적용 → 중간/권 푸시.
argument-hint: "<workKey> <book> [limit=16] [maxCycles=10]"
---

# /goal — 목표까지 반복하는 data-fill 루프

인자: `$ARGUMENTS` (예: `herodotus 1 16 10`). 작품 키, 권, 한 사이클 행 수, 최대 사이클 수.

## 목표 정의
- 목표: 해당 권의 **미완성 행 0개**. 0이 되면 완료로 보고하고 멈춘다.
- 중단 조건 (하나라도 해당하면 즉시 멈추고 보고):
  1. 미완성 행 0 (권 완료)
  2. `maxCycles` 사이클 소진
  3. 점검 스크립트 실패가 같은 행에서 2회 연속 (원인 보고 후 멈춤)
  4. git 충돌·push 거부 (강제 push, reset --hard, checkout -- 금지. 보고 후 멈춤)
  5. 작업 위치 조건 불충족 (아래 "작업 위치")

## 작업 위치
- 헤로도토스 등 그리스어 작품은 `C:\Users\Windows10\Desktop\cst-herodotus` (브랜치 `herodotus-fill`, origin/main 추적)에서 작업한다.
- 시작 전 `git fetch -q origin && git rebase -q origin/main`. 실패하면 멈춘다.
- `work-claims.txt`에서 해당 권 담당이 다른 사람(안티그래비티 등)이면 중단한다.

## 사이클 (반복)
1. **추출**: `node scripts/direct_fill.mjs --next --work=<workKey> --book=<book> --limit=<limit>`
   - 미완성 행이 0이면 목표 달성 → 5단계로.
2. **작성** (Claude가 직접 씀): 행마다 필수 필드를 모두 쓴다.
   - 고정 기능어 목록 단어: `g, k, s` (s는 `[고정] …` 표기)
   - 그 밖의 단어: `g, p, l, pa, e, k, s, b, et`. 동사류는 `pp` 6슬롯 추가.
   - 렉시콘(`data/lexicons/lexicon-greek.json`의 `byLemma`)에 있는 표제어만 `et:"@"` (동사는 `pp:"@"`).
   - 렉시콘에 없는 표제어는 어원을 직접 쓴다: 200자 이상, 4문장 이상, Beekes·Frisk·Chantraine·LSJ 등 실명 사전 인용, 쪽수·항목번호 금지. 고유명사는 80자 이상.
   - 불확실한 부분은 "확정되지 않았다"고 쓴다. 날조 금지.
   - 임시 파일은 scratchpad에 쓴다.
3. **점검**: `node scripts/fill_precheck.mjs <chunk.json>`
   - 실패하면 출력된 항목(행·단어·고칠 방법)대로 고치고 다시 점검한다. 같은 행에서 2회 실패하면 중단 조건 3.
4. **적용**: `node scripts/direct_fill.mjs --apply=<chunk.json> --work=<workKey> --book=<book>`
   - "저장 0행 | 이미완성 N행"이면 이미 저장된 행이다. 건너뛰고 다음 사이클로 간다.
   - 4~5 사이클마다 로컬 커밋, 그때마다 push한다.
5. **커밋·푸시**:
   - `git add data/<lang>/<work>` → `git commit -m "<작품> <권>: <저장 행수> (A$0)"` + `Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>`
   - `git fetch -q origin && git rebase -q origin/main && git push -q origin HEAD:main`
   - 권이 끝나면 `--push-on-book`을 붙여 적용하는 것과 같은 효과로 push한다.

## 사이클 사이 보고
- 매 사이클 끝에 한 줄: `사이클 N: 저장 X행, 남음 Y행, 푸시 여부`.
- 권이 끝나면 `[권 완료]`와 다음 권 후보를 보고한다. 다음 권은 `work-claims.txt` 담당을 확인한 뒤에만 시작한다.

## 하지 않는 것
- 외부 유료 API 호출, `shell.html` 수정, `sw.js` 삭제.
- 다른 담당자의 권을 건드리기.
- 검증 없이 적용하기.
