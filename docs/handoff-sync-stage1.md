# 동기화 비용 줄이기 1단계 — 넘겨받기 메모 (2026-12-22)

브랜치: `sync-stage1` (origin/main 1654eea8 에서 시작). **코드는 아직 바꾸지 않았다** — 설계만 정해 두었다.
운영(main) 배포는 운영자 확인 뒤에만. force push 하지 않는다. DB 마이그레이션 없음(1단계는 저장 형식 그대로).

## 이미 끝난 것 (main 에 있음)
- PR 534: 첫 동기화 4.5초 뒤 + `requestIdleCallback`, 수정본·점수 전체 해시(`sjSyncWhole`)로 그대로면 건너뜀, 받기에서 키마다 한 번만 나누기(`rowsOf` 캐시). 시험 `tests/sync-client.test.mjs` 마지막 시험.
- PR 535: 계획 문서 — `BUSINESS.md` 4.4 끝 표, `docs/sync-rules.md` 6장(1~4단계 규칙).

## 1단계에서 할 일 (docs/sync-rules.md 6장 1단계)
코드 위치: `shell.html` 의 `<script id="sj-sync-js">` (schedule·mark·pull·push·sync·자동 동기화 타이머 부분, `function schedule()` 근처), 서버 `worker/index.js` 의 `push()`·`growth()`.

### 1) 자료 등급 (클라이언트만)
- 느린 키(LAZY): `vocabScore`(SCORE_KEY)·`vocabSrs`·`vocabMemorized`·`vocabLog`·`vocabQuizSessions`·`readPos` → 첫 변경에서 180초 뒤 한 번(타이머를 다시 미루지 않음).
- 나머지(메모·번역·`vocabData`·`bookmarks`·수정본 userLines)는 지금처럼 8초 / 최대 60초.
- `mark(key)` 에서 키 앞부분(SEP 앞)으로 등급을 골라 `schedule('fast'|'lazy')`. 동기화가 돌면 등급과 상관없이 dirty 전부 올린다(빠른 쪽 시각에 같이 감).
- 15초 setInterval: `ulVer` 바뀜 → fast, `scVer` 바뀜 → lazy.
- 떠날 때(`visibilitychange` hidden)는 지금처럼 남은 것 모두 올림.

### 2) 받기 간격 (클라이언트만)
- 지금 `PULL_EVERY = 300000`(5분). 단계 [5, 10, 30]분. sync 결과 `r.got > 0` 이면 0단계로, 0 이면 한 단계 올림. 화면으로 돌아오면(visible) 0단계로.

### 3) 올리기와 받기를 요청 하나로 (서버 + 클라이언트)
**주의: 그냥 먼저 올리면 겹칠 때 규칙(resolveRow)이 깨진다** — 다른 기기가 고친 행을 이 기기 값으로 덮어써 버린다. 그래서 낙관적 동시성으로 한다:
- 클라이언트: `POST /api/sync` 에 `since`(=state().cursor) 를 같이 보낸다. cursor 가 0 이거나(처음·markAll·sjScoreResync) 올릴 행이 없으면 지금처럼 `pull()` 먼저.
- 서버 `push()`: `since` 가 숫자면, `growth()` 의 SELECT 에 `rev` 를 같이 읽어 **`rev > since` 인 키는 쓰지 않고 `held` 로 돌려준다**(그 사이 다른 기기가 고친 행). 저장·하루 한도 계산은 held 를 뺀 목록으로. batch 뒤 `rev > since AND rev <> 새 rev` 행을 pull 과 같은 모양(`items`·`next`·`more`, PULL_LIMIT·마지막 rev 묶음 자르기 규칙 그대로)으로 응답에 싣는다. `since` 없으면 지금과 똑같이(옛 앱 호환).
- 클라이언트 응답 처리: 보낸 행 중 held 가 아닌 것만 shadow 갱신. `items` 는 `pull()` 의 행 처리(겹침 → resolveRow, keepOther, mergedBack)를 함수로 빼서 같이 쓴다. held 가 있던 키는 dirty 를 지우지 말고, 다 받은 뒤(more 면 pull 이어서) 한 번 더 올린다(한 sync 에 최대 2번). cursor 는 `more ? next : rev`.
- 여러 묶음(200행씩)으로 올릴 때는 묶음마다 since 를 방금 받은 cursor 로.

### 4) 시험 (tests/sync-client.test.mjs, tests/sync.test.mjs)
- 서버: since 와 함께 올리면 다른 기기가 고친 키는 held 로 돌아오고 쓰이지 않음 / 응답 items 에 다른 기기 변경이 오고 내 rev 는 빠짐 / since 없으면 예전 응답 그대로.
- 클라이언트: 두 기기가 같은 메모를 고쳤을 때 합친 요청으로도 나중 쪽·덮인 쪽 남기기가 지금과 같음 / 외움(vocabMemorized) 합치기 유지 / 느린 키만 바뀌면 8초에 안 올라가고 180초(시험에선 setTimeout 단축)에 올라감 / 빈 받기 연속이면 간격 늘고 받은 게 있으면 되돌아감.

## 돌릴 것 (모두 통과해야 함)
```
node scripts/sync_inline.mjs
node scripts/srs_inline.mjs
node .claude/skills/shell-patch/scripts/check-inline.cjs shell.html
npm test
SITE_URL=https://unstolenclassics.com node scripts/build_public.mjs   # 빌드 경고("번역 없는 문구"·"한국어가 섞인") 0
```
새 화면 문구가 생기면 10개 언어 사전에 넣고 `node scripts/i18n_build.mjs`.

## 끝나면
1. `sync-stage1` push → Cloudflare 미리보기 `https://sync-stage1-classicstudytool.hyuntaks.workers.dev/shell.html` 빌드 성공 확인(커밋의 "Workers Builds" 체크).
2. 운영자에게 미리보기 보여 주고 확인받은 뒤 main 에 PR·merge(서버와 앱이 한 배포로 같이 나감).
3. `docs/sync-rules.md` 2장 표(간격)와 6장 1단계를 "만듦"으로 고친다.

## 그다음 (6장)
- 2단계: 메모를 권 단위 한 행으로 묶기(메모마다 t 로 합침, sjMig_ 표식으로 옮기기), 개발자 계정 전용 `GET /api/admin/stats`.
- 3단계: Cron 으로 하루 쓰기 60% 넘으면 `defer` 신호, 90일 지난 삭제 표시 정리 + 오래된 since 는 `reset`, 큰 값 gzip.
- 4단계: DB 나누기(약 2만 명 전).
