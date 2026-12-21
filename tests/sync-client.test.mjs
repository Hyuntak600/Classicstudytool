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

test('shell.html 의 키 규칙 복사본이 worker/sync-keys.js 와 같다', () => {
  const s = scriptById('sj-sync-js');
  const inner = s.slice(s.indexOf(START) + START.length, s.indexOf(END)).trim();
  assert.equal(inner, inlineKeysCode(), 'node scripts/sync_inline.mjs 를 돌리세요');
});

function makeDevice(env, jar) {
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
              put(v, k) { idbData.set(k, structuredClone(v)); later(() => t.oncomplete && t.oncomplete()); }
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
  ctx.window = ctx;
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
  const r = await A.SJ_sync.devLogin();
  assert.ok(r.pushed > 0, JSON.stringify(r));

  // B 는 같은 계정(쿠키 공유)으로 빈 기기에서 시작
  const jarB = { cookie: jarA.cookie }, B = makeDevice(env, jarB);
  B.localStorage.setItem('sjMig_m14ref1', '1');
  B.localStorage.setItem('sjSyncOn', '1');
  B.localStorage.setItem('sjSyncState', JSON.stringify({ cursor: 0 }));
  await B.SJ_sync.now();
  assert.equal(B.localStorage.getItem('memoc::linesContainerIliad::Iliad 1.1::0'), '첫 메모');
  assert.deepEqual(Object.keys(JSON.parse(B.localStorage.getItem('vocabSrs')).iliad['1']).sort(), ['Iliad 1.1::0', 'Iliad 1.2::3']);
  assert.equal(JSON.parse(B.__ulStr).linesIliad['Iliad 1.1'].trans, '수정');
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
