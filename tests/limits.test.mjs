// 남용 막기: 하루 쓰기 한도, 계정 저장 한도(행·바이트), 같은 값 다시 쓰지 않기, 요청 수 한도(Rate Limiting 바인딩)
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import worker from '../worker/index.js';
import { makeD1 } from './d1-shim.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ORIGIN = 'https://feat-backend-payment-classicstudytool.hyuntaks.workers.dev';
const DAY = 86400000;
const env = (extra = {}) => ({ APP_ENV: 'preview', DB: makeD1(path.join(ROOT, 'migrations')), ASSETS: { fetch: async () => new Response('asset') }, ...extra });
function req(method, p, { body, cookie, ip } = {}) {
  const headers = {};
  if (cookie) headers.cookie = cookie;
  if (ip) headers['cf-connecting-ip'] = ip;
  if (method !== 'GET') { headers.origin = ORIGIN; headers['content-type'] = 'application/json'; }
  return new Request(ORIGIN + p, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
}
async function login(e) {
  const r = await worker.fetch(req('POST', '/api/dev/login', { body: {} }), e);
  assert.equal(r.status, 200);
  await e.DB.prepare('UPDATE users SET nick_key = id WHERE nick_key IS NULL').run();   // 닉네임을 정한 계정으로(정하기 전에는 동기화 403)
  return r.headers.get('set-cookie').split(';')[0];
}
const push = (e, cookie, items) => worker.fetch(req('POST', '/api/sync', { body: { items }, cookie }), e);
const memo = (i, v = 'x') => ({ k: `memo::L${i}::0`, v });
const user = e => e.DB.prepare('SELECT id, kv_rows, kv_bytes, wr_day, wr_rows FROM users').first();
const exact = async (e, id) => e.DB.prepare('SELECT COUNT(*) AS nr, COALESCE(SUM(length(CAST(v AS BLOB))), 0) AS nb FROM user_kv WHERE user_id = ?').bind(id).first();

test('하루 쓰기 한도: 넘으면 429 daily, 다음 날(UTC)에는 다시 된다', async () => {
  const e = env({ SYNC_LIMIT_DAILY: '5' }), cookie = await login(e);
  assert.equal((await push(e, cookie, [memo(1), memo(2), memo(3)])).status, 200);
  const r = await push(e, cookie, [memo(1, 'y'), memo(2, 'y'), memo(3, 'y')]);   // 같은 키를 고쳐도(넣었다 빼기) 센다
  assert.equal(r.status, 429);
  assert.equal((await r.json()).error, 'daily');
  assert.ok(Number(r.headers.get('retry-after')) > 0);
  const u = await user(e);
  await e.DB.prepare('UPDATE users SET wr_day = ? WHERE id = ?').bind(u.wr_day - 1, u.id).run();
  assert.equal((await push(e, cookie, [memo(1, 'y'), memo(2, 'y'), memo(3, 'y')])).status, 200);
});

test('저장 한도(행): 새 키는 413 quota, 고치기·지우기는 된다, 오래된 삭제 표시는 정리해 자리를 비운다', async () => {
  const e = env({ SYNC_LIMIT_ROWS: '5' }), cookie = await login(e);
  assert.equal((await push(e, cookie, [1, 2, 3, 4, 5].map(i => memo(i)))).status, 200);
  const r = await push(e, cookie, [memo(6)]);
  assert.equal(r.status, 413);
  assert.equal((await r.json()).error, 'quota');
  assert.equal((await push(e, cookie, [memo(1, '고침')])).status, 200, '있는 키 고치기');
  assert.equal((await push(e, cookie, [{ k: 'memo::L2::0', deleted: true }])).status, 200, '지우기');
  assert.equal((await push(e, cookie, [memo(6)])).status, 413, '삭제 표시도 한 행(최근 것은 남김)');
  const u = await user(e);
  await e.DB.prepare('UPDATE user_kv SET updated_at = ? WHERE deleted = 1').bind(Date.now() - 31 * DAY).run();
  await e.DB.prepare('UPDATE users SET kv_checked_at = 0 WHERE id = ?').bind(u.id).run();
  assert.equal((await push(e, cookie, [memo(6)])).status, 200, '30일 지난 삭제 표시를 지우고 받는다');
  const after = await user(e), c = await exact(e, u.id);
  assert.equal(after.kv_rows, c.nr); assert.equal(after.kv_bytes, c.nb);
});

test('저장 한도(바이트): UTF-8 바이트로 재고, 줄이기는 늘 받는다', async () => {
  const e = env({ SYNC_LIMIT_BYTES: '12' }), cookie = await login(e);
  assert.equal((await push(e, cookie, [memo(1, '가나다')])).status, 200);        // 9바이트
  assert.equal((await push(e, cookie, [memo(2, '라마')])).status, 413);          // +6 → 15
  assert.equal((await push(e, cookie, [memo(1, '가')])).status, 200);            // 9 → 3
  assert.equal((await push(e, cookie, [memo(2, '라마')])).status, 200);          // 3 + 6 = 9
  const u = await user(e), c = await exact(e, u.id);
  assert.equal(u.kv_bytes, 9); assert.equal(c.nb, 9);
});

test('같은 값을 다시 올리면 행을 쓰지 않고, 세어 둔 숫자는 정확하다', async () => {
  const e = env(), cookie = await login(e);
  const items = [memo(1, 'α'), memo(2, '분노'), memo(3, '😀'), memo(2, '노래')];   // 같은 키가 두 번이면 뒤의 것
  assert.equal((await push(e, cookie, items)).status, 200);
  const before = e.DB.stats.written;
  assert.equal((await push(e, cookie, items)).status, 200);
  assert.equal(e.DB.stats.written - before, 1, '사용자 행(rev)만 고침');
  await push(e, cookie, [{ k: 'memo::L3::0', deleted: true }, memo(4, 'new')]);
  const u = await user(e), c = await exact(e, u.id);
  assert.equal(u.kv_rows, c.nr); assert.equal(u.kv_bytes, c.nb);
  const p = await (await worker.fetch(req('GET', '/api/sync?since=0', { cookie }), e)).json();
  assert.equal(p.items.find(i => i.k === 'memo::L2::0').v, '노래');
});

test('요청 수 한도: 바인딩이 막으면 429, 서명으로 확인하는 서버 요청은 IP 한도에서 빠진다', async () => {
  const deny = { limit: async () => ({ success: false }) };
  const seen = [];
  const spy = { limit: async ({ key }) => { seen.push(key); return { success: true }; } };
  // 계정 한도
  const e = env({ RL_USER: deny }), cookie = await login(e);
  assert.equal((await worker.fetch(req('GET', '/api/sync?since=0', { cookie }), e)).status, 429);
  assert.equal((await push(e, cookie, [memo(1)])).status, 429);
  assert.equal((await worker.fetch(req('POST', '/api/me/nickname', { body: { nickname: '호메로스' }, cookie }), e)).status, 429);
  // 로그인 시도 한도(IP)
  const e2 = env({ RL_AUTH: deny });
  assert.equal((await worker.fetch(req('POST', '/api/dev/login', { body: {}, ip: '203.0.113.9' }), e2)).status, 429);
  assert.equal((await worker.fetch(req('GET', '/api/auth/google/start?tv=1', { ip: '203.0.113.9' }), e2)).status, 429);
  // IP 한도: 일반 요청은 세고, Paddle 웹훅은 세지 않는다
  const e3 = env({ RL_IP: spy });
  await worker.fetch(req('GET', '/api/health', { ip: '203.0.113.7' }), e3);
  await worker.fetch(new Request(ORIGIN + '/api/paddle/webhook', { method: 'POST', headers: { 'cf-connecting-ip': '203.0.113.7' }, body: '{}' }), e3);
  assert.deepEqual(seen, ['ip:203.0.113.7']);
  // 바인딩이 오류를 내면 막지 않는다(한도 기능이 서비스를 멈추지 않게)
  const e4 = env({ RL_USER: { limit: async () => { throw new Error('down'); } } }), c4 = await login(e4);
  assert.equal((await push(e4, c4, [memo(1)])).status, 200);
});

test('개발자 일괄 올리기: DEV_BULK_UNTIL 이 지금보다 뒤일 때만 개발자 계정이 하루·저장 한도를 건너뛴다', async () => {
  const items = [1, 2, 3, 4, 5, 6].map(i => memo(i));
  // 보통 계정은 DEV_BULK_UNTIL 이 있어도 건너뛰지 못한다
  let e = env({ SYNC_LIMIT_DAILY: '3', SYNC_LIMIT_ROWS: '3', DEV_BULK_UNTIL: String(Date.now() + DAY) }), cookie = await login(e);
  assert.equal((await push(e, cookie, items)).status, 429, '개발자가 아니면 한도 그대로');
  // 개발자 계정 + 기간 안: 통과, 행 수 계산도 맞는다
  e = env({ SYNC_LIMIT_DAILY: '3', SYNC_LIMIT_ROWS: '3', DEV_BULK_UNTIL: String(Date.now() + DAY) }); cookie = await login(e);
  await e.DB.prepare('UPDATE users SET dev = 1').run();
  assert.equal((await push(e, cookie, items)).status, 200);
  assert.equal((await user(e)).kv_rows, 6);
  // 기간이 지났거나 값이 없으면 개발자도 한도에 걸린다
  for (const v of [String(Date.now() - 1000), undefined]) {
    e = env({ SYNC_LIMIT_DAILY: '3', SYNC_LIMIT_ROWS: '3', ...(v ? { DEV_BULK_UNTIL: v } : {}) }); cookie = await login(e);
    await e.DB.prepare('UPDATE users SET dev = 1').run();
    assert.equal((await push(e, cookie, items)).status, 429, '기간 밖: 한도 그대로');
  }
});
