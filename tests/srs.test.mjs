// 단어장 암기 점수: 계산(srs/model.js) + 앱 블록(sj-srs-js)을 실제 동기화 블록(sj-sync-js)·서버(worker)와 함께 돌려 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { SRS_CONFIG as C } from '../srs/config.js';
import {
  srsNew, srsScore, srsReview, srsBand, srsIsDue, srsStats, srsSummarize, srsReviewOrder, srsOftenMissed,
  srsMerge, srsEncode, srsDecode, srsFromLegacy, srsLogAdd, srsLogPrune, srsTotals, srsDaysUntilDue, SRS_DAY, SRS_EPOCH, SRS_MIG_DEV
} from '../srs/model.js';
import { inlineSrsCode, START, END } from '../scripts/srs_inline.mjs';
import worker from '../worker/index.js';
import { makeD1 } from './d1-shim.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHELL = fs.readFileSync(path.join(ROOT, 'shell.html'), 'utf8').replace(/\r\n/g, '\n');
const T0 = Date.UTC(2026, 11, 1, 9);
const H = 3600000;
const J = x => JSON.parse(JSON.stringify(x));   // vm 안에서 만든 객체를 비교할 수 있게
const rev = (st, g, type, t, dev = 'dA') => srsReview(st, g, type, t, dev).st;

/* ---------- 계산 ---------- */
// 로그인 흉내(2026-12-23): 로그인하면 계정 공간으로 들어가려고 켜짐 신호를 적고 화면을 다시 불러온다. 시험에서는 다시 불러온 뒤의 상태(sjSyncOn·sjSyncState)를 만들고 첫 동기화를 한다.
async function signIn(A) {
  let reloaded = 0; A.location = A.location || {}; A.location.reload = () => { reloaded++; };
  A.SJ_sync.devLogin();   // 다시 불러오느라 끝나지 않는 약속이라 기다리지 않는다
  for (let i = 0; i < 200 && !reloaded; i++) await new Promise(r => setTimeout(r, 5));
  if (!reloaded) throw new Error('다시 불러오기가 불리지 않음');
  await A.__env.DB.prepare('UPDATE users SET nick_key = id WHERE nick_key IS NULL').run();   // 닉네임을 정한 계정으로(정하기 전에는 동기화 403)
  const nx = A.localStorage.getItem('sjSpaceNext'); if (nx) { A.localStorage.setItem('sjSyncState', nx); A.localStorage.removeItem('sjSpaceNext'); }
  A.localStorage.removeItem('sjAskUpload');
  // 이 시험 기기의 자료를 '계정 공간에 이미 있는 자료'처럼 서버에 올린다(동기화 규칙만 검사한다. 기기 공간→계정 공간 이동은 tests/space.test.mjs)
  A.SJ_sync.markAll();
  return A.SJ_sync.now();
}

test('shell.html 의 점수 계산 사본이 srs/config.js·model.js 와 같다', () => {
  const a = SHELL.indexOf(START), b = SHELL.indexOf(END);
  assert.ok(a > 0 && b > a);
  assert.equal(SHELL.slice(a + START.length, b).trim(), inlineSrsCode(), 'node scripts/srs_inline.mjs 를 돌리세요');
});

test('새 단어는 시작 점수(10), 감소는 지수형: 안정도만큼 지나면 최고점의 90%', () => {
  const st = srsNew(T0);
  assert.equal(srsScore(st, T0), C.startScore);
  assert.equal(srsScore(null, T0), C.startScore);
  const s = { ...st, p: 80, s: 5 };
  assert.ok(Math.abs(srsScore(s, T0 + 5 * SRS_DAY) - 72) < 1e-9);
  assert.ok(Math.abs(srsScore(s, T0 + 10 * SRS_DAY) - 64.8) < 1e-9);
  // 처음엔 빨리, 안정도가 크면 천천히
  assert.ok(srsScore({ ...s, s: 1 }, T0 + 7 * SRS_DAY) < srsScore({ ...s, s: 30 }, T0 + 7 * SRS_DAY));
});

test('복습할 차례마다 맞히면 점수가 올라 90 가까이 가고 외움이 된다', () => {
  let st = srsNew(T0), t = T0, prev = st.p, n = 0;
  while (!st.m && n < 20) {
    t += SRS_DAY; while (n && !srsIsDue(st, t)) t += SRS_DAY;
    st = rev(st, 1, 'meaning', t); n++;
    assert.ok(st.p > prev, '맞히면 오른다'); prev = st.p;
  }
  assert.ok(n >= 5 && n <= 9, `외움까지 ${n}번`);
  assert.equal(st.m, 1);
  assert.ok(st.p >= C.masteredAt);
  assert.equal(srsStats(st, t).band, 'mastered');
});

test('틀리면 점수·안정도가 내려가고 연속 정답이 끊긴다', () => {
  let st = srsNew(T0);
  st = rev(st, 1, 'meaning', T0 + SRS_DAY); st = rev(st, 1, 'meaning', T0 + 3 * SRS_DAY);
  const before = st;
  st = rev(st, 0, 'meaning', T0 + 6 * SRS_DAY);
  assert.ok(st.p < before.p && st.s <= before.s && st.s <= C.wrongMaxStability);
  assert.equal(st.k, 0);
  assert.deepEqual(srsTotals(st), { n: 3, c: 2 });
});

test('유형 가중치: 뜻 고르기 < 원어 쓰기·빈칸 < 문법 분석·주요형', () => {
  const base = { ...srsNew(T0), p: 40, s: 2 }, t = T0 + 2 * SRS_DAY;
  const g = type => rev(base, 1, type, t).p;
  assert.ok(g('choose') < g('write'));
  assert.equal(g('write'), g('cloze'));
  assert.ok(g('write') < g('parse'));
  assert.equal(g('parse'), g('pparts'));
});

test('같은 자리에서 몰아서 맞히면 하루 뒤 맞힐 때보다 덜 오른다', () => {
  let cram = rev(srsNew(T0), 1, 'meaning', T0), spaced = rev(srsNew(T0), 1, 'meaning', T0);
  cram = rev(cram, 1, 'meaning', T0 + 60000);
  spaced = rev(spaced, 1, 'meaning', T0 + SRS_DAY);
  assert.ok(cram.p < spaced.p && cram.s < spaced.s);
});

test('외운 단어: 연속 정답일수록 안정도가 더 크게 늘고, 선 아래로 내려갈 때만 복습에 나온다', () => {
  const m = { ...srsNew(T0), p: 92, s: 20, m: 1, k: 1, a: { dA: [6, 6] } };
  const t = T0 + 20 * SRS_DAY;
  const a = rev(m, 1, 'meaning', t), b = rev({ ...m, m: 0 }, 1, 'meaning', t);
  assert.ok(a.s > b.s, '외운 단어는 연속 정답 보너스');
  assert.ok(rev({ ...m, k: 4 }, 1, 'meaning', t).s > a.s, '연속 정답이 길수록 더');
  // 외운 단어(최고점 92): 점수가 최고점의 95%(87.4) 아래로 내려가면 시험 복습에 나온다. 그 전에는 외움 그대로
  const soon = T0 + 5 * SRS_DAY;
  assert.ok(srsScore(m, soon) > 92 * C.masteredDueRatio);
  assert.equal(srsStats(m, soon).band, 'mastered');
  assert.equal(srsIsDue(m, soon), false);
  const later = T0 + 20 * SRS_DAY;
  assert.ok(srsScore(m, later) < 92 * C.masteredDueRatio);
  assert.equal(srsIsDue(m, later), true);
  assert.equal(srsStats(m, T0 + 40 * SRS_DAY).band, 'mastered', '90 아래로 내려가도 외움 표시는 유지');
});

test('연습하기: 처음 별표 10점 → 맞힐 때마다 +20, 89 까지만(외움이 되지 않음), 몰아서 하면 덜 오름', () => {
  let st = srsNew(T0);
  assert.equal(srsScore(st, T0), C.startScore);
  st = srsReview(st, 1, 'meaning', T0 + 1 * SRS_DAY, 'dA', C, 'practice').st;
  assert.ok(Math.abs(st.p - 30) < 0.11, '10 + 20');
  for (let i = 2; i <= 6; i++) st = srsReview(st, 1, 'meaning', T0 + i * SRS_DAY, 'dA', C, 'practice').st;
  assert.equal(st.p, C.practiceCap, '연습만으로는 89');
  assert.equal(st.m, 0, '연습만으로는 외움이 되지 않는다');
  const cram = srsReview(srsNew(T0), 1, 'meaning', T0, 'dA', C, 'practice').st, cram2 = srsReview(cram, 1, 'meaning', T0 + H, 'dA', C, 'practice').st;
  assert.ok(cram2.p - cram.p < 10, '8시간 안에 다시 맞히면 덜 오른다');
  assert.equal(srsReview(srsNew(T0), 1, 'meaning', T0 + SRS_DAY, 'dA', C, 'practice').st.p < srsReview(srsNew(T0), 1, 'meaning', T0 + SRS_DAY, 'dA', C, 'exam').st.p, true);
});

test('시험보기: 처음 맞히면 90, 90 이상에서는 100 쪽으로 계단, 안정도가 크게 늘어 점점 천천히 떨어진다', () => {
  let st = srsReview(srsNew(T0), 1, 'meaning', T0 + SRS_DAY, 'dA', C, 'exam').st;
  assert.equal(st.p, 90); assert.equal(st.m, 1); assert.ok(st.s >= C.examMinStability);
  const ps = [st.p], ss = [st.s];
  let t = T0 + SRS_DAY;
  for (let i = 0; i < 6; i++) { t += Math.ceil(st.s) * SRS_DAY; st = srsReview(st, 1, 'meaning', t, 'dA', C, 'exam').st; ps.push(st.p); ss.push(st.s); }
  assert.deepEqual(ps.slice(0, 4), [90, 95, 97.5, 98.8], '90 → 95 → 97.5 → 98.8 …');
  assert.equal(st.p, 100, '결국 100');
  for (let i = 1; i < ss.length; i++) assert.ok(ss[i] > ss[i - 1], '안정도는 계속 늘어난다');
  assert.ok(st.s > 100, '거의 안 떨어진다');
  // 100 은 한참 뒤에야 99 쯤으로 내려오고, 그때 맞히면 다시 100
  const t99 = t + Math.round(st.s * Math.log(0.99) / Math.log(C.decayBase)) * SRS_DAY;
  assert.ok(srsScore(st, t99) >= 98.5 && srsScore(st, t99) <= 99.6);
  assert.equal(srsReview(st, 1, 'meaning', t99, 'dA', C, 'exam').st.p, 100);
});

test('시험보기에서 90 이상 단어를 틀리면 점수는 조금, 안정도는 크게 줄어 떨어지는 속도가 빨라진다', () => {
  let st = { ...srsNew(T0), p: 100, s: 100, m: 1, k: 4, a: { dA: [8, 8] }, t: T0 };
  const t = T0 + 30 * SRS_DAY;
  const w = srsReview(st, 0, 'meaning', t, 'dA', C, 'exam').st;
  assert.ok(w.p < st.p && w.p >= 90, '점수는 조금');
  assert.ok(w.s <= st.s * C.examWrongHigh.stabilityMul + 0.01, '안정도는 크게');
  assert.ok(srsScore(w, t + 10 * SRS_DAY) < srsScore(st, t + 10 * SRS_DAY), '같은 날이 지나도 더 많이 떨어진다');
  assert.equal(w.k, 0);
});

test('외운 단어를 틀리면 외움에서 내려오고 다시 자주 복습한다', () => {
  const m = { ...srsNew(T0), p: 95, s: 200, m: 1, k: 6, a: { dA: [10, 10] } };
  const t = T0 + 100 * SRS_DAY;
  const st = rev(m, 0, 'meaning', t);
  assert.equal(st.m, 0);
  assert.ok(st.p <= C.masteredLapseScore);
  assert.ok(st.s <= C.masteredLapseMaxStability);
  assert.equal(st.k, 0);
  assert.notEqual(srsStats(st, t).band, 'mastered');
  assert.equal(srsIsDue(st, t + C.minGapHours * H), true, '곧 다시 복습');
});

test('점수대 경계: 0~30 · 30~60 · 60~90 · 90 이상', () => {
  assert.equal(srsBand(29.9, 0), 0); assert.equal(srsBand(30, 0), 1);
  assert.equal(srsBand(59.9, 0), 1); assert.equal(srsBand(60, 0), 2);
  assert.equal(srsBand(89.9, 0), 2); assert.equal(srsBand(90, 0), 3);
  assert.equal(srsBand(50, 1), 3, '외움 표시는 점수가 내려가도 외움');
});

test('오늘 복습: 선 아래인 것만, 점수 낮은 것 → 정답률 낮은 것 먼저. 방금 본 것·새 단어는 빠짐', () => {
  const t = T0 + 30 * SRS_DAY;
  const mk = (p, n, c, at = T0) => ({ st: { p, s: 1, t: at, k: 0, m: 0, a: { dA: [n, c] } } });
  const lowGood = mk(40, 4, 4), lowBad = mk(40, 4, 1), high = { st: { p: 99, s: 365, t: T0, k: 0, m: 0, a: { dA: [3, 3] } } };
  const recent = mk(20, 2, 0, t - H), fresh = { st: null }, freshSt = { st: srsNew(T0) };
  assert.deepEqual(srsReviewOrder([lowGood, high, recent, lowBad, fresh, freshSt], t), [lowBad, lowGood]);
});

test('자주 틀린 단어: 시도 3번 이상, 정답률 0.6 미만만', () => {
  const e = (n, c) => ({ st: { ...srsNew(T0), a: { dA: [n, c] } } });
  const out = srsOftenMissed([e(2, 0), e(3, 1), e(5, 3), e(10, 2), e(3, 2)]);
  assert.deepEqual(out.map(x => x.attempts), [10, 3]);   // 0.2, 0.33 (0.6·0.67·시도 2는 빠짐)
  assert.equal(out[0].miss, 8);
});

test('요약: 평균 점수와 점수대별 개수(점수 막대·진도 원용)', () => {
  const sts = [null, { ...srsNew(T0), p: 45, a: { dA: [1, 1] } }, { ...srsNew(T0), p: 75, a: { dA: [2, 2] } }, { ...srsNew(T0), p: 95, s: 50, m: 1, a: { dA: [6, 6] } }];
  const s = srsSummarize(sts, T0);
  assert.equal(s.n, 4);
  assert.equal(s.avg, Math.round((10 + 45 + 75 + 95) / 4));
  assert.deepEqual(s.bands, { learn: 1, again: 1, firm: 1, mastered: 1 });
});

test('저장 형식: 짧은 배열로 왕복, 망가진 값은 버림', () => {
  const st = { p: 63.4, s: 4.27, t: SRS_EPOCH + 12345 * 60000, k: 3, m: 0, a: { dB: [4, 3], dA: [2, 1] } };
  assert.deepEqual(srsEncode(st), [63.4, 4.27, 12345, 3, 0, 'dA', 2, 1, 'dB', 4, 3]);
  assert.deepEqual(srsDecode(srsEncode(st)), st);
  assert.equal(srsDecode([1, 2, 3]), null);
  assert.equal(srsDecode('x'), null);
  assert.equal(srsDecode([1, 2, 3, 4, 5, 'dA', 1]), null);
  assert.equal(srsDecode([NaN, 2, 3, 4, 5]), null);
});

test('두 기기 합치기: 시도·맞힌 수는 중복 없이 더하고, 안정도·마지막 복습은 최근 쪽', () => {
  let a = srsNew(T0), b = srsNew(T0);
  a = rev(a, 1, 'meaning', T0 + SRS_DAY, 'dA'); a = rev(a, 0, 'meaning', T0 + 2 * SRS_DAY, 'dA');
  b = rev(b, 1, 'meaning', T0 + 3 * SRS_DAY, 'dB');
  const m = srsMerge(a, b);
  assert.deepEqual(srsTotals(m), { n: 3, c: 2 });
  assert.equal(m.t, b.t); assert.equal(m.s, b.s); assert.equal(m.p, b.p);
  assert.deepEqual(srsMerge(b, a), m, '순서와 상관없음');
  assert.deepEqual(srsMerge(m, a), m, '같은 기록을 다시 받아도 두 번 세지 않음');
  assert.deepEqual(srsMerge(m, m), m);
  const a2 = rev(m, 1, 'meaning', T0 + 5 * SRS_DAY, 'dA');
  const m2 = srsMerge(m, a2);
  assert.deepEqual(srsTotals(m2), { n: 4, c: 3 });
  assert.equal(m2.t, a2.t);
});

test('예전 자료 옮기기: 칸 → 점수, 외움 표시 → 외움, 시험 기록 → 시도·맞힌 수(모든 기기에서 같은 이름)', () => {
  assert.equal(srsFromLegacy({ now: T0 }), null);
  const s1 = srsFromLegacy({ srs: { g2k: { b: 3, n: 3, m: 1, iv: 7, t: T0 } }, now: T0 });
  assert.equal(s1.p, C.legacyBoxScore[3]); assert.equal(s1.s, 7); assert.equal(s1.m, 0);
  assert.deepEqual(s1.a, { [SRS_MIG_DEV]: [4, 3] });
  const s2 = srsFromLegacy({ srs: { g2k: { b: 5, n: 5, iv: 30, t: T0 } }, mem: true, quiz: { n: 9, c: 7 }, now: T0 });
  assert.equal(s2.m, 1); assert.ok(s2.p >= C.masteredAt); assert.ok(s2.s >= C.legacyMasteredStability);
  assert.deepEqual(srsTotals(s2), { n: 9, c: 7 });
  const s3 = srsFromLegacy({ mem: true, savedAt: T0 - SRS_DAY, now: T0 });
  assert.equal(s3.m, 1); assert.equal(s3.t, T0 - SRS_DAY); assert.equal(srsStats(s3, T0).fresh, false);
  assert.ok(srsDaysUntilDue(s3, T0) > 10, '외운 단어는 한참 뒤 복습(안정도 30일 → 약 15일)');
});

test('복습 기록: 오래된 것·넘치는 것은 앞에서부터 정리', () => {
  let log = [];
  const cfg = { ...C, log: { maxEntries: 5, maxDays: 10 } };
  for (let i = 0; i < 8; i++) log = srsLogAdd(log, 'iliad|1|Iliad 1.1::0', i % 2, 40, 'meaning', T0 + i * H, cfg);
  assert.equal(log.length, 5);
  assert.deepEqual(log[log.length - 1].slice(1), ['iliad|1|Iliad 1.1::0', 2, 40, 2]);
  assert.equal(srsLogPrune(log, T0 + 20 * SRS_DAY, cfg).length, 0);
});

/* ---------- 앱 블록 + 동기화 + 서버 ---------- */
const ORIGIN = 'https://feat-backend-payment-classicstudytool.hyuntaks.workers.dev';
function scriptById(id) {
  const a = SHELL.indexOf(`<script id="${id}">`), b = SHELL.indexOf('</script>', a);
  return SHELL.slice(a + `<script id="${id}">`.length, b);
}
// IndexedDB 흉내: 요청이 다 끝나면 트랜잭션 oncomplete
function fakeIdb(store) {
  const later = f => setTimeout(f, 0);
  return {
    open() {
      const req = {};
      later(() => {
        req.result = {
          createObjectStore() {}, close() {},
          transaction() {
            let pending = 0; const t = {};
            const op = f => { pending++; const q = {}; later(() => { q.result = f(); q.onsuccess && q.onsuccess(); if (--pending === 0) later(() => t.oncomplete && t.oncomplete()); }); return q; };
            t.objectStore = () => ({
              get: k => op(() => structuredClone(store.get(k))),
              put: (v, k) => op(() => { store.set(k, structuredClone(v)); }),
              delete: k => op(() => { store.delete(k); })
            });
            return t;
          }
        };
        req.onsuccess && req.onsuccess();
      });
      return req;
    }
  };
}
class MemStorage {
  constructor(seed) { Object.defineProperty(this, '_m', { value: new Map() }); if (seed) for (const k of Object.keys(seed)) this._m.set(k, String(seed[k])); }
  getItem(k) { return this._m.has(String(k)) ? this._m.get(String(k)) : null; }
  setItem(k, v) { this._m.set(String(k), String(v)); }
  removeItem(k) { this._m.delete(String(k)); }
  key(i) { return [...this._m.keys()][i] ?? null; }
  get length() { return this._m.size; }
}
function makeApp(env, jar, opt = {}) {
  // 기기마다 Storage 클래스를 따로(동기화 블록이 prototype.setItem 을 감싼다)
  class Storage extends MemStorage {}
  const localStorage = new Storage(opt.seed);
  if (opt.from) for (const [k, v] of opt.from._m) localStorage._m.set(k, v);
  const idbStore = opt.idbStore || new Map();
  const calls = { n: 0 };
  const fetch = async (p, o = {}) => {
    calls.n++;
    const headers = { ...(o.headers || {}) };
    if (jar.cookie) headers.cookie = jar.cookie;
    if (o.method && o.method !== 'GET') headers.origin = ORIGIN;
    const r = await worker.fetch(new Request(ORIGIN + p, { method: o.method || 'GET', headers, body: o.body }), env);
    const sc = r.headers.get('set-cookie'); if (sc) jar.cookie = sc.split(';')[0];
    return r;
  };
  const LSget = k => { try { return JSON.parse(localStorage.getItem(k) || '{}'); } catch (e) { return {}; } };
  const memKey = it => it.ref + '::' + it.wIdx;
  const ctx = {
    localStorage, Storage, indexedDB: fakeIdb(idbStore), fetch, console: { info() {}, warn() {} },
    setTimeout: (f, ms) => setTimeout(f, Math.min(ms, 5)), clearTimeout, addEventListener() {},
    document: { addEventListener() {}, hidden: false, readyState: 'complete', getElementById: () => null, querySelector: () => null },
    location: { hostname: 'unstolenclassics.com', search: '', pathname: '/shell.html', hash: '' }, URLSearchParams, confirm: () => true,
    __ulStr: '{}', __ulVer: 0, __ulReady: true, __ulLS: false, USER_LINES_KEY: 'userLines',
    SJ_f: (k, ...a) => k.replace(/\{(\d)\}/g, (m, i) => a[i]),
    vocabMemKey: memKey,
    loadVocabData: () => LSget('vocabData'), loadSrs: () => LSget('vocabSrs'), loadVocabMemorized: () => LSget('vocabMemorized'),
    getQuizSessions: (wk, b) => ((LSget('vocabQuizSessions')[wk] || {})[b] || []),
    getVocabMemDirs: (wk, b, it) => { const e = ((LSget('vocabMemorized')[wk] || {})[b] || {})[memKey(it)]; return e === true ? { g2k: true, k2g: true } : { g2k: !!(e && e.g2k), k2g: !!(e && e.k2g) }; },
    setVocabMemDir: (wk, b, it, dir, v) => {
      const d = LSget('vocabMemorized'); d[wk] = d[wk] || {}; d[wk][b] = d[wk][b] || {};
      const e = d[wk][b][memKey(it)] || { g2k: false, k2g: false }; e[dir] = v;
      if (!e.g2k && !e.k2g) delete d[wk][b][memKey(it)]; else d[wk][b][memKey(it)] = e;
      localStorage.setItem('vocabMemorized', JSON.stringify(d));
    }
  };
  ctx.window = ctx;
  ctx.__env = env;
  ctx.saveUserLines = o => { ctx.__ulStr = JSON.stringify(o); ctx.__ulVer++; return true; };
  vm.createContext(ctx);
  // 옛 버전 앱 = 점수를 넣기 전 main 의 동기화 블록 그대로(tests/fixtures/sync-before-score.js), 점수 블록 없음
  const syncCode = opt.oldApp ? fs.readFileSync(path.join(ROOT, 'tests/fixtures/sync-before-score.js'), 'utf8') : scriptById('sj-sync-js');
  vm.runInContext(syncCode, ctx);
  if (!opt.oldApp) vm.runInContext(scriptById('sj-srs-js'), ctx);
  ctx.calls = calls; ctx.idbStore = idbStore;
  return ctx;
}
async function ready(app) { for (let i = 0; i < 400 && !app.SJ_score.ready(); i++) await new Promise(r => setTimeout(r, 2)); assert.ok(app.SJ_score.ready()); }
const W = { ref: 'Iliad 1.1', wIdx: 0, g: 'μῆνιν', savedAt: Date.now() - 3 * SRS_DAY };
const W2 = { ref: 'Iliad 1.2', wIdx: 3, g: 'οὐλομένην', savedAt: Date.now() - 3 * SRS_DAY };
const newEnv = () => ({ APP_ENV: 'preview', DB: makeD1(path.join(ROOT, 'migrations')), ASSETS: { fetch: async () => new Response('') } });
const ROWK = 'vocabScore\u001filiad\u001f1\u001fIliad 1.1::0';

test('예전 자료를 처음 한 번 옮기고(IndexedDB), 다시 열어도 두 번 옮기지 않는다. 외움 표시도 맞춘다', async () => {
  const seed = {
    vocabData: JSON.stringify({ iliad: { 1: [W, W2] } }),
    vocabSrs: JSON.stringify({ iliad: { 1: { 'Iliad 1.1::0': { g2k: { b: 2, n: 2, m: 1, iv: 3, t: T0 } } } } }),
    vocabMemorized: JSON.stringify({ iliad: { 1: { 'Iliad 1.2::3': { g2k: true, k2g: false } } } }),
    vocabQuizSessions: JSON.stringify({ iliad: { 1: [{ results: [true, false, false, false].map(c => ({ ref: 'Iliad 1.1', wIdx: 0, correct: c })) }] } }),
    vocabScore: '{}'   // 옛 버전 앱이 동기화로 받아 남긴 빈 값
  };
  const app = makeApp(newEnv(), {}, { seed });
  await ready(app); await app.SJ_score.flush();
  assert.equal(app.localStorage.getItem('vocabScore'), null, '빈 값은 치움');
  const s1 = app.SJ_score.stats('iliad', 1, W), s2 = app.SJ_score.stats('iliad', 1, W2);
  assert.equal(s1.attempts, 4); assert.equal(s1.correct, 2);
  assert.equal(s2.mastered, true); assert.equal(s2.band, 'mastered');
  assert.ok(app.idbStore.get('vocabScoreMeta').mig);
  assert.ok(typeof app.idbStore.get('vocabScore') === 'string');
  // 한 번 더 열어도 그대로(두 번 옮기지 않음)
  const app2 = makeApp(newEnv(), {}, { from: app.localStorage, idbStore: app.idbStore });
  await ready(app2);
  assert.equal(app2.SJ_score.stats('iliad', 1, W).attempts, 4);
  assert.equal(app2.SJ_score.str(), app.SJ_score.str());
  // 기록하면 외움 표시(vocabMemorized)를 점수와 맞춘다: 외운 단어를 틀리면 해제
  const r = app2.SJ_score.record('iliad', 1, W2, 0, 'g2k');
  assert.ok(r.prev >= C.masteredAt);
  assert.equal(JSON.parse(app2.localStorage.getItem('vocabMemorized')).iliad['1']['Iliad 1.2::3'], undefined);
  assert.equal(app2.SJ_score.stats('iliad', 1, W2).mastered, false);
  // 시험에서 '맞은 걸로' 바꾸면 방금 기록을 고친다(두 번 세지 않음)
  app2.SJ_score.amend('iliad', 1, W2, 1, 'g2k');
  const s2b = app2.SJ_score.stats('iliad', 1, W2);
  assert.equal(s2b.attempts, J(app.SJ_score.stats('iliad', 1, W2)).attempts + 1);
  // 복습 결과 기록(조정용)
  const log = J(app2.SJ_score.exportLog().log);
  assert.equal(log.length, 1); assert.deepEqual(log[0].slice(1, 3), ['iliad|1|Iliad 1.2::3', 2]);
  // 요약·목록 함수
  const sum = J(app2.SJ_score.summary('iliad'));
  assert.equal(sum.n, 2);
  const bb = app2.SJ_score.byBand('iliad', 1);
  assert.equal(bb.learn.length + bb.again.length + bb.firm.length + bb.mastered.length, 2);
});

test('무료(동기화 꺼짐)는 이 기기에만 저장하고 서버로 보내지 않는다', async () => {
  const app = makeApp(newEnv(), {}, { seed: { vocabData: JSON.stringify({ iliad: { 1: [W] } }) } });
  await ready(app);
  app.SJ_score.record('iliad', 1, W, 1, 'g2k');
  await app.SJ_score.flush();
  assert.deepEqual(J(await app.SJ_sync.now()), { off: true });
  assert.equal(app.calls.n, 0);
  assert.ok(app.idbStore.get('vocabScore').includes('Iliad 1.1::0'));
});

test('Pro 두 기기: 무료 때 쌓은 점수도 첫 동기화에 올라가고, 시도·맞힌 수는 중복 없이 합쳐진다', async () => {
  const env = newEnv();
  const jarA = {}, A = makeApp(env, jarA, { seed: { vocabData: JSON.stringify({ iliad: { 1: [W] } }) } });
  await ready(A);
  A.SJ_score.record('iliad', 1, W, 1, 'g2k'); A.SJ_score.record('iliad', 1, W, 0, 'g2k'); A.SJ_score.record('iliad', 1, W, 1, 'k2g');
  const r = await signIn(A);   // 무료 → 로그인: 첫 동기화
  assert.ok(r.pushed > 0, JSON.stringify(r));
  const row = await env.DB.prepare('SELECT v FROM user_kv WHERE k = ?').bind(ROWK).first();
  assert.ok(row && row.v.startsWith('['), '서버에 점수 행이 있다');

  // B: 같은 계정, 이 기기에서 따로 2번 복습한 뒤 동기화 켬
  const B = makeApp(env, { cookie: jarA.cookie }, { seed: { vocabData: JSON.stringify({ iliad: { 1: [W] } }) } });
  await ready(B);
  B.SJ_score.record('iliad', 1, W, 1, 'g2k'); B.SJ_score.record('iliad', 1, W, 1, 'g2k');
  B.localStorage.setItem('sjSyncOn', '1'); B.localStorage.setItem('sjSyncState', JSON.stringify({ cursor: 0 }));
  await B.SJ_sync.now();
  const sB = B.SJ_score.stats('iliad', 1, W);
  assert.equal(sB.attempts, 5); assert.equal(sB.correct, 4);
  await A.SJ_sync.now();
  const sA = A.SJ_score.stats('iliad', 1, W);
  assert.equal(sA.attempts, 5); assert.equal(sA.correct, 4);
  assert.equal(A.SJ_score.str(), B.SJ_score.str(), '두 기기가 같은 값');
  // 여러 번 주고받아도 늘지 않는다
  await A.SJ_sync.now(); await B.SJ_sync.now(); await A.SJ_sync.now(); await B.SJ_sync.now();
  assert.equal(B.SJ_score.stats('iliad', 1, W).attempts, 5);
  // 더 최근에 복습한 쪽의 점수·안정도를 따른다
  A.SJ_score.record('iliad', 1, W, 1, 'parse');
  const pA = J(A.SJ_score.get('iliad', 1, W));
  await A.SJ_sync.now(); await B.SJ_sync.now();
  const pB = J(B.SJ_score.get('iliad', 1, W));
  assert.equal(pB.p, pA.p); assert.equal(pB.s, pA.s); assert.equal(pB.t, pA.t);
  assert.equal(B.SJ_score.stats('iliad', 1, W).attempts, 6);
});

test('옛 버전 앱과 섞여도: 옛 앱은 점수 행을 받아도 깨지지 않고 지우지도 않는다. 새 버전이 되면 다시 받는다', async () => {
  const env = newEnv();
  const jarA = {}, A = makeApp(env, jarA, { seed: { vocabData: JSON.stringify({ iliad: { 1: [W] } }), 'memo::x::0': '메모' } });
  await ready(A);
  A.SJ_score.record('iliad', 1, W, 1, 'g2k');
  await signIn(A);
  const O = makeApp(env, { cookie: jarA.cookie }, { oldApp: true, seed: { sjSyncOn: '1', sjSyncState: JSON.stringify({ cursor: 0 }) } });
  await O.SJ_sync.now();
  assert.equal(O.localStorage.getItem('memo::x::0'), '메모', '다른 자료는 그대로 받음');
  O.localStorage.setItem('memo::x::0', '옛 앱에서 고침');
  await O.SJ_sync.now();
  const row = await env.DB.prepare('SELECT v, deleted FROM user_kv WHERE k = ?').bind(ROWK).first();
  assert.ok(row && !row.deleted && row.v, '점수 행은 서버에 그대로');
  assert.equal(O.localStorage.getItem('sjScoreResync'), null);
  // 그 기기가 새 버전이 되면(같은 저장소) 처음부터 한 번 다시 받아 점수를 얻는다
  const N = makeApp(env, { cookie: jarA.cookie }, { from: O.localStorage });
  await ready(N);
  assert.equal(N.localStorage.getItem('vocabScore'), null);
  await N.SJ_sync.now();
  assert.equal(N.SJ_score.stats('iliad', 1, W).attempts, 1);
  assert.equal(N.localStorage.getItem('memo::x::0'), '옛 앱에서 고침');
  assert.equal(N.localStorage.getItem('sjScoreResync'), '1');
});
