# 단어장 암기 점수 (srs-scoring 브랜치, 2026-12-21)

단어마다 점수 하나(0~100)를 두고, 시간이 지나면 망각 곡선처럼 떨어지게 했다. 연습·시험 결과로 점수와 "기억 안정도"가 바뀐다. 화면(CSS·카드·목록 디자인)은 건드리지 않았고 로직과 데이터만 바꿨다.

## 1. 원래 있던 자료 (바꾸기 전 정리)

| 무엇 | 저장 위치 | 모양 | 동기화 |
|---|---|---|---|
| 별표(단어장) | localStorage `vocabData` | `{작품:{권:[{ref,wIdx,g,lemma,pos,gloss_kr,parse,principalParts,…,savedAt}]}}` | O (`BOOK_ARRAY_KEYS`, 권 하나가 한 행) |
| "외움" 표시 | localStorage `vocabMemorized` | `{작품:{권:{"ref::wIdx":{g2k,k2g}}}}` (예전 값 `true` 도 있음) | O (`BOOK_MAP_KEYS`, 단어 하나가 한 행) |
| 복습 칸(예전 SRS) | localStorage `vocabSrs` | `{작품:{권:{"ref::wIdx":{g2k:{b,m,due,t,ef,iv,n,q},k2g:…}}}}` — b 칸 0~5, m 틀린 수, n 연속 정답 | O (`BOOK_MAP_KEYS`) |
| 시험 기록 | localStorage `vocabQuizSessions` | `{작품:{권:[{results:[{ref,wIdx,direction,correct,score,…}]}]}}` | O (`BOOK_ARRAY_KEYS`) |
| 공부한 날 | localStorage `vocabLog` | `{날짜:[푼 수, 맞힌 수]}` | O (`FLAT_MAP_KEYS`) |
| "오늘 복습" | 저장 안 함 | `vocabOverview()` 가 `vocabSrs` 의 due + 새 단어 10개로 계산 | — |
| "자주 틀린 단어(Often missed)" | 저장 안 함 | `vocabSrs` 의 m + 시험 기록의 틀린 수(`getVocabWrongCounts`) | — |

동기화(`sj-sync-js`)는 로그인(Pro·체험)했을 때만 돈다. localStorage 키를 행으로 나눠 D1 `user_kv(user_id,k,v,rev,updated_at,deleted)` 에 행마다 "나중에 쓴 쪽이 이김"으로 올린다. 수정 행(`userLines`)만 IndexedDB `classicsUserData/kv` 에 있고, 메모리의 글(`__ulStr`)과 판 번호(`__ulVer`)로 바뀐 것을 알아낸다.

## 2. 새 점수 모델

파일: `srs/config.js`(설정값 전부), `srs/model.js`(계산만, 화면·저장소 없음). shell.html 에는 `node scripts/srs_inline.mjs` 가 두 파일을 `<script id="sj-srs-js">` 안 `SRS-MODEL-START/END` 사이에 그대로 복사한다. **설정을 바꾸면 이 명령을 돌리고 `npm test`** (두 사본이 다르면 시험이 실패한다).

단어 하나의 상태: `p` 최고점(마지막 복습 직후 점수), `s` 기억 안정도(일), `t` 마지막 복습 시각, `k` 연속 정답, `m` 외움, `a` 기기별 [시도 수, 맞힌 수].

- **지금 점수** = `p × 0.9^(지난 날 / s)` — 안정도만큼 지나면 최고점의 90%. s 가 작으면 빨리, 크면 천천히 떨어진다.
- **맞힘**: `p` 가 남은 거리(100−p)의 일부만큼 오르고 `s` 가 커진다. 오르는 양 = `gain × 유형 가중치 × 간격`. 복습할 차례에 가까울수록 많이 오르고, 같은 자리에서 몰아서 맞히면 조금만 오른다(`crammingGain`).
- **거의 맞음**(철자 조금 틀림 등): 조금만 오름.
- **틀림**: `p` 절반, `s` 절반(최대 4일), 연속 정답 0.
- **유형 가중치**: 뜻 고르기 0.6 · 스스로 채점(알았어요/몰랐어요) 0.8 · 뜻 쓰기 1.0 · 원어 쓰기·빈칸 1.2 · 문법 분석·주요형 1.5. 지금 앱에는 객관식(뜻 고르기)이 없어서 `choose` 는 나중을 위해 남겨 둠.
- **외움**: 맞혀서 90 이상이 되면 외움. 외운 단어는 점수가 복습 선(70) 아래로 내려갈 때만 복습에 나온다. 외운 단어를 연속으로 맞히면 안정도가 더 크게 는다(`streakBonus × 연속 정답`, 최대 5번까지). 틀리면 외움에서 내려오고 점수 최대 55, 안정도 최대 3일로 줄어 곧 다시 나온다.
- **점수대**: 0~30 새로 익히기(`learn`) · 30~60 다시 보기(`again`) · 60~90 굳히기(`firm`) · 90 이상 또는 외움(`mastered`).
- **오늘 복습**: 한 번 이상 복습했고, 마지막 복습에서 8시간이 지났고, 점수가 선(70) 아래인 단어. 점수 낮은 것 → 정답률 낮은 것 순. 한 번도 복습 안 한 새 단어는 지금처럼 따로(하루 10개).
- **자주 틀린 단어**: 따로 점수를 두지 않는다. 시도 3번 이상 + 정답률 0.6 미만인 단어 목록(정답률 낮은 것 → 시도 많은 것).

### 운영자 규칙 (2026-12-22) — 연습하기와 시험보기를 나눈다

| 상황 | 점수 |
|---|---|
| 처음 별표 | 10 (그 아래로 떨어지면 빨강, 10~90 노랑, 90 이상 초록) |
| 연습하기에서 맞힘 | +20, 연습만으로는 89 까지. 외움이 되지 않는다. 8시간 안에 몰아서 맞히면 ×0.3 |
| 시험보기에서 처음 맞힘 | 90 으로 올리고 외움. 안정도는 적어도 3일 |
| 90 이상에서 시험을 또 맞힘 | 남은 거리의 절반만큼 더: 90 → 95 → 97.5 → 98.8 → 100. 안정도 ×2.2 (간격이 점점 길어져 거의 안 떨어짐) |
| 90 이상에서 시험을 틀림 | 점수 ×0.93, 안정도 ×0.3 (떨어지는 속도가 빨라짐) |
| 시간 | 늘 망각 곡선으로 떨어진다(위 공식) |

- 90 이상 단어는 연습 카드에서 빠지고 **시험보기로만** 복습한다. 외운 단어는 점수가 마지막 최고점의 95% 아래로 내려오면 시험 복습에 나온다(`masteredDueRatio`).
- 원 그래프를 누르면 점수 대신 '맞힌 수/시도 수'가 보인다(연습·시험 합친 수). 연습만의 횟수는 따로 저장하지 않는다.
- 값은 전부 `srs/config.js`(practiceGain · practiceCap · examScore · examStep · examGrowth · perfectAt · masteredDueRatio · examWrongHigh).
- 하루에 공부할 양: 오늘 복습(복습할 차례인 단어) + 새 단어 10개(`vocabOverview` 의 기존 값). 복습할 차례인 단어가 많아도 하루치는 **50개까지**(`VOCAB_DUE_PER_DAY`, 많이 틀린 것부터, 2026-12-22). 새 단어는 10개(`VOCAB_NEW_PER_DAY`). 나머지는 다음 날로 남는다.

### 예시 한 단어 (μῆνιν, 뜻 쓰기로 복습)

| 상태 | 지금 | 하루 뒤 | 일주일 뒤 | 한 달 뒤 |
|---|---|---|---|---|
| 별표만 누름 | 10 | 9.0 | 4.8 | 0.4 |
| 바로 한 번 맞힘 | 32.1 | 29.4 | 17.2 | 2.2 |
| 복습할 차례마다 4번 더 맞힘(1·2·3·5일째: 52 → 64 → 73 → 79) | 79.4 | 78.2 | 71.6 | 51.1 |
| 14일째 87, 51일째 91 → 외움 | 91.3 | 91.1 | 90.0 | 85.7 |
| 외운 뒤 틀림 | 45.7 | 44.1 | 35.7 | 15.9 |

외움까지 맞힌 횟수는 7번(복습할 차례마다)이다. 같은 날 다섯 번 몰아 맞히면 56점까지만 오른다.

## 3. 앱에서 쓰는 함수 (`window.SJ_score`)

| 함수 | 돌려주는 것 |
|---|---|
| `stats(작품, 권, 단어)` | `{score, band, mastered, due, fresh, attempts, correct, accuracy, streak, stability, last}` |
| `byBand(작품?, 권?)` | `{learn:[], again:[], firm:[], mastered:[]}` — 항목은 `{it, wk, b, st}` |
| `summary(작품?, 권?)` | `{n, avg, bands:{learn,again,firm,mastered}, due}` — 점수 막대·진도 원용 |
| `reviewList(작품?, 권?)` | 오늘 복습 순서 |
| `oftenMissed(작품?, 권?)` | 자주 틀린 단어(`miss`, `attempts` 붙음) |
| `daysUntilDue(작품, 권, 단어)` | 복습할 차례까지 남은 날 |
| `record(작품, 권, 단어, 결과, 유형)` | 결과 1 맞음 · 0.5 거의 · 0 틀림. 유형은 `g2k k2g cloze parse pparts` 또는 config 이름 |
| `amend(…)` | 방금 기록을 고침(시험의 "맞은 걸로") — 두 번 세지 않음 |
| `setMastered(작품, 권, 단어, 켬)` | 직접 외움 체크·해제 |
| `exportLog()` | 복습 기록(조정용) |
| `ready()` `whenReady(f)` | IndexedDB 를 다 읽었는지 |

기존 흐름에 이은 곳(화면은 그대로):
- 카드 연습 `check()`·시험 `record()`·시험 `override()` 에 한 줄씩 `SJ_score.record/amend`. 시험은 문법 분석·주요형도 점수에 들어간다(예전 칸 기록에는 안 들어갔음). "다음 복습 N일 뒤" 표시도 점수 기준.
- `rateSrs`(알았어요/몰랐어요)·`srsFromMem`(직접 외움 체크) 를 감쌈.
- `vocabOverview`(오늘 복습·외운 단어 수·자주 틀린 단어)·`orderBySrs`·`reviewCounts`·`srsStatusText` 를 점수 기준으로 바꿈. 점수를 다 읽기 전에는 예전 계산을 그대로 쓴다.
- 기록할 때마다 `vocabMemorized`(두 방향)를 점수의 외움과 맞춘다. 예전 화면과 옛 버전 앱이 이 표시를 읽기 때문.
- 예전 칸 기록(`vocabSrs`)도 계속 쓴다(옛 버전 앱과 섞여도 깨지지 않게). 점수가 기준이고 칸 기록은 참고용으로만 남는다.

## 4. 저장

- IndexedDB `classicsUserData` / `kv`(수정 행과 같은 DB·같은 방식):
  - `vocabScore`: `{작품:{권:{"ref::wIdx":[p, s, 분, k, m, 기기1, 시도, 맞힘, 기기2, …]}}}` JSON 글. 분 = 2020-01-01 UTC 부터 지난 분.
  - `vocabScoreLog`: `[[분, "작품|권|ref::wIdx", 0 틀림·1 거의·2 맞음, 직전 점수, 유형 번호], …]` — 180일·5,000개를 넘으면 앞에서부터 지움. 이 기기에만, 동기화·백업 안 함.
  - `vocabScoreMeta`: `{mig:1, at, n}` — 예전 자료를 옮겼다는 표시.
- 메모리에 들고 있다가 0.4초 모아 쓰고, 페이지를 떠날 때 바로 쓴다. IndexedDB 를 못 쓰면 localStorage `sjScoreLS`.
- localStorage `sjDev`: 이 기기 ID(시도 수를 기기별로 세려고). 동기화·백업에서 뺌.
- localStorage `sjScoreResync`: 처음 한 번 처음부터 다시 받았다는 표시(아래 6).

### 크기 (단어 2,000개, 실제 일리아스 단어로 재 봄)

예전 자료를 옮기고 두 기기에서 4번씩 복습한 경우: **점수 148KB(UTF-8), 단어당 약 76글자.** 같은 내용을 긴 이름 객체로 저장하면 453KB.

단어장 관련 저장 항목 크기 순(같은 사용자, 시험 120번×20문제, 공부 기록 1년):

| 순위 | 키 | 저장 위치 | 크기(UTF-8) | localStorage 기준(UTF-16) |
|---|---|---|---|---|
| 1 | `vocabQuizSessions` | localStorage | 588KB | 971KB |
| 2 | `vocabData` | localStorage | 467KB | 744KB |
| 3 | `vocabSrs` | localStorage | 375KB | 750KB |
| 4 | `vocabScoreLog` | IndexedDB | 204KB(5,000개 상한) | — |
| 5 | `vocabScore` | IndexedDB | 148KB | — |
| 6 | `vocabMemorized` | localStorage | 20KB | 40KB |
| 7 | `vocabLog` | localStorage | 7.5KB | 15KB |

시험 기록이 가장 크다(문제마다 뜻·파싱·주요형을 통째로 복사해 둠). 실제 기기에서는 정보 추가 큐(`aiQueues`)·메모·내 번역이 더 클 수 있다. 정확한 기기별 순위는 앱의 "저장 공간" 창에서 본다. 줄일 거리: 시험 기록의 결과에서 단어 내용을 빼고 `ref·wIdx` 만 두기(별도 작업).

## 5. 예전 자료 옮기기 (처음 한 번)

`vocabData` 의 단어마다:
- `vocabSrs` 칸 → 점수: 칸 0·1·2·3·4·5 → 10·40·55·70·80·88. 안정도 = 예전 간격(일).
- 시도·맞힌 수 = 예전 맞힘(n)+틀림(m)을 두 방향 합친 것과 시험 기록의 [시도, 맞힘] 중 큰 쪽. 공통 기기 이름 `m0` 아래에 넣는다. 그래서 두 기기가 따로 옮겨도 합칠 때 두 번 세지 않는다.
- "외움" 표시 → 92점, 안정도 30일 이상, 외움.
- 아무 기록 없는 단어는 새 단어로 둔다.

예전 자료는 지우지 않는다. 백업으로 자료 전체를 바꿨는데 그 백업에 점수가 없으면, 점수를 비우고 다음에 열 때 다시 옮긴다.

## 6. 동기화 (Pro)

- `worker/sync-keys.js` 의 `BOOK_MAP_KEYS` 에 `vocabScore` 를 더함. 행 = `vocabScore␟작품␟권␟ref::wIdx`, 값 = 위 짧은 배열.
- **받을 때 덮어쓰지 않고 합친다**(`SJ_score.mergeRows`): 시도·맞힌 수는 기기별 큰 값을 더한다. 같은 기기의 수는 늘기만 하므로 중복 없이 합쳐진다. 점수·안정도·마지막 복습·연속 정답·외움은 마지막 복습이 더 최근인 쪽(분 단위, 같으면 시도 많은 쪽). 합친 값이 서버 값과 다르면 다음 올리기에 올라간다.
- 점수 행은 지우는 것을 보내지 않는다(단어장에서 지운 단어의 점수는 남아 있다가 다시 담으면 이어짐).
- 무료(로그인 안 함)는 동기화가 아예 안 돈다 → 이 기기 IndexedDB 에만. 로그인하면 첫 동기화(`markAll`)에 그대로 올라간다.
- **옛 버전 앱과 섞여도**: 옛 앱은 점수 행을 받으면 localStorage `vocabScore` 에 빈 값을 쓰고 끝난다. 지우는 것을 보내지 않고, 서버 행도 그대로다(시험으로 확인). 새 앱은 이 빈 값을 지운다. 새 버전에서 처음 동기화할 때 한 번 처음부터 다시 받아(`sjScoreResync`) 옛 앱 시절에 놓친 점수를 받는다.
- 점수 블록은 동기화 블록 뒤에 있다. 그래서 동기화는 점수를 다 읽을 때까지 기다린다. 그 전에 받은 점수 행은 `window.__sjScoreInbox` 에 두었다가 준비되면 합친다.

### DB(SQL)

**실행할 SQL 없음.** 점수는 기존 `user_kv` 에 행으로 들어간다(키 이름만 새로 생김). 새 칸·새 표·새 마이그레이션 파일이 필요 없다.

## 7. 합칠 때 볼 점

1. **worker 를 먼저(또는 같이) 배포.** 서버는 모르는 키가 섞인 올리기 묶음을 통째로 400 `bad-key` 로 거절한다. 앱만 먼저 나가면 Pro 사용자의 올리기가 서버가 배포될 때까지 멈춘다. 같은 묶음에 있던 다른 자료도 함께 멈춘다.
2. shell.html 바뀐 곳:
   - 끝(`</body>` 바로 앞)에 새 블록 `sj-srs-js`. 다른 브랜치(예: `design-width`)도 끝에 블록을 붙였다면 충돌은 "둘 다 남기기"로 푼다.
   - `sj-sync-js` 안 여러 줄: `SCORE_KEY`·`scApi`·`currentValue`·`pull`·`applyRows`·`changedRows`·`push`·`sync`·`markAll`. 결제 쪽 브랜치가 이 블록을 고쳤다면 이 부분을 손으로 맞춘다. 합친 뒤 `node scripts/sync_inline.mjs` → `node scripts/srs_inline.mjs` → `npm test`.
   - 카드 연습 `check()`, 시험 `record()`·`override()` 에 한 줄씩.
   - 백업: `BACKUP_NEVER` 에 `sjDev`, `collectBackupData` 에 `vocabScore`, 가져오기에서 `SJ_score.importStr/reset`, 저장 공간 분류 `lsCategory` 에 `vocabScore`.
3. `tests/fixtures/sync-before-score.js` 는 옛 버전 앱 시험용으로 떼어 둔 main(d0c0c385)의 동기화 블록이다. 고치지 않는다.
4. 화면: 점수 막대·진도 원·점수대 목록은 함수만 있고(`summary`, `byBand`), 화면에는 아직 잇지 않았다(디자인 작업 쪽에서 쓸 것). 지금 화면에서 바뀌는 숫자는 "오늘 복습", "외운 단어", "자주 틀린 단어", 연습 순서, "N일 뒤 복습"이다.
5. 새 화면 문구는 없다(쓰는 문구 `새 단어`·`복습할 차례`·`{0}일 뒤 복습` 은 이미 10개 언어 사전에 있음).

## 8. 값 조정하기

1. 기기에서 `copy(JSON.stringify(SJ_score.exportLog()))` 로 복습 기록을 받는다. 들어 있는 것: 시각, 단어, 결과, 직전 점수, 유형.
2. "직전 점수가 X 일 때 실제로 맞힌 비율"을 점수 구간별로 본다. 점수가 기억 확률을 잘 따라가면 구간마다 비율 ≈ 점수/100.
   - 실제가 더 높으면 → 감소가 너무 빠름: `decayBase` 를 올리거나(0.9 → 0.92) `growth` 를 올린다.
   - 실제가 더 낮으면 → 그 반대로 바꾼다.
3. 복습이 너무 잦거나 드물면 `reviewLine`(70)·`masteredReviewLine`, 외움까지 너무 빠르거나 느리면 `gain`·`masteredAt` 을 바꾼다.
4. `srs/config.js` 를 고친 뒤 `node scripts/srs_inline.mjs` → `npm test`.

이미 저장된 점수(p, s)는 설정을 바꿔도 다시 계산하지 않는다. 바뀐 설정은 다음 복습부터 적용된다.
