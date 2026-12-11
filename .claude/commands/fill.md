---
description: 추가 API 과금 A$0으로 Claude Code 자체 할당량을 사용해 고전 원문 데이터를 초압축 모드로 직접 채우고, 권(Book) 완료마다 자동 Git Push 후 다음 권으로 계속 진행합니다.
argument-hint: "<workKey> [book] [batchRows=20]"
---

# 서재(Seojae) 무과금(A$0) 직접 채우기 자동 루프

인자: `$ARGUMENTS` (예: `odyssey`, `odyssey 2`, `herodotus 1 15`, `meta 1 15` — 미지정 시 기본 `odyssey`, 20행 단위)

## 절대 규칙
1. **외부 유료 API(Gemini 등)를 절대 호출하지 않는다.** (비용 A$0 유지)
2. **`shell.html`은 절대 수정하지 않는다.**
3. **권(Book) 하나가 100% 끝날 때마다 즉시 `git commit && git push origin main`** 하고, 멈추지 말고 **다음 미완성 권으로 자동 진입**한다.
4. 그리스어 작품은 **2권 완료마다** `node scripts/build_greek_lexicon.mjs`를 무료 실행해 `data/lexicons/lexicon-greek.json`을 갱신·푸시한다.

## 반복 실행 절차 (할당량 소진 또는 전권 완료까지 계속 반복)
1. **미완성 15~20행 + 마스터 사전 힌트 추출**:
   ```bash
   node scripts/direct_fill.mjs --next --work=<workKey> [--book=<N>] --limit=20
   ```
   - 남은 미완성 행이 0이면 해당 권(또는 작품) 완료를 보고하고 다음 미완성 권으로 넘어간다.
2. **초압축 한 줄 JSON 직접 작성** (토큰 4~5배 절감):
   - 그리스어:
     - `[고정기능어]` 목록 단어: **`{"g":"...","k":"문맥 한국어 뜻","s":"[형식표기] 핵심 구문 1문장."}` 3개 키만 출력** (`p,l,pa,e,b,et` 자동 채움)
     - 일반 단어: `{"g","p","l","pa","k","e","s","b","et"}` (동사·분사·부정사는 6슬롯 `"pp"` 포함)
     - `[사전보유]` 단어는 문맥 표제어가 맞으면 **`"et":"@"`** (동사는 **`"pp":"@"`**) 한 글자만 출력!
     - 미등록 단어만 4문장 어원(①PIE ②동계어≥2 ③변화 ④현대흔적 + 실명서지: LSJ/Chantraine/Beekes/Frisk/BDAG/Muraoka)을 작성하며, 쪽수·항목번호는 절대 날조하지 않는다.
     - `s`(구문): 핵심 1~2문장 + 형식표기 1개 이상 (`[DP ...]`, `[VP ...]`, `[PRED ...]`).
     - `b`(배경): 내용어 1~2문장, 일반 기능어 15~35자 1문장.
   - 라틴어(`latin`): 동사류 4슬롯 `"pp"`, 실명서지 OLD/de Vaan/Ernout-Meillet/Blaise.
   - 히브리어(`hebrew`): 모든 단어 삼자음 어근 `"rt"` 필수, `"pp"` 금지, 실명서지 HALOT/BDB/Joüon-Muraoka.
   - 한문(`chinese`, 그룹 B): `g,p,l,py,kr,s,m,b,et,si` 고정 (`pa,k,e,pp,rt` 금지).
3. **검증 · 원자적 저장 · 권 완료 시 자동 푸시**:
   ```bash
   node scripts/direct_fill.mjs --apply=- --work=<workKey> --book=<현재권> --push-on-book <<'EOF'
   [...작성한 한 줄 JSON 배열...]
   EOF
   ```
   - `보류` 행이 발생하면 원인을 확인하고 바로 수정해 다음 청크에서 함께 마무리한다.
   - 중간에도 3~4 청크(60~80행) 누적되면 `--push`를 붙여 중간 세이브 푸시해 작업 유실을 방지한다.
4. **자동 계속**: 한 권이 `[✓권 완료!]`로 푸시되면 사용자에게 멈춰 묻지 말고 바로 다음 미완성 권(`--book` 생략)으로 Step 1부터 계속 반복한다.
