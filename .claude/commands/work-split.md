---
description: 안티그래비티 등 다른 에이전트와 같은 저장소를 쓸 때, 작품·권 담당을 진행 파일에 기록하고 origin/main 기준 워크트리를 만든다. 충돌을 막는다.
argument-hint: "<workKey> [book]"
---

# /work-split — 작품·권 담당 분리와 워크트리

인자: `$ARGUMENTS` (예: `herodotus 1`, `odyssey 6`)

## 절차
1. **담당 확인**: 저장소 루트의 `work-claims.txt`를 읽는다. 형식은 `작품 권 | 담당 | 워크트리 | 날짜`.
   - 같은 작품·권에 이미 다른 담당이 있으면 **작업하지 않고** 사용자에게 알린다.
2. **담당 기록**: 한 줄 추가한다. 담당은 `claude` 또는 `antigravity`로 적는다. 날짜는 절대 날짜로 쓴다.
3. **워크트리 생성** (메인 폴더를 건드리지 않는다):
   ```bash
   git fetch origin
   git worktree add -b fill-<workKey>-<book> ../cst-<workKey>-<book> origin/main
   ```
   - 이미 있으면 만들지 않고 경로만 안내한다.
4. **작업 위치 안내**: 이후 `/data-fill`은 워크트리 폴더 안에서 실행한다.
5. **끝나면**: `work-claims.txt`의 해당 줄에 `완료`를 붙이고, 워크트리에서 커밋·푸시한 뒤 필요 없으면 워크트리를 제거한다(사용자 확인 후).

## 규칙
- 메인 폴더(`Classicstudytool`)에서 데이터 파일을 직접 채우지 않는다. 충돌의 주원인이다.
- `reset --hard`, `branch -D` 같은 파괴적 명령은 사용자 확인 없이 실행하지 않는다.
