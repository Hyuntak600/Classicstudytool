// shell.html 의 동기화 모듈(sj-sync-js)을 기기 두 대처럼 돌려 본다. 서버는 worker/index.js + node:sqlite D1 흉내.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import worker from '../worker/index.js';
import { makeD1 } from './d1-shim.mjs';
import { inlineKeysCode, START, END } from '../scripts/sync_inline.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHELL = fs.readFileSync(path.join(ROOT, 'shell.html'), 'utf8');
const ORIGIN = 'https://feat-backend-payment-classicstudytool.hyuntaks.workers.dev';

function scriptById(id) {
  const a = SHELL.indexOf(`<script id="${id}">`), b = SHELL.indexOf('</script>', a);
  return SHELL.slice(a + `<script id="${id}">`.length, b);
}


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

test('shell.html 의 키 규칙 복사본이 worker/sync-keys.js 와 같다', () => {
  const s = scriptById('sj-sync-js');
  const inner = s.slice(s.indexOf(START) + START.length, s.indexOf(END)).replace(/\r/g, '').trim();   // shell.html 줄 끝이 CRLF 여도 같은 규칙
  assert.equal(inner, inlineKeysCode(), 'node scripts/sync_inline.mjs 를 돌리세요');
});

function makeDevice(env, jar, extra = {}) {
  class Storage {
    constructor() { Object.defineProperty(this, '_m', { value: new Map() }); }
    getItem(k) { return this._m.has(String(k)) ? this._m.get(String(k)) : null; }
    setItem(k, v) { this._m.set(String(k), String(v)); }
    removeItem(k) { this._m.delete(String(k)); }
    key(i) { return [...this._m.keys()][i] ?? null; }
    get length() { return this._m.size; }
  }
  const localStorage = new Storage();
  const idbData = new Map();
  const later = f => setTimeout(f, 0);
  const indexedDB = {
    open() {
      const req = {};
      later(() => {
        req.result = {
          createObjectStore() {}, close() {},
          transaction() {
            const t = { objectStore: () => ({
              get(k) { const q = {}; later(() => { q.result = idbData.get(k); q.onsuccess && q.onsuccess(); }); return q; },
              put(v, k) { idbData.set(k, structuredClone(v)); later(() => t.oncomplete && t.oncomplete()); }              ,delete(k) { idbData.delete(k); later(() => t.oncomplete && t.oncomplete()); }
            }) };
            return t;
          }
        };
        req.onsuccess && req.onsuccess();
      });
      return req;
    }
  };
  const fetch = async (p, opt = {}) => {
    const headers = { ...(opt.headers || {}) };
    if (jar.cookie) headers.cookie = jar.cookie;
    if (opt.method && opt.method !== 'GET') headers.origin = ORIGIN;
    if (opt.body) headers['content-length'] = String(Buffer.byteLength(opt.body));   // 실제 브라우저처럼 바이트 길이를 보낸다(서버 한도는 바이트)
    const r = await worker.fetch(new Request(ORIGIN + p, { method: opt.method || 'GET', headers, body: opt.body }), env);
    const sc = r.headers.get('set-cookie'); if (sc) jar.cookie = sc.split(';')[0];
    return r;
  };
  const ctx = {
    localStorage, Storage, indexedDB, fetch, console: { info() {}, warn: console.warn },
    setTimeout: (f, ms) => setTimeout(f, Math.min(ms, 5)), clearTimeout,
    document: { addEventListener() {}, hidden: false, readyState: 'complete', getElementById: () => null },
    location: { hostname: 'unstolenclassics.com', search: '', pathname: '/shell.html', hash: '' }, URLSearchParams, confirm: () => true,
    Math, JSON, Object, Promise, String, Array,
    __ulStr: '{}', __ulVer: 0, __ulReady: true, __ulLS: false, USER_LINES_KEY: 'userLines'
  };
  Object.assign(ctx, extra);
  ctx.window = ctx;
  ctx.__env = env;
  ctx.__idb = idbData;   // 시험에서 기기 공간 IndexedDB 를 직접 채울 때 쓴다
  ctx.saveUserLines = o => { ctx.__ulStr = JSON.stringify(o); ctx.__ulVer++; return true; };
  vm.createContext(ctx);
  vm.runInContext(scriptById('sj-sync-js'), ctx);
  return ctx;
}

test('기기 두 대: 올리고 받기, 수정·삭제, 설정 키는 안 감', async () => {
  const env = { APP_ENV: 'preview', DB: makeD1(path.join(ROOT, 'migrations')), ASSETS: { fetch: async () => new Response('') } };
  const jarA = {}, A = makeDevice(env, jarA);
  A.localStorage.setItem('memoc::linesContainerIliad::Iliad 1.1::0', '첫 메모');
  A.localStorage.setItem('vocabSrs', JSON.stringify({ iliad: { 1: { 'Iliad 1.1::0': { g2k: { b: 1, t: 1 } }, 'Iliad 1.2::3': { g2k: { b: 2, t: 2 } } } } }));
  A.localStorage.setItem('aiGem', JSON.stringify({ key: 'secret' }));
  A.localStorage.setItem('sjMig_m14ref1', '1');
  A.__ulStr = JSON.stringify({ linesIliad: { 'Iliad 1.1': { ref: 'Iliad 1.1', trans: '수정' } } }); A.__ulVer = 1;
  const r = await signIn(A);
  assert.ok(r.pushed > 0, JSON.stringify(r));

  // B 는 같은 계정(쿠키 공유)으로 빈 기기에서 시작
  const jarB = { cookie: jarA.cookie }, B = makeDevice(env, jarB);
  B.localStorage.setItem('sjMig_m14ref1', '1');
  B.localStorage.setItem('sjSyncOn', '1');
  B.localStorage.setItem('sjSyncState', JSON.stringify({ cursor: 0 }));
  await B.SJ_sync.now();
  assert.equal(B.localStorage.getItem('memoc::linesContainerIliad::Iliad 1.1::0'), '첫 메모');
  assert.deepEqual(Object.keys(JSON.parse(B.localStorage.getItem('vocabSrs')).iliad['1']).sort(), ['Iliad 1.1::0', 'Iliad 1.2::3']);
  assert.equal(B.__ulStr, '{}', '정보 추가로 만든 행(userLines)은 앱 자체라 동기화하지 않는다(운영자 2026-12-25)');
  assert.equal(B.localStorage.getItem('aiGem'), null, 'API 키는 안 감');

  // A 에서 메모 고치고 복습 항목 하나 지우기 → B 에 반영
  A.localStorage.setItem('memoc::linesContainerIliad::Iliad 1.1::0', '고친 메모');
  const srs = JSON.parse(A.localStorage.getItem('vocabSrs')); delete srs.iliad['1']['Iliad 1.2::3'];
  A.localStorage.setItem('vocabSrs', JSON.stringify(srs));
  await A.SJ_sync.now();
  await B.SJ_sync.now();
  assert.equal(B.localStorage.getItem('memoc::linesContainerIliad::Iliad 1.1::0'), '고친 메모');
  assert.deepEqual(Object.keys(JSON.parse(B.localStorage.getItem('vocabSrs')).iliad['1']), ['Iliad 1.1::0']);

  // B 가 메모를 지우면 A 에서도 지워진다
  B.localStorage.removeItem('memoc::linesContainerIliad::Iliad 1.1::0');
  await B.SJ_sync.now();
  await A.SJ_sync.now();
  assert.equal(A.localStorage.getItem('memoc::linesContainerIliad::Iliad 1.1::0'), null);
});

test('꺼져 있으면 서버 요청이 없다', async () => {
  let calls = 0;
  const env = { APP_ENV: 'preview', DB: makeD1(path.join(ROOT, 'migrations')), ASSETS: { fetch: async () => new Response('') } };
  const D = makeDevice(env, {});
  const f = D.fetch; D.fetch = (...a) => { calls++; return f(...a); };
  D.localStorage.setItem('memo::x::0', 'a');
  const r = await D.SJ_sync.now();
  assert.deepEqual(JSON.parse(JSON.stringify(r)), { off: true });
  assert.equal(calls, 0);
});

test('자동 동기화: 인터넷이 없으면 요청하지 않고 올릴 것을 이 기기에 남겼다가, 돌아오면 올린다', async () => {
  const env = { APP_ENV: 'preview', DB: makeD1(path.join(ROOT, 'migrations')), ASSETS: { fetch: async () => new Response('') } };
  const nav = { onLine: true }, on = {};
  const A = makeDevice(env, {}, { navigator: nav, addEventListener: (t, f) => { (on[t] = on[t] || []).push(f); } });
  await signIn(A);
  nav.onLine = false;
  let calls = 0; const f = A.fetch; A.fetch = (...a) => { calls++; return f(...a); };
  A.localStorage.setItem('memo::x::0', '비행기에서 쓴 메모');
  assert.deepEqual(JSON.parse(JSON.stringify(await A.SJ_sync.now())), { offline: true });
  await new Promise(r => setTimeout(r, 30));   // 저장 뒤 예약된 자동 동기화도 요청하지 않음
  assert.equal(calls, 0);
  assert.ok(JSON.parse(A.localStorage.getItem('sjSyncDirty')).includes('memo::x::0'), '올릴 것 목록이 남아 있음');
  assert.equal(A.localStorage.getItem('memo::x::0'), '비행기에서 쓴 메모', '자료는 이 기기에 그대로');
  nav.onLine = true; on.online.forEach(h => h());
  await A.SJ_sync.now();
  const row = await env.DB.prepare('SELECT v FROM user_kv WHERE k = ?').bind('memo::x::0').first();
  assert.equal(row && row.v, '비행기에서 쓴 메모');
  assert.ok(!JSON.parse(A.localStorage.getItem('sjSyncDirty')).includes('memo::x::0'), '올리고 나면 목록에서 지움');
  assert.equal(A.localStorage.getItem('memo::x::0'), '비행기에서 쓴 메모', '올린 뒤에도 이 기기 자료는 남음');
});

test('자동 동기화: 연결이 끊겨 실패하면 잠시 뒤 스스로 다시 시도한다', async () => {
  const env = { APP_ENV: 'preview', DB: makeD1(path.join(ROOT, 'migrations')), ASSETS: { fetch: async () => new Response('') } };
  const A = makeDevice(env, {});
  await signIn(A);
  const f = A.fetch; let fail = 1;
  A.fetch = (...a) => fail-- > 0 ? Promise.reject(new TypeError('Failed to fetch')) : f(...a);
  A.localStorage.setItem('memo::y::0', '끊겼다 이어짐');
  const r = await A.SJ_sync.now();
  assert.ok(r.error, '처음은 실패');
  for (let i = 0; i < 100; i++) { const row = await env.DB.prepare('SELECT v FROM user_kv WHERE k = ?').bind('memo::y::0').first(); if (row) break; await new Promise(r => setTimeout(r, 10)); }
  const row = await env.DB.prepare('SELECT v FROM user_kv WHERE k = ?').bind('memo::y::0').first();
  assert.equal(row && row.v, '끊겼다 이어짐', '다시 시도해서 올라감');
});

test('앱을 다시 열어도 그대로인 수정본은 다시 나눠 올리지 않고, 고친 단어장이 있어도 많은 행을 빨리 받는다', async () => {
  const env = { APP_ENV: 'preview', DB: makeD1(path.join(ROOT, 'migrations')), ASSETS: { fetch: async () => new Response('') } };
  const jarA = {}, A = makeDevice(env, jarA);
  A.localStorage.setItem('sjMig_m14ref1', '1');
  const words = []; for (let i = 0; i < 1500; i++) words.push({ ref: 'Iliad 1.' + i, idx: 0, w: 'λόγος' + i, savedAt: i });
  A.localStorage.setItem('vocabData', JSON.stringify({ iliad: { 1: words } }));
  A.__ulStr = JSON.stringify({ linesIliad: { 'Iliad 1.1': { ref: 'Iliad 1.1', trans: '수정' } } }); A.__ulVer = 1;
  await signIn(A);

  // 같은 기기를 다시 연 것처럼: 판 번호는 처음부터지만 글은 그대로 → 올릴 행 0
  const A2 = makeDevice(env, jarA);
  for (const k of ['sjMig_m14ref1', 'sjSyncOn', 'sjSyncState', 'sjSyncWhole', 'sjScoreResync', 'vocabData']) A2.localStorage.setItem(k, A.localStorage.getItem(k));
  A2.__ulStr = A.__ulStr; A2.__ulVer = 0;
  const shadowRows = await new Promise(res => { const q = A.indexedDB.open(); q.onsuccess = () => { const t = q.result.transaction(); const g = t.objectStore().get('shadow'); g.onsuccess = () => res(g.result); }; });
  await new Promise(res => { const q = A2.indexedDB.open(); q.onsuccess = () => { const t = q.result.transaction(); t.oncomplete = res; t.objectStore().put(shadowRows, 'shadow'); }; });
  const r2 = await A2.SJ_sync.now();
  assert.equal(r2.pushed, 0, JSON.stringify(r2));

  // B: 단어장을 이 기기에서도 고친 채(아직 안 올림) 1500행을 받는다 — 행마다 단어장 전체를 다시 나누지 않아야 빠르다
  const jarB = { cookie: jarA.cookie }, B = makeDevice(env, jarB);
  B.localStorage.setItem('sjMig_m14ref1', '1'); B.localStorage.setItem('sjSyncOn', '1');
  B.localStorage.setItem('sjSyncState', JSON.stringify({ cursor: 0 }));
  B.localStorage.setItem('vocabData', JSON.stringify({ iliad: { 1: words.slice(0, 1400).concat([{ ref: 'Iliad 2.1', idx: 0, w: 'νέος', savedAt: 9999 }]) } }));
  const t0 = Date.now(); await B.SJ_sync.now(); const ms = Date.now() - t0;
  const got = JSON.parse(B.localStorage.getItem('vocabData')).iliad['1'];
  assert.ok(got.length >= 1500, String(got.length));
  assert.ok(ms < 3000, ms + 'ms');
});

test('이 기기 자료 올리기: 계정에 이미 있는 항목은 덮어쓰지 않고, 없는 것만 더한다(엉뚱한 계정에 올려도 원래 자료가 남는다)', async () => {
  const env = { APP_ENV: 'preview', DB: makeD1(path.join(ROOT, 'migrations')), ASSETS: { fetch: async () => new Response('') } };
  const jar = {}, A = makeDevice(env, jar);
  A.localStorage.setItem('memoc::linesContainerIliad::Iliad 1.1::0', '계정의 원래 메모');
  await signIn(A);
  // 로그인 전 기기 공간에 있던 자료(보관분): 같은 메모는 다른 내용, 다른 메모는 새 것
  A.localStorage.setItem('sjSpaceDev::memoc::linesContainerIliad::Iliad 1.1::0', '기기의 엉뚱한 메모');
  A.localStorage.setItem('sjSpaceDev::memoc::linesContainerIliad::Iliad 1.2::0', '기기에만 있는 메모');
  const rows = await A.SJ_sync.deviceRows();
  const keys = rows.map(r => r.k).filter(k => k.startsWith('memoc'));
  assert.equal(JSON.stringify(keys), JSON.stringify(['memoc::linesContainerIliad::Iliad 1.2::0']), '이미 계정에 있는 행은 올릴 목록에도, 개수에도 없다');
  const r = await A.SJ_sync.uploadDevice();
  assert.ok(r.pushed >= 1, JSON.stringify(r));
  // 새 기기로 받아 확인
  const B = makeDevice(env, { cookie: jar.cookie });
  B.localStorage.setItem('sjMig_m14ref1', '1'); B.localStorage.setItem('sjSyncOn', '1'); B.localStorage.setItem('sjSyncState', JSON.stringify({ cursor: 0 }));
  await B.SJ_sync.now();
  assert.equal(B.localStorage.getItem('memoc::linesContainerIliad::Iliad 1.1::0'), '계정의 원래 메모', '덮어쓰지 않음');
  assert.equal(B.localStorage.getItem('memoc::linesContainerIliad::Iliad 1.2::0'), '기기에만 있는 메모', '없던 것은 더함');
  // 다시 물어도 올릴 것이 없다
  assert.equal((await A.SJ_sync.deviceRows()).filter(r => r.k.startsWith('memoc')).length, 0);
});

test('이 기기 자료 올리기: 기기 쪽 IndexedDB 의 암기 점수도 올릴 목록에 들어간다', async () => {
  const env = { APP_ENV: 'preview', DB: makeD1(path.join(ROOT, 'migrations')), ASSETS: { fetch: async () => new Response('') } };
  const jar = {}, A = makeDevice(env, jar);
  await signIn(A);
  const sc = { iliad: { 1: {}, 24: {} } };
  for (let i = 1; i <= 40; i++) sc.iliad[1]['Iliad 1.' + i + '::0'] = [30, 2.8, 3669458, 1, 0, 'dwy1duxy', 1, 1];
  sc.iliad[24]['Iliad 24.5::2'] = [55, 1, 3610358, 0, 0, 'm0', 3, 3];
  A.__idb.set('vocabScore', JSON.stringify(sc));
  const rows = await A.SJ_sync.deviceRows();
  const n = rows.filter(r => r.k.startsWith('vocabScore')).length;
  assert.equal(n, 41, '기기 점수 41개가 올릴 목록에 있어야 한다: ' + n);
  const r = await A.SJ_sync.uploadDevice();
  assert.ok(r.pushed >= 41, JSON.stringify(r));
});

test('이 기기 자료 올리기: 서버와 같아진 자료는 이 기기에서 지우고, 못 올린(겹친) 자료만 남긴다', async () => {
  const env = { APP_ENV: 'preview', DB: makeD1(path.join(ROOT, 'migrations')), ASSETS: { fetch: async () => new Response('') } };
  const jar = {}, A = makeDevice(env, jar);
  A.localStorage.setItem('memoc::linesContainerIliad::Iliad 1.1::0', '계정의 원래 메모');
  await signIn(A);
  A.localStorage.setItem('sjSpaceDev::memoc::linesContainerIliad::Iliad 1.1::0', '기기의 다른 메모');   // 겹침: 계정 것이 이긴다 → 기기에 남는다
  A.localStorage.setItem('sjSpaceDev::memoc::linesContainerIliad::Iliad 1.2::0', '새 메모');            // 올라감 → 기기에서 지운다
  A.__idb.set('vocabScore', JSON.stringify({ iliad: { 1: { 'Iliad 1.1::0': [30, 2.8, 3669458, 1, 0, 'dwy1duxy', 1, 1] } } }));
  A.SJ_score = { ready: () => true, mergeRows: () => 0, ver: () => 0, str: () => null };   // 점수 블록이 준비된 실제 앱처럼(받은 행을 합치고 서버와 맞춘 값으로 기억한다)
  const r = await A.SJ_sync.uploadDevice();
  assert.ok(!r.error, JSON.stringify(r));
  assert.equal(A.localStorage.getItem('sjSpaceDev::memoc::linesContainerIliad::Iliad 1.2::0'), null, '올라간 자료는 기기에서 지움');
  assert.equal(A.localStorage.getItem('sjSpaceDev::memoc::linesContainerIliad::Iliad 1.1::0'), '기기의 다른 메모', '겹친 자료는 그대로 남김');
  assert.equal(A.__idb.has('vocabScore'), false, '올라간 점수도 기기에서 지움');
});

test('올리기 묶음은 글자 수가 아니라 바이트로 센다: 한글이 많아도 서버 한도(413)에 걸리지 않고 전부 올라간다', async () => {
  const env = { APP_ENV: 'preview', DB: makeD1(path.join(ROOT, 'migrations')), ASSETS: { fetch: async () => new Response('') } };
  const jar = {}, A = makeDevice(env, jar);
  await signIn(A);
  const big = '가'.repeat(1000);   // 글자 1,000개 = 3,000바이트
  for (let i = 1; i <= 150; i++) A.localStorage.setItem('sjSpaceDev::memoc::linesContainerIliad::Iliad 1.' + i + '::0', big + i);
  const r = await A.SJ_sync.uploadDevice();
  assert.ok(!r.error, '413 없이 올라가야 한다: ' + JSON.stringify(r));
  assert.ok(r.pushed >= 150, JSON.stringify(r));
  const B = makeDevice(env, { cookie: jar.cookie });
  B.localStorage.setItem('sjMig_m14ref1', '1'); B.localStorage.setItem('sjSyncOn', '1'); B.localStorage.setItem('sjSyncState', JSON.stringify({ cursor: 0 }));
  await B.SJ_sync.now();
  let n = 0; for (let i = 1; i <= 150; i++) if ((B.localStorage.getItem('memoc::linesContainerIliad::Iliad 1.' + i + '::0') || '').length === 1001 + String(i).length - 1) n++;
  assert.equal(n, 150, '150개 모두 받아짐');
});

test('올리기: 서버가 요청이 몰렸다(429)고 하면 기다렸다 같은 묶음을 다시 보내 끝까지 올린다', async () => {
  const env = { APP_ENV: 'preview', DB: makeD1(path.join(ROOT, 'migrations')), ASSETS: { fetch: async () => new Response('') } };
  const jar = {};
  let fails = 2;
  const A = makeDevice(env, jar);
  await signIn(A);
  const realFetch = A.fetch;
  A.fetch = async (p, opt = {}) => {
    if (opt.method === 'POST' && String(p).startsWith('/api/sync') && fails > 0) { fails--; return new Response(JSON.stringify({ error: 'rate' }), { status: 429, headers: { 'content-type': 'application/json' } }); }
    return realFetch(p, opt);
  };
  for (let i = 1; i <= 30; i++) A.localStorage.setItem('sjSpaceDev::memoc::linesContainerIliad::Iliad 2.' + i + '::0', '메모' + i);
  const seen = [];
  const r = await A.SJ_sync.uploadDevice((n, t) => seen.push(n + '/' + t));
  assert.ok(!r.error, '429 를 두 번 받아도 끝까지: ' + JSON.stringify(r));
  assert.ok(r.pushed >= 30, JSON.stringify(r));
  assert.ok(seen.length >= 1, '진행 표시가 불린다');
  assert.equal(fails, 0, '가짜 429 가 실제로 두 번 쓰였다');
});

test('이 기기 자료 올리기: 올리는 중에 또 눌러도 새로 시작하지 않고 같은 작업을 쓴다', async () => {
  const env = { APP_ENV: 'preview', DB: makeD1(path.join(ROOT, 'migrations')), ASSETS: { fetch: async () => new Response('') } };
  const jar = {}, A = makeDevice(env, jar);
  await signIn(A);
  for (let i = 1; i <= 20; i++) A.localStorage.setItem('sjSpaceDev::memoc::linesContainerIliad::Iliad 3.' + i + '::0', '메모' + i);
  let posts = 0; const realFetch = A.fetch;
  A.fetch = async (p, opt = {}) => { if (opt.method === 'POST' && String(p).startsWith('/api/sync')) posts++; return realFetch(p, opt); };
  const p1 = A.SJ_sync.startUpload(), p2 = A.SJ_sync.startUpload();
  assert.equal(p1, p2, '같은 작업');
  const r = await p1;
  assert.ok(!r.error, JSON.stringify(r));
  assert.equal(posts, 1, '한 번만 보냄(둘이 겹쳐 보내지 않음): ' + posts);
  assert.notEqual(A.SJ_sync.startUpload(), p1, '끝난 뒤에는 새 작업');
});

test('이 기기 자료 올리기: 서버 한도(64KB)를 넘는 시험 기록 한 건은 중복 필드를 덜어 올리고, 올라간 뒤 기기에서 지운다', async () => {
  const env = { APP_ENV: 'preview', DB: makeD1(path.join(ROOT, 'migrations')), ASSETS: { fetch: async () => new Response('') } };
  const jar = {}, A = makeDevice(env, jar);
  await signIn(A);
  const results = [];
  for (let i = 1; i <= 450; i++) results.push({ ref: 'Iliad 6.' + i, wIdx: i % 7, g: 'ἀγαθός' + i, gloss_kr: '좋은, 훌륭한 ' + i, gloss_en: 'good, noble, brave ' + 'x'.repeat(60), parse: '형용사 단수 남성 주격 ' + 'y'.repeat(40), principalParts: 'p1 – p2 – p3 – p4 – p5 – p6 ' + 'z'.repeat(60), direction: 'g2k', correct: i % 3 !== 0, userAnswer: '답' + i });
  const session = { id: 1794470158208, date: 1794470158208, total: 450, correct: 300, direction: 'g2k', results };
  const full = JSON.stringify({ iliad: { 6: [session] } });
  assert.ok(JSON.stringify({ i: 0, d: session }).length > 65536, '시험 기록이 한도를 넘는 크기여야 시험이 의미 있다');
  A.localStorage.setItem('sjSpaceDev::vocabQuizSessions', full);
  const r = await A.SJ_sync.uploadDevice();
  assert.ok(!r.error, JSON.stringify(r));
  assert.equal((r.skipped || []).length, 0, '건너뜀 없이 올라간다: ' + JSON.stringify(r.skipped));
  assert.equal(A.localStorage.getItem('sjSpaceDev::vocabQuizSessions'), null, '올라간 시험 기록은 기기에서 지운다');
  const B = makeDevice(env, { cookie: jar.cookie });
  B.localStorage.setItem('sjMig_m14ref1', '1'); B.localStorage.setItem('sjSyncOn', '1'); B.localStorage.setItem('sjSyncState', JSON.stringify({ cursor: 0 }));
  await B.SJ_sync.now();
  const got = JSON.parse(B.localStorage.getItem('vocabQuizSessions')).iliad['6'][0];
  assert.equal(got.results.length, 450, '문제 450개가 그대로');
  assert.equal(got.results[0].g, 'ἀγαθός1', '원문 단어 유지');
  assert.equal(got.results[2].correct, false, '정답 여부 유지');
  assert.equal(got.results[0].userAnswer, '답1', '내 답 유지');
});

test('정보 추가로 만든 행(userLines)은 올리지도 받지도 않는다: 기기 자료 올리기에도 안 들어가고 기기에 그대로 남는다', async () => {
  const env = { APP_ENV: 'preview', DB: makeD1(path.join(ROOT, 'migrations')), ASSETS: { fetch: async () => new Response('') } };
  const jar = {}, A = makeDevice(env, jar);
  await signIn(A);
  A.__idb.set('userLines', JSON.stringify({ linesIliad: { 'Iliad 1.1': { ref: 'Iliad 1.1', trans: '수정', words: [] } } }));
  const rows = (await A.SJ_sync.deviceRows()).filter(r => r.k.startsWith('userLines'));
  assert.equal(rows.length, 0, '올릴 목록에 없다');
  const r = await A.SJ_sync.uploadDevice();
  assert.ok(!r.error, JSON.stringify(r));
  assert.equal(A.__idb.has('userLines'), true, '기기의 수정본은 지우지 않는다');
  const B = makeDevice(env, { cookie: jar.cookie });
  B.localStorage.setItem('sjMig_m14ref1', '1'); B.localStorage.setItem('sjSyncOn', '1'); B.localStorage.setItem('sjSyncState', JSON.stringify({ cursor: 0 }));
  await B.SJ_sync.now();
  assert.equal(B.__ulStr, '{}');
});

test('1단계: 받은 적이 있으면 올리기 한 번에 받기까지 — 두 기기가 같은 메모를 고쳐도 나중 쪽이 이기고 덮인 쪽은 남는다', async () => {
  const env = { APP_ENV: 'preview', DB: makeD1(path.join(ROOT, 'migrations')), ASSETS: { fetch: async () => new Response('') } };
  const jarA = {}, A = makeDevice(env, jarA);
  A.localStorage.setItem('sjMig_m14ref1', '1');
  A.localStorage.setItem('memoc::linesContainerIliad::Iliad 1.1::0', '처음');
  A.localStorage.setItem('vocabMemorized', JSON.stringify({ iliad: { 1: { 'Iliad 1.1::0': true } } }));
  await signIn(A);
  const jarB = { cookie: jarA.cookie }, B = makeDevice(env, jarB);
  B.localStorage.setItem('sjMig_m14ref1', '1'); B.localStorage.setItem('sjSyncOn', '1');
  B.localStorage.setItem('sjSyncState', JSON.stringify({ cursor: 0 }));
  await B.SJ_sync.now();
  assert.equal(B.localStorage.getItem('memoc::linesContainerIliad::Iliad 1.1::0'), '처음');

  // A 가 먼저 고쳐 올림 → B 가 나중에 같은 메모와 외움을 고침(아직 A 것을 안 받음)
  A.localStorage.setItem('memoc::linesContainerIliad::Iliad 1.1::0', 'A 고침');
  const mA = JSON.parse(A.localStorage.getItem('vocabMemorized')); mA.iliad['1']['Iliad 1.2::0'] = true; A.localStorage.setItem('vocabMemorized', JSON.stringify(mA));
  await A.SJ_sync.now();
  await new Promise(r => setTimeout(r, 5));
  B.localStorage.setItem('memoc::linesContainerIliad::Iliad 1.1::0', 'B 고침');
  const mB = JSON.parse(B.localStorage.getItem('vocabMemorized')); mB.iliad['1']['Iliad 1.3::0'] = true; B.localStorage.setItem('vocabMemorized', JSON.stringify(mB));
  const calls = []; const f0 = B.fetch; B.fetch = (p, o = {}) => { calls.push((o.method || 'GET') + ' ' + p.split('?')[0]); return f0(p, o); };
  const r = await B.SJ_sync.now();
  assert.ok(!r.error, JSON.stringify(r));
  assert.ok(!calls.includes('GET /api/sync'), '따로 받지 않음: ' + calls.join(', '));
  assert.equal(B.localStorage.getItem('memoc::linesContainerIliad::Iliad 1.1::0'), 'B 고침', '나중 쪽');
  assert.equal(JSON.parse(B.localStorage.getItem('sjOther::memoc::linesContainerIliad::Iliad 1.1::0')).v, 'A 고침', '덮인 쪽 남김');
  assert.deepEqual(Object.keys(JSON.parse(B.localStorage.getItem('vocabMemorized')).iliad['1']).sort(), ['Iliad 1.1::0', 'Iliad 1.2::0', 'Iliad 1.3::0'], '외움은 합침');
  // A 가 받으면 B 의 결과가 온다
  await A.SJ_sync.now();
  assert.equal(A.localStorage.getItem('memoc::linesContainerIliad::Iliad 1.1::0'), 'B 고침');
  assert.deepEqual(Object.keys(JSON.parse(A.localStorage.getItem('vocabMemorized')).iliad['1']).sort(), ['Iliad 1.1::0', 'Iliad 1.2::0', 'Iliad 1.3::0']);
  // 바뀐 게 없으면 받기 한 번(빈 응답)
  calls.length = 0; await B.SJ_sync.now();
  assert.deepEqual(calls, ['GET /api/sync']);
});

test('1단계: 쌓이는 자료(점수·외움·읽던 위치)는 3분, 사람이 쓴 자료(메모·단어장)는 8초 뒤 올리기를 예약한다', async () => {
  const env = { APP_ENV: 'preview', DB: makeD1(path.join(ROOT, 'migrations')), ASSETS: { fetch: async () => new Response('') } };
  const delays = [];
  const A = makeDevice(env, {}, { setTimeout: (f, ms) => { delays.push(ms); return delays.length; }, clearTimeout: () => {}, requestIdleCallback: f => f() });
  A.localStorage.setItem('sjSyncOn', '1');
  delays.length = 0;
  A.localStorage.setItem('readPos', '{}');
  A.localStorage.setItem('vocabMemorized', '{}');
  assert.deepEqual(delays.filter(d => d >= 1000), [180000], '쌓이는 자료: 3분 한 번(더 바뀌어도 미루지 않음)');
  A.localStorage.setItem('memoc::linesContainerIliad::Iliad 1.1::0', 'x');
  assert.ok(delays.includes(8000), '메모: 8초');
});
