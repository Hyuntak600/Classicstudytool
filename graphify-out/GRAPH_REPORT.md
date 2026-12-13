# Graph Report - Classicstudytool  (2026-12-13)

## Corpus Check
- 37 files · ~169,708 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 3 file(s) not represented in the graph (top: (none) 2, .example 1)

## Summary
- 306 nodes · 624 edges · 17 communities (15 shown, 2 thin omitted)
- Extraction: 93% EXTRACTED · 5% INFERRED · 2% AMBIGUOUS · INFERRED: 33 edges (avg confidence: 0.83)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- 정적 서빙과 원칙
- 데이터 폴더와 채우기 루프
- 일괄 처리 캐시
- 고지와 광고 계획
- 리뷰 노트와 프롬프트
- 직접 채우기 스크립트
- 사전 점검과 파일 입출력
- 금칙과 행 검증
- 에이전트 중계
- 자동 순환 실행
- 그리스어 렉시콘
- 테스트 도구
- 앱 매니페스트
- 렉시콘 조회 함수
- 환경 설정과 실행 인자
- 앱 자동 코딩과 정보 추가

## God Nodes (most connected - your core abstractions)
1. `runBuild()` - 23 edges
2. `runBatchCollect()` - 22 edges
3. `loadChapterState()` - 20 edges
4. `runBatchSubmit()` - 20 edges
5. `isRowCoded()` - 17 edges
6. `runStatus()` - 17 edges
7. `validateRow()` - 16 edges
8. `loadShellMetadata()` - 13 edges
9. `main()` - 11 edges
10. `main()` - 10 edges

## Surprising Connections (you probably didn't know these)
- `1줄 압축 JSON과 단축 키, 6행 묶음` --conceptually_related_to--> `실시간 모드와 Batch 50% 모드`  [AMBIGUOUS]
  WORKFLOW.md → scripts/README.md
- `운영 명령어 치트시트와 과금 안전 수칙` --conceptually_related_to--> `5중 요금 브레이크`  [AMBIGUOUS]
  WORKFLOW.md → scripts/README.md
- `Hard 차단과 Soft 저장 구분` --conceptually_related_to--> `§A 절대 원칙 14개 (위반 시 재작성)`  [INFERRED]
  scripts/README.md → classics_data_generation_prompt.md
- `헤로도토스 1권 작업 기록` --conceptually_related_to--> `2단계 데이터 폴더 구조 data/lang/work`  [AMBIGUOUS]
  herodotus-progress.txt → AGENTS.md
- `창세기 (히브리어, 1장만 기재)` --conceptually_related_to--> `1차 사료 아카이브 (197개 작품, 165,612행 기준)`  [AMBIGUOUS]
  CLAUDE.md → BUSINESS.md

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **A$0 단가 절감 파이프라인** — agents_fill_loop, workflow_two_tier_models, workflow_minified_json, workflow_function_word_min, workflow_cost_reduction_table, business_cost_moat [INFERRED 0.75]
- **원문 데이터 검증 관문** — classics_data_generation_prompt_absolute_rules, classics_data_generation_prompt_etymology_four_elements, classics_data_generation_prompt_named_citations, iliad_prompt_v6_output_format, scripts_readme_hard_soft_blocks, workflow_pilot_gate [INFERRED 0.75]
- **사용자 데이터와 메인 앱 무결성 보호** — agents_shell_protection, agents_push_on_book_rule, claude_autorun_lock, claude_plain_coding_split, claude_work_rules [INFERRED 0.65]

## Communities (17 total, 2 thin omitted)

### Community 0 - "정적 서빙과 원칙"
Cohesion: 0.06
Nodes (29): §A 절대 원칙 14개 (위반 시 재작성), 어원 4대 요소 (조어형, 동계어, 변화, 현재 흔적), 그룹 A 굴절어 스키마 (그리스어 라틴어 히브리어 로망스), 그룹 B 고립어 스키마 (고전 중국어), 언어별 지정 실명 서지 목록 (NAMED_CITATIONS), ref 표준 양식 표 (작품별), 6개 작품 공통 데이터 생성 규격 v5, principalParts 동사 파생형 필수 규칙 (+21 more)

### Community 1 - "데이터 폴더와 채우기 루프"
Cohesion: 0.08
Nodes (24): 2단계 데이터 폴더 구조 data/lang/work, A$0 초압축 직접 채우기 표준 루프, AGENTS.md 멀티 에이전트 공통 지침, 그리스어 2권 완료마다 무료 렉시콘 갱신, 멀티 에이전트 자동 릴레이 scripts/relay_agents.mjs, 초압축 출력 규칙 (g k s 3키, @사전 치환), 마스터 렉시콘 수치 (6302 표제어, 구 경로 data/lexicon-greek.json), 리스크와 대응 원칙 (저작권, AI 환각, API 비용) (+16 more)

### Community 2 - "일괄 처리 캐시"
Cohesion: 0.08
Nodes (29): BATCH_JOBS_PATH, bookBundleCache, BUILD_PROGRESS_PATH, checkRef(), COMPACT_WORD_KEY_MAP, COST_LEDGER_PATH, DATA_DIR, __dirname (+21 more)

### Community 3 - "고지와 광고 계획"
Cohesion: 0.10
Nodes (26): AI 참고 자료에 관한 고지, About and License 페이지, 원문 출처와 판본 표 (확인 필요 칸 포함), 광고 배치 계획 (사이드바, 챕터 하단, 단어장 상단), 경쟁 환경 비교 표, 글로벌 다국어 확장 전략 (KR, EN, JA ZH ES PT FR), 단계별 실행 로드맵 (Phase 1 to 3), 서재 사업 계획서 (글로벌 원어 학습·연구 플랫폼) (+18 more)

### Community 4 - "리뷰 노트와 프롬프트"
Cohesion: 0.20
Nodes (26): appendReviewNotes(), atomicWriteJson(), buildSystemPrompt(), extractBatchResponses(), fetchGeminiBatchStatus(), fmtNum(), fmtPct(), getAuMonthKey() (+18 more)

### Community 5 - "직접 채우기 스크립트"
Cohesion: 0.18
Nodes (21): __dirname, __filename, findNextIncompleteBook(), gitPushFile(), main(), parseArgs(), ROOT_DIR, runApply() (+13 more)

### Community 6 - "사전 점검과 파일 입출력"
Cohesion: 0.11
Nodes (11): args, file, isFixedFn(), issues, lexArg, issues, kofi, ok (+3 more)

### Community 7 - "금칙과 행 검증"
Cohesion: 0.15
Nodes (11): BANNED, book(), checkRef(), evalFile(), { execFileSync }, fs, HMAP, loadAll() (+3 more)

### Community 8 - "에이전트 중계"
Cohesion: 0.19
Nodes (13): AGENT_DEFS, buildAgentPrompt(), buildSafeEnv(), commandExists(), __dirname, __filename, getWorkProgress(), main() (+5 more)

### Community 9 - "자동 순환 실행"
Cohesion: 0.23
Nodes (15): BATCH_JOBS_PATH, BUILDER_PATH, countRemainingRows(), __dirname, __filename, getUncollectedJobs(), LEXICON_GREEK_BUILDER, main() (+7 more)

### Community 10 - "그리스어 렉시콘"
Cohesion: 0.21
Nodes (14): __dirname, __filename, isVettedEtymology(), LEXICON_OUT_PATH, main(), normalizeGreekLemma(), normalizeGreekSurface(), ROOT_DIR (+6 more)

### Community 11 - "테스트 도구"
Cohesion: 0.15
Nodes (9): atomicWriteJsFile(), buildGenerateContentBody(), calcCallCost(), callGeminiOnce(), estimateBatchCostAud(), getEffectiveModelPricing(), getUtcDateKey(), MODELS (+1 more)

### Community 12 - "앱 매니페스트"
Cohesion: 0.18
Nodes (10): background_color, description, display, icons, lang, name, scope, short_name (+2 more)

### Community 13 - "렉시콘 조회 함수"
Cohesion: 0.39
Nodes (8): buildUserPrompt(), expandGreekLexiconWord(), getGreekLexicon(), getGreekLexiconKey(), isGreekFunctionWord(), lookupFixedGreekFunctionWord(), normalizeGreekSurface(), parseGreekLexiconFromHtml()

### Community 14 - "환경 설정과 실행 인자"
Cohesion: 0.40
Nodes (5): loadDotEnv(), main(), parseArgs(), parseBookFilter(), printHelp()

## Ambiguous Edges - Review These
- `2단계 데이터 폴더 구조 data/lang/work` → `헤로도토스 1권 작업 기록`  [AMBIGUOUS]
  herodotus-progress.txt · relation: conceptually_related_to
- `창세기 (히브리어, 1장만 기재)` → `1차 사료 아카이브 (197개 작품, 165,612행 기준)`  [AMBIGUOUS]
  CLAUDE.md · relation: conceptually_related_to
- `2단계 콘텐츠와 다국어 확장` → `원문 출처와 판본 표 (확인 필요 칸 포함)`  [AMBIGUOUS]
  about.html · relation: conceptually_related_to
- `2단계 콘텐츠와 다국어 확장` → `단계별 실행 로드맵 (Phase 1 to 3)`  [AMBIGUOUS]
  BUSINESS.md · relation: conceptually_related_to
- `4단계 Pro 유료 플랜 (일 방문자 1000명 이후)` → `광고 배치 계획 (사이드바, 챕터 하단, 단어장 상단)`  [AMBIGUOUS]
  CLAUDE.md · relation: conceptually_related_to
- `4단계 Pro 유료 플랜 (일 방문자 1000명 이후)` → `단계별 실행 로드맵 (Phase 1 to 3)`  [AMBIGUOUS]
  CLAUDE.md · relation: conceptually_related_to
- `Claude Code 작업 규칙` → `외부 요청과 광고 쿠키 고지 (Google Fonts, api.github.com, AdSense)`  [AMBIGUOUS]
  privacy.html · relation: conceptually_related_to
- `무료 마스터 렉시콘 lexicon-greek.json` → `마스터 렉시콘 수치 (6302 표제어, 구 경로 data/lexicon-greek.json)`  [AMBIGUOUS]
  CLAUDE.md · relation: conceptually_related_to
- `1줄 압축 JSON과 단축 키, 6행 묶음` → `실시간 모드와 Batch 50% 모드`  [AMBIGUOUS]
  WORKFLOW.md · relation: conceptually_related_to
- `운영 명령어 치트시트와 과금 안전 수칙` → `5중 요금 브레이크`  [AMBIGUOUS]
  WORKFLOW.md · relation: conceptually_related_to
- `§A 절대 원칙 14개 (위반 시 재작성)` → `기능어 syntax·background 2문장 예외 규칙`  [AMBIGUOUS]
  iliad_prompt_v6.md · relation: conceptually_related_to
- `헤로도토스 1권 작업 기록` → `작업 클레임 등록부 (work-claims.txt)`  [AMBIGUOUS]
  work-claims.txt · relation: conceptually_related_to

## Knowledge Gaps
- **21 isolated node(s):** `멀티 에이전트 자동 릴레이 scripts/relay_agents.mjs`, `일리아스 (그리스어)`, `변신 이야기 (라틴어)`, `엘 시드의 노래 (고대 카스티야어)`, `우스 루지아다스 (고전 포르투갈어)` (+16 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 105 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **2 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `서재 프로젝트 개요 (고전 원문 학습 도구)` connect `정적 서빙과 원칙` to `데이터 폴더와 채우기 루프`?**
  _High betweenness centrality (0.025) - this node is a cross-community bridge._
- **Are the 2 inferred relationships involving `isRowCoded()` (e.g. with `runSummary()` and `updateBuildProgress()`) actually correct?**
  _`isRowCoded()` has 2 INFERRED edges - model-reasoned connections that need verification._
- **What connects `멀티 에이전트 자동 릴레이 scripts/relay_agents.mjs`, `일리아스 (그리스어)`, `변신 이야기 (라틴어)` to the rest of the system?**
  _21 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `정적 서빙과 원칙` be split into smaller, more focused modules?**
  _Cohesion score 0.06401137980085349 - nodes in this community are weakly interconnected._
- **Why does `서재 사업 계획서 (글로벌 원어 학습·연구 플랫폼)` connect `고지와 광고 계획` to `데이터 폴더와 채우기 루프`?**
  _High betweenness centrality (0.024) - this node is a cross-community bridge._

### Low-confidence Hints
_AMBIGUOUS edges — the extractor was unsure. Verify before acting on these._

- **What is the exact relationship between `2단계 데이터 폴더 구조 data/lang/work` and `헤로도토스 1권 작업 기록`?**
  _Edge tagged AMBIGUOUS (relation: conceptually_related_to) - confidence is low._
- **What is the exact relationship between `창세기 (히브리어, 1장만 기재)` and `1차 사료 아카이브 (197개 작품, 165,612행 기준)`?**
  _Edge tagged AMBIGUOUS (relation: conceptually_related_to) - confidence is low._