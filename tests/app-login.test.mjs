// 휴대폰 앱 로그인: 기기 브라우저에서 로그인 → 앱 주소로 코드 → 토큰 → Bearer 로 동기화. 웹 쿠키 로그인은 그대로
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import vm from 'node:vm';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import worker, { loginDone, appCodeForTest } from '../worker/index.js';
import { callback, b64url } from '../worker/auth.js';
import { makeD1 } from './d1-shim.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ORIGIN = 'https://feat-backend-payment-classicstudytool.hyuntaks.workers.dev';
const APP = 'https://localhost';
const env = (more = {}) => ({ APP_ENV: 'preview', DB: makeD1(path.join(ROOT, 'migrations')), ASSETS: { fetch: async () => new Response('') },
  SUBJECT_KEY: 'k'.repeat(40), GOOGLE_CLIENT_ID: 'gid.apps.googleusercontent.com', GOOGLE_CLIENT_SECRET: 'gsec', ...more });
const jwt = p => 'h.' + b64url(new TextEncoder().encode(JSON.stringify(p))) + '.s';
const googleFetch = async () => Response.json({ id_token: jwt({ iss: 'https://accounts.google.com', aud: 'gid.apps.googleusercontent.com', sub: 'g-app-1', exp: Math.floor(Date.now() / 1000) + 600 }) });
const sha = async v => b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v))));
const appReq = (method, p, { body, token, origin = APP, extra = {} } = {}) => new Request(ORIGIN + p, {
  method, headers: { origin, ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: 'Bearer ' + token } : {}), ...extra },
  body: body !== undefined ? JSON.stringify(body) : undefined });
const VERIFIER = 'v'.repeat(64);

// 앱 흐름을 코드까지 돌린다
async function getCode(e, { cancel = false } = {}) {
  const s = await worker.fetch(new Request(`${ORIGIN}/api/auth/google/start?tv=2026-12-26&return=/shell.html&app=1&challenge=${await sha(VERIFIER)}&lang=en`), e);
  assert.equal(s.status, 302);
  const loc = new URL(s.headers.get('location'));
  assert.equal(loc.searchParams.get('redirect_uri'), `${ORIGIN}/api/auth/google/callback`, 'Google 에 새 돌아올 주소를 등록할 필요 없음');
  const flow = s.headers.getSetCookie()[0].split(';')[0];
  const q = cancel ? 'error=access_denied' : `code=c&state=${loc.searchParams.get('state')}`;
  const req = new Request(`${ORIGIN}/api/auth/google/callback?${q}`, { headers: { cookie: flow } });
  const r = await callback(req, e, new URL(req.url), 'google', loginDone, googleFetch, appCodeForTest);
  const html = await r.text();
  return { r, html, code: decodeURIComponent((/login\?code=([^"<&]+)/.exec(html) || [])[1] || '') };
}

test('앱 로그인: 코드 → 토큰 → 받고 올리기 → 로그아웃', async () => {
  const e = env();
  const { r, html, code } = await getCode(e);
  assert.equal(r.status, 200);
  assert.ok(html.includes('com.unstolenclassics.app://login?code='));
  assert.ok(code);
  assert.ok(!r.headers.getSetCookie().some(c => c.startsWith('__Host-sid=')), '기기 브라우저에는 로그인 쿠키를 남기지 않는다');

  const t = await worker.fetch(appReq('POST', '/api/app/token', { body: { code, verifier: VERIFIER } }), e);
  assert.equal(t.status, 200);
  assert.equal(t.headers.get('access-control-allow-origin'), APP);
  const { token } = await t.json();
  assert.ok(token.length > 20);

  const me = await worker.fetch(appReq('GET', '/api/me', { token }), e);
  assert.equal(me.status, 200);
  assert.equal(me.headers.get('access-control-allow-origin'), APP);
  assert.equal((await me.json()).canPush, true);

  e.DB.raw.exec("UPDATE users SET nickname = 'app', nick_key = 'app'");   // 닉네임 전에는 403(design/tour-pro)
  const push = await worker.fetch(appReq('POST', '/api/sync', { token, body: { mig: ['sjMig_m14ref1'], items: [{ k: 'memo::Iliad 1.1::0', v: '앱에서' }] } }), e);
  assert.equal(push.status, 200);
  const pull = await (await worker.fetch(appReq('GET', '/api/sync?since=0', { token }), e)).json();
  assert.equal(pull.items[0].v, '앱에서');

  const out = await worker.fetch(appReq('POST', '/api/auth/logout', { token, body: {} }), e);
  assert.equal(out.status, 200);
  assert.equal((await worker.fetch(appReq('GET', '/api/me', { token }), e)).status, 401);
});

test('같은 Google 계정은 웹과 앱에서 같은 사용자', async () => {
  const e = env();
  await loginDone(e, 'google', 'g-app-1', '2026-12-26');
  const { code } = await getCode(e);
  await worker.fetch(appReq('POST', '/api/app/token', { body: { code, verifier: VERIFIER } }), e);
  assert.equal(e.DB.raw.prepare('SELECT COUNT(*) AS n FROM users').get().n, 1);
});

test('검증값이 틀리거나 코드가 고쳐졌거나 만료면 토큰 없음', async () => {
  const e = env();
  const { code } = await getCode(e);
  const bad = async body => (await worker.fetch(appReq('POST', '/api/app/token', { body }), e)).status;
  assert.equal(await bad({ code, verifier: 'w'.repeat(64) }), 400);
  assert.equal(await bad({ code: code.slice(0, -2) + 'aa', verifier: VERIFIER }), 400);
  assert.equal(await bad({}), 400);
  const now = Date.now;
  Date.now = () => now() + 3 * 60000;
  try { assert.equal(await bad({ code, verifier: VERIFIER }), 400); } finally { Date.now = now; }
  assert.equal(e.DB.raw.prepare('SELECT COUNT(*) AS n FROM sessions').get().n, 0);
});

test('취소하면 앱으로 error 를 돌려보낸다', async () => {
  const { html } = await getCode(env(), { cancel: true });
  assert.ok(html.includes('com.unstolenclassics.app://login?error=1'));
});

test('CORS 는 앱 출처에만, 다른 사이트의 쓰기는 여전히 403', async () => {
  const e = env();
  const pre = await worker.fetch(appReq('OPTIONS', '/api/sync'), e);
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get('access-control-allow-origin'), APP);
  assert.equal(pre.headers.get('access-control-allow-credentials'), null);
  const evil = await worker.fetch(appReq('POST', '/api/sync', { origin: 'https://evil.example', token: 'a'.repeat(43), body: { items: [] } }), e);
  assert.equal(evil.status, 403);
  assert.equal(evil.headers.get('access-control-allow-origin'), null);
  // 앱 출처라도 토큰 없는 쓰기는 403, 쿠키는 보지 않는다
  assert.equal((await worker.fetch(appReq('POST', '/api/sync', { body: { items: [] } }), e)).status, 403);
  const web = await loginDone(e, 'google', 'web-1', '2026-12-26');
  assert.equal((await worker.fetch(appReq('GET', '/api/me', { extra: { cookie: web.split(';')[0] } }), e)).status, 401);
});

test('시험 로그인은 미리보기에서만, 앱에는 토큰으로', async () => {
  const r = await worker.fetch(appReq('POST', '/api/dev/login', { body: {} }), env());
  assert.equal(r.status, 200);
  assert.ok((await r.json()).token);
  assert.equal((await worker.fetch(appReq('POST', '/api/dev/login', { body: {} }), env({ APP_ENV: 'production' }))).status, 404);
});

test('앱의 fetch: /api 만 서버로 보내고 토큰을 싣는다, 결제 정보는 주지 않는다', async () => {
  const calls = [], store = new Map();
  const g = {
    console, Headers, Response, Promise, navigator: {},
    localStorage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: k => store.delete(k) },
    Capacitor: { isNativePlatform: () => true, getPlatform: () => 'android' }, __SJ_SERVER: 'https://srv.example',
    fetch: async (url, o) => { calls.push({ url, o }); return new Response('{}', { status: 200 }); }
  };
  g.window = g; vm.createContext(g);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'mobile/src/early.js'), 'utf8'), g);
  store.set('sjAppToken', 'tok');
  await g.fetch('data/greek/x.js');
  assert.equal(calls[0].url, 'data/greek/x.js');
  await g.fetch('/api/sync', { method: 'POST', credentials: 'same-origin', body: '{}' });
  assert.equal(calls[1].url, 'https://srv.example/api/sync');
  assert.equal(calls[1].o.headers.get('authorization'), 'Bearer tok');
  assert.equal(calls[1].o.credentials, 'omit');
  assert.equal((await g.fetch('/api/billing/config')).status, 404);
  assert.equal(calls.length, 2);
  await g.fetch('/api/auth/logout', { method: 'POST', body: '{}' });
  assert.equal(store.has('sjAppToken'), false);
});

test('앱의 WebView 는 앱 속 브라우저로 치지 않는다(Google 단추가 나와야 한다)', () => {
  const src = fs.readFileSync(path.join(ROOT, 'shell.html'), 'utf8');
  const re = new RegExp(src.match(/var IN_APP = \/(.*)\/;/)[1]);
  assert.ok(re.test('Mozilla/5.0 (Linux; Android 15; Pixel 9; wv) AppleWebKit/537.36 Chrome/140 Mobile Safari/537.36'));
  assert.match(src, /var inApp = !window\.SJ_appLogin && IN_APP\.test\(/);
});
