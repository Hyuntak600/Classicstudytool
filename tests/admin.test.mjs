// 운영자 전용 사용자 목록 GET /admin: 다른 사람은 못 열고, 내용·닉네임·식별값은 화면에 나오지 않는다
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import worker, { createSession } from '../worker/index.js';
import { makeD1 } from './d1-shim.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ORIGIN = 'https://unstolenclassics.com';
const DAY = 86400000, US = '\u001f';

async function setup(extra = {}) {
  const env = { APP_ENV: 'production', DB: makeD1(path.join(ROOT, 'migrations')), ASSETS: { fetch: async () => new Response('asset') }, ...extra };
  const run = (sql, ...a) => env.DB.raw.prepare(sql).run(...a);
  const now = Date.now();
  const add = (id, at, { dev = 0, nick = null, trial = at + 14 * DAY } = {}) =>
    run('INSERT INTO users (id, created_at, trial_ends_at, dev, nickname, last_active_at) VALUES (?,?,?,?,?,?)', id, at, trial, dev, nick, now);
  add('owner000-aaaa', now - 30 * DAY, { dev: 1 });
  add('first111-bbbb', now - 40 * DAY, { nick: '비밀닉네임' });
  add('newer222-cccc', now - 1 * DAY);
  run('INSERT INTO identities (provider, subject, user_id, created_at) VALUES (?,?,?,?)', 'google', 'subjecthash', 'newer222-cccc', now);
  run('INSERT INTO subscriptions (user_id, paddle_sub_id, paddle_customer_id, status, period_end, event_at) VALUES (?,?,?,?,?,?)', 'first111-bbbb', 'sub_secret', 'ctm_secret', 'active', now + 20 * DAY, now);
  const kv = (uid, k, v, deleted = 0) => run('INSERT INTO user_kv (user_id, k, v, rev, updated_at, deleted) VALUES (?,?,?,1,?,?)', uid, k, v, now, deleted);
  kv('newer222-cccc', ['vocabData', 'iliad', '1', 'a'].join(US), '{"i":0,"d":{}}');
  kv('newer222-cccc', ['vocabData', 'iliad', '1', 'b'].join(US), '{"i":1,"d":{}}');
  kv('newer222-cccc', ['vocabData', 'iliad', '2'].join(US), '[{},{},{}]');   // 예전 형식: 권 배열 통째
  kv('newer222-cccc', 'memo::x::Iliad 1.1', '남이 쓴 메모 내용');
  kv('newer222-cccc', 'memoc::x::Iliad 1.2', null, 1);                      // 지운 것은 안 셈
  kv('newer222-cccc', 'mytrans::x::Iliad 1.1', '남의 번역');
  kv('newer222-cccc', ['bookmarks', 'a::Iliad 1.1'].join(US), '{"t":1}');
  const cookie = async id => '__Host-sid=' + await createSession(env, id);
  const get = async (who, p = '/admin', method = 'GET') => {
    const r = await worker.fetch(new Request(ORIGIN + p, { method, headers: who ? { cookie: await cookie(who) } : {} }), env);
    return { status: r.status, headers: r.headers, text: await r.text() };
  };
  return { env, get };
}
const noData = t => { for (const s of ['owner000', 'first111', 'newer222', '>#', '<table', '<tr']) assert.ok(!t.includes(s), '새면 안 됨: ' + s); };

test('로그인하지 않으면 401, 자료 없음', async () => {
  const { get } = await setup();
  for (const p of ['/admin', '/admin/']) { const r = await get(null, p); assert.equal(r.status, 401); noData(r.text); }
});

test('없는 세션 쿠키·만료된 세션도 401', async () => {
  const { env, get } = await setup();
  const fake = await worker.fetch(new Request(ORIGIN + '/admin', { headers: { cookie: '__Host-sid=nope' } }), env);
  assert.equal(fake.status, 401); noData(await fake.text());
  const token = await createSession(env, 'owner000-aaaa', Date.now() - 200 * DAY);
  const old = await worker.fetch(new Request(ORIGIN + '/admin', { headers: { cookie: '__Host-sid=' + token } }), env);
  assert.equal(old.status, 401); noData(await old.text());
});

test('다른 계정은 404, 자료 없음 (구독자도)', async () => {
  const { get } = await setup();
  for (const who of ['newer222-cccc', 'first111-bbbb']) { const r = await get(who); assert.equal(r.status, 404); noData(r.text); }
});

test('ADMIN_USER_ID 를 두면 다른 개발자 계정도 404', async () => {
  const { get } = await setup({ ADMIN_USER_ID: 'someone-else' });
  const r = await get('owner000-aaaa'); assert.equal(r.status, 404); noData(r.text);
});

test('읽기만: POST·DELETE 는 404', async () => {
  const { get } = await setup();
  for (const m of ['POST', 'DELETE']) assert.equal((await get('owner000-aaaa', '/admin', m)).status, 404);
});

test('개발자 계정: 가입 순 번호·개수가 보이고, 내용·닉네임·식별값·전체 ID 는 안 보인다', async () => {
  const { get } = await setup();
  const r = await get('owner000-aaaa');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('cache-control'), /no-store/);
  assert.match(r.headers.get('x-robots-tag'), /noindex/);
  assert.match(r.headers.get('content-security-policy'), /default-src 'none'/);
  const rows = [...r.text.matchAll(/<tr><td.*?<\/tr>/g)].map(m => [...m[0].matchAll(/<td[^>]*>(.*?)<\/td>/g)].map(x => x[1]));
  assert.deepEqual(rows.map(x => x[0]), ['#3', '#2', '#1'], '새 가입이 위, 번호는 가입 순');
  assert.deepEqual(rows[0].slice(4), ['Google', 'newer222', '5', '1', '1', '1']);
  assert.equal(rows[2][3], '구독');
  assert.equal(rows[1][3], '개발자');
  assert.ok(r.text.includes('전체 3명') && r.text.includes('구독 1명') && r.text.includes('개발자 계정 1개'));
  for (const s of ['남이 쓴 메모 내용', '남의 번역', '비밀닉네임', 'subjecthash', 'sub_secret', 'ctm_secret', 'newer222-cccc', '<script'])
    assert.ok(!r.text.includes(s), '화면에 있으면 안 됨: ' + s);
});

test('다른 주소는 그대로 정적 파일', async () => {
  const { get } = await setup();
  assert.equal((await get(null, '/administrator')).text, 'asset');
  assert.equal((await get(null, '/shell.html')).text, 'asset');
});
