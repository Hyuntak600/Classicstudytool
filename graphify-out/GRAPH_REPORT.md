# Graph Report - Classicstudytool  (2026-12-14)

## Corpus Check
- 55 files · ~189,386 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 3 file(s) not represented in the graph (top: (none) 2, .example 1)

## Summary
- 1406 nodes · 2695 edges · 108 communities (84 shown, 24 thin omitted)
- Extraction: 93% EXTRACTED · 7% INFERRED · 0% AMBIGUOUS · INFERRED: 178 edges (avg confidence: 0.81)
- Token cost: 1,327,379 input · 0 output

## Community Hubs (Navigation)
- 한문 원문 빌더
- 명화 배경 고르기
- 읽기 화면 시트·메모
- 마스터 빌더 Gemini 호출
- 인용·Anki 내보내기
- Gemini 자동 코딩 설정
- 화면 구성 요소 CSS
- 사용자 줄 저장소(IndexedDB)
- 권 칸 색·표지·저자 패치
- 정보 추가 가져오기
- 인라인 문법 검사
- 번호 격자·드롭다운
- 정보 추가 오버레이
- 표지 기본값·편집
- 나란히 보기
- 빌더 과금·배치 관리
- 빌더 테스트·프롬프트
- 무과금 직접 채우기 스크립트
- 정책 페이지·외부 요청
- 패치 규칙·확인 스킬
- 채우기 운영 루프
- 그리스·라틴 판본 출처
- 챕터 로드·화면 전환
- 단어 시험
- 북마크 모아보기
- Perseus TEI 대조
- 행 검증·일괄 처리
- 데이터 작성 절대 원칙
- 자동 순환 롤러
- 그리스어 렉시콘 빌더
- 백업·동기화
- 암기 표시·카드
- about 출처 표
- 허브 언어 칸·나선
- AI 코딩 변경 비교
- 에이전트 릴레이
- 코딩 큐 상태
- 행 번호 이동
- 생성 규격 불러오기
- 권 격자·추가 챕터
- 고전 스킨 테마
- 비용 절감 전략
- 슬래시 명령·A$0 원칙
- 스크린샷 도구
- PWA 매니페스트
- 자동 코딩 실행
- 데이터 파일 로딩
- 단어장 데이터·이관
- 간격 반복(SRS)
- 성경·신약 라이선스
- 사업 계획
- 스키마 그룹 A·B
- 출처 조사·커버리지
- 표지 그림 받기
- 행 렌더 가상화
- 카드 복습 화면
- 정보 추가 CSS
- 빠른 검색·북마크
- 메모 모아보기
- 언어별 렉시콘 확장
- 빌더 안전장치
- 스페인어·CC BY-SA 출처
- 채우기 사전 점검
- 사용자 챕터 등록
- 메모 키·ref 해석
- 단어 범위 고르기
- 표지 관리 흐름
- 데이터 깨짐 검사
- 배포 전 점검
- 언어 서가 만들기
- 로드맵·배포 값
- 단어 필드 규칙
- 뷰 이동 기록
- 시험 기록
- 어원·서지 규칙
- 베타코드 입력
- 성경 작품 판별
- 디자인 미리보기
- 배경 그림 설정
- 편명·독음 표
- 화면 크기·확대
- 작은 묶음 81
- 작은 묶음 82
- 작은 묶음 83
- 작은 묶음 84
- 작은 묶음 85
- 작은 묶음 86
- 작은 묶음 87
- 작은 묶음 90
- 작은 묶음 91
- 작은 묶음 92
- 작은 묶음 93
- 작은 묶음 94
- 작은 묶음 95
- 작은 묶음 96
- 작은 묶음 97
- 작은 묶음 98
- 작은 묶음 100
- 작은 묶음 101
- 작은 묶음 102
- 작은 묶음 103
- 작은 묶음 104
- 작은 묶음 105
- 작은 묶음 106

## God Nodes (most connected - your core abstractions)
1. `loadChapterData` - 33 edges
2. `STUDY_CHAPTERS` - 31 edges
3. `showView` - 28 edges
4. `autoRun` - 24 edges
5. `runBuild()` - 23 edges
6. `GNT_BOOKS 신약·70인역·호메로스·헤로도토스 등 원문 책 목록` - 23 edges
7. `runBatchCollect()` - 22 edges
8. `loadChapterState()` - 20 edges
9. `runBatchSubmit()` - 20 edges
10. `WikisourceSectionParser` - 19 edges

## Surprising Connections (you probably didn't know these)
- `Hard 차단 / Soft 저장 검증` --semantically_similar_to--> `fill_precheck.mjs 사전 점검`  [INFERRED] [semantically similar]
  scripts/README.md → .claude/commands/data-fill.md
- `A$0 초압축 직접 채우기 표준 루프` --semantically_similar_to--> `/fill 무과금 직접 채우기 자동 루프`  [INFERRED] [semantically similar]
  AGENTS.md → .claude/commands/fill.md
- `autoRun RUN / moved() 고정 패턴` --semantically_similar_to--> `autoRun RUN 고정 (moved() 감지)`  [INFERRED] [semantically similar]
  .claude/skills/shell-patch/SKILL.md → CLAUDE.md
- `2단계 콘텐츠 & 다국어 확장` --conceptually_related_to--> `원문 출처·라이선스 표 (2026-12-13 확인)`  [INFERRED]
  CLAUDE.md → .claude/skills/source-audit/references/licenses.md
- `열린 질문 (출처·도메인·Ko-fi·검수)` --semantically_similar_to--> `미확인 출처 (엘 시드·삼국지) 및 AI 생성물 라이선스 미정`  [INFERRED] [semantically similar]
  CLAUDE.md → .claude/skills/source-audit/references/licenses.md

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **A$0 직접 채우기 사이클 (추출→작성→점검→적용→푸시)** — _claude_commands_data_fill_data_fill_command, _claude_commands_fill_fill_command, _claude_commands_goal_goal_command, scripts_direct_fill, _claude_commands_data_fill_fill_precheck, _claude_commands_lexicon_lexicon_greek_json [EXTRACTED 0.95]
- **멀티 에이전트 충돌 방지 (담당 기록·워크트리)** — _claude_commands_work_split_work_split_command, work_claims_work_claims_registry, _claude_commands_work_split_git_worktree, _claude_commands_goal_cst_herodotus_worktree, herodotus_progress_herodotus_progress_log [INFERRED 0.85]
- **shell.html 안전 수정 절차** — _claude_skills_shell_patch_skill_shell_patch_skill, _claude_skills_shell_patch_skill_check_inline_cjs, _claude_skills_ui_shot_skill_ui_shot_skill, _claude_skills_shell_patch_skill_sj_patch_blocks, _claude_skills_shell_patch_skill_storage_keys_migration [EXTRACTED 0.95]
- **토큰·비용 절감 4대 기둥** — workflow_master_lexicon, workflow_two_tier_model, workflow_function_word_minimization, workflow_minified_json, workflow_batch_cost_guard [EXTRACTED 1.00]
- **렉시콘 구축·확장 파이프라인** — workflow_build_lang_lexicon, workflow_lexicon_json, scripts_master_builder, workflow_lexicon_compound_loop, workflow_source_priority [INFERRED 0.85]
- **단어 필드 품질 규격 (principalParts·syntax·etymology·실명 인용)** — classics_data_generation_prompt_principal_parts_rule, classics_data_generation_prompt_syntax_formal_notation, classics_data_generation_prompt_etymology_four_elements, classics_data_generation_prompt_named_citation_rule, iliad_prompt_v6_etymology_rule [INFERRED 0.85]
- **정책 페이지 묶음 (AdSense 심사용 공통 내비게이션)** — about, privacy, contact, terms, refund, security [INFERRED 0.85]
- **표지 관리 파이프라인 (covers.html → covers.js → fetch_covers.mjs → about 표지 출처)** — covers, img_covers_covers, covers_fetch_covers_script, about_cover_credits_table, covers_wikimedia_commons_api [EXTRACTED 1.00]
- **호주 소비자법 검토 대기 법률 초안** — terms, refund, security, terms_australian_consumer_law [EXTRACTED 1.00]
- **Chapter data dynamic loading flow** — shell_chapter_data_ids, shell_loadchapterdata, shell_loadchapterscript, shell___raw_chapter_data [INFERRED 0.85]
- **Per-language font class system** — shell_greek_font_classes, shell_latin_font_classes, shell_chinese_font_classes, shell_hebrew_font_classes, shell_loadfontgroup [INFERRED 0.85]
- **Vocab study and quiz flow** — shell_view_vocab, shell_vocab_range_modal, shell_vocab_flash_modal, shell_vocab_quiz_setup, shell_view_vocab_quiz_session, shell_quizsessions [INFERRED 0.75]
- **Painting/gallery visual system** — shell_bgart, shell_art_peek, shell_artpicker, shell_artview, shell_gallery_wall, shell_painted_covers [INFERRED 0.85]
- **Info-add overlay UI** — shell_ai_overlay_css, shell_ai_steps, shell_ai_prog, shell_ai_pick_sticky, shell_ai_size_tokens, shell_mac_ng, shell_ai_unsaved_dock [INFERRED 0.85]
- **Layered theme token overrides** — shell_dark_theme, shell_classic_skin_v3, shell_gilt_upgrade, shell_refine_soft, shell_color_60_30_10 [INFERRED 0.85]
- **챕터 데이터 로딩 파이프라인** — shell_loadchapterdata, shell_loadchapterscript, shell_loadscriptfile, shell_resolvedataurl, shell_normalizechapterdata, shell_mergeuserlines [EXTRACTED 1.00]
- **내 수정 행 저장소 (IndexedDB+localStorage 폴백)** — shell_loaduserlines, shell_saveuserlines, shell___ulflush, shell___ulboot, shell___ulimport, shell_idb_classicsuserdata [EXTRACTED 1.00]
- **작품·책 레지스트리** — shell_heb_books, shell_gnt_books, shell_han_works, shell_rom_works, shell_chapter_data_ids, shell___data_work_dirs [INFERRED 0.85]
- **Flashcard memorization + SRS review flow** — shell_openvocabflashmodal, shell_renderflashmodalcard, shell_flashrate, shell_ratesrs, shell_orderbysrs, shell_setvocabmemdir, shell_getvocabmemdirs [EXTRACTED 1.00]
- **Lazy line hydration rendering pipeline** — shell_buildlines, shell_fillline, shell_hydrate, shell_dehydrate, shell_pump, shell_refreshcaches, shell___lineapi [EXTRACTED 1.00]
- **Scroll anchoring during panel/translation toggles** — shell_keepanchored, shell_holdviewforcollapse, shell_anchorfirstvisiblerow, shell_anchorreadingline [INFERRED 0.85]
- **단어장 시험 세션 흐름** — shell_startquizsession, shell_renderquizquestion, shell_gradeanswer, shell_finishquizsession, shell_stopquizsession [EXTRACTED 1.00]
- **localStorage 백업/복원 파이프라인** — shell_collectbackupdata, shell_exportalldata, shell_importalldata, shell_mergestored, shell_snapshotls, shell_restorels [EXTRACTED 1.00]
- **새 권 자동 등록·표시** — shell_extra_works, shell_study_chapters, shell_addextrachapter, shell_rebuildbookgrid, shell_buildbookgrid, shell_markbookswithfiles, shell_openbookfromfile [INFERRED 0.85]
- **Side-by-side split view lifecycle** — shell_enter, shell_layout, shell_setside, shell_exit, shell_placeline, shell_savesplit [EXTRACTED 1.00]
- **Scroll-driven background painting with per-line-range sections** — shell_gallery, shell_updatebgart, shell_updatesectionart, shell_showsection, shell_apply, shell_openartsettings [EXTRACTED 1.00]
- **AI queue input cleanup (line-number strip, quote moving, split/merge)** — shell_qleadstrip, shell_qleadquotenum, shell_qquotenumjoin, shell_qquoteonlyjoin, shell_qfixquotes, shell_qsplit, shell_qmerge [INFERRED 0.85]
- **Gemini auto-coding pipeline** — shell_autorun, shell_dorow, shell_dobatch, shell_gemcall, shell_gemacquire, shell_checkline, shell_commitrow [EXTRACTED 1.00]
- **Data file export and backup flow** — shell_doexpdl, shell_exportbuild, shell_adoptexported, shell_bkpush, shell_rotatemine, shell_bkstore [EXTRACTED 1.00]
- **Cmd+K quick search** — shell_openquicksearch, shell_peekchapter, shell_runqs, shell_pickqs, shell_qsnorm [EXTRACTED 1.00]
- **인용·.md·.docx 내보내기 흐름** — shell_sj_openexport, shell_getrows, shell_citeof, shell_docxblob, shell_zip, shell_download [EXTRACTED 1.00]
- **권 칸 분석 진행도 표시** — shell_cvall, shell_cvgrid, shell_cvcovers, shell_cvof, shell___coverage [EXTRACTED 1.00]
- **Unstolen 홈: 접기·카메라·황금비 디자인** — shell_sj_patch_unstolen_css, shell_sj_patch_unstolen_js, shell_sj_patch_ux_js, shell_uv_open, shell_glide [EXTRACTED 1.00]

## Communities (108 total, 24 thin omitted)

### Community 0 - "한문 원문 빌더"
Cohesion: 0.05
Nodes (58): build_daodejing(), build_houhanshu(), build_hunminjeongeum(), build_jingbirok(), build_lunyu(), build_mengzi(), build_samguksagi(), build_samgukyusa() (+50 more)

### Community 1 - "명화 배경 고르기"
Cohesion: 0.06
Nodes (33): act() art dialog click handler, apply() art choice to GALLERY, Painting peek mode (#artDock/#artPeekBtn/body.art-peek), localStorage 'artChoice', artOf(), Art picker (#artPicker/.art-opt), localStorage 'artSections', Painting full-view (#artView) (+25 more)

### Community 2 - "읽기 화면 시트·메모"
Cohesion: 0.08
Nodes (41): __flushPendingSaves, __pendingSaves, anchorFirstVisibleRow, anchorReadingLine, autoGrowMemoBox, Chinese font classes (cfont-*), closeRowPanel, closeSheet (+33 more)

### Community 3 - "마스터 빌더 Gemini 호출"
Cohesion: 0.06
Nodes (37): BATCH_JOBS_PATH, bookBundleCache, BUILD_PROGRESS_PATH, buildGenerateContentBody(), calcCallCost(), callGeminiOnce(), COMPACT_WORD_KEY_MAP, COST_LEDGER_PATH (+29 more)

### Community 4 - "인용·Anki 내보내기"
Cohesion: 0.08
Nodes (35): addAnki(), ankiDownload(), ankiRows(), BOOKS 추천 도서 검색어, buildLine(), CFG (kofi, amazonTag, amazonHost), citeOf(), copyText2() (+27 more)

### Community 5 - "Gemini 자동 코딩 설정"
Cohesion: 0.08
Nodes (37): aiGem, aiGemDay, autoStop, bgDelay, GEM_ETY, GEM_ETY_ALIAS, GEM_GREEK, GEM_ROUTE (+29 more)

### Community 6 - "화면 구성 요소 CSS"
Cohesion: 0.08
Nodes (36): book-grid component, Bookshelf / shelf accordion component, controls-row toolbar, info-panel (word detail panel), jump-nav (50-line jump navigation), memo-box (per-word memo), Quiz result detail list, Quiz history / session list + wrong-note (+28 more)

### Community 7 - "사용자 줄 저장소(IndexedDB)"
Cohesion: 0.09
Nodes (34): __ulBoot(), __ulFlush(), __ulGet(), __ulIdb(), __ulImport(), __ulPut(), BM_KEY, collectBackupData (+26 more)

### Community 8 - "권 칸 색·표지·저자 패치"
Cohesion: 0.13
Nodes (31): window.__COVERAGE (data/coverage.js), __DATA_WORK_DIRS, AUTHOR 저자 표, bookUnitLabel, CHAPTER_DATA_IDS, cvAll(), cvCovers(), cvGrid() (+23 more)

### Community 9 - "정보 추가 가져오기"
Cohesion: 0.17
Nodes (29): aiImpGo_json_import, aiLoadFile_handler, aiPlainGo_handler, aiQCopy_claude_prompt, applyToChapter(), busyMsg, clearMine, clearMineFromBrowser (+21 more)

### Community 10 - "인라인 문법 검사"
Cohesion: 0.09
Nodes (19): bad, { execFileSync }, fs, masked, os, path, src, tmp (+11 more)

### Community 11 - "번호 격자·드롭다운"
Cohesion: 0.10
Nodes (25): __aiQBulk, window.__aiQFlush, __aiQInsertNums, localStorage 'aiPlainLast', Mac dropdown menu (.mac-dd/.mac-dd-menu), Number grid popup CSS (.mac-ng), Mac-style select styling (select:not(#_)), NG_KEY 'aiNumMulti' (localStorage) (+17 more)

### Community 12 - "정보 추가 오버레이"
Cohesion: 0.09
Nodes (25): window.__aiHasLine, window.__aiIsCoded, localStorage 'aiCustomWorks', #aiOverlay 정보 추가 오버레이, localStorage 'aiQueues', closeAddInfo(), enhance() (select 대체 드롭다운), focusRow (+17 more)

### Community 13 - "표지 기본값·편집"
Cohesion: 0.14
Nodes (25): window.__COVERS (img/covers/covers.js), window.__sjDefaultCover, applyShelfCover, closeShelfCover, coverFade, coverList(), loadShelfCovers, localStorage coverDraft (+17 more)

### Community 14 - "나란히 보기"
Cohesion: 0.11
Nodes (25): addLastEntry(), closeMenu(), ensureBuilt(), enter() start side-by-side, exit() side-by-side, localStorage 'lastSplit', layout() split panes, makeFrame() same-book iframe (+17 more)

### Community 15 - "빌더 과금·배치 관리"
Cohesion: 0.25
Nodes (24): appendReviewNotes(), atomicWriteJson(), buildSystemPrompt(), extractBatchResponses(), fetchGeminiBatchStatus(), getAuMonthKey(), getAuTimestamp(), getEffectiveModelPricing() (+16 more)

### Community 16 - "빌더 테스트·프롬프트"
Cohesion: 0.14
Nodes (17): runNext(), atomicWriteJsFile(), buildUserPrompt(), checkRef(), expandGreekLexiconWord(), getExternalGreekLexicon(), getGreekLexicon(), getGreekLexiconKey() (+9 more)

### Community 17 - "무과금 직접 채우기 스크립트"
Cohesion: 0.18
Nodes (21): contact.html (Contact), index.html (shell.html 리다이렉트), privacy.html (Privacy Policy), 만 14세 미만 대상 아님, Google Gemini API 키 (기기에만 저장, 브라우저→Google 직접), api.github.com 공개 저장소 읽기 (토큰 미저장), Google AdSense 제3자 광고·쿠키, Google Fonts 외부 요청 (+13 more)

### Community 18 - "정책 페이지·외부 요청"
Cohesion: 0.18
Nodes (20): __dirname, __filename, findNextIncompleteBook(), gitPushFile(), main(), parseArgs(), ROOT_DIR, runApply() (+12 more)

### Community 19 - "패치 규칙·확인 스킬"
Cohesion: 0.13
Nodes (11): check-inline.cjs 인라인 스크립트 문법 검사, shell-patch 스킬 (shell.html 고치기), sj-patch 패치 블록 (unstolen-css/js, ux-js, sj-patch-css/js, sj-layout-js), ui-shot 스킬 (헤드리스 Edge 스크린샷), 앱 아키텍처 (renderInfo, buildLines/fillLine, aiOverlay, NumGrid), CLAUDE.md 서재 프로젝트 지침, data/<lang>/<work>/ 폴더 구조 (resolveDataUrl, getWorkDataDir), 행 객체 스키마 {ref, trans, words[...]} (+3 more)

### Community 20 - "채우기 운영 루프"
Cohesion: 0.13
Nodes (15): /data-fill 무료 직접 채우기 운영 루프, 자주 나는 보류와 해결 표, cst-herodotus 워크트리 (herodotus-fill 브랜치), /goal 목표까지 반복 data-fill 루프, git worktree (fill-<work>-<book>), /work-split 작품·권 담당 분리와 워크트리, compare-tei.mjs 원본 TEI 행 대조, scan-data.mjs 깨짐 검사 (+7 more)

### Community 21 - "그리스·라틴 판본 출처"
Cohesion: 0.11
Nodes (19): 아이네이스 (Greenough), 아테나이 정치체제 (Kenyon), 갈리아 전기 (T. Rice Holmes), 히브리 성경 (창세기~말라기), 헤로도토스 역사 (A. D. Godley), 호라티우스 송가 (Shorey & Laing), 일리아스 (Monro & Allen, Oxford 1908–1920), 카틸리나 탄핵 연설 (A. C. Clark) (+11 more)

### Community 22 - "챕터 로드·화면 전환"
Cohesion: 0.20
Nodes (18): __baseLines, cpScan() copied-line detection, ensureStudyView, fromHash(), isForeignRow(), loadChapterData, showView, SJ_openExport() (+10 more)

### Community 23 - "단어 시험"
Cohesion: 0.17
Nodes (19): addQuizSession, answerTokensMatch, currentQuiz, finishQuizSession, getVocabList, gradeAnswer, normalizeForCompare, openQuizSessionDetail (+11 more)

### Community 24 - "북마크 모아보기"
Cohesion: 0.18
Nodes (19): BM_CACHE, BM_UI, bmCollect, bmCollectAndRender, bmFillChapterSelect, bmFiltered, bmLoad, bmLoadTexts (+11 more)

### Community 25 - "Perseus TEI 대조"
Cohesion: 0.15
Nodes (11): diff, [dir, url, lang = 'grc', nEx = '8'], files, miss, per, rows, step, lineText() (+3 more)

### Community 26 - "행 검증·일괄 처리"
Cohesion: 0.14
Nodes (17): checkLine, coerceToLineString(), commitRow, ctxFor, 전체 프로그램 공통 데이터 작성 표준, doBatch, doRow, fixSlots (+9 more)

### Community 27 - "데이터 작성 절대 원칙"
Cohesion: 0.17
Nodes (13): §A 절대 원칙 (14항), JSON 형식 필수 규칙 (따옴표 이스케이프), 행 분리 규칙 (한 줄 = 한 ref, N줄 = N객체), meter 운율 필드 (현재 비활성화), 출력 직전 체크리스트 (단어별·행 전체), 독자 수준: 옥스퍼드 박사과정 (ablaut, 후두음이론 등), 고전 원문 데이터 생성 프롬프트 v5 (6개 작품 공통), 입력 형식 (권: N / 번호+원문 행) (+5 more)

### Community 28 - "자동 순환 롤러"
Cohesion: 0.21
Nodes (16): BATCH_JOBS_PATH, BUILDER_PATH, countRemainingRows(), __dirname, __filename, getUncollectedJobs(), LEXICON_GREEK_BUILDER, main() (+8 more)

### Community 29 - "그리스어 렉시콘 빌더"
Cohesion: 0.19
Nodes (15): __dirname, __filename, isVettedEtymology(), LEXICON_OUT_PATH, main(), normalizeGreekLemma(), normalizeGreekSurface(), ROOT_DIR (+7 more)

### Community 30 - "백업·동기화"
Cohesion: 0.18
Nodes (16): adoptExported, bkDrop, bkEntry, bkGens, bkPush, bkStore, bkSync, customExport (+8 more)

### Community 31 - "암기 표시·카드"
Cohesion: 0.19
Nodes (16): applyVocabWordsFilter, flashSpaceAction, getVocabMemDirs, isVocabMemorized, loadVocabMemorized, localStorage vocabMemorized, lsFailWarn, renderFlashMemBoxes (+8 more)

### Community 32 - "about 출처 표"
Cohesion: 0.20
Nodes (15): about.html (About & License), 브라스 쿠바스의 사후 회고록 (PG #54829), Brenton, The Greek Septuagint with Apocrypha (eBible.org), 엘 시드의 노래 (판본 확인 중), Clementine Vulgate (1598), eBible.org, 동 카스무후 (PG #55752), eBible.org, 우스 루지아다스 (PG #3333) (+7 more)

### Community 33 - "허브 언어 칸·나선"
Cohesion: 0.16
Nodes (14): follow(), glide() / ease() 카메라, holds(), KO 언어 칸 한국어 이름, PHI 황금 나선 SVG, placeAll(), placeSubs() / place(), REP 대표 책 매핑 (+6 more)

### Community 34 - "AI 코딩 변경 비교"
Cohesion: 0.24
Nodes (15): aiGhRepo, bkRows, canon, checkpoint, describeDiff, diffRows, exportBuild, exportPatch (+7 more)

### Community 35 - "에이전트 릴레이"
Cohesion: 0.14
Nodes (14): 도덕경, 후한서, 훈민정음 해례본, 징비록, 논어, 맹자, 삼국사기, 삼국유사 (+6 more)

### Community 36 - "코딩 큐 상태"
Cohesion: 0.23
Nodes (13): AGENT_DEFS, buildAgentPrompt(), buildSafeEnv(), commandExists(), __dirname, __filename, getWorkProgress(), main() (+5 more)

### Community 37 - "행 번호 이동"
Cohesion: 0.19
Nodes (13): cpSame(), mineMap(), paintQ(), qAutoOne, qClearAll, qExistRaw(), qExportedRow, qfBar() filtered-rows bar (+5 more)

### Community 38 - "생성 규격 불러오기"
Cohesion: 0.22
Nodes (13): __jumpTo, __rowPicker, __updateCurLine, BEKKER, buildJumpNav, fmtRef(), locRow(), PAGE_CITED (+5 more)

### Community 39 - "권 격자·추가 챕터"
Cohesion: 0.15
Nodes (13): aiPickByHow, aiSpec, classics_data_generation_prompt_md, dockSync, hsGet, hsSave, loadSpec, openAddInfo() (+5 more)

### Community 40 - "고전 스킨 테마"
Cohesion: 0.35
Nodes (12): addExtraChapter, buildBookGrid, cloneStudyCss, EXTRA_WORKS, isSrcBook(), markBooksWithFiles, openBookFromFile, readyViewMap (+4 more)

### Community 41 - "비용 절감 전략"
Cohesion: 0.18
Nodes (12): Classic skin v3 (Sistine palette), Color ratio 60/30/10 palette, Dark theme tokens (:root[data-theme=dark]), Gallery wall gilt frames & brass plaques (#view-hub .shelf), Parchment/gilt global upgrade (--gilt), Painted shelf covers (#shelfGenesis/#shelfIliad), Refinement: flat colors, soft shadows, rounded cards (--soft-shadow), Shelf cover settings modal (.sc-overlay/.sc-modal) (+4 more)

### Community 42 - "슬래시 명령·A$0 원칙"
Cohesion: 0.21
Nodes (8): Gemini Batch 50% + 5중 과금 방어막, 한문 단자(單字) 기반 렉시콘 (그룹 B), 일리아드 실측 단가 절감표 (A$0.0098 → ~A$0.00075/행, ~13x), gemini-3.1-flash-lite Batch 50% (Tier 2), gemini-3.8-flash (Tier 1), data/lexicons/lexicon-<lang>.json, 신규 언어권 추가 체크리스트, 서재 다국어 고전 데이터 구축 표준 워크플로우

### Community 43 - "스크린샷 도구"
Cohesion: 0.24
Nodes (10): /fill 무과금 직접 채우기 자동 루프, /lexicon 그리스어 렉시콘 무료 리빌드, data/lexicons/lexicon-greek.json 마스터 렉시콘, scripts/test_master_builder.mjs 단위 테스트, /status 작품 완성 현황 조회, A$0 초압축 직접 채우기 표준 루프, AGENTS.md 멀티 에이전트 공통 작업 지침, scripts/relay_agents.mjs 멀티 에이전트 릴레이 (+2 more)

### Community 44 - "PWA 매니페스트"
Cohesion: 0.18
Nodes (6): pg, plan, [planFile, outDir], proc, profile, ROOT

### Community 45 - "자동 코딩 실행"
Cohesion: 0.18
Nodes (10): background_color, description, display, icons, lang, name, scope, short_name (+2 more)

### Community 46 - "데이터 파일 로딩"
Cohesion: 0.24
Nodes (11): __aiTodo, Auto-coding progress display (.ai-prog), autoRun, inRun, kpPlainRows, nextBookCtx, qTodo(), runBooks (+3 more)

### Community 47 - "단어장 데이터·이관"
Cohesion: 0.27
Nodes (10): __chapterScriptPromises, window.__RAW_CHAPTER_DATA, Data Update Rules (header comment for Claude), hasBookFile, loadChapterScript, loadScriptFile(), resolveDataUrl(), Sanguo (Classical Chinese) word schema (pinyin,kr_reading,meaning,simplified) (+2 more)

### Community 48 - "간격 반복(SRS)"
Cohesion: 0.27
Nodes (11): ankiScopes(), buildRefWordIndex, loadVocabData, localStorage vocabData, localStorage vocabDataCorrupt, migrateQuizSessionParseData, migrateVocabParseData, openVocabChapters (+3 more)

### Community 49 - "성경·신약 라이선스"
Cohesion: 0.27
Nodes (11): flashGoNext, flashRate, loadSrs, localStorage vocabSrs, orderBySrs, rateSrs, reviewCounts, SRS_DAYS (+3 more)

### Community 50 - "사업 계획"
Cohesion: 0.22
Nodes (9): Brenton 70인역 (퍼블릭 도메인, Rahlfs 배제), 클레멘스 불가타 (eBible latVUC), Project Gutenberg #3333 우스 루지아다스, 원문 출처·라이선스 표 (2026-12-13 확인), OpenGNT 신약 (Nestle 1904), Perseus canonical-greekLit/latinLit TEI, 미확인 출처 (엘 시드·삼국지) 및 AI 생성물 라이선스 미정, Westminster Leningrad Codex (+1 more)

### Community 51 - "스키마 그룹 A·B"
Cohesion: 0.22
Nodes (9): BUSINESS.md 서재 사업 계획서, 경쟁 비교 (Perseus·BibleHub·Logos/Accordance), 데이터 플라이휠 (User-in-the-Loop), 4대 수익 축 (광고·Pro·책 제휴·후원), 글로벌 다국어 확장 (KR→EN→JA/ZH/ES/PT/DE/FR), 핵심 성과 지표 (KPI), 1차 사료 통합 아카이브 (197작품·165,612행), Pro 서비스 (클라우드 동기화·SRS·광고 제거·B2B) (+1 more)

### Community 52 - "출처 조사·커버리지"
Cohesion: 0.20
Nodes (10): 그룹 A 스키마 (굴절어: 그리스·라틴·히브리·카스티야·포르투갈어), 그룹 B 스키마 (고전 중국어: pinyin, kr_reading, meaning, simplified), 한자 자원 4대 요소 (육서·동계 한자·자형/음운 변화·현재 흔적), 히브리어 root 필드 (삼자음 어근), 한문 형태소 단위 토큰화, parse 영어 약어 dot-표기, textcrit 사본전승·이문 필드 (선택), parse 규칙 (영어 약어, 호메로스 이형태 괄호주) (+2 more)

### Community 53 - "표지 그림 받기"
Cohesion: 0.20
Nodes (6): groups, books, DATA, out, ROOT, sorted

### Community 54 - "행 렌더 가상화"
Cohesion: 0.20
Nodes (8): covers, FILE, head, i, json, ROOT, src, UA

### Community 55 - "카드 복습 화면"
Cohesion: 0.29
Nodes (9): __lineApi, buildLines, dehydrate, hydrate, 키보드 이동 모듈 (j/k, ←/→, Enter, Esc), measureEst, pump, refreshCaches (+1 more)

### Community 56 - "정보 추가 CSS"
Cohesion: 0.24
Nodes (10): __refreshReviewLabel, closeVocabFlashModal, currentFlashSession, directionLabel, flashGoPrev, flashToggleAnswer, glossFullText, langLabel (+2 more)

### Community 57 - "빠른 검색·북마크"
Cohesion: 0.20
Nodes (10): API key field (.ai-key/.ai-eye), #aiOverlay, Info-add overlay CSS (.ai-overlay/.ai-card), Sticky work/book/line picker (.ai-body > .ai-pick), Coded-row status in queue (.ai-q.is-done/.ai-qinfo), Info-add golden-ratio size tokens (--ai-h/--phi), Info-add 3-step layout (.ai-step/.ai-seg/.ai-grid2), Unsaved banner & sticky dock (.ai-unsaved/.ai-dock) (+2 more)

### Community 58 - "메모 모아보기"
Cohesion: 0.24
Nodes (10): Bookmark button & list (.bm-btn/#bmChapterSel), closeQuickSearch(), Line block CSS (.line-block content-visibility, dehyd, flash), openQuickSearch(), peekChapter, pickQS, qsNorm, Quick search overlay (#qsOverlay/.qs-card) (+2 more)

### Community 59 - "언어별 렉시콘 확장"
Cohesion: 0.42
Nodes (10): chapterLabel, deleteMemoEntries, MEMO_UI, memoFillChapterSelect, memoFiltered, memoLoadWords, memoSelSync, openMemoHome() (+2 more)

### Community 60 - "빌더 안전장치"
Cohesion: 0.24
Nodes (7): scripts/build_<lang>_lexicon.mjs (build_greek_lexicon.mjs), 언어별 배선 5곳 (isLangFunctionWord, loadExternalLexicon, buildSystemPrompt, buildUserPrompt, validateRow), 보류 행(Held Rows, plain:true) 일괄 정리, 라틴어 처음부터 구축 블루프린트, 라틴어 principalParts 4슬롯, 파일럿 검증 (5~10행, 통과율 ≥95% Go/No-Go), 7단계 표준 워크플로우 (Step 0~6)

### Community 61 - "스페인어·CC BY-SA 출처"
Cohesion: 0.22
Nodes (4): fill_precheck.mjs 사전 점검, Gemini Batch API 50% 할인 모드, 마스터 빌더 운영 가이드, 완벽 이어하기 (!plain 건너뛰기)

### Community 62 - "채우기 사전 점검"
Cohesion: 0.22
Nodes (9): CC BY-SA 4.0, 셀레스티나 (1913년 판), 고백록 (Knöll, CSEL 33), 스페인어 위키문헌 (es.wikisource), 라사리요 데 토르메스, 신약성경 (마태복음~요한계시록), Open Greek and Latin, CSEL (Univ. Leipzig), Open Greek New Testament (Eliran Wong) (+1 more)

### Community 63 - "사용자 챕터 등록"
Cohesion: 0.22
Nodes (5): args, file, isFixedFn(), issues, lexArg

### Community 64 - "메모 키·ref 해석"
Cohesion: 0.31
Nodes (9): addUserChapter, FILE_BOOKS_KEY, loadFileBooks, loadUserChapters, localStorage memoAmbigCleanup1, promoteDrafts, registerExtraChaptersAtStartup, rememberFileBook (+1 more)

### Community 65 - "단어 범위 고르기"
Cohesion: 0.33
Nodes (9): chByView(), collectMemos, curLineNo(), inferChapterFromRef, isAmbigLegacyRef(), localStorage memoc/memo keys, parseMemoKey, refLineNo() (+1 more)

### Community 66 - "표지 관리 흐름"
Cohesion: 0.36
Nodes (9): describeVocabRangeSelection, openVocabRangePicker, openVocabWords, renderVocabRangeList, updateVocabRangeCount, vocabFlashState, vocabRangeDragApply, vocabRangePickerState (+1 more)

### Community 67 - "데이터 깨짐 검사"
Cohesion: 0.32
Nodes (8): 표지 출처 표 (#coverCredits, covers.js에서 생성), 위키미디어 공용 (표지 그림, 퍼블릭 도메인), covers.html (표지 관리, 운영자용), localStorage coverDraft (표지 초안), covers.js 내려받기 (export), scripts/fetch_covers.mjs (새 그림 받기), Wikimedia Commons API 검색 (퍼블릭 도메인·CC0만 선택), img/covers/covers.js (window.__COVERS 표지 목록)

### Community 68 - "배포 전 점검"
Cohesion: 0.25
Nodes (6): cnt, G_BAD, hit, INSIDE, LATMIX, walk()

### Community 69 - "언어 서가 만들기"
Cohesion: 0.25
Nodes (6): issues, kofi, ok, robots, ROOT, tag

### Community 70 - "로드맵·배포 값"
Cohesion: 0.29
Nodes (8): addGreekBibleShelves, addHanShelves, addHebrewShelves, addRomShelves, buildLangShelves, fold() / unfold(), LANG_SHELVES, toggleShelf()

### Community 71 - "단어 필드 규칙"
Cohesion: 0.29
Nodes (7): CFG Ko-fi 주소·Amazon Associates 태그, /pre-deploy 배포 전 읽기 전용 점검, sitemap.xml·robots.txt, 로드맵 1~4단계, 1단계 인프라 & 검색 등록 (Cloudflare Pages·AdSense), 2단계 콘텐츠 & 다국어 확장, 3단계 시각화 & 바이럴 (graphify, SEO 정적 페이지)

### Community 72 - "뷰 이동 기록"
Cohesion: 0.33
Nodes (5): syntax 형식 표기 의무 (LFG AVM/X-bar 괄호/OT/HPSG), background 규칙 (맥락·해석 전용, 고유명사 첫 등장 맥락), principalParts 6슬롯 (현재–미래–부정과거능동–완료능동–완료중수동–부정과거수동), syntax 규칙 (≥3문장, 형식 표기, 품사별 권장 표기), 단어 객체 필드 순서 (g, pos, lemma, principalParts, parse, gloss_kr/en, syntax, background, etymology)

### Community 73 - "시험 기록"
Cohesion: 0.38
Nodes (7): bmGo, goBackView(), goToLine, memoGo, showStudyView, #view-bookmarks 북마크 모아보기, VIEW_HIST

### Community 74 - "어원·서지 규칙"
Cohesion: 0.38
Nodes (7): deleteQuizSession, getQuizSessions, getVocabWrongCounts, loadQuizSessions, localStorage vocabQuizSessions, renderQuizSessionList, saveQuizSessionsObj

### Community 75 - "베타코드 입력"
Cohesion: 0.47
Nodes (5): etymology 4대 요소 (조어형·동계어·겪은 변화·현재 흔적), ≥4문장, 그리스어 지정 서지 (LSJ, Chantraine DELG, Beekes EDG, Frisk GEW), 트로이아 고유명사–히타이트 연관 (Wiluša, Aḫḫiyawā), etymology 규칙 (4요소, 4문장, LSJ/Chantraine/Beekes/Frisk 실명, 쪽수 날조 금지), NAMED_CITATIONS (언어별 지정 실명 서지)

### Community 76 - "성경 작품 판별"
Cohesion: 0.60
Nodes (6): BETA_LETTER_LOWER, BETA_LETTER_UPPER, BETA_MARK, betaCodeToGreek, fixFinalSigma, setupBetaCodeInput

### Community 77 - "디자인 미리보기"
Cohesion: 0.33
Nodes (6): GNT_KEYS, HEB_KEYS, isBible(), isGnt(), isHeb(), VERSE_KEYS

### Community 78 - "배경 그림 설정"
Cohesion: 0.40
Nodes (5): design/unstolen-preview.html (Unstolen 허브 정적 미리보기), Unstolen 헤더 (훔쳐 가도 훔쳐지지 않는 책들), 60-30-10 배색 (종이·먹갈색·금색), img/genesis1.jpg, img/iliad6.jpg

### Community 79 - "편명·독음 표"
Cohesion: 0.50
Nodes (4): Background art settings (배경 그림 설정, IndexedDB), loadNums(), openArtSettings(), site-header / brand

### Community 80 - "화면 크기·확대"
Cohesion: 0.67
Nodes (4): CH 회목·편명 표, READ 한국어 독음 표, titleGrid(), viewTitle()

### Community 81 - "작은 묶음 81"
Cohesion: 0.50
Nodes (4): localStorage sjViewSize {box,width,ver:2}, localStorage sjZoom, sj-patch-size-js 화면 크기, sj-patch-zoom-js Ctrl+휠 확대

### Community 82 - "작은 묶음 82"
Cohesion: 0.67
Nodes (3): AI 참고 자료 고지 (형태 분석·통사·배경·어원은 AI 초안), 원전 사전 LSJ · Chantraine · Beekes, 콘텐츠 정확성 비보장 (AI 생성 참고 해설 구분 표시)

### Community 83 - "작은 묶음 83"
Cohesion: 0.67
Nodes (3): Font selection popover (.font-pop), Reading font scale control (--read-scale/.font-size-row), Typography hierarchy (.line-ref/.greek-line/.trans-box-inner)

## Ambiguous Edges - Review These
- `퍼블릭 도메인` → `엘 시드의 노래 (판본 확인 중)`  [AMBIGUOUS]
  about.html · relation: references

## Knowledge Gaps
- **240 isolated node(s):** `자주 나는 보류와 해결 표`, `check-inline.cjs 인라인 스크립트 문법 검사`, `ui-shot 스킬 (헤드리스 Edge 스크린샷)`, `survey-sources.mjs 출처 줄 모으기`, `compare-tei.mjs 원본 TEI 행 대조` (+235 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 425 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **24 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `STUDY_CHAPTERS` connect `고전 스킨 테마` to `메모 키·ref 해석`, `단어 범위 고르기`, `AI 코딩 변경 비교`, `인용·Anki 내보내기`, `생성 규격 불러오기`, `권 칸 색·표지·저자 패치`, `시험 기록`, `나란히 보기`, `단어장 데이터·이관`, `챕터 로드·화면 전환`, `북마크 모아보기`, `메모 모아보기`?**
  _High betweenness centrality (0.050) - this node is a cross-community bridge._
- **Are the 9 inferred relationships involving `loadChapterData` (e.g. with `#view-cid1 엘 시드 제1 칸타르` and `#view-genesis1 창세기 1장 (RTL)`) actually correct?**
  _`loadChapterData` has 9 INFERRED edges - model-reasoned connections that need verification._
- **What connects `자주 나는 보류와 해결 표`, `check-inline.cjs 인라인 스크립트 문법 검사`, `ui-shot 스킬 (헤드리스 Edge 스크린샷)` to the rest of the system?**
  _240 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `한문 원문 빌더` be split into smaller, more focused modules?**
  _Cohesion score 0.05261336102457598 - nodes in this community are weakly interconnected._
- **Why does `site-header / brand` connect `편명·독음 표` to `명화 배경 고르기`, `화면 구성 요소 CSS`, `권 격자·추가 챕터`, `사용자 줄 저장소(IndexedDB)`, `간격 반복(SRS)`, `챕터 로드·화면 전환`, `북마크 모아보기`, `메모 모아보기`, `언어별 렉시콘 확장`?**
  _High betweenness centrality (0.041) - this node is a cross-community bridge._
- **Are the 3 inferred relationships involving `autoRun` (e.g. with `Auto-coding progress display (.ai-prog)` and `withCtx`) actually correct?**
  _`autoRun` has 3 INFERRED edges - model-reasoned connections that need verification._

### Low-confidence Hints
_AMBIGUOUS edges — the extractor was unsure. Verify before acting on these._

- **What is the exact relationship between `퍼블릭 도메인` and `엘 시드의 노래 (판본 확인 중)`?**
  _Edge tagged AMBIGUOUS (relation: references) - confidence is low._