# 서재(Seojae) 다국어 고전 데이터 구축 표준 워크플로우 (`WORKFLOW.md`)

> **목적**: 그리스어(`일리아드`) 실전에서 검증된 **초저비용·고품질 원문 분석 파이프라인**을 **라틴어·성경 히브리어·로망스 고전·고전 중국어** 및 향후 추가될 모든 언어권의 1차 사료에 처음부터 동일하게 적용할 수 있도록 정리한 표준 실행 매뉴얼.

---

## 1. 핵심 설계 철학 — "매번 생성하지 말고, 사전으로 연결하고 문맥만 검증하라"

기존 LLM 원문 구축 방식은 모든 행의 모든 단어마다 어원(4문장)·동사 변화형·기능어 설명을 매번 새로 생성해 **토큰 비용이 폭증하고 품질 편차(환각·서지 날조)가 커지는 문제**가 있었습니다. 서재 워크플로우는 아래 **4대 기둥**으로 이를 해결합니다.

1. **마스터 렉시콘(`@사전`) 선구축 + 문맥 검증 분리**
   - 고빈도 표제어의 어원(`etymology`)과 동사 주요변화형(`principalParts` / `root`)을 별도 JSON(`data/lexicons/lexicon-<lang>.json`)에 검수본으로 사전 축적합니다.
   - 본문 분석 시 AI에게는 해당 배치에 등장하는 사전에 등록된 어휘 목록만 힌트로 전달합니다. AI는 긴 어원을 새로 쓰지 않고 **문맥상 그 표제어가 맞는지(동음이의어 여부)만 판정해 `"@사전"` 한 단어만 출력**하며, 수집 단계에서 검증된 검수본으로 자동 치환됩니다.
2. **2-Tier 모델 분업 (고품질 선제작 + 최저가 대량 생산)**
   - **Tier 1 (상위 모델 · 소액 1회 투자)**: 코퍼스 최빈출 300~500개 표제어·기능어·핵심 동사 변화형을 `gemini-3.8-flash` 등 상위 모델 Batch로 **딱 1번만** 박사급 품질로 제작해 `data/lexicons/lexicon-<lang>.json`(`source: "llm38"` / `"manual"`)에 고정합니다.
   - **Tier 2 (최저가 모델 · 본문 전량 생산)**: 본문 전권은 `gemini-3.1-flash-lite` **Batch API (50% 반값)**로 파싱·구문·배경·`@사전` 문맥 판정을 수행합니다.
3. **기능어(Function Words) 최소화 + 고정 기능어 3키 자동 채움**
   - 일반 관사·전치사·접속사·소사·허사는 `syntax` 1~2문장, `background` 15~40자 짧은 1문장으로 최소화합니다.
   - `καί, δέ, μέν, γάρ, οὐ, ἀλλά, τε, ἐν, εἰς, ἐκ, ἀπό` 등 **100% 비모호 고정 기능어(~29어군)**는 `pos·lemma·parse·gloss_en·background·etymology`를 사전에서 자동 채우고 AI는 **`{"g","k","s"}` 3개 키만** 출력합니다.
4. **1줄 압축(Minified) JSON + 단축 키 + 사전 키 생략 + 6행 묶음 (`DEFAULT_BATCH_SIZE=6`)**
   - AI 출력의 ~62%를 차지하던 JSON 줄바꿈·공백과 긴 영문 키 반복을 없애기 위해 **1줄 압축 JSON + 1~2글자 단축 키**(`r,t,w / g,p,l,pp,pa,k,e,s,b,et`)로 응답받고 수집 시 정식 스키마로 자동 복원합니다(기존 전체 키와 100% 하위 호환).
   - 마스터 사전에 등재된 표제어와 문맥이 일치하면 `"@사전"` 문자열조차 쓰지 않고 **`et`·`pp` 키를 아예 생략**합니다.
   - 시스템 프롬프트의 중복 사전 목록을 제거하고 호출당 6행씩 묶어 입력 토큰을 ~80% 절감합니다.
5. **Gemini Batch API 50% 할인 + 5중 과금 방어막**
   - 1회 한도(`--max-aud`), 월 누적 한도(`--monthly-cap-aud`), 미수집 Batch **1.25× 사전 예산 예약**, 중복 제출 차단, 프로모션 만료일 자동 단가 전환으로 예산 초과를 원천 차단합니다.

### 실전 검증된 단가 절감 효과 (그리스어 `일리아드` 실측, 1 USD = 1.55 AUD)

| 단계 | 모델 / 적용 최적화 | 실측 통과율 | **행당 단가** | 절감 배수 |
|---|---|---:|---:|---:|
| 기준선 | `gemini-3.8-flash` Batch 50% (단독) | ~80~90% | A\$0.0098 | 1.0× |
| 1단계 | `gemini-3.1-flash-lite` Batch 50% + 45어 사전 | 99.4% | A\$0.00205 | 4.8× |
| 2단계 | + 6,302어 마스터 렉시콘 (`@사전`) | 97.6% | A\$0.00176 | 5.6× |
| 3단계 | + 기능어 `background` 1문장 최소화 (7,102어) | 98.2~98.9% | A\$0.00166 | 5.9× |
| **4단계 (초압축)** | **+ 1줄 단축 JSON + `et/pp` 키 생략 + `batchSize=6` + 고정 기능어 3키** | *(예상 ≥98%)* | **~A\$0.00075** | **~13×** |

---

## 2. 어떤 언어든 처음부터 적용하는 7단계 표준 워크플로우

새로운 언어권(예: **라틴어**, **히브리어**, **로망스어**, **한문**, 또는 **신규 언어**)을 처음부터 구축하거나 리빌드할 때 아래 **Step 0 → Step 6** 순서를 그대로 따릅니다.

```mermaid
flowchart LR
    S0["Step 0\n원문·스키마·서지 확정"] --> S1["Step 1\n빈도 분석 & 무료 렉시콘 추출"]
    S1 --> S2["Step 2\nTier-1 상위 300~500어\n고품질 렉시콘 선제작"]
    S2 --> S3["Step 3\n빌더 배선 & 유닛 테스트"]
    S3 --> S4["Step 4\n파일럿 5~10행 검증"]
    S4 --> S5["Step 5\nBatch 50% 대량 생산\n+ 즉시 Push + 무료 렉시콘 확장"]
    S5 --> S6["Step 6\n보류 행(1~2%) 일괄 정리\n& 최종 검수"]
```

### Step 0. 원문 코퍼스 · 스키마 · 서지 확정 (API 비용 A\$0)
1. **퍼블릭 도메인 1차 사료 확보**: 저작권 문제가 없는 표준 판본(Perseus, WLC, SBLGNT/Byzantine, Clementine Vulgate 등)을 `data/data-book<Work>.js` 또는 `data/data-lines<Work><N>.js` (`plain: true`) 형식으로 준비합니다.
2. **토큰화 점검**: 구두점만으로 구성된 단독 토큰(`,`, `.`, `;`, `’`, `:` 등)은 분석 대상에서 자동 제외되도록 확인합니다.
3. **언어 스키마·서지 확정**: 아래 [섹션 3 언어별 매트릭스](#3-언어권별-스키마--최적화-매트릭스)에 맞춰 필수 필드, 금지 필드, 변화형 슬롯(6슬롯/4슬롯/`root`/없음), 지정 실명 서지 정규식(`NAMED_CITATIONS`)을 확정합니다.

### Step 1. 코퍼스 어휘 빈도 분석 & 무료 시드 렉시콘 추출 (API 비용 A\$0)
1. **기존 완성 행(`!plain`)이 있는 경우** (예: 그리스어, 라틴어 `meta` 343행):
   - `scripts/build_<lang>_lexicon.mjs`를 실행해 이미 완성된 행에서 **엄격한 품질 기준을 통과한 항목만** 무료 추출합니다:
     - 실명 서지 인용 포함 (`NAMED_CITATIONS[lang]`)
     - `etymology` ≥ 3문장, 80자 이상, 익명 인용(`학자들에 따르면` 등) 및 `@사전`/`항목 참조` 제외
     - 동사 변화형 슬롯 검증 통과 (`validatePrincipalParts`)
     - **동음이의어 보호**: 어형(`surface`) → 표제어(`lemma`) 매핑은 코퍼스 내 지배적 일치율 **≥85%**인 비모호 어형만 등록 (동음이의어는 AI가 문맥으로 직접 판단)
2. **완성 행이 0행이거나 극소수인 경우 (처음부터 시작할 때)**:
   - 해당 언어권 전체 미완성 원문(`plain: true`)의 토큰 빈도를 오프라인 스크립트로 집계해:
     - **기능어 목록** (30~60개: 관사·전치사·접속사·소사·부정사·허사)
     - **최빈출 내용어·동사 표제어 TOP 300~500개**
   - 목록을 추출합니다. (고전 원문은 Zipf 법칙에 따라 상위 400~500 표제어만 잡아도 전체 토큰의 **55~75%**를 커버합니다.)

### Step 2. 고빈도 렉시콘 Tier-1 선제작 (소액 1회 투자, 약 A\$0.30~0.80)
- Step 1에서 뽑은 **기능어 + 최빈출 미등록 표제어 300~500개**를 상위 모델(`gemini-3.8-flash` Batch 50%)로 **딱 1번만** 생성합니다.
- 생성 결과는 반드시 자동 검증(실명 서지·4요소 어원·동사 슬롯 수·한국어 서술)을 통과시켜 `data/lexicons/lexicon-<lang>.json`에 `source: "llm38"`(사람이 직접 손본 항목은 `source: "manual"`)으로 병합합니다.
- **보존 우선순위 원칙**:
  1. `source: "shell"` / `"manual"` (최우선, 점수 10,000)
  2. `source: "llm38"` (상위 모델 제작본, 점수 5,000 — 이후 무료 리빌드 시 절대 덮어쓰지 않음)
  3. `source: "corpus"` (완성 본문 자동 추출본, 점수 0~650 — 더 좋은 항목이 나오면 자동 갱신)

### Step 3. `master_builder.mjs` 언어별 배선 및 유닛 테스트
새 언어에 이 워크플로우를 적용할 때 `scripts/master_builder.mjs`에서 점검·배선할 항목은 **정확히 5곳**입니다:

| # | 위치 (`scripts/master_builder.mjs`) | 적용 내용 |
|---|---|---|
| 1 | `is<Lang>FunctionWord(w)` | 해당 언어의 기능어 품사·어형 판정기 등록 (활용 설명이 필요한 핵심 대명사는 제외) |
| 2 | `loadExternalLexicon(lang)` / `expandLexiconWord(w, lang)` | `data/lexicons/lexicon-<lang>.json` 로드, `"@사전"` 출력 시 `etymology` 및 동사 `principalParts`/`root` 자동 치환 |
| 3 | `buildSystemPrompt(work)` | ① `gloss_kr`·`gloss_en`(그룹 B는 `meaning`·`kr_reading`) 명시 ② 동사 변화형 슬롯 `(미상)` 채움 예시 ③ 기능어 `syntax` 1~2문장 / `background` 15~40자 1문장 규칙 ④ `@사전` 규칙 |
| 4 | `buildUserPrompt(work, book, batchRows)` | 구두점 단독 토큰 필터 + 배치 토큰과 매칭되는 `[마스터 사전 보유 어휘]` 힌트 블록 자동 첨부 |
| 5 | `validateRow` + `test_master_builder.mjs` | 기능어 `minSyntax=1, minBg=1`, 비동사 POS의 `isVerbDerived` 오탐 방지, 회귀 테스트 추가 후 `node --test scripts/test_master_builder.mjs` 100% 통과 확인 |

### Step 4. 파일럿 검증 (5~10행, 약 A\$0.01~0.03)
본량 제출 전 **반드시** 소규모 파일럿으로 프롬프트·검증기 결함을 잡습니다:
1. `--dry-run`으로 프롬프트 길이, `@사전` 힌트 적중률, 추정 비용을 확인합니다.
2. 대표 권에서 `--limit=10`으로 10행만 Batch(또는 단건) 실행합니다.
3. **통과 기준 (Go / No-Go)**:
   - Hard 차단률 **≤ 5%** (통과율 ≥ 95%)
   - `@사전` 자동 치환 정상 동작 및 미치환 `"@사전"` 잔존 0건
   - 동사 변화형 슬롯(6슬롯/4슬롯) 누락·오탐 0건, 금지 필드 0건
   - 실제 행당 단가 확인(목표: `A$0.0015~0.0022/행`)
4. 오탐·누락 패턴(예: 라틴어 분사 vs 전치사/불변화사 구분, 히브리어 접두사 결합형 파싱 등)이 나오면 프롬프트·검증기를 즉시 고치고 테스트를 추가한 뒤 Step 5로 넘어갑니다.

### Step 5. 본량 생산 루프 (Batch 50% → 수집 → 즉시 Push → 무료 렉시콘 복리 확장)
1. **권(또는 500~900행) 단위 Batch 제출**:
   - 항상 `--model=lite --batch-submit --max-aud=<권예산> --monthly-cap-aud=<총예산>` 사용.
   - 예산 여유 범위 안에서 2~3권을 병렬 제출해 대기 시간을 줄입니다.
2. **상태 확인 → 수집 → 즉시 Git Push**:
   - `--batch-status`(무료)로 `[✓수집가능]` 확인 → `--batch-collect --monthly-cap-aud=<총예산>` 실행.
   - 수집 시 `node --check` 문법 검증 + `.tmp.js → rename` Atomic Write가 자동 수행됩니다.
   - **1권/1배치 완료될 때마다 즉시 `git add → git commit → git push origin main`**으로 결과물을 원격에 안전 저장합니다.
3. **무료 렉시콘 주기적 리빌드 (복리 절감 루프)**:
   - 2~3권이 완료될 때마다 `node scripts/build_<lang>_lexicon.mjs`를 재실행(API 비용 A\$0)해 새로 축적된 고품질 어원·변화형을 `data/lexicons/lexicon-<lang>.json`에 자동 반영하고 푸시합니다.
   - **효과**: 작품이 진행될수록 렉시콘 커버리지가 60% → 75% → 85%+로 올라가며 **뒤로 갈수록 행당 비용이 계속 낮아집니다.**

### Step 6. 보류 행(Held Rows) 일괄 정리 & 최종 검수
- Hard 에러로 차단된 1~2% 행들은 원본 파일에 `plain: true`로 안전하게 보존되어 있습니다.
- 한 작품의 본량 Batch가 끝나면 해당 작품의 잔여 `plain: true` 행만 모아 1회 미니 Batch로 자동 수거합니다 (`--work=<key> --batch-submit`).
- 반복 차단되는 극소수 난해 행만 원인 로그를 보고 프롬프트 보완 또는 상위 모델(`--model=flash`)로 단건 마무리합니다.
- 마지막으로 `data/.review-notes.json`의 Soft 경고 통계를 점검하고 무작위 5~10행을 눈검수합니다.

---

## 3. 언어권별 스키마 · 최적화 매트릭스

현재 `scripts/master_builder.mjs`가 지원하는 6대 언어 그룹의 규격과 최적화 포인트입니다.

| 언어 키 (`langGroup`) | 대표 작품 (현재 총 행수) | 스키마 | 특수 필수 필드 | 금지 필드 | 지정 실명 서지 (`NAMED_CITATIONS`) | 기능어 최소화 대상 |
|---|---|---|---|---|---|---|
| **`greek`** | 일리아드·오뒷세이아·역사·LXX·신약 (71,391행) | 그룹 A | 동사류 `principalParts` **6슬롯** | `root`, 그룹 B 필드 | LSJ, Chantraine(DELG), Beekes(EDG), Frisk(GEW), Smyth, BDAG, Muraoka, Denniston | 관사·전치사·접속사·소사 (`καί, δέ, μέν, γάρ, οὐ, ἀλλά, τε, ἐν, ἐπί...`) |
| **`latin`** | 변신 이야기·라틴 고전·불가타 구/신약 (62,172행) | 그룹 A | 동사류 `principalParts` **4슬롯** | `root`, 그룹 B 필드 | OLD, de Vaan(EDL), Ernout-Meillet(DELL), Lewis & Short, TLL, Pinkster, Woodcock, Blaise | 전치사·접속사·소사·부정사 (`et, -que, sed, autem, enim, nam, ut, ne, si, cum, in, ad, ex, ab, de, per, non, nec...`) |
| **`hebrew`** | 창세기 + 구약 전권 WLC (23,213절) | 그룹 A | 모든 단어 **`root`** (삼자음 어근) | **`principalParts`**, 그룹 B 필드 | HALOT, BDB, Joüon-Muraoka, Gesenius(GKC), Waltke-O'Connor, TWOT, TDOT | 단독 전치사·접속사·관사·목적격 표지·부정사 (`אֵת, כִּי, אֲשֶׁר, לֹא, עַל, אֶל, מִן, גַּם, אִם, כָּל...`) |
| **`romance_es`** | 엘 시드의 노래 | 그룹 A | 없음 | `principalParts`, `root`, 그룹 B | Corominas(DCECH), Penny, Menéndez Pidal, DRAE, Lapesa | 관사·전치사·접속사 (`el, la, los, las, de, en, a, por, para, con, sin, e/y, que, ca, mas, non/no...`) |
| **`romance_pt`** | 우스 루지아다스 (8,815행) | 그룹 A | 없음 | `principalParts`, `root`, 그룹 B | Houaiss, Machado(DELP), Cunha(DELPu), Nascentes, Said Ali | 관사·전치사·접속사 (`o, a, os, as, de, em, por, para, com, sem, e, que, mas, nem, não, se, já...`) |
| **`chinese`** | 삼국지연의 (120회) | **그룹 B** | `pinyin`, `kr_reading`, `meaning`, `simplified` | **`parse`, `gloss_kr`, `gloss_en`, `principalParts`, `root`** | 說文解字(허신), Baxter-Sagart, Schuessler, 廣韻, 高明(古文字類編), 王力, 段玉裁 | 문언 허사 (`之, 乎, 者, 也, 矣, 焉, 哉, 於, 于, 以, 而, 則, 乃, 且, 夫, 蓋, 遂, 亦, 復, 皆...`) |

---

## 4. 실전 블루프린트: 라틴어(`latin`)를 처음부터 구축할 때

라틴어는 현재 프로젝트 내 **총 62,172행**(`meta` 변신 이야기 10,644행 + 라틴 고전·교부 6종 15,719행 + 불가타 구·신약 35,809행)을 차지하는 핵심 언어군이며, 현재 완성 행은 `meta` 343행(0.55%)뿐이므로 **처음부터 새 언어 파이프라인을 세우는 가장 좋은 표준 사례**입니다.

### 4.1 라틴어 전용 규칙 점검표
1. **동사 4슬롯 (`principalParts`) 엄수**:
   - 형식: `현재1인칭 – 부정사 – 완료1인칭 – 목적분사/과거분사` (구분자 `" – "` 정확히 3개)
   - 미존재/미확인 슬롯은 반드시 `(미상)` 채움:
     - 예: `sum – esse – fui – (미상)`
     - 예: `fero – ferre – tuli – latus`
     - 탈태동사(deponent): `loquor – loqui – locutus sum – (미상)` (또는 3슬롯 완료형 명시 후 4슬롯 `(미상)`)
   - 대상 POS: 정동사·분사·부정사·동명사(gerund)·동형용사(gerundive)·목적분사(supine). 비동사(명사·형용사·전치사·접속사·부사)에는 필드 생략.
2. **라틴어 기능어 최소화 기준 (`isLatinFunctionWord`)**:
   - **최소화 대상**: 전치사(`in, ad, ex/e, ab/a, de, per, pro, sub, super, inter, trans, ante, post, cum, sine, ob, propter, apud, contra, circum`), 접속사(`et, -que, atque/ac, sed, at, autem, enim, nam, ergo, igitur, itaque, tamen, vel, aut, -ve, ut, ne, si, nisi, quod, quia, quoniam, dum, donec, quam, quamquam, etsi`), 소사/부정사(`non, haud, nec/neque, etiam, quoque, iam, nunc, tum, tunc, sic, ita, quidem, modo, ecce, -ne, num, nonne`).
   - **제외(내용어 3문장 유지)**: 격변화·선행사 분석이 중요한 관계/지시/인칭대명사(`qui, hic, ille, is, ipse, idem, ego, tu, nos, vos, sui`)와 계사 동사(`sum`).
   - 최소화 분량: `etymology: "@사전"`, `syntax` 1~2문장(격지배/서법지배 + 형식표기 1개), `background` 15~40자 1문장.
3. **라틴어 동음이의어 보호 주의 어형** (≥85% 지배율 가드 + 힌트 제외 대상):
   - `est` (`sum` vs `edo`), `cum` (전치사 +탈격 vs 접속사), `ut` (목적/결과 +접속법 vs 시간/비교 +직설법), `quod` (관계대명사 vs 이유 접속사), `in` (+탈격 정지 vs +대격 방향), `quam` (관계대명사 여성 단수 대격 vs 비교 부사), `vel` / `modo` / `vero` / `eo` (`is` 탈격 vs `eo` 동사).
   - 이런 어형은 `surfaceToLemma` 자동 매핑에 묶지 말고 AI가 문맥으로 판정하게 둡니다.
4. **지정 실명 서지**: `OLD` (Oxford Latin Dictionary), `de Vaan (EDL)`, `Ernout-Meillet (DELL)`, `Lewis & Short`, `TLL`, `Pinkster`, `Woodcock`, `Blaise` (성경/교부 라틴어는 `Blaise` 적극 활용).

### 4.2 라틴어 처음부터 실행 순서 (Step-by-Step)
1. **무료 시드 추출 (`scripts/build_latin_lexicon.mjs`)**:
   - `scripts/build_greek_lexicon.mjs`를 복제·일반화해 `data/lexicons/lexicon-latin.json` 생성기 작성.
   - 기존 `meta` 343행에서 검수 기준 통과 표제어·4슬롯 먼저 추출(A\$0).
2. **코퍼스 빈도 추출 + Tier-1 선제작 (약 A\$0.40~0.60)**:
   - `meta` + 라틴 고전 + 불가타 전체 원문에서 최빈출 표제어 400개(기능어 ~60어 + 고빈도 동사 4슬롯 ~150어 + 핵심 명사/형용사 ~190어) 추출.
   - `gemini-3.8-flash` Batch 50%로 1회 생성 → 자동 검증 → `data/lexicons/lexicon-latin.json`에 `source: "llm38"`로 병합.
   - **기대 효과**: 시작 전부터 라틴어 전체 토큰의 **약 60~70%**가 `@사전` 렉시콘에 적중!
3. **`master_builder.mjs` 라틴어 배선**:
   - `isLatinFunctionWord`, `data/lexicons/lexicon-latin.json` 로더, 라틴어 `buildSystemPrompt` 기능어 최소화 & `@사전` 규칙, `buildUserPrompt` 라틴어 힌트 블록, `validateRow` 기능어 기준 및 유닛 테스트 추가.
4. **파일럿 검증 (`meta` 1권 10행)**:
   - `GEMINI_API_KEY="$GEMINI_API_KEY_REAL" node scripts/master_builder.mjs --work=meta --book=1 --limit=10 --model=lite --batch-submit --max-aud=0.50 --monthly-cap-aud=15.00`
   - 통과율 ≥95%, 4슬롯 정확도, `@사전` 치환율, 행당 단가 확인.
5. **우선순위 순차 생산 & 렉시콘 복리 확장**:
   - 추천 순서: `meta` (변신 이야기 1~15권) → 주요 라틴 고전(베르길리우스·키케로·카이사르·아우구스티누스 등) → 불가타 성경(복음서·창세기·시편·서신서 순).
   - 2~3권 완료마다 `node scripts/build_latin_lexicon.mjs` 재실행(무료) → `data/lexicons/lexicon-latin.json` 자동 비대화 → 이후 권 단가 추가 하락.
   - **예상 원가**: 10,301행(`meta` 잔여 전권) 기준 행당 ~A\$0.0017 적용 시 **약 A\$17.50** (Batch 50% + 렉시콘 + 기능어 최소화 기준; 기존 `3.8-flash` 단독 대비 ~A\$100 → ~A\$17.5로 절감).

---

## 5. 기타 언어권별 핵심 주의사항

### 5.1 성경 히브리어 (`hebrew`)
- **어근 중심 렉시콘 (`data/lexicons/lexicon-hebrew.json`)**: 표제어(`lemma`)뿐만 아니라 **삼자음 어근(`root`, 예: `ב־ר־א`, `א־מ־ר`) 단위**로 어원을 캐싱하면 동일 어근 파생어(동사 7어간 + 파생 명사)의 적중률이 극대화됩니다.
- **접두사 결합형 주의**: 히브리어 원문 토큰은 `וַיֹּאמֶר`(접속사+동사), `בְּרֵאשִׁית`(전치사+명사), `הָאָרֶץ`(관사+명사)처럼 결합된 형태가 많습니다. `surfaceToLemma` 매핑 시 니쿠드(모음부호) 정규화 및 접두사 결합형과 단독 기능어를 구분해야 합니다.
- **`principalParts` 절대 금지**: 검증기에서 비허용으로 차단하고 `root` 필드를 모든 단어 필수로 강제합니다.
- **서지**: `HALOT`, `BDB`, `Joüon-Muraoka`, `Gesenius(GKC)`, `Waltke-O'Connor`.

### 5.2 로망스 고전 (`romance_es`, `romance_pt`)
- **`principalParts`, `root` 모두 생략**.
- **고어 철자 변이 정규화**: 고대 카스티야어(`fazer/hacer`, `non/no`, `e/y`, `ç/z`)·고전 포르투갈어(`hum/um`, `elle/ele`, `foy/foi`)는 렉시콘 매핑 시 고어 철자와 근대 표준 표제어를 연결해 두면 적중률이 크게 오릅니다.
- **라틴어 렉시콘과 시너지**: 라틴어 마스터 렉시콘을 먼저 구축해 두면, 로망스어 어원의 ①라틴어 어원형 단계 검증에도 참고 자산으로 활용할 수 있습니다.

### 5.3 고전 중국어 (`chinese` · 그룹 B)
- **완전 별도 스키마(그룹 B)**: `g, pos, lemma, pinyin, kr_reading, syntax, meaning, background, etymology, simplified` 10개 필드 고정 (`parse`, `gloss_kr`, `gloss_en`, `principalParts`, `root` 절대 금지).
- **단자(單字) 기반 렉시콘의 엄청난 효율**: 한문은 형태 변화(굴절)가 없으므로 `data/lexicons/lexicon-chinese.json`을 한자(번체 `g`) 기준으로 구축하면, **상위 1,500~2,000자만 확보해도 `삼국지연의` 120회 전체 글자의 90%+**에서 `pinyin`, `kr_reading`, `simplified`, `etymology`를 `@사전`으로 재사용할 수 있습니다! (단, 다독음자·품사전성자 예: `長`, `樂`, `行`, `爲`, `與`, `使`는 동음이의어 보호 목록으로 분리해 문맥상 AI가 `pinyin`/`meaning`을 직접 확정)
- **문언 허사 최소화**: `之, 乎, 者, 也, 矣, 焉, 哉, 於, 以, 而, 則, 乃, 遂, 亦` 등은 `background` 1문장, `syntax` 1~2문장으로 최소화.

---

## 6. 표준 운영 명령어 치트시트 & 과금 안전 수칙

### 자주 쓰는 명령어
```bash
# 1. 전체/특정 작품 진행률 확인 (무료, API 호출 0회)
node scripts/master_builder.mjs --status
node scripts/master_builder.mjs --status --work=meta

# 2. 드라이런 — 프롬프트/예상비용/렉시콘 힌트 사전 점검 (무료)
node scripts/master_builder.mjs --work=meta --book=1 --limit=4 --model=lite --dry-run

# 3. 마스터 렉시콘 무료 리빌드 (2~3권 완료마다 실행, API 호출 0회)
node scripts/build_greek_lexicon.mjs
# (라틴어 등 확장 시) node scripts/build_latin_lexicon.mjs

# 4. 유닛 테스트 검증 (프롬프트·검증기 수정 시 필수)
node --test scripts/test_master_builder.mjs

# 5. Batch API 50% 반값 제출 (항상 --model=lite + --max-aud + --monthly-cap-aud 명시)
GEMINI_API_KEY="$GEMINI_API_KEY_REAL" node scripts/master_builder.mjs \
  --work=iliad --book=16 --model=lite --batch-submit --max-aud=4.50 --monthly-cap-aud=15.00

# 6. Batch 상태 확인 (무료) 및 결과 수집 (수집 시 node --check + Atomic Write 자동 실행)
GEMINI_API_KEY="$GEMINI_API_KEY_REAL" node scripts/master_builder.mjs --batch-status
GEMINI_API_KEY="$GEMINI_API_KEY_REAL" node scripts/master_builder.mjs --batch-collect --monthly-cap-aud=15.00

# 7. 완료 즉시 Git 커밋 & 푸시 (1권/1배치 완료마다 필수)
git add data/<lang>/<work>/data-lines<Work><N>.js
git commit -m "Build <Work> Book <N> via gemini-3.1-flash-lite Batch (<saved>/<total> rows, A\$<cost>)"
git push origin main

# 8. [추천] 자동 순환 러너 (429 자동 대기·재시도 + 청크 분할 + 수집·Push + 무료 렉시콘 자동 갱신)
GEMINI_API_KEY="$GEMINI_API_KEY_REAL" node scripts/auto_roll.mjs \
  --work=iliad --book=18-24 --model=lite --monthly-cap-aud=15.00 \
  --chunk-rows=450 --pace-sec=45 --push
```

> **429 일시 제한 자동 복구**: `--batch-submit`은 기본적으로 `--wait-429`가 켜져 있어 Google의 10분 롤링 속도/지출예방 제한(`HTTP 429`)이 발생하면 `120초 → 240초 → 420초`(총 13분) 자동 대기 후 과금 없이 재시도합니다. 13분 뒤에도 지속되면 종료 코드 `42`와 멱등 재개 명령을 출력하고 안전 정지합니다.

### 절대 준수해야 할 과금 · 안전 수칙
1. **Batch 50% + 최저가 모델(`--model=lite`) 고정**: 특별한 고품질 시드 렉시콘 제작(Tier 1) 외에는 본문 대량 생산에 상위 모델이나 실시간 일반 API를 쓰지 않습니다.
2. **예산 브레이크 우회 금지**: `data/.cost-ledger.json`과 `data/.batch-jobs.json`의 예약 금액(×1.25)을 임의 삭제하거나 `--monthly-cap-aud`를 임의 상향하지 않습니다. 예약이 찼으면 먼저 완료된 Batch를 `--batch-collect`로 수거해 차액 예약을 반환받습니다.
3. **프로모션 만료 자동 감시**: `gemini-3.8-flash` 반값 특가(`$0.75/$3.75`)는 `2026-12-31 UTC` 종료이며 `getEffectiveModelPricing()`이 `2027-01-01`부터 정가(`$1.50/$7.50`)로 자동 전환합니다. 새 모델 출시 시 `MODELS` 테이블 단가를 공식 가격표 기준으로 먼저 갱신합니다.
4. **보안 & 무결성**: API 키는 절대 출력·로그·커밋하지 않으며, `shell.html`은 읽기 전용으로만 파싱합니다. `data/.cost-ledger.json`, `data/.batch-jobs.json`, `data/.review-notes.json`, `data/.build-progress.json`은 `.gitignore` 상태를 유지합니다.

---

## 7. 향후 제7의 신규 언어권(산스크리트어·고대영어·아랍어 등) 추가 체크리스트

새로운 언어권을 서재에 새로 추가할 때는 아래 6가지만 채우면 동일 파이프라인에 즉시 합류시킬 수 있습니다.

- [ ] **원문 데이터 & `shell.html` 메타 등록**: 퍼블릭 도메인 1차 사료 + `langGroup` 키 정의
- [ ] **스키마 & 특수 필드 정의**: 그룹 A/B 선택, 특수 필드(예: 산스크리트어 `dhātu` 어근 / 아랍어 삼자음 `root` / 고대영어 강변화 동사 4슬롯) 및 금지 필드 확정
- [ ] **지정 실명 서지(`NAMED_CITATIONS`) 등록**: 예) 산스크리트어 `Monier-Williams, Mayrhofer(EWAia), Whitney`, 고대영어 `Bosworth-Toller, OED, Hogg`, 아랍어 `Lane, Wehr, Lisān al-ʿArab, Wright`
- [ ] **기능어 목록 + 동음이의어 보호 목록 작성**: `is<Lang>FunctionWord()` 구현 및 `minSyntax=1, minBg=1` 배선
- [ ] **마스터 렉시콘 구축**: `scripts/build_<lang>_lexicon.mjs` + 최빈출 300~500어 Tier-1 선제작 → `data/lexicons/lexicon-<lang>.json`
- [ ] **회귀 테스트 & 10행 파일럿 통과**: `scripts/test_master_builder.mjs` 케이스 추가 후 10행 파일럿 통과율 ≥95% 확인 뒤 본량 Batch 개시
