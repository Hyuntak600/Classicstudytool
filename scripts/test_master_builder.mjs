#!/usr/bin/env node
/**
 * scripts/master_builder.mjs 오프라인 단위 검증 스위트 (유료 API 호출 0회)
 * 실행: node --test scripts/test_master_builder.mjs
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  MODELS,
  USD_TO_AUD,
  BATCH_SAFETY_MARGIN,
  getGreekLexicon,
  getEffectiveModelPricing,
  getPendingBatchReservation,
  resolveModelConfig,
  buildGenerateContentBody,
  extractBatchResponses,
  checkRef,
  sents,
  validatePrincipalParts,
  validateRow,
  calcCallCost,
  atomicWriteJsFile,
  loadShellMetadata,
  getWorkDataDir,
  loadChapterState,
  getExternalGreekLexicon,
  buildSystemPrompt,
  buildUserPrompt,
  isTemporaryRateLimitError,
  parseArgs,
  expandCompactRow,
  lookupFixedGreekFunctionWord,
} from './master_builder.mjs';

test('shell.html 메타데이터 파싱: 197개 작품 및 CHAPTER_DATA_IDS 예외 매핑 확인', () => {
  const meta = loadShellMetadata();
  assert.equal(meta.works.length, 197);
  assert.equal(meta.getFileId(meta.byKey.get('iliad'), 1), 'data-linesIliad');
  assert.equal(meta.getFileId(meta.byKey.get('iliad'), 4), 'data-linesIliad4');
  assert.equal(meta.getFileId(meta.byKey.get('meta'), 1), 'data-linesMeta');
  assert.equal(meta.getFileId(meta.byKey.get('meta'), 2), 'data-linesMeta2');
  assert.equal(meta.getFileId(meta.byKey.get('genesis'), 1), 'data-linesGenesis1');
  assert.equal(meta.getFileId(meta.byKey.get('herodotus'), 1), 'data-linesHerodotus1');
  assert.equal(meta.byKey.get('iliad').langGroup, 'greek');
  assert.equal(meta.byKey.get('meta').langGroup, 'latin');
  assert.equal(meta.byKey.get('genesis').langGroup, 'hebrew');
  assert.equal(meta.byKey.get('cid').langGroup, 'romance_es');
  assert.equal(meta.byKey.get('lusiadas').langGroup, 'romance_pt');
  assert.equal(meta.byKey.get('sanguo').langGroup, 'chinese');
});

test('checkRef: 정확 일치 통과 및 변형/범위/괄호 차단', () => {
  assert.equal(checkRef({ ref: 'Iliad 4.374' }, 'Iliad 4.374').ok, true);
  assert.equal(checkRef({ ref: '창세기 1:9' }, '창세기 1:9').ok, true);
  assert.equal(checkRef({ ref: '삼국지연의 1回.12' }, '삼국지연의 1回.12').ok, true);
  assert.equal(checkRef({ ref: 'Iliad 4.374-5' }, 'Iliad 4.374-5').ok, false);
  assert.equal(checkRef({ ref: 'Iliad 4.374 (삭제 의심)' }, 'Iliad 4.374 (삭제 의심)').ok, false);
  assert.equal(checkRef({ ref: 'Iliad 5.374' }, 'Iliad 4.374').ok, false);
});

test('sents: 학술 약어·장절 번호·AVM 괄호에 속지 않고 문장 수 정확히 계산', () => {
  const sample =
    "LFG 관점에서 μῆνιν은 [PRED 'ἀείδω<SUBJ,OBJ>', CASE acc.]의 목적어다. " +
    'Hom. Il. 1.1 및 Hdt. 1.76.1에서 유사한 전위가 확인된다(cf. sg.acc.f.). ' +
    '정보구조상 문두 초점을 담당한다.';
  assert.equal(sents(sample), 3);
});

test('principalParts: 그리스어 6슬롯 · 라틴어 4슬롯 · 히브리어/로망스어 생략', () => {
  const grkOk = {
    g: 'ἔφη',
    pos: '동사',
    parse: '3rd.sg.impf.ind.act.',
    principalParts: 'φημί – φήσω – ἔφησα – (미상) – (미상) – (미상)',
  };
  assert.equal(validatePrincipalParts(grkOk, 'greek').ok, true);

  const grkMissing = { g: 'ἰών', pos: '분사', parse: 'pres.act.part.sg.nom.m.' };
  assert.equal(validatePrincipalParts(grkMissing, 'greek').ok, false);

  const grkFiveSlots = {
    g: 'ἔφη',
    pos: '동사',
    parse: '3rd.sg.impf.ind.act.',
    principalParts: 'φημί – φήσω – ἔφησα – (미상) – (미상)',
  };
  assert.equal(validatePrincipalParts(grkFiveSlots, 'greek').ok, false);

  const latOk = {
    g: 'mutatas',
    pos: '분사',
    parse: 'perf.pass.part.pl.acc.f.',
    principalParts: 'muto, mutare, mutavi, mutatus',
  };
  assert.equal(validatePrincipalParts(latOk, 'latin').ok, true);
  assert.equal(latOk.principalParts, 'muto – mutare – mutavi – mutatus');

  const hebStrip = { g: 'בָּרָא', pos: '동사', parse: 'qal.perf.3.m.sg.', principalParts: 'should-remove' };
  const hebRes = validatePrincipalParts(hebStrip, 'hebrew');
  assert.equal(hebRes.ok, true);
  assert.equal('principalParts' in hebStrip, false);

  // 회귀 방지: 그리스어 소사(enclitic.part.)를 분사(participle)로 오인해 principalParts를 요구하면 안 됨
  const grkParticle = { g: 'δέ', pos: '소사', parse: 'enclitic.part.' };
  assert.equal(validatePrincipalParts(grkParticle, 'greek').ok, true);
});

test('validateRow: Hard 오류 차단 vs Soft 경고 관대 저장 분기', () => {
  const meta = loadShellMetadata();
  const iliad = meta.byKey.get('iliad');
  const sourceRow = { ref: 'Iliad 4.374', words: [{ g: 'ἔφη' }], plain: true };

  // 필수 필드(gloss_en) 누락 -> Hard 차단
  const broken = {
    ref: 'Iliad 4.374',
    trans: '그가 말했으니,',
    words: [
      {
        g: 'ἔφη',
        pos: '동사',
        lemma: 'φημί',
        principalParts: 'φημί – φήσω – ἔφησα – (미상) – (미상) – (미상)',
        parse: '3rd.sg.impf.ind.act.',
        gloss_kr: '말했다',
        gloss_en: '',
        syntax: '문장1. 문장2. 문장3.',
        background: '배경1. 배경2. 배경3.',
        etymology: 'Beekes(EDG) 어원1. 어원2. 어원3. 어원4.',
      },
    ],
  };
  const rBroken = validateRow(broken, sourceRow, iliad);
  assert.equal(rBroken.ok, false);
  assert.ok(rBroken.hardErrors.length > 0);

  // 필수 필드는 모두 채워졌으나 문장 수 부족 + 익명 인용 -> 관대 저장 + softWarnings 기록
  const softRow = {
    ref: 'Iliad 4.374',
    trans: '그가 말했으니,',
    meter: 'should-be-omitted',
    words: [
      {
        g: 'ἔφη',
        pos: '동사',
        lemma: 'φημί',
        principalParts: 'φημί – φήσω – ἔφησα – (미상) – (미상) – (미상)',
        parse: '3rd.sg.impf.ind.act.',
        gloss_kr: '말했다',
        gloss_en: 'he said',
        syntax: "[PRED 'φημί<SUBJ>'] 주절 술어다. 한 문장 더 있다.",
        background: '대화 도입 정형구다. 장면을 연다.',
        etymology: '학자들에 따르면 PIE *bʰeh₂-에서 왔다. 라틴어 fārī와 동계어다.',
      },
    ],
  };
  const rSoft = validateRow(softRow, sourceRow, iliad);
  assert.equal(rSoft.ok, true);
  assert.equal('meter' in rSoft.cleanedRow, false);
  const codes = new Set(rSoft.softWarnings.map(w => w.code));
  assert.ok(codes.has('SYNTAX_SENTS'));
  assert.ok(codes.has('BG_SENTS'));
  assert.ok(codes.has('ETYM_SENTS'));
  assert.ok(codes.has('NO_NAMED_CITATION'));
  assert.ok(codes.has('BANNED_ANON_CITE'));
});

test('validateRow: 히브리어(root 필수) 및 문언문 그룹 B 스키마 엄수', () => {
  const meta = loadShellMetadata();

  // 히브리어 root 누락 -> Hard 차단
  const genesis = meta.byKey.get('genesis');
  const hebNoRoot = validateRow(
    {
      ref: '창세기 1:9',
      trans: '하나님이 이르시되',
      words: [
        {
          g: 'בָּרָא',
          pos: '동사',
          lemma: 'בָּרָא',
          parse: 'qal.perf.3.m.sg.',
          gloss_kr: '창조하셨다',
          gloss_en: 'he created',
          syntax: "[PRED 'ברא'] 첫째 문장이다. 둘째 문장이다. 셋째 문장이다.",
          background: '첫째 배경이다. 둘째 배경이다. 셋째 배경이다.',
          etymology: 'HALOT 설명이다. 둘째다. 셋째다. 넷째다.',
        },
      ],
    },
    { ref: '창세기 1:9', words: [{ g: 'בָּרָא' }], plain: true },
    genesis
  );
  assert.equal(hebNoRoot.ok, false);

  // 중국어 그룹 B 정상 통과 및 금지 필드(parse/gloss_en) 자동 제거
  const sanguo = meta.byKey.get('sanguo');
  const zhRes = validateRow(
    {
      ref: '삼국지연의 1回.13',
      trans: '천하가 크게 나뉘었더라.',
      words: [
        {
          g: '分',
          pos: '동사',
          lemma: '分',
          pinyin: 'fēn',
          kr_reading: '나눌 분',
          parse: 'should-be-stripped',
          syntax: "[TP 分 [VP t]] 비대격 동사다. 둘째 통사 문장이다. 셋째 통사 문장이다.",
          meaning: '나뉘다',
          background: '순환 사관의 핵심 축이다. 둘째 배경 문장이다. 셋째 배경 문장이다.',
          etymology: '說文解字는 회의자로 본다. 切·刻과 공유한다. Baxter-Sagart *pən에서 변했다. 현대 分離에 남았다.',
          simplified: '分',
        },
      ],
    },
    { ref: '삼국지연의 1回.13', words: [{ g: '分' }], plain: true },
    sanguo
  );
  assert.equal(zhRes.ok, true);
  assert.deepEqual(Object.keys(zhRes.cleanedRow.words[0]), [
    'g', 'pos', 'lemma', 'pinyin', 'kr_reading', 'syntax', 'meaning', 'background', 'etymology', 'simplified',
  ]);
});

test('calcCallCost: USD -> AUD(1.55) 정확한 요금 산정 (일반 + Batch 50% 할인 + thinking/cached)', () => {
  const lite = calcCallCost(MODELS.lite, {
    promptTokenCount: 1_000_000,
    cachedContentTokenCount: 200_000,
    candidatesTokenCount: 500_000,
    thoughtsTokenCount: 0,
  });
  // gemini-3.1-flash-lite ($0.25/$1.50, cached $0.025):
  // (0.8M * 0.25 + 0.2M * 0.025 + 0.5M * 1.50) = 0.20 + 0.005 + 0.75 = $0.955 USD
  assert.ok(Math.abs(lite.costUsd - 0.955) < 1e-9);
  assert.ok(Math.abs(lite.costAud - 0.955 * USD_TO_AUD) < 1e-9);

  // Batch 50% 할인 (캐시 적중 토큰은 일반 캐시 단가 유지)
  const liteBatch = calcCallCost(
    MODELS.lite,
    {
      promptTokenCount: 1_000_000,
      cachedContentTokenCount: 200_000,
      candidatesTokenCount: 500_000,
      thoughtsTokenCount: 0,
    },
    { batch: true }
  );
  // (0.8M * 0.125 + 0.2M * 0.025 + 0.5M * 0.75) = 0.10 + 0.005 + 0.375 = $0.480 USD
  assert.ok(Math.abs(liteBatch.costUsd - 0.48) < 1e-9);
  assert.ok(Math.abs(liteBatch.costAud - 0.48 * USD_TO_AUD) < 1e-9);

  const quality = calcCallCost(MODELS.quality, {
    promptTokenCount: 100_000,
    cachedContentTokenCount: 0,
    candidatesTokenCount: 40_000,
    thoughtsTokenCount: 10_000,
  });
  // gemini-3.5-flash-lite ($0.30/$2.50): (0.1M * 0.30 + 0.05M * 2.50) = 0.03 + 0.125 = $0.155 USD
  assert.ok(Math.abs(quality.costUsd - 0.155) < 1e-9);
  assert.ok(Math.abs(quality.costAud - 0.155 * USD_TO_AUD) < 1e-9);

  const flashBatchPromo = calcCallCost(
    MODELS.flash,
    {
      promptTokenCount: 1_000_000,
      cachedContentTokenCount: 0,
      candidatesTokenCount: 1_000_000,
      thoughtsTokenCount: 0,
    },
    { batch: true, now: new Date('2026-12-31T23:59:59Z') }
  );
  // 2026-12-31까지 gemini-3.8-flash Batch ($0.375/$1.875): $2.25 USD
  assert.equal(flashBatchPromo.promoExpired, false);
  assert.ok(Math.abs(flashBatchPromo.costUsd - 2.25) < 1e-9);

  const flashBatchPostPromo = calcCallCost(
    MODELS.flash,
    {
      promptTokenCount: 1_000_000,
      cachedContentTokenCount: 0,
      candidatesTokenCount: 1_000_000,
      thoughtsTokenCount: 0,
    },
    { batch: true, now: new Date('2027-01-01T00:00:00Z') }
  );
  // 2027-01-01부터 정가($1.50/$7.50) 자동 전환 -> Batch 50% ($0.75/$3.75): $4.50 USD
  assert.equal(flashBatchPostPromo.promoExpired, true);
  assert.ok(Math.abs(flashBatchPostPromo.costUsd - 4.5) < 1e-9);
});

test('getEffectiveModelPricing & getPendingBatchReservation: 프로모션 만료 및 진행 중 Batch 중복/예산 단속', () => {
  const before = getEffectiveModelPricing(MODELS.flash, new Date('2026-12-31T12:00:00Z'));
  assert.equal(before.promoExpired, false);
  assert.equal(before.inputPer1M, 0.75);
  assert.equal(before.outputPer1M, 3.75);

  const after = getEffectiveModelPricing(MODELS.flash, new Date('2027-01-01T00:00:01Z'));
  assert.equal(after.promoExpired, true);
  assert.equal(after.inputPer1M, 1.5);
  assert.equal(after.outputPer1M, 7.5);

  const res = getPendingBatchReservation({
    jobs: [
      {
        name: 'batches/active1',
        state: 'BATCH_STATE_RUNNING',
        collected: false,
        estimatedCostAud: 1.0,
        reservedCostAud: 1.25,
        items: [{ refs: ['Iliad 3.266', 'Iliad 3.267'] }],
      },
      {
        name: 'batches/active2_fallback',
        state: 'BATCH_STATE_PENDING',
        collected: false,
        estimatedCostAud: 0.8,
        items: [{ refs: ['Iliad 3.268'] }],
      },
      {
        name: 'batches/done_collected',
        state: 'BATCH_STATE_SUCCEEDED',
        collected: true,
        estimatedCostAud: 5.0,
        reservedCostAud: 6.25,
        items: [{ refs: ['Iliad 2.15'] }],
      },
      {
        name: 'batches/failed_ignored',
        state: 'BATCH_STATE_FAILED',
        collected: false,
        estimatedCostAud: 3.0,
        items: [{ refs: ['Iliad 4.374'] }],
      },
    ],
  });
  assert.equal(res.activeJobsCount, 2);
  assert.ok(Math.abs(res.reservedAud - (1.25 + 0.8 * BATCH_SAFETY_MARGIN)) < 1e-9);
  assert.equal(res.queuedRefs.has('Iliad 3.266'), true);
  assert.equal(res.queuedRefs.has('Iliad 3.268'), true);
  assert.equal(res.queuedRefs.has('Iliad 2.15'), false);
  assert.equal(res.queuedRefs.has('Iliad 4.374'), false);
});

test('resolveModelConfig & buildGenerateContentBody: 3종 활성 모델 및 thinkingLevel 설정 확인', () => {
  assert.equal(resolveModelConfig({}).id, 'gemini-3.1-flash-lite');
  assert.equal(resolveModelConfig({ quality: true }).id, 'gemini-3.5-flash-lite');
  assert.equal(resolveModelConfig({ model: '3.5-flash-lite' }).id, 'gemini-3.5-flash-lite');
  assert.equal(resolveModelConfig({ model: 'flash' }).id, 'gemini-3.8-flash');
  assert.equal(resolveModelConfig({ model: 'gemini-3.8-flash' }).id, 'gemini-3.8-flash');
  assert.throws(() => resolveModelConfig({ model: 'unknown-model' }));

  const body = buildGenerateContentBody({
    modelCfg: MODELS.quality,
    systemPrompt: 'SYS',
    userPrompt: 'USR',
  });
  assert.equal(body.generationConfig.responseMimeType, 'application/json');
  assert.deepEqual(body.generationConfig.thinkingConfig, { thinkingLevel: 'minimal' });

  const bodyFlash = buildGenerateContentBody({
    modelCfg: MODELS.flash,
    systemPrompt: 'SYS',
    userPrompt: 'USR',
  });
  assert.deepEqual(bodyFlash.generationConfig.thinkingConfig, { thinkingLevel: 'low' });
});

test('extractBatchResponses: response 및 metadata.output 양쪽 경로 호환 추출', () => {
  const fromResp = extractBatchResponses({
    done: true,
    metadata: { state: 'BATCH_STATE_SUCCEEDED', batchStats: { requestCount: '2', successfulRequestCount: '2' } },
    response: { inlinedResponses: { inlinedResponses: [{ metadata: { key: 'k1' }, response: {} }] } },
  });
  assert.equal(fromResp.done, true);
  assert.equal(fromResp.state, 'BATCH_STATE_SUCCEEDED');
  assert.equal(fromResp.responses.length, 1);

  const fromMeta = extractBatchResponses({
    metadata: {
      state: 'BATCH_STATE_SUCCEEDED',
      output: { inlinedResponses: { inlinedResponses: [{ metadata: { key: 'k2' }, response: {} }] } },
    },
  });
  assert.equal(fromMeta.done, true);
  assert.equal(fromMeta.responses.length, 1);
  assert.equal(fromMeta.responses[0].metadata.key, 'k2');
});

test('atomicWriteJsFile: 정상 JS 원자적 저장 및 문법 오류 파일 차단·원본 보존', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'seojae-test-'));
  const target = path.join(tmpDir, 'data-linesTest1.js');
  try {
    atomicWriteJsFile(target, "window.__RAW_CHAPTER_DATA = { ok: true };\n");
    assert.ok(fs.existsSync(target));
    assert.equal(fs.existsSync(path.join(tmpDir, 'data-linesTest1.tmp.js')), false);

    // 문법 오류 JS 쓰기 시도 -> 예외 발생 + 기존 정상 파일 무손상 + .tmp.js 자동 정리
    assert.throws(() => {
      atomicWriteJsFile(target, 'window.__RAW_CHAPTER_DATA = [ { broken ::: ;');
    });
    assert.equal(fs.readFileSync(target, 'utf8'), "window.__RAW_CHAPTER_DATA = { ok: true };\n");
    assert.equal(fs.existsSync(path.join(tmpDir, 'data-linesTest1.tmp.js')), false);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('buildSystemPrompt: 6개 언어 그룹별 프롬프트 분기 및 32K 미만 확인', () => {
  const meta = loadShellMetadata();
  for (const key of ['iliad', 'meta', 'genesis', 'cid', 'lusiadas', 'sanguo']) {
    const p = buildSystemPrompt(meta.byKey.get(key));
    assert.ok(p.length > 500 && p.length < 10_000, `${key} 프롬프트 길이 이상: ${p.length}`);
  }
  assert.ok(buildSystemPrompt(meta.byKey.get('iliad')).includes('6슬롯'));
  assert.ok(buildSystemPrompt(meta.byKey.get('iliad')).includes('@사전'));
  assert.ok(buildSystemPrompt(meta.byKey.get('meta')).includes('4슬롯'));
  assert.ok(buildSystemPrompt(meta.byKey.get('genesis')).includes('root'));
  assert.ok(buildSystemPrompt(meta.byKey.get('sanguo')).includes('simplified'));
});

test('Greek GEM_ETY 렉시콘(@사전): shell.html 파싱 · 자동 치환 · 오용 차단 검증', () => {
  const meta = loadShellMetadata();
  const iliad = meta.byKey.get('iliad');
  const lex = getGreekLexicon();
  assert.ok(Object.keys(lex.entries).length >= 40, `GEM_ETY 항목 수 부족: ${Object.keys(lex.entries).length}`);
  assert.equal(lex.aliases['ἐξ'], 'ἐκ');

  // 1) @사전 정상 치환 (직접 키 'δέ' + 별칭 'ἐξ' -> 'ἐκ')
  const okRes = validateRow(
    {
      ref: 'Iliad 3.266',
      trans: '그런데 그 밖에서',
      words: [
        {
          g: 'δέ',
          pos: '소사',
          lemma: 'δέ',
          parse: 'enclitic.part.',
          gloss_kr: '그런데',
          gloss_en: 'but',
          syntax: "[CP [C' δέ]] 절 이행 소사다. 정보구조상 화제 전환을 표지한다.",
          background: '서사 전개를 잇는 후치 소사다. 호메로스 문체에서 빈번하다.',
          etymology: '@사전',
        },
        {
          g: 'ἐξ',
          pos: '전치사',
          lemma: 'ἐξ',
          parse: 'prep.+gen.',
          gloss_kr: '~로부터',
          gloss_en: 'out of',
          syntax: "[PP [P' ἐξ [DP ...]]] 속격을 지배한다. 출처 논항을 도입한다.",
          background: '모음 앞에서 쓰이는 ἐκ의 이형이다. 공간적 출발점을 명시한다.',
          etymology: '@사전',
        },
      ],
    },
    { ref: 'Iliad 3.266', words: [{ g: 'δέ' }, { g: 'ἐξ' }], plain: true },
    iliad
  );
  assert.equal(okRes.ok, true);
  assert.ok(okRes.cleanedRow.words[0].etymology.includes('Denniston'));
  assert.ok(okRes.cleanedRow.words[1].etymology.includes('*h₁eǵʰs'));
  assert.equal(okRes.cleanedRow.words[0].etymology.includes('@사전'), false);

  // 2) 마스터 렉시콘(data/lexicon-greek.json)의 어원 + 동사 6슬롯 @사전 치환 검증
  const masterRes = validateRow(
    {
      ref: 'Iliad 3.266',
      trans: '그가 말했으니',
      words: [
        {
          g: 'μῆνιν',
          pos: '명사',
          lemma: 'μῆνις, μήνιδος, ἡ',
          parse: 'sg.acc.f.',
          gloss_kr: '분노',
          gloss_en: 'wrath',
          syntax: "[DP μῆνιν] 목적어다. 둘째 문장이다. 셋째 문장이다.",
          background: '첫째 배경이다. 둘째 배경이다. 셋째 배경이다.',
          etymology: '@사전',
        },
      ],
    },
    { ref: 'Iliad 3.266', words: [{ g: 'μῆνιν' }], plain: true },
    iliad
  );
  assert.equal(masterRes.ok, true);
  assert.equal(masterRes.cleanedRow.words[0].etymology.includes('@사전'), false);
  assert.ok(masterRes.cleanedRow.words[0].etymology.length >= 80);

  // 3) 사전에 전혀 없는 단어에 @사전 오용 -> Hard 차단
  const badRes = validateRow(
    {
      ref: 'Iliad 3.266',
      trans: '임시',
      words: [
        {
          g: 'ζζζ',
          pos: '명사',
          lemma: 'ζζζ_미등록표제어',
          parse: 'sg.nom.m.',
          gloss_kr: '임시',
          gloss_en: 'temp',
          syntax: "[DP ζζζ] 주어다. 둘째 문장이다. 셋째 문장이다.",
          background: '첫째 배경이다. 둘째 배경이다. 셋째 배경이다.',
          etymology: '@사전',
        },
      ],
    },
    { ref: 'Iliad 3.266', words: [{ g: 'ζζζ' }], plain: true },
    iliad
  );
  assert.equal(badRes.ok, false);
});

test('HTTP 429 일시 속도/지출예방 제한 분류 및 --wait-429 / --429-backoff CLI 파싱', () => {
  assert.equal(
    isTemporaryRateLimitError(429, 'HTTP 429: Your project is temporarily rate-limited to prevent exceeding its monthly spending cap.'),
    true
  );
  assert.equal(isTemporaryRateLimitError(503, 'Service Unavailable'), true);
  assert.equal(isTemporaryRateLimitError(400, 'API key not valid'), false);
  assert.equal(isTemporaryRateLimitError(404, 'Model not found'), false);

  const defOpts = parseArgs(['--batch-submit']);
  assert.equal(defOpts.wait429, true);
  assert.deepEqual(defOpts.rateLimitBackoffSec, [120, 240, 420]);

  const customOpts = parseArgs(['--batch-submit', '--no-wait-429', '--429-backoff=30,60']);
  assert.equal(customOpts.wait429, false);
  assert.deepEqual(customOpts.rateLimitBackoffSec, [30, 60]);
});

test('초압축 토큰 4대 최적화: 단축 키 복원 · et/pp 생략 자동채움 · batchSize=6 · 고정 기능어 3키', () => {
  const meta = loadShellMetadata();
  const iliad = meta.byKey.get('iliad');

  // (3) 기본 batchSize=4 & 압축된 그리스어 systemPrompt (<3,000자)
  assert.equal(parseArgs([]).batchSize, 4);
  const grkSys = buildSystemPrompt(iliad);
  assert.ok(grkSys.length < 3000, `그리스어 systemPrompt 압축 부족: ${grkSys.length}자`);

  // (4) 고정 기능어 판정 (καὶ, δ᾽ 포함 / 다격 전치사 ἐπί 제외)
  assert.equal(lookupFixedGreekFunctionWord('καὶ')?.lemma, 'καί');
  assert.equal(lookupFixedGreekFunctionWord('δ᾽')?.lemma, 'δέ');
  assert.equal(lookupFixedGreekFunctionWord('ἐπί'), null);

  // (1)+(2)+(4) 단축 키 + 고정 기능어 3키(g,k,s) + 사전보유 동사 et/pp 키 생략 -> 정식 스키마 완전 복원
  const compactRow = {
    r: 'Iliad 20.1',
    t: '그리고 그들이 싸웠다.',
    w: [
      { g: 'καὶ', k: '그리고', s: '[CONJ καὶ] 앞뒤 절을 대등하게 연결한다.' },
      {
        g: 'μάρναντο',
        p: '동사',
        l: 'μάρναμαι',
        pa: '3rd.pl.impf.ind.mid.',
        k: '싸웠다',
        e: 'fought',
        s: "[VP μάρναντο] 복수 주어와 일치하는 정동사다. 미완료 상을 표지한다. 서사 배경 동작을 나타낸다.",
        b: '치열한 전투 장면을 묘사한다. 두 진영의 대치를 강조한다. 호메로스 서사의 긴장감을 높인다.',
        // et(etymology) 및 pp(principalParts) 모두 생략 -> 마스터 사전에서 자동 채움
      },
    ],
  };

  const expanded = expandCompactRow(compactRow);
  assert.equal(expanded.ref, 'Iliad 20.1');
  assert.equal(expanded.words[0].gloss_kr, '그리고');

  const res = validateRow(
    compactRow,
    { ref: 'Iliad 20.1', words: [{ g: 'καὶ' }, { g: 'μάρναντο' }], plain: true },
    iliad
  );
  assert.equal(res.ok, true, `압축 행 검증 실패: ${res.hardErrors.join(' | ')}`);
  const w0 = res.cleanedRow.words[0];
  assert.equal(w0.pos, '접속사');
  assert.equal(w0.lemma, 'καί');
  assert.equal(w0.parse, 'coord.conj.');
  assert.equal(w0.gloss_en, 'and');
  assert.ok(w0.background.length >= 10);
  assert.ok(w0.etymology.length >= 80);

  const w1 = res.cleanedRow.words[1];
  assert.ok(w1.principalParts && w1.principalParts.split(' – ').length === 6, `6슬롯 자동채움 실패: ${w1.principalParts}`);
  assert.ok(w1.etymology.length >= 80, '마스터 사전 어원 자동채움 실패');

  // 미등록 단어에서 et 생략 -> 여전히 Hard 차단
  const unregRes = validateRow(
    {
      r: 'Iliad 20.1',
      t: '임시 번역',
      w: [
        {
          g: 'ζζζ',
          p: '명사',
          l: 'ζζζ_미등록어',
          pa: 'sg.nom.m.',
          k: '임시',
          e: 'temp',
          s: '[DP ζζζ] 주어다. 둘째 문장이다. 셋째 문장이다.',
          b: '첫째 배경이다. 둘째 배경이다. 셋째 배경이다.',
        },
      ],
    },
    { ref: 'Iliad 20.1', words: [{ g: 'ζζζ' }], plain: true },
    iliad
  );
  assert.equal(unregRes.ok, false);

  // userPrompt에 [사전보유] "@" 압축 힌트가 출력되는지 확인
  const up = buildUserPrompt(iliad, 20, [
    { ref: 'Iliad 20.1', words: [{ g: 'καὶ' }, { g: 'μάρναντο' }] },
  ]);
  assert.ok(up.includes('[사전보유'));
  assert.ok(up.includes('μάρναντο→μάρναμαι(et,pp="@")'));
});

test('2단계 폴더 구조(data/<lang>/<work>/ 및 data/lexicons/): 5개 언어군 경로 해석·로드 검증', () => {
  const meta = loadShellMetadata();

  const iliad = meta.byKey.get('iliad');
  assert.ok(getWorkDataDir(iliad).endsWith(path.join('data', 'greek', 'iliad')));
  const il1 = loadChapterState(meta, iliad, 1);
  assert.ok(il1.linePath.endsWith(path.join('data', 'greek', 'iliad', 'data-linesIliad.js')));
  assert.ok(il1.rows.length > 600);

  const odyssey = meta.byKey.get('odyssey');
  const od2 = loadChapterState(meta, odyssey, 2);
  assert.ok(od2.linePath.endsWith(path.join('data', 'greek', 'odyssey', 'data-linesOdyssey2.js')));
  assert.equal(od2.hasBundle, true);
  assert.equal(od2.rows.length, 434);

  const metaWork = meta.byKey.get('meta');
  assert.ok(getWorkDataDir(metaWork).endsWith(path.join('data', 'latin', 'meta')));
  assert.ok(loadChapterState(meta, metaWork, 1).rows.length > 0);

  const vg1ch = meta.byKey.get('vg1ch');
  assert.ok(getWorkDataDir(vg1ch).endsWith(path.join('data', 'latin', 'vg1ch')));
  assert.equal(loadChapterState(meta, vg1ch, 1).hasBundle, true);

  const genesis = meta.byKey.get('genesis');
  assert.ok(getWorkDataDir(genesis).endsWith(path.join('data', 'hebrew', 'genesis')));
  assert.ok(loadChapterState(meta, genesis, 1).rows.length > 0);

  const cid = meta.byKey.get('cid');
  assert.ok(getWorkDataDir(cid).endsWith(path.join('data', 'spanish', 'cid')));
  assert.ok(loadChapterState(meta, cid, 1).rows.length > 0);

  const sanguo = meta.byKey.get('sanguo');
  assert.ok(/[\\/]data[\\/](hanmun|chinese)[\\/]sanguo$/.test(getWorkDataDir(sanguo)));
  assert.ok(loadChapterState(meta, sanguo, 1).rows.length > 0);

  const lex = getExternalGreekLexicon();
  assert.ok(Object.keys(lex.byLemma).length > 7000, 'data/lexicons/lexicon-greek.json 로드 실패');
});



