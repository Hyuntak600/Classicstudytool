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
  checkRef,
  sents,
  validatePrincipalParts,
  validateRow,
  calcCallCost,
  atomicWriteJsFile,
  loadShellMetadata,
  buildSystemPrompt,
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

test('calcCallCost: USD -> AUD(1.55) 정확한 요금 산정 (thinking + cached 포함)', () => {
  const lite = calcCallCost(MODELS.lite, {
    promptTokenCount: 1_000_000,
    cachedContentTokenCount: 200_000,
    candidatesTokenCount: 500_000,
    thoughtsTokenCount: 0,
  });
  // (0.8M * 0.10 + 0.2M * 0.01 + 0.5M * 0.40) = 0.08 + 0.002 + 0.20 = $0.282 USD
  assert.ok(Math.abs(lite.costUsd - 0.282) < 1e-9);
  assert.ok(Math.abs(lite.costAud - 0.282 * USD_TO_AUD) < 1e-9);

  const flash = calcCallCost(MODELS.quality, {
    promptTokenCount: 100_000,
    cachedContentTokenCount: 0,
    candidatesTokenCount: 40_000,
    thoughtsTokenCount: 10_000,
  });
  // (0.1M * 0.30 + 0.05M * 2.50) = 0.03 + 0.125 = $0.155 USD
  assert.ok(Math.abs(flash.costUsd - 0.155) < 1e-9);
  assert.ok(Math.abs(flash.costAud - 0.155 * USD_TO_AUD) < 1e-9);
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
  assert.ok(buildSystemPrompt(meta.byKey.get('meta')).includes('4슬롯'));
  assert.ok(buildSystemPrompt(meta.byKey.get('genesis')).includes('root'));
  assert.ok(buildSystemPrompt(meta.byKey.get('sanguo')).includes('simplified'));
});
