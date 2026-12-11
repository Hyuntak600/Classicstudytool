# AGENTS.md — 서재(Seojae) 멀티 에이전트 공통 작업 지침 (Codex / ChatGPT / Claude Code / Antigravity)

이 저장소는 고전·성경 원문 학습 웹앱 **서재(Seojae)**입니다.
대화·주석·커밋 메시지는 **한국어**로 작성합니다.

## 절대 규칙
1. **외부 유료 API 호출 금지 (A$0 원칙)**: 사용자가 별도로 승인하지 않는 한 Gemini/OpenAI/Anthropic 유료 API를 호출하지 않습니다. `scripts/direct_fill.mjs`를 통해 현재 에이전트의 구독/포함 할당량으로만 데이터를 생성합니다.
2. **`shell.html` 및 사용자 데이터 구조 보호**: 데이터 채우기 작업 중 `shell.html`은 절대 수정하지 않습니다.
3. **2단계 데이터 폴더 구조**: 모든 원문·해설 파일은 `data/<lang>/<work>/`에, 마스터 사전은 `data/lexicons/lexicon-<lang>.json`에 저장됩니다. `scripts/direct_fill.mjs`가 경로 해석·검증·`node --check`·원자적 저장(Atomic Write)을 모두 자동 처리합니다.
4. **권(Book) 완료 즉시 Git Push**: 한 권이 100% 완료되면 즉시 `git commit && git push origin main`하고, 멈추지 않고 다음 미완성 권으로 자동 진행합니다.
5. **무료 마스터 렉시콘 갱신**: 그리스어 작품 2권 완료마다 `node scripts/build_greek_lexicon.mjs`를 무료 실행해 `data/lexicons/lexicon-greek.json`을 갱신·푸시합니다.

## A$0 초압축 직접 채우기 표준 루프
1. 작업 시작 전 최신 상태 동기화:
   ```bash
   git pull --rebase origin main
   ```
2. 다음 미완성 15~20행 + 사전 힌트 추출:
   ```bash
   node scripts/direct_fill.mjs --next --work=<workKey> [--book=<N>] --limit=20
   ```
   (기본 우선순위: `odyssey` → `herodotus` → `meta`)
3. 초압축 한 줄 JSON 배열 작성 (`[{"r":"...","t":"한국어 번역","w":[...]}]`):
   - **그리스어**:
     - `[고정기능어]` 목록 단어: **`{"g":"...","k":"문맥 한국어 뜻","s":"[형식표기] 구문 1문장."}` 3키만 출력** (`p,l,pa,e,b,et` 자동 채움)
     - 일반 단어: `{"g","p","l","pa","k","e","s","b","et"}` (동사·분사·부정사는 6슬롯 `"pp"` 포함)
     - `[사전보유]` 단어: 문맥 표제어가 맞으면 **`"et":"@"`**, 동사 6슬롯은 **`"pp":"@"`** 1글자만 출력
     - 미등록 단어만 4문장 어원(①PIE ②동계어≥2 ③변화 ④현대흔적 + 실명서지 `LSJ/Chantraine/Beekes/Frisk/BDAG/Muraoka`, 쪽수·항목번호 날조 금지)
     - `s`: 핵심 1~2문장 + 형식표기 1개 이상(`[DP ...]`, `[VP ...]`, `[PRED ...]`), `b`: 내용어 1~2문장 / 기능어 15~35자 1문장
   - **라틴어(`latin`)**: 동사류 4슬롯 `"pp"`, 실명서지 `OLD/de Vaan/Ernout-Meillet/Blaise`
   - **히브리어(`hebrew`)**: 모든 단어 삼자음 어근 `"rt"` 필수, `"pp"` 금지, 실명서지 `HALOT/BDB/Joüon-Muraoka`
   - **한문(`chinese`, 그룹 B)**: `g,p,l,py,kr,s,m,b,et,si` 고정 (`pa,k,e,pp,rt` 금지)
4. 검증·저장·자동 푸시:
   ```bash
   node scripts/direct_fill.mjs --apply=- --work=<workKey> --book=<현재권> --push-on-book <<'EOF'
   [...]
   EOF
   ```
   - 3~4청크(60~80행) 누적 시 `--push`로 중간 세이브 푸시
   - 보류 행이 나오면 원인을 고쳐 즉시 재적용
   - 권이 완료되면 다음 미완성 권으로 계속 반복

## 상세 문서
- 프로젝트 전체 규칙: `CLAUDE.md`
- 다국어 표준 구축 매뉴얼: `WORKFLOW.md`
- 멀티 에이전트 자동 릴레이(Claude Opus → Sonnet → ChatGPT Codex): `scripts/relay_agents.mjs`
