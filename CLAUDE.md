# Unstolen — 고전 원문 학습 도구

> **브랜드는 Unstolen** (운영자 결정, 2026-12-15). 공개 페이지·제목·manifest·정책 문서의 서비스 이름은 Unstolen. "서재"는 앱 안의 책장(허브) 화면 이름으로만 쓴다(예: "서재로 가기"). 한국어 조사는 받침 있는 말로: Unstolen은/이/을.

고전·성경 1차 사료를 **단어별 문법 분석**과 함께 읽는 학습 웹앱. 사용자 중심·공부 중심이 원칙이다.
수익 목표: **광고(AdSense)는 하지 않는다**(운영자 결정 2026-12-15). 목표는 검색 유입 → Pro 구독(결제 수단 미정). 원문만 있는 장도 원문 자체가 내용이므로 색인·공개하고, 해설이 없어도 메모·내 번역은 열어 둔다.
운영자는 호주(멜버른) 거주, 한국어 사용자. **대화·주석·커밋 메시지는 한국어**로 한다.

> **화면(UI)을 만들거나 고치기 전에 `docs/DESIGN.md` 를 먼저 읽는다.** 색·버튼·이동 값은 그 문서만 따르고, 움직이는 견본은 `docs/design-sample.html` 이다. 새 모양이 필요하면 문서와 견본을 먼저 고친다.

## 1. 기술 스택 (확정)

- **프레임워크 없음.** 순수 HTML/CSS/JS, 빌드 단계 없음. Next.js/React/Vite로 갈아엎지 않는다.
- 메인 앱은 단일 파일 `shell.html` (약 820KB, 1만 2천 줄+). CSS·JS가 인라인이다.
- 원문 데이터는 `data/` 폴더의 `*.js` 파일들이며, 챕터를 열 때 `loadChapterData()`가 `<script>` 태그로 동적 로드한다. (`CHAPTER_DATA_IDS`가 변수명↔파일 매핑)
- 사용자 데이터(단어장·메모·내 번역·시험기록·큐)의 원본은 **브라우저 localStorage·IndexedDB**. 로그인하지 않아도 앱은 그대로 동작한다.
- 계정·동기화·결제만 서버가 맡는다: **Cloudflare Worker(`worker/`) + D1(`migrations/`)**, 결제는 Paddle. 규칙은 docs/sync-rules.md, 구조는 docs/backend.md. 정적 파일은 같은 Worker가 올린다(`wrangler.jsonc`).

## 2. 파일 구조

```
shell.html       메인 앱 (SPA형, 뷰 전환은 showView())
index.html       shell.html로 리다이렉트만 함 (SEO에는 불리 — 3단계에서 정리 대상)
about / privacy / contact / terms / refund / security .html   정책 페이지 6종 (배포 때 10개 언어판 생성)
manifest.json    PWA 매니페스트 (아이콘: img/icon-192.png, icon-512.png, icon-maskable-512.png)
fonts/           직접 올린 글꼴(woff2 조각 + OFL.txt, fonts/<묶음>.css). `node scripts/fetch_fonts.mjs` 로 다시 받는다. Google Fonts 요청 없음(2026-12-18). docs/font-licenses.md
sw.js            서비스 워커 "해제용". 예전 설치분 정리용이므로 **지우지 말 것**
data/            작품·권별 분석 데이터 *.js  (Claude Code가 직접 확인할 것)
worker/ migrations/   계정·동기화·결제 서버(Worker, D1 표 0001~0008). 배포는 운영자 확인 뒤
srs/             암기 점수 규칙(config.js·model.js). 고친 뒤 `node scripts/srs_inline.mjs` 로 shell.html 에 복사
i18n/            화면 문구 10개 언어 사전(§6 2단계 절차)
tests/ docs/     `npm test`(80개) · 규칙·검토·조사 문서(docs/research/ 에 수요·달력·수익 조사)
classics_data_generation_prompt.md   6개 작품 공통 데이터 생성 규격 (v5)
iliad_prompt_v6.md                   일리아스 전용 규격 (v6, 그리스어 전용)
```

## 3. 현재 작품·데이터 상태

| key | 작품 | 언어 | 비고 |
|---|---|---|---|
| iliad | 일리아스 | 그리스어 | 1·6·24권 등 일부 분석 완료, 24권 구성 |
| meta | 변신 이야기 | 라틴어 | 1·14권 데이터 |
| genesis | 창세기 | 히브리어 | 1장만 (히브리어는 RTL) |
| cid | 엘 시드의 노래 | 고대 카스티야어 | 1칸타르 |
| lusiadas | 우스 루지아다스 | 고전 포르투갈어 | 1권 |
| sanguo | 삼국지연의 | 문언문(중국어) | `gloss_kr` 대신 `meaning` 필드, 병음·훈음 있음 |

- 행 수 테이블은 `LINE_COUNTS`, 학습 가능 챕터는 `STUDY_CHAPTERS`, 작품 매핑은 `EXTRA_WORKS` / `VOCAB_LINE_SOURCES`.
- 행 객체 스키마: `{ ref, trans, words:[{ g, pos, lemma, principalParts?, parse, gloss_kr, gloss_en, syntax, background, etymology }] }`
  - `principalParts`는 동사에서 파생된 모든 형태(분사·부정사 포함)에 필수, 6슬롯 `–` 구분, 미상은 `(미상)`.
  - `ref`는 정확히 `작품명 권.행`. **앱이 ref 끝 숫자로 행을 식별**하므로 끝에 다른 글자를 붙이지 않는다.
  - 서술 필드(trans/syntax/background/etymology/gloss_kr)는 한국어 문장. 외국어는 삽입 용어로만.
- **새 데이터 생성은 반드시 위 두 프롬프트 파일의 규칙을 따른다.** 어원은 4요소·4문장 이상·실명 인용(LSJ/Chantraine/Beekes/Frisk), 쪽수·항목번호 날조 금지.
- 데이터는 AI 생성 초안이다. **정확성이 신뢰의 핵심**이므로 UI에서 "AI 생성 참고 해설"로 구분 표시한다(§5).

## 4. 앱 아키텍처 메모

- 단어 클릭 → `openSheet()` / `renderInfo(w, panel, el, block, memoKey, vocabCtx)`가 패널을 그린다.
- 행 렌더: `buildLines(linesArr, containerId, ...)` 안의 `fillLine()`. 내 번역 키는 `mytrans::<containerId>::<ref>`, 메모 키는 `memo::…`.
- 단어장: `localStorage.vocabData` = `{ workKey: { book: [ {ref,wIdx,g,lemma,pos,gloss_kr,parse,principalParts,…} ] } }`. 암기 상태 `vocabMemorized`, 시험 `quizSessions`.
- "정보 추가" 오버레이(`#aiOverlay`): 새 행 입력·AI 코딩·내보내기. 큐는 `localStorage.aiQueues`.
  - **원문 목록과 코딩 목록은 완전히 별개**다. 키: 코딩 `work:book`, 원문 `work:book|plain`. `qRestorePlain()`은 의도적으로 `return false` 처리했다(원문→코딩 자동 복사 금지). 되살리지 말 것.
  - 번호 격자 팝업은 `NumGrid()`. 하나/여러 개 전환은 제거했고, "처음 → 끝 클릭 시 사이 채움 / 선택칸 재클릭 시 해제" 한 가지 동작이다. 코딩 안 된 행(`unc`)은 초록색, "코딩 안 된 행 모두 선택" 버튼 있음. 판정은 `window.__aiIsCoded(n)` (plain 행은 코딩 안 된 것).
- 폰트는 작품별 클래스(`GREEK_FONT_CLASSES` 등)로 처리.
- **자동 코딩(`autoRun`)은 시작한 작품·권을 `RUN`으로 고정한다.** 실행 중 `S.book`/`S.storeKey`가 바뀌면 `moved()`가 감지해 즉시 멈추고 아무것도 저장하지 않는다. 실행 중에는 작품·권·행 선택칸을 잠근다(`.ai-running`). (과거 버그: 코딩 도중 권을 바꾸면 4권의 4행이 5권 4행으로 저장돼 5권 데이터 맨 앞에 끼어들었다.) 비동기 저장 코드를 새로 쓸 때는 `S.*`를 저장 시점에 다시 읽지 말고 시작 시점 값을 쓴다.

## 5. 최근 추가된 모듈 (shell.html 맨 아래)

`<style id="sj-patch-css">`, `<script id="sj-patch-js">`, `<script id="sj-layout-js">` 세 블록이 후반 추가분이다. 맨 위 `CFG` 객체에서 설정한다.

- **③ 학습 아웃풋**
  - 행마다 `❝ 인용·내보내기` 버튼: 범위 선택 → 인용 복사(`Hom. Il. 1.1–3` 형식, NFC 정규화), `.md`, `.docx`(외부 라이브러리 없는 무압축 ZIP 직접 생성, 2단 대역 표, 히브리어 RTL).
  - Anki: 단어장 첫 화면(전체)·챕터 화면(해당 챕터)에 `.tsv` / `.csv`. 열: 원문형, 원형, 품사·파싱, 주요형, 뜻, 예문, 예문 번역, 언어학 설명, Tags. Anki 가져오기 시 "HTML 허용".
- **④ 신뢰도·수익화**
  - 단어 패널을 "사전·형태 정보" / "AI 생성 참고 해설(통사·배경·어원)"로 시각 분리, 각 항목에 `내 해석으로 덮어쓰기`(키 `sjov::<memoKey>::<field>`).
  - 푸터: About & License / Privacy / Contact 링크, Ko-fi 버튼, 작품별 추천 도서(Amazon **검색 URL** + 제휴 태그, ASIN 날조 없음).
- `renderInfo`와 `fillLine`에 훅 한 줄씩(`SJ_decoratePanel`, `SJ_makeCiteBtn`)만 걸려 있다. 원본 로직은 건드리지 않았다.

**배포 전에 사람이 채워야 하는 값**
1. `CFG.kofi` (Ko-fi 주소), `CFG.amazonTag` (Amazon Associates 태그. 가입 가능 여부는 운영자가 직접 확인)
2. `contact.html`의 이메일
3. `about.html`의 원문 출처/판본 표(`[확인]` 표시 칸)

## 6. 로드맵 (이 순서, 한 번에 하나씩)

> 원칙: **1단계 ①~④를 하나씩, 이번 주 안에 배포 버튼부터 누른다.** 전부 한꺼번에 하지 않는다.

### 1단계 — 인프라 & 검색 등록
1. **지금 배포: GitHub Pages** (`.github/workflows/pages.yml` 이 `scripts/build_public.mjs` 로 public/ 만 올림. 저장소 Settings → Pages → Source = GitHub Actions, 도메인은 Actions 변수 SITE_URL). Cloudflare Pages 로 옮길 때는 빌드 명령 `node scripts/build_public.mjs`, 출력 디렉터리 `public`, 환경 변수 `SITE_URL`=실제 도메인. 이 스크립트가 공개 파일만 모으고 robots.txt·sitemap.xml·canonical 을 만든다(저장소 루트를 그대로 올리면 BUSINESS.md·CLAUDE.md·scripts/ 가 공개된다). 공개 목록을 바꿀 때는 스크립트의 PAGES/FILES/DIRS 를 고친다
2. 개인 도메인 연결, HTTPS 강제
3. Cloudflare 무료 봇 차단 활성화 (Bot Fight Mode 등 무료 범위 안에서). 정상 검색봇(Googlebot)이 막히지 않는지 반드시 확인
4. `sitemap.xml`, `robots.txt` 작성 → Google Search Console 등록·사이트맵 제출
5. ~~Google AdSense 승인 신청~~ — 하지 않기로 함(2026-12-15). 아래 문장은 기록용. (정책 페이지 3종 선행 완료). 정산 계좌는 호주 AUD 계좌 연결 — 지급 통화·세금 정보 요건은 AdSense 안내를 직접 확인할 것
- **알려진 장애물:** 현재 SPA + 인라인 데이터 + `index.html` 리다이렉트 구조라 크롤러가 볼 URL이 거의 없다. 사이트맵에 넣을 **정적 URL 생성**이 사실상 선행 과제다(3단계 "SEO 정적 페이지"와 연결). AdSense 승인에도 불리할 수 있다.
- `sw.js`(해제용)와 `manifest.json`의 `start_url`·아이콘 경로가 배포 경로에서 깨지지 않는지 확인.

### 2단계 — 콘텐츠 & 다국어 확장
- 작품 추가 순서: **성경 전체(SBLGNT 헬라어 · OSHB 히브리어) → 삼국지(한문) → 변신 이야기(라틴어) → 엘 시드 → 우스 루지아다스**
  - 새 언어/작품마다 먼저 **데이터 생성 프롬프트 규격**(신약 헬라어·히브리어 성경용)을 만들고, `WORKS_WITH_*`, `LINE_COUNTS`, `STUDY_CHAPTERS`, `VOCAB_LINE_SOURCES`, 폰트 클래스에 등록한다.
  - **라이선스:** SBLGNT(SBL & Faithlife)와 OSHB의 현재 이용 조건을 **직접 확인**하고 `about.html`에 출처·조건을 정확히 적는다. 확인 전에 추측으로 적지 않는다.
- **화면 문구 번역 ✓(2026-12-15)**: ko·en·zh-Hans·zh-Hant·es·pt·ru·de·fr·it. shell.html 문구는 한국어 그대로 두고, `sj-i18n-boot`(머리)가 `?lang=` → `localStorage.uiLang` → 브라우저 언어 순으로 고른 뒤 `i18n/<언어>.js` 를 읽고, `sj-i18n-js`(끝)가 그려진 글자를 사전으로 바꾼다(원문·번역·해설 칸은 안 건드림). 메뉴 ⋯ 맨 위에 언어 선택. **UI 문구를 새로 넣거나 바꾸면** `node scripts/i18n_harvest.mjs`(→ `i18n/keys.json`) → 빠진 키를 `i18n/<언어>.json` 9개에 채움 → `node scripts/i18n_build.mjs`(→ `.js`, 자리표시 `{n}` 검사) → 셋 다 커밋. 숫자 뒤에 붙는 조각(" words")은 서양어에서 앞 공백, 순수 단위("개")는 빈 문자열.
- **정책 페이지·표지 설명 번역**: about·privacy·contact·terms·refund·security 는 배포 때 `build_public.mjs` 가 `/<언어폴더>/about.html` 등으로 번역판을 만든다(문단 단위 사전 `i18n/pages/<언어>.json`, 없으면 앱 사전). **정책 페이지 문구를 바꾸면** `node scripts/i18n_harvest_pages.mjs`(→ `i18n/keys-pages.json`·`keys-covers.json`) → 바뀐 문단을 `i18n/pages/<언어>.json` 9개에 채움. 빌드가 한국어가 남은 페이지를 경고한다. 표지 설명(`img/covers/covers.js` 의 작품명·그림 제목·화가·연대·소장처)은 앱 사전 `i18n/<언어>.json` 에 넣는다 — **표지를 새로 넣으면** 같은 스크립트로 `keys-covers.json` 을 다시 만들고 빠진 것을 채운다. 언어 폴더: zh-Hans→`zh`, zh-Hant→`zh-hant`, 나머지는 코드 그대로(`build_seo_pages.mjs`·`build_public.mjs`·shell.html `PDIR` 이 같아야 함).
- 한국어 용어: "성경 히브리어"(성서 아님). 중국어 고전 문어는 한국어로 "한문"(운영자, 2026-12-21: 한자문어 → 한문), 언어 칸 큰 이름은 번체 "漢文"(운영자, 2026-12-21: 漢字文語 → 漢文). 하위 갈래는 "한문(문언문)"·"한문(백화문)", 한국 갈래는 "한국 한문"(韓國漢文).
- 다국어 URL 분리: `/ko/`(기본), `/en/`, `/es/`, `/pt/`, `/ja/`, `/de/`. UI 문구와 해설 언어를 분리하고 `hreflang`을 단다. 해설 데이터는 언어별로 따로 생성(번역본은 정확성 검수 표시).

### 3단계 — 시각화 & 바이럴
- `graph.json` 기반 핵심 고전·성경 개념 연결망 시각화 페이지 (Claude Code graphify 스킬 사용). 별도 정적 페이지로 추가, 메인 앱은 건드리지 않는다.
- SEO 정적 페이지 ✓(2026-12-15): `scripts/build_seo_pages.mjs`가 배포 때 `/library/`, `/<작품>/`, `/<작품>/<권>/` 를 만든다(build_public.mjs 가 부름, sitemap 포함). 작품 목록은 `data/catalog.json` — **작품·권을 새로 등록하면 `node scripts/dump_catalog.mjs`(헤드리스 Edge로 shell.html 의 실제 목록을 읽음)를 다시 돌려 커밋**. 원문만 있는 장도 색인한다(광고 없이 검색 유입이 목표 — 운영자 결정). 사이트맵은 `sitemap.xml`(색인) → `sitemap-core.xml`(앱·정책·목록·작품·각 작품 첫 장) + `sitemap-chapters.xml`(나머지 장). 장 단위 정적 페이지가 없는 8개 언어의 `/<언어>/<작품>/<권>/` 은 `public/_redirects` 가 그 언어 앱으로 302. 정적 페이지에서 앱으로 JS 자동 이동은 아직 넣지 않았다(구글은 JS를 실행해 리디렉션으로 보고 정적 주소가 색인에서 빠질 수 있음 — 운영자 결정 대기, 2026-12-16).
- 1~2월 신학기 시즌에 맞춰 레딧(r/latin, r/AncientGreek, r/languagelearning)과 15초 화면 녹화 숏폼(틱톡·릴스) 홍보. 각 커뮤니티의 자기홍보 규칙을 먼저 읽을 것.

### 4단계 — Pro 유료 플랜 (일 방문자 1,000명 돌파 **후** 도입)
- 가격은 BUSINESS.md 3단계 구독 표를 따른다(전체 서재 월 US$5.99 / 연 $55, 통화별 가격, Paddle). 2026-12-21 확정
  1. PC·아이패드·폰 클라우드 동기화 (Cloudflare Workers + D1, 현재 localStorage 키들을 서버로 — feat/backend-payment 브랜치) — **동기화·계정 규칙은 docs/sync-rules.md** (Pro는 누를 것 없이 자동, 서버와 맞춘 자료는 이 기기에서 지우고 서버에 없는 것만 기기에 남김, 닉네임 = 겹치지 않는 아이디, 개발자 계정 DEV_CODE)
  2. 출판용 대역 PDF/Word 조판 (③의 .docx 내보내기를 확장)
  3. 내 전자책(EPUB/PDF) 업로드 리더기
  4. 100% 광고 제거
- 광고는 학습 화면에 넣지 않는다. 무료층의 정적 SEO 페이지 하단 위주.

## 7. 작업 규칙 (Claude Code용)

- **기존 기능을 깨지 않는다.** `shell.html`은 거대한 단일 파일이다. 수정은 `str_replace`로 정확한 부분만, 고유 문자열인지 확인하고 한다. 통째로 다시 쓰지 않는다.
- 수정 후 인라인 스크립트 문법 검사(주석 제거 후 `node --check`), 가능하면 브라우저로 실제 동작 확인.
- 새 기능은 가능한 한 `sj-patch-*` 블록 쪽에 모으고, 원본 로직에 거는 훅은 최소로.
- localStorage 키를 바꾸거나 스키마를 바꿀 때는 **마이그레이션**을 같이 쓴다(사용자 단어장·메모가 날아가면 안 됨). 백업 내보내기/가져오기 기능과 호환 유지.
- 데이터에서 날조 금지: 서지 쪽수·항목번호, 존재 불확실한 PIE 재구, 가짜 ASIN/URL.
- 외부 요청은 최소로 유지한다(개인정보 최소). 오프라인 동작은 설계 기준이 아니다 — 앱은 온라인이 기준이고, 오프라인·모바일 앱은 BUSINESS.md "나중에 할 일"로 미뤘다(운영자 2026-12-25). 서버에는 사람이 남긴 기록만 올리고 정적 데이터·정보 추가 행(userLines)은 올리지 않는다(docs/sync-rules.md). AdSense·Analytics를 붙이면 `privacy.html`을 같이 갱신한다.
- 접근성·모바일: 기존이 폰 하단 시트(`word-sheet`) 기준으로 설계돼 있다. 새 UI도 모바일 먼저.
- **화면(UI)·디자인을 바꿀 때마다**(운영자 2026-12-25): 데스크톱(1280)·태블릿(768)·휴대폰(360, 좁은 것은 320) 폭에서 확인한다. 보고하기 전에 따로 둔 검토 서브에이전트가 화면을 한 번 더 본다. 보고에는 세 폭의 화면 사진을 붙인다. 이 확인 없이 디자인 변경을 끝내지 않는다.
- 한국어 UI 문구는 짧고 담백하게. 설명 문구를 늘어놓지 않는다(운영자가 정보 추가 화면의 안내문을 의도적으로 걷어냈다).

## 8. 열린 질문 (운영자에게 확인할 것)

- `data/` 폴더의 실제 파일 목록과 각 작품 데이터의 판본·출처
- 도메인명, Ko-fi 계정, Amazon Associates 가입 가능 여부
- OSHB·SBLGNT 사용 시 `about.html`에 넣을 정확한 표기 문구
- 다국어 확장 시 해설 번역을 누가/어떻게 검수할지

## 9. 데이터 자동화 파이프라인 & Claude Code 슬래시 명령 (2026-12 구축)

- **2단계 데이터 폴더 구조 (`data/<lang>/<work>/`)**: `data/greek/<work>/`, `data/latin/<work>/`, `data/hebrew/<work>/`, `data/spanish/<work>/`, `data/portuguese/<work>/`, `data/hanmun/<work>/`, 그리고 공통 사전 `data/lexicons/lexicon-<lang>.json`으로 정리되어 있다. (`shell.html`의 `resolveDataUrl(fileId)` 및 `scripts/master_builder.mjs`의 `getWorkDataDir(work)`가 자동 매핑하며, `window.__RAW_CHAPTER_DATA[fileId]` 및 `localStorage` 키는 기존과 100% 동일.)
- **일리아드 전권 100.0% (15,642/15,642행) 완결**, 오뒷세이아·헤로도토스 진행 중. 상세 다국어 구축 표준 매뉴얼은 `WORKFLOW.md`, 사업 계획서는 `BUSINESS.md` 참고.
- **무료 마스터 렉시콘**: `data/lexicons/lexicon-greek.json` (7,195 표제어 · 2,008 동사 6슬롯 · 27,777 비모호 어형 매핑). 2~3권 완료마다 `node scripts/build_greek_lexicon.mjs`로 무료 확장.
- **방식 1 — 추가 API 과금 A$0 직접 채우기 (Claude Code / Antigravity 자체 할당량 활용)**:
  - 슬래시 명령: `/fill odyssey` (`.claude/commands/fill.md`), `/status`, `/lexicon`
  - 헬퍼 스크립트: `scripts/direct_fill.mjs` (`--next`로 미완성 20행 + `[고정기능어]`·`[사전보유]` 힌트 추출 → 초압축 JSON 직접 작성 → `--apply=- --push-on-book`으로 정식 스키마 복원·검증·`node --check`·Atomic Write·권 완료 시 자동 `git push`).
  - **초압축 규칙**: 고정 기능어 45어군은 `{"g","k","s"}` 3키만 출력, `[사전보유]` 단어는 `"et":"@"`(동사는 `"pp":"@"`) 1글자만 출력해 AI 출력 토큰을 4~5배 절감한다.
- **방식 2 — Gemini Batch API 50% 반값 대량 자동화 (유료 API 키 사용 시)**:
  - `scripts/master_builder.mjs` (v4.1: `gemini-3.1-flash-lite` Batch 50%, 실측 약 A$0.00086/행, 5중 과금 방어막, `--wait-429` 자동 대기·재시도) + `scripts/auto_roll.mjs` (청크 분할 자동 순환 + 즉시 `git push`).
  - 검증 스위트: `node --test scripts/test_master_builder.mjs` (전 항목 통과 필수).


## 10. 바꿀 때마다 확인하는 표 — 모든 공개 페이지 × 10개 언어 (운영자 지시 2026-12-16)

> 원칙: **어떤 업데이트든 한국어 한 곳만 고치고 끝내지 않는다.** 아래 "공개 면"과 10개 언어(ko·en·zh-Hans·zh-Hant·es·pt·ru·de·fr·it)에 같이 반영됐는지 확인하고, 빠진 곳이 있으면 그 자리에서 채운다. 언어 폴더: zh-Hans→`zh`, zh-Hant→`zh-hant`, 나머지는 코드 그대로(ko는 뿌리 경로).

### 10.1 공개 면 (사용자·검색엔진이 보는 곳)
| 면 | 파일·생성 | 언어 |
|---|---|---|
| 앱 화면 | `shell.html` + `i18n/<언어>.js` (sj-i18n-boot/sj-i18n-js) | 10개 |
| 정적 장 페이지 `/<작품>/<권>/` | `build_seo_pages.mjs` — JS가 되면 **같은 주소에서 앱으로 바뀜**(`window.__SJ_STATIC`, 리디렉션 아님) | ko·en만 장 단위 |
| 정적 작품 목록·작품 페이지 | `build_seo_pages.mjs` | 10개 |
| 정책 페이지 6종(about·privacy·contact·terms·refund·security) | 원본 한국어 + `build_public.mjs` 가 `/<폴더>/` 언어판 생성, 공통 스타일 `policy.css` | 10개 |
| 표지 그림·설명 | `img/covers/covers.js` → 서재 표지 캡션 + about 표지 출처 표 | 10개 |
| 사이트맵·리디렉션 | `sitemap.xml`(색인) → `sitemap-core.xml`·`sitemap-chapters.xml`, `_redirects`, `robots.txt` | — |
| 빠른 검색 색인 | `build_search_index.mjs` → `data/<언어>/<작품>/_search.js`. build_public 이 배포 때 public/ 에 새로 만든다(로컬 파일은 gitignore, 없으면 앱이 원문을 직접 읽음). 검색은 '이 작품'이 기본, '전체'는 눌렀을 때만 | — |

### 10.2 무엇을 바꿨나 → 같이 할 일
- **앱 화면 문구(버튼·안내·메뉴)**: `node scripts/i18n_harvest.mjs` → 빠진 키를 `i18n/<언어>.json` 9개에 채움 → `node scripts/i18n_build.mjs`(빠진 키 0 확인). 번역은 짧게 — 메뉴 글자가 길면 휴대폰 머리말이 넘친다(프랑스어 "Aller à la Bibliothèque" 때문에 ⋯ 메뉴가 잘린 적 있음).
- **정책 페이지 문구**: 한국어 원본 수정 → `node scripts/i18n_harvest_pages.mjs` → 바뀐 문단을 `i18n/pages/<언어>.json` 9개에 채움. 브라우저 스크립트가 쓰는 낱말(예: '퍼블릭 도메인')은 앱 사전 `i18n/<언어>.json` 에도 있어야 한다. 정책 페이지 머리말·꼬리말·글꼴은 6개가 같아야 하며 스타일은 `policy.css` 에서만 고친다(인라인 `<style>` 금지).
- **표지**: 위키미디어 공용 **Public domain·CC0만**. 노출이 많은 그림 금지(복음주의 개신교 서비스 — 예: 모로 「아가」 교체함). 한 화가에 몰리지 않게(티소 21권 몰림이 문제였음), 너무 어두운 그림 피함. 넣은 뒤 `node scripts/i18n_harvest_pages.mjs` 로 `keys-covers.json` 을 다시 만들고 작품명·그림 제목·화가·연대·소장처를 9개 언어에 채움. 두 책이 같은 이미지 파일을 가리키지 않는지 확인.
- **작품·권 추가**: CLAUDE.md §2단계 등록 → `node scripts/dump_catalog.mjs` → `data/catalog.json` 커밋. 표지·about 출처 표 행(+번역)·작품명 번역(9개 언어)을 같이 넣는다. 아마존 검색어 표는 `node scripts/build_aff_q.mjs`(매장 나라 언어로 검색, shell.html 의 AFF_Q 를 다시 씀).
- **CSS·레이아웃**: 10개 언어 × 폭 320·360·390에서 `document.documentElement.scrollWidth` 가 폭을 넘지 않는지 ui-shot 으로 잰다(프랑스어·독일어·영어가 가장 김). 정책 페이지도 휴대폰에서 표가 세로로 쌓이는지 본다.
- **shell.html 의 주소·`<head>`·언어 처리**: 정적 장 페이지 부팅을 확인 — `/iliad/1/` 와 `/en/iliad/1/` 를 로컬 서버로 열어 ① 같은 주소에 앱 읽기 화면 ② canonical·hreflang 이 정적 페이지 것 ③ 다른 화면으로 가면 `shell.html?lang=…` ④ 페이지 오류 없음. 앱의 상대 경로(`data/` `i18n/` `img/`)는 정적 페이지가 넣는 `<base>` 기준으로 풀린다.
- **용어**: 한국어 용어를 바꾸면 shell.html·`build_seo_pages.mjs`(LANG_ORDER·hanKr 등)·`dump_catalog.mjs`·`data/catalog.json`·9개 사전의 **키 이름**까지 같이 바꾼다(키가 바뀌면 번역이 끊긴다).

### 10.3 배포 전·후 확인
- 배포 전: `SITE_URL=https://unstolenclassics.com node scripts/build_public.mjs` — "번역 없는 문구"·"한국어가 섞인" 경고 0, 파일 수 20,000 미만, 사이트맵 수 확인. shell.html 을 고쳤으면 `node .claude/skills/shell-patch/scripts/check-inline.cjs shell.html`.
- 배포 후(Cloudflare 2~3분): `/sitemap.xml`(sitemapindex), `/<폴더>/about` 등 정책 54쪽 200, `/es/iliad/1/` → 302 앱, `/ko/iliad/1/` → 301 뿌리, 없는 주소 404. User-Agent 는 `SiteCheck/1.0 (generic client)`.
