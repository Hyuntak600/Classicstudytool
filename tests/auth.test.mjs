// 2단계 로그인: 시작 → 돌아옴 → 계정·세션, 위조·취소, 계정 삭제, Facebook 데이터 삭제 요청
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import worker, { loginDone } from '../worker/index.js';
import { callback, safeReturn, b64url, hmacRaw } from '../worker/auth.js';
import { makeD1 } from './d1-shim.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ORIGIN = 'https://feat-backend-payment-classicstudytool.hyuntaks.workers.dev';
const env = () => ({ APP_ENV: 'preview', DB: makeD1(path.join(ROOT, 'migrations')), ASSETS: { fetch: async () => new Response('') },
  SUBJECT_KEY: 'k'.repeat(40), GOOGLE_CLIENT_ID: 'gid.apps.googleusercontent.com', GOOGLE_CLIENT_SECRET: 'gsec', FACEBOOK_APP_ID: '123', FACEBOOK_APP_SECRET: 'fsec', FACEBOOK_LOGIN_ENABLED: 'true' });
const jwt = payload => 'h.' + b64url(new TextEncoder().encode(JSON.stringify(payload))) + '.s';
const cookieOf = (r, name) => r.headers.getSetCookie().map(c => c.split(';')[0]).find(c => c.startsWith(name + '='));

async function begin(e, provider, ret = '/shell.html?x=1') {
  const r = await worker.fetch(new Request(`${ORIGIN}/api/auth/${provider}/start?tv=2026-12-21&return=${encodeURIComponent(ret)}`), e);
  assert.equal(r.status, 302);
  const loc = new URL(r.headers.get('location'));
  return { loc, flow: cookieOf(r, '__Host-oauth'), state: loc.searchParams.get('state') };
}
const googleFetch = sub => async (u, opt) => {
  assert.equal(u, 'https://oauth2.googleapis.com/token');
  assert.ok(String(opt.body).includes('code_verifier='), 'PKCE');
  return Response.json({ id_token: jwt({ iss: 'https://accounts.google.com', aud: 'gid.apps.googleusercontent.com', sub, exp: Math.floor(Date.now() / 1000) + 600, email: 'x@y' }) });
};

test('Google 로그인: openid 만 요청하고 고유 ID 로 계정·세션을 만든다', async () => {
  const e = env();
  const { loc, flow, state } = await begin(e, 'google');
  assert.equal(loc.host, 'accounts.google.com');
  assert.equal(loc.searchParams.get('scope'), 'openid');
  assert.equal(loc.searchParams.get('redirect_uri'), `${ORIGIN}/api/auth/google/callback`);
  const req = new Request(`${ORIGIN}/api/auth/google/callback?code=c&state=${state}`, { headers: { cookie: flow } });
  const r = await callback(req, e, new URL(req.url), 'google', loginDone, googleFetch('g-sub-1'));
  assert.equal(r.status, 302);
  assert.equal(r.headers.get('location'), '/shell.html?x=1&sjLogin=ok');
  const sid = cookieOf(r, '__Host-sid');
  assert.ok(sid && sid.length > 20);
  const me = await worker.fetch(new Request(`${ORIGIN}/api/me`, { headers: { cookie: sid } }), e);
  assert.equal(me.status, 200);
  assert.equal((await me.json()).canPush, true, '첫 계정은 체험 14일');
  // DB 에는 공급자 ID 만 있고 이메일은 없다
  const rows = e.DB.raw.prepare('SELECT * FROM identities').all();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].provider, 'google');
  assert.match(rows[0].subject, /^[0-9a-f]{64}$/, 'HMAC 값');
  assert.ok(!JSON.stringify(e.DB.raw.prepare('SELECT * FROM identities').all()).includes('g-sub-1'), '원래 Google ID 는 DB 에 없음');
  assert.ok(!JSON.stringify(e.DB.raw.prepare('SELECT * FROM users').all()).includes('x@y'));

  // 같은 Google 계정으로 다시 들어오면 같은 사용자
  const s2 = await begin(e, 'google');
  const req2 = new Request(`${ORIGIN}/api/auth/google/callback?code=c&state=${s2.state}`, { headers: { cookie: s2.flow } });
  await callback(req2, e, new URL(req2.url), 'google', loginDone, googleFetch('g-sub-1'));
  assert.equal(e.DB.raw.prepare('SELECT COUNT(*) AS n FROM users').get().n, 1);
});

test('state 가 안 맞거나 취소하면 로그인 안 됨', async () => {
  const e = env();
  const { flow } = await begin(e, 'google');
  const req = new Request(`${ORIGIN}/api/auth/google/callback?code=c&state=forged`, { headers: { cookie: flow } });
  const r = await callback(req, e, new URL(req.url), 'google', loginDone, googleFetch('x'));
  assert.ok(r.headers.get('location').endsWith('sjLogin=fail'));
  assert.equal(cookieOf(r, '__Host-sid'), undefined);
  const req2 = new Request(`${ORIGIN}/api/auth/google/callback?error=access_denied`, { headers: { cookie: flow } });
  const r2 = await callback(req2, e, new URL(req2.url), 'google', loginDone, googleFetch('x'));
  assert.ok(r2.headers.get('location').endsWith('sjLogin=fail'));
});

test('다른 앱용 Google 토큰(aud 다름)은 거절', async () => {
  const e = env();
  const { flow, state } = await begin(e, 'google');
  const req = new Request(`${ORIGIN}/api/auth/google/callback?code=c&state=${state}`, { headers: { cookie: flow } });
  const bad = async () => Response.json({ id_token: jwt({ iss: 'https://accounts.google.com', aud: 'other', sub: 's', exp: 9e9 }) });
  const r = await callback(req, e, new URL(req.url), 'google', loginDone, bad);
  assert.ok(r.headers.get('location').endsWith('sjLogin=fail'));
});

test('Facebook 로그인: public_profile 만, /me 는 id 만', async () => {
  const e = env();
  const { loc, flow, state } = await begin(e, 'facebook');
  assert.equal(loc.searchParams.get('scope'), 'public_profile');
  const seen = [];
  const fb = async u => {
    seen.push(u);
    if (u.startsWith('https://graph.facebook.com/oauth/access_token')) return Response.json({ access_token: 'tok' });
    const q = new URL(u).searchParams;
    assert.equal(q.get('fields'), 'id');
    assert.ok(q.get('appsecret_proof'));
    return Response.json({ id: 'fb-42' });
  };
  const req = new Request(`${ORIGIN}/api/auth/facebook/callback?code=c&state=${state}`, { headers: { cookie: flow } });
  const r = await callback(req, e, new URL(req.url), 'facebook', loginDone, fb);
  assert.ok(r.headers.get('location').endsWith('sjLogin=ok'));
  assert.equal(seen.length, 2);
});

test('돌아갈 주소는 같은 사이트 경로만', () => {
  assert.equal(safeReturn('https://evil.example/'), '/shell.html');
  assert.equal(safeReturn('//evil.example/'), '/shell.html');
  assert.equal(safeReturn('/api/sync'), '/shell.html');
  assert.equal(safeReturn('/iliad/1/'), '/iliad/1/');
});

test('설정이 없으면 시작하지 않는다', async () => {
  const e = env(); delete e.FACEBOOK_APP_SECRET;
  const r = await worker.fetch(new Request(`${ORIGIN}/api/auth/facebook/start`), e);
  assert.equal(r.status, 503);
});

test('계정 삭제: 사용자·자료·세션이 모두 지워진다', async () => {
  const e = env();
  const sid = (await loginDone(e, 'google', 'del-me')).split(';')[0];
  const h = { cookie: sid, origin: ORIGIN, 'content-type': 'application/json' };
  await worker.fetch(new Request(`${ORIGIN}/api/sync`, { method: 'POST', headers: h, body: JSON.stringify({ items: [{ k: 'memo::a::0', v: 'x' }] }) }), e);
  const r = await worker.fetch(new Request(`${ORIGIN}/api/account`, { method: 'DELETE', headers: h, body: '{}' }), e);
  assert.equal(r.status, 200);
  for (const t of ['users', 'identities', 'sessions', 'user_kv']) assert.equal(e.DB.raw.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n, 0, t);
});

test('Facebook 데이터 삭제 요청: 서명이 맞을 때만 지운다', async () => {
  const e = env();
  await loginDone(e, 'facebook', 'fb-7');
  const payload = b64url(new TextEncoder().encode(JSON.stringify({ algorithm: 'HMAC-SHA256', user_id: 'fb-7' })));
  const good = b64url(await hmacRaw('fsec', payload)) + '.' + payload;
  const post = sr => worker.fetch(new Request(`${ORIGIN}/api/auth/facebook/deletion`, { method: 'POST', body: new URLSearchParams({ signed_request: sr }) }), e);
  assert.equal((await post('bad.' + payload)).status, 400);
  assert.equal(e.DB.raw.prepare('SELECT COUNT(*) AS n FROM users').get().n, 1);
  const r = await post(good);
  const j = await r.json();
  assert.ok(j.url.includes('/api/auth/facebook/deletion-status?code=') && j.confirmation_code);
  assert.equal(e.DB.raw.prepare('SELECT COUNT(*) AS n FROM users').get().n, 0);
});

test('비밀값은 Secrets Store 바인딩(.get())으로도 받는다', async () => {
  const e = env(); e.GOOGLE_CLIENT_SECRET = { get: async () => 'gsec' };
  const { flow, state } = await begin(e, 'google');
  const req = new Request(`${ORIGIN}/api/auth/google/callback?code=c&state=${state}`, { headers: { cookie: flow } });
  let body = '';
  const f = async (u, opt) => { body = String(opt.body); return googleFetch('g-ss')(u, opt); };
  const r = await callback(req, e, new URL(req.url), 'google', loginDone, f);
  assert.ok(r.headers.get('location').endsWith('sjLogin=ok'));
  assert.ok(body.includes('client_secret=gsec'));
});

test('SUBJECT_KEY 가 없으면 로그인하지 않는다(원래 ID 를 저장하지 않음)', async () => {
  const e = env(); delete e.SUBJECT_KEY;
  await assert.rejects(loginDone(e, 'google', 'x'), /subject-key/);
  const h = await (await worker.fetch(new Request(`${ORIGIN}/api/health`), e)).json();
  assert.deepEqual(h.login, []);
});

test('약관 동의: tv 없이는 로그인을 시작하지 않고, 동의한 버전을 계정에 남긴다', async () => {
  const e = env();
  const bare = await worker.fetch(new Request(`${ORIGIN}/api/auth/google/start`), e);
  assert.equal(bare.status, 400);
  const { flow, state } = await begin(e, 'google');
  const req = new Request(`${ORIGIN}/api/auth/google/callback?code=c&state=${state}`, { headers: { cookie: flow } });
  await callback(req, e, new URL(req.url), 'google', loginDone, googleFetch('tv-1'));
  const rows = await e.DB.prepare('SELECT terms_ver FROM users').all();
  assert.deepEqual(rows.results.map(r => r.terms_ver), ['2026-12-21']);
  await loginDone(e, 'google', 'tv-1', '2027-01-01');
  assert.equal((await e.DB.prepare('SELECT terms_ver FROM users').first()).terms_ver, '2027-01-01');
  await loginDone(e, 'google', 'tv-1', '2026-12-21');
  assert.equal((await e.DB.prepare('SELECT terms_ver FROM users').first()).terms_ver, '2027-01-01', '낮은 버전으로 되돌리지 않는다');
});

test('닉네임 = 아이디: 다듬어 저장, 처음 한 번만, 다른 사람과 겹칠 수 없음, 예약어 금지', async () => {
  const { cleanNickname, nickKey } = await import('../worker/index.js');
  assert.equal(cleanNickname('  하늘\u0000 빛\n\n  '), '하늘 빛');
  assert.equal(Array.from(cleanNickname('가'.repeat(30))).length, 20);
  assert.equal(cleanNickname(5), null);
  assert.equal(nickKey('Ｈomer  Kim'), 'homerkim');
  const e = env();
  const login = async sub => {
    const { flow, state } = await begin(e, 'google');
    const req = new Request(`${ORIGIN}/api/auth/google/callback?code=c&state=${state}`, { headers: { cookie: flow } });
    const sid = cookieOf(await callback(req, e, new URL(req.url), 'google', loginDone, googleFetch(sub)), '__Host-sid');
    return {
      post: body => worker.fetch(new Request(`${ORIGIN}/api/me/nickname`, { method: 'POST', headers: { cookie: sid, origin: ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify(body) }), e),
      me: async () => (await worker.fetch(new Request(`${ORIGIN}/api/me`, { headers: { cookie: sid } }), e)).json()
    };
  };
  const a = await login('g-nick');
  assert.equal((await a.me()).idSet, false, '새 계정은 아이디를 아직 안 정함');
  assert.equal((await (await a.post({ nickname: ' <b>호메로스</b> ' })).json()).nickname, '<b>호메로스</b>');
  const me = await a.me();
  assert.equal(me.nickname, '<b>호메로스</b>'); assert.equal(me.idSet, true); assert.equal(me.dev, false);
  assert.equal((await a.post({ nickname: '다른 이름' })).status, 409, '한 번 정하면 못 바꿈');
  const b = await login('g-nick2');
  const taken = await b.post({ nickname: '<B>호메로스</B>' });
  assert.equal(taken.status, 409); assert.equal((await taken.json()).error, 'taken');
  assert.equal((await (await b.post({ nickname: ' Admin ' })).json()).error, 'reserved');
  assert.equal((await (await b.post({ nickname: '개발자 계정' })).json()).error, 'reserved');
  assert.equal((await (await b.post({ nickname: 'a' })).json()).error, 'short');
  assert.equal((await (await b.post({ nickname: '   ' })).json()).error, 'short');
  assert.equal((await b.post({ nickname: 3 })).status, 400);
  assert.equal((await (await b.post({ nickname: '헤로도토스' })).json()).nickname, '헤로도토스');
  const anon = await worker.fetch(new Request(`${ORIGIN}/api/me/nickname`, { method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json' }, body: '{}' }), e);
  assert.equal(anon.status, 401);
});

test('개발자 계정: 아이디 칸에 DEV_CODE 를 넣으면 늘 Pro, 코드는 저장하지 않음, 코드가 없거나 짧으면 꺼짐', async () => {
  const code = 'Zk3pQ8vT1xLm9RwA2nYc7HsE';
  const e = { ...env(), DEV_CODE: code };
  const login = async (sub, en) => {
    const { flow, state } = await begin(en, 'google');
    const req = new Request(`${ORIGIN}/api/auth/google/callback?code=c&state=${state}`, { headers: { cookie: flow } });
    const sid = cookieOf(await callback(req, en, new URL(req.url), 'google', loginDone, googleFetch(sub)), '__Host-sid');
    return {
      post: body => worker.fetch(new Request(`${ORIGIN}/api/me/nickname`, { method: 'POST', headers: { cookie: sid, origin: ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify(body) }), en),
      me: async () => (await worker.fetch(new Request(`${ORIGIN}/api/me`, { headers: { cookie: sid } }), en)).json()
    };
  };
  const d = await login('g-dev', e);
  const near = await (await d.post({ nickname: code.slice(0, -1) + 'x' })).json();
  assert.equal(near.dev, undefined, '한 글자 다르면 개발자 계정 아님(그냥 닉네임, 20글자까지)'); assert.equal(near.nickname, code.slice(0, 20));
  const d2 = await login('g-dev2', e);
  assert.deepEqual(await (await d2.post({ nickname: ' ' + code + ' ' })).json(), { nickname: null, dev: true });
  const me = await d2.me();
  assert.equal(me.dev, true); assert.equal(me.plan, 'pro'); assert.equal(me.canPush, true); assert.equal(me.idSet, true); assert.equal(me.sub, null);
  const rows = await e.DB.prepare('SELECT nickname, nick_key FROM users').all();
  assert.ok(!JSON.stringify(rows.results).includes(code), 'DB 어디에도 코드가 없음');
  // 체험이 끝나도 Pro
  await e.DB.prepare('UPDATE users SET trial_ends_at = 1').run();
  assert.equal((await d2.me()).canPush, true);
  assert.equal((await d.me()).canPush, false);
  // 두 번째 개발자 계정(다른 로그인)도 됨
  const d3 = await login('g-dev3', e);
  assert.equal((await (await d3.post({ nickname: code })).json()).dev, true);
  // DEV_CODE 가 없거나 24자 미만이면 개발자 계정이 생기지 않음
  const e2 = { ...env(), DEV_CODE: 'short-code' };
  const x = await login('g-x', e2);
  assert.equal((await (await x.post({ nickname: 'short-code' })).json()).dev, undefined);
});

test('닉네임: 이모지·여러 문자 체계는 그대로, 20글자(보이는 글자 단위)까지', async () => {
  const { cleanNickname } = await import('../worker/index.js');
  assert.equal(cleanNickname('Ὅμηρος 👨‍👩‍👧 김'), 'Ὅμηρος 👨‍👩‍👧 김');
  assert.equal(cleanNickname('👨‍👩‍👧'.repeat(25)), '👨‍👩‍👧'.repeat(20));
  assert.equal(cleanNickname('ابن رشد'), 'ابن رشد');
});

test('로그인 유지: 90일 세션, 절반이 지나 쓰면 쿠키도 다시 90일로 늘려 보낸다', async () => {
  const ROOT2 = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
  const e = { APP_ENV: 'preview', DB: makeD1(path.join(ROOT2, 'migrations')), ASSETS: { fetch: async () => new Response('') }, SUBJECT_KEY: 'k'.repeat(40) };
  const set = await loginDone(e, 'google', 'keep-1', '2026-12-22');
  assert.match(set, /Max-Age=7776000/, '처음 로그인 쿠키는 90일');
  const cookie = set.split(';')[0], O = 'https://example.workers.dev';
  const me = () => worker.fetch(new Request(`${O}/api/me`, { headers: { cookie } }), e);
  const fresh = await me();
  assert.equal(fresh.status, 200);
  assert.equal(fresh.headers.get('set-cookie'), null, '갓 만든 세션은 쿠키를 다시 보내지 않는다');
  // 남은 기간 10일(절반 아래)로 줄이면 다음 요청이 DB 와 쿠키를 같이 늘린다
  await e.DB.prepare('UPDATE sessions SET expires_at = ?').bind(Date.now() + 10 * 86400000).run();
  const renewed = await me();
  assert.equal(renewed.status, 200);
  assert.match(renewed.headers.get('set-cookie') || '', /Max-Age=7776000/, '쿠키 수명도 늘어난다');
  const row = await e.DB.prepare('SELECT expires_at FROM sessions').first();
  assert.ok(row.expires_at > Date.now() + 80 * 86400000, 'DB 만료일도 약 90일 뒤');
});

test('Facebook 로그인 기능 플래그: 기본은 꺼짐 — 단추 목록에서 빠지고 시작·돌아옴은 막히지만, 삭제 콜백은 늘 동작한다', async () => {
  for (const flag of [undefined, '', 'false', '1', 'TRUE']) {
    const e = env(); if (flag === undefined) delete e.FACEBOOK_LOGIN_ENABLED; else e.FACEBOOK_LOGIN_ENABLED = flag;
    const h = await (await worker.fetch(new Request(`${ORIGIN}/api/health`), e)).json();
    assert.deepEqual(h.login, ['google'], '플래그 ' + flag + ': Facebook 단추가 안 보인다');
    assert.equal((await worker.fetch(new Request(`${ORIGIN}/api/auth/facebook/start`), e)).status, 503);
    assert.equal((await worker.fetch(new Request(`${ORIGIN}/api/auth/facebook/callback?code=c&state=s`), e)).status, 503);
  }
  const on = env();
  assert.deepEqual((await (await worker.fetch(new Request(`${ORIGIN}/api/health`), on)).json()).login, ['google', 'facebook']);
  // 꺼져 있어도 이미 Facebook 으로 가입한 사람의 삭제 요청은 처리한다
  const e = env(); await loginDone(e, 'facebook', 'fb-9'); e.FACEBOOK_LOGIN_ENABLED = 'false';
  const payload = b64url(new TextEncoder().encode(JSON.stringify({ algorithm: 'HMAC-SHA256', user_id: 'fb-9' })));
  const sr = b64url(await hmacRaw('fsec', payload)) + '.' + payload;
  const r = await worker.fetch(new Request(`${ORIGIN}/api/auth/facebook/deletion`, { method: 'POST', body: new URLSearchParams({ signed_request: sr }) }), e);
  assert.equal(r.status, 200);
  assert.equal(e.DB.raw.prepare('SELECT COUNT(*) AS n FROM users').get().n, 0);
});
