// 단어 정보 읽는 함수(SJ_vinfo, shell.html 의 sj-vocab-info-js): 정적 데이터(AI) + 내가 쓴 칸(memof) 을 합쳐 읽는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHELL = fs.readFileSync(path.join(ROOT, 'shell.html'), 'utf8');
const a = SHELL.indexOf('<script id="sj-vocab-info-js">'), b = SHELL.indexOf('</script>', a);
const CODE = SHELL.slice(a + '<script id="sj-vocab-info-js">'.length, b);

function make(lines = {}, opts = {}) {
  const ls = new Map(), loads = [];
  const ctx = {
    localStorage: { getItem: k => (ls.has(k) ? ls.get(k) : null), setItem: (k, v) => ls.set(k, String(v)) },
    STUDY_CHAPTERS: opts.chapters || [
      { dataVar: 'linesIliad6', containerId: 'linesContainerIliad6', workKey: 'iliad', book: 6 },
      { dataVar: 'linesIliad7', containerId: 'linesContainerIliad7', workKey: 'iliad', book: 7 },
      { dataVar: 'linesSanguo1', containerId: 'linesContainerSanguo1', workKey: 'sanguo', book: 1 }
    ],
    VOCAB_LINE_SOURCES: opts.vs || { iliad: { 6: 'linesIliad6' } },   // 옛 표: 6권만 있다
    loadChapterData: async dv => { loads.push(dv); if (!lines[dv]) throw new Error('없음'); return lines[dv]; },
    loadVocabData: () => JSON.parse(ls.get('vocabData') || '{}'), toggleVocabWord: () => true, openVocabWork: () => 'opened', saveVocabDataObj: d => ls.set('vocabData', JSON.stringify(d)), document: { addEventListener() {}, querySelector() { return null; } }, setTimeout: () => 0,
    Promise, JSON, String, Array, Object
  };
  ctx.window = ctx;
  vm.createContext(ctx); vm.runInContext(CODE, ctx);
  return { V: ctx.SJ_vinfo, ls, loads };
}
const L6 = [{ ref: 'Iliad 6.1', words: [{ g: 'Αὐτὰρ', lemma: 'αὐτάρ', pos: '접속사', gloss_kr: '그러나', parse: '불변화' }, { g: 'ἐπεὶ', lemma: 'ἐπεί', pos: '접속사', gloss_kr: '~한 뒤에' }, { g: 'ἀριστῆες' }] }];
const L7 = [{ ref: 'Iliad 7.1', words: [{ g: 'ὣς' }, { g: 'εἰπὼν' }] }];   // 아직 코딩 안 된 장: 낱말만 있다

test('연결 표(VOCAB_LINE_SOURCES)에 없는 책도 앱이 여는 장 목록(STUDY_CHAPTERS)으로 찾는다', () => {
  const { V } = make({ linesIliad6: L6, linesIliad7: L7 });
  assert.equal(V.dataVar('iliad', 6), 'linesIliad6');
  assert.equal(V.dataVar('iliad', 7), 'linesIliad7', '옛 표에 없는 7권도 따라온다');
  assert.equal(V.dataVar('iliad', 99), null);
  assert.equal(V.memoKey('iliad', 6, 'Iliad 6.1', 2), 'memoc::linesContainerIliad6::Iliad 6.1::2');
});

test('코딩된 단어: AI 정답을 읽고, 내가 쓴 뜻이 있으면 그것을 먼저 보이되 둘 다 정답으로 인정한다', async () => {
  const { V, ls } = make({ linesIliad6: L6 });
  const item = { ref: 'Iliad 6.1', wIdx: 0, savedAt: 1 };   // 복사본 없이 위치만
  let r = await V.resolve('iliad', 6, item);
  assert.equal(r.gloss_kr, '그러나'); assert.equal(r.glossFrom, 'ai'); assert.equal(r.registered, true);
  assert.equal(r.lemma, 'αὐτάρ'); assert.equal(r.g, 'Αὐτὰρ');
  ls.set('memof::memoc::linesContainerIliad6::Iliad 6.1::0::meaning', '그런데');
  r = await V.resolve('iliad', 6, item);
  assert.equal(r.gloss_kr, '그런데', '내가 쓴 뜻이 먼저'); assert.equal(r.glossFrom, 'own');
  assert.equal(JSON.stringify(r.answers), JSON.stringify(['그런데', '그러나']), '채점은 둘 다 인정');
});

test('코딩 안 된 단어: 뜻이 없으면 미등록, 내가 뜻을 쓰면 등록', async () => {
  const { V, ls } = make({ linesIliad7: L7 });
  const item = { ref: 'Iliad 7.1', wIdx: 1, savedAt: 1 };
  let r = await V.resolve('iliad', 7, item);
  assert.equal(r.registered, false); assert.equal(r.gloss_kr, ''); assert.equal(r.g, 'εἰπὼν');
  assert.equal(r.glossFrom, null);
  ls.set('memof::memoc::linesContainerIliad7::Iliad 7.1::1::meaning', '말하고서');
  r = await V.resolve('iliad', 7, item);
  assert.equal(r.registered, true); assert.equal(r.gloss_kr, '말하고서'); assert.equal(r.glossFrom, 'own');
});

test('정적 데이터를 못 읽으면 옛 단어장에 복사돼 있던 값을 마지막 대안으로 쓴다(이전 단계 호환)', async () => {
  const { V } = make({});   // 데이터 없음
  const r = await V.resolve('iliad', 6, { ref: 'Iliad 6.1', wIdx: 0, g: 'Αὐτὰρ', gloss_kr: '그러나', lemma: 'αὐτάρ' });
  assert.equal(r.gloss_kr, '그러나'); assert.equal(r.glossFrom, 'copy'); assert.equal(r.registered, true); assert.equal(r.lemma, 'αὐτάρ');
});

test('한문 작품은 meaning 필드를 뜻으로 읽는다', async () => {
  const { V } = make({ linesSanguo1: [{ ref: '삼국지 1.1', words: [{ g: '天下', meaning: '천하' }] }] });
  const r = await V.resolve('sanguo', 1, { ref: '삼국지 1.1', wIdx: 0 });
  assert.equal(r.gloss_kr, '천하'); assert.equal(r.registered, true);
});

test('책 파일은 한 번만 불러오고, 좌우 문맥은 위치로 읽는다', async () => {
  const { V, loads } = make({ linesIliad6: L6 });
  await V.resolve('iliad', 6, { ref: 'Iliad 6.1', wIdx: 0 }); await V.resolve('iliad', 6, { ref: 'Iliad 6.1', wIdx: 1 });
  assert.equal(loads.length, 1, '같은 책은 한 번만');
  const c = await V.context('iliad', 6, 'Iliad 6.1', 1, 2);
  assert.equal(c.word, 'ἐπεὶ'); assert.equal(JSON.stringify(c.left), JSON.stringify(['Αὐτὰρ'])); assert.equal(JSON.stringify(c.right), JSON.stringify(['ἀριστῆες']));
  const done = []; await V.preload([['iliad', 6], ['iliad', 7]], p => done.push(p[1]));
  assert.equal(JSON.stringify(done), JSON.stringify([6, 7]), '순서대로 미리 불러 둔다(없는 책은 건너뜀)');
});

test('정적 파일이 고쳐져 위치 번호가 다른 단어를 가리키면 같은 글자의 단어를 찾고, 못 찾으면 엉뚱한 뜻을 보이지 않는다', async () => {
  const { V } = make({ linesIliad6: L6 });
  // 단어장에는 'ἐπεὶ' 를 위치 0 으로 저장했는데, 지금 정적 파일에서는 위치 1 이다
  let r = await V.resolve('iliad', 6, { ref: 'Iliad 6.1', wIdx: 0, g: 'ἐπεὶ' });
  assert.equal(r.gloss_kr, '~한 뒤에'); assert.equal(r.g, 'ἐπεὶ'); assert.equal(JSON.stringify(V.moved()), JSON.stringify([['Iliad 6.1', 0, 1]]));
  // 그 글자가 행에 없으면(단어가 지워짐) 위치 0 의 다른 단어 뜻을 대신 보이지 않는다
  r = await V.resolve('iliad', 6, { ref: 'Iliad 6.1', wIdx: 0, g: '없는말' });
  assert.equal(r.gloss_kr, ''); assert.equal(r.registered, false);
});

test('단어장 덮어쓰기: 정적·내 칸으로 읽은 값이 항목 위에 얹히고, 읽기 전에는 옛 복사본이 그대로 보인다', async () => {
  const { V, ls } = make({ linesIliad6: L6 });
  const ctxLoad = () => V;   // 읽기 전: 복사본 그대로
  ls.set('vocabData', JSON.stringify({ iliad: { 6: [{ ref: 'Iliad 6.1', wIdx: 0, g: 'Αὐτὰρ', gloss_kr: '옛 복사본', savedAt: 1 }] } }));
  // loadVocabData 는 make 의 ctx 에 있다 — 시험용으로 SJ_vinfo 를 통해 직접 읽는다
  await V.hydrate();
  const cache = V._cache();
  assert.equal(cache['iliad|6|Iliad 6.1|0'].gloss_kr, '그러나', '정적 데이터가 옛 복사본보다 우선');
  assert.equal(V.ready(), true);
});

test('미등록: 뜻이 없는 단어는 미등록이고, 내가 뜻을 쓰면 바로 등록이 된다', async () => {
  const { V, ls } = make({ linesIliad7: L7 });
  const it = { ref: 'Iliad 7.1', wIdx: 1, g: 'εἰπὼν' };
  assert.equal(V.unreg('iliad', 7, it), true);
  assert.equal(V.registered('iliad', 7, it), false);
  ls.set('memof::memoc::linesContainerIliad7::Iliad 7.1::1::meaning', '말하고서');
  assert.equal(V.unreg('iliad', 7, it), false, '내가 뜻을 쓰면 등록');
  assert.equal(V.unreg('iliad', 6, { ref: 'Iliad 6.1', wIdx: 0, gloss_kr: '그러나' }), false, '뜻이 있는 단어는 등록');
});

test('저장 줄이기: 정적·내 칸에서 읽은 값은 복사본을 떼고, 정적에 없는 값과 못 읽은 책의 항목은 그대로 둔다', async () => {
  const { V, ls } = make({ linesIliad6: L6 });
  const full = { ref: 'Iliad 6.1', wIdx: 0, g: 'Αὐτὰρ', lemma: 'αὐτάρ', pos: '접속사', gloss_kr: '그러나', parse: '불변화', principalParts: '복사본에만 있는 주요형', gloss_en: 'but', savedAt: 5 };
  const lost = { ref: 'Iliad 9.9', wIdx: 0, g: '못읽음', gloss_kr: '복사본 뜻', lemma: 'x', savedAt: 6 };   // 7권 아닌 책: 정적 데이터 없음
  ls.set('vocabData', JSON.stringify({ iliad: { 6: [full], 9: [lost] } }));
  await V.hydrate();
  const saved = JSON.parse(ls.get('vocabData'));
  assert.equal(JSON.stringify(Object.keys(saved.iliad[6][0]).sort()), JSON.stringify(['g', 'gloss_en', 'principalParts', 'ref', 'savedAt', 'wIdx']), '정적에 있는 값(원형·품사·뜻·형태 분석)은 떼고, 정적에 없는 주요형·영어 뜻은 남긴다');
  assert.equal(saved.iliad[6][0].principalParts, '복사본에만 있는 주요형');
  assert.equal(saved.iliad[9][0].gloss_kr, '복사본 뜻', '못 읽은 책은 그대로');
  assert.equal(saved.iliad[9][0].lemma, 'x');
});
