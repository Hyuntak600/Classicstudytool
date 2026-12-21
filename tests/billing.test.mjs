// 3단계 결제: Paddle 웹훅 서명·구독 상태·포털·계정 삭제 보호
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import worker, { loginDone } from '../worker/index.js';
import { verifySignature, portal, webhook } from '../worker/paddle.js';
import { hmacRaw } from '../worker/auth.js';
import { makeD1 } from './d1-shim.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ORIGIN = 'https://feat-backend-payment-classicstudytool.hyuntaks.workers.dev';
const SECRET = 'pdl_ntfset_test';
const env = () => ({ APP_ENV: 'preview', DB: makeD1(path.join(ROOT, 'migrations')), ASSETS: { fetch: async () => new Response('') },
  SUBJECT_KEY: 'k'.repeat(40), PADDLE_WEBHOOK_SECRET: SECRET, PADDLE_API_KEY: 'pdl_key', PADDLE_CLIENT_TOKEN: 'test_tok', PADDLE_PRICE_MONTH: 'pri_m', PADDLE_PRICE_YEAR: 'pri_y' });
const hex = b => [...b].map(x => x.toString(16).padStart(2, '0')).join('');
async function hook(e, body, { ts = Math.floor(Date.now() / 1000), key = SECRET } = {}) {
  const raw = JSON.stringify(body);
  const sig = `ts=${ts};h1=${hex(await hmacRaw(key, ts + ':' + raw))}`;
  return worker.fetch(new Request(`${ORIGIN}/api/paddle/webhook`, { method: 'POST', headers: { 'paddle-signature': sig, 'content-type': 'application/json' }, body: raw }), e);
}
const subEv = (userId, status, { at = new Date().toISOString(), end = Date.now() + 30 * 86400000, cancel = null, custom = true } = {}) => ({
  event_type: 'subscription.updated', occurred_at: at,
  data: { id: 'sub_1', customer_id: 'ctm_1', status, custom_data: custom ? { user_id: userId, tag: TAGS[userId] } : null,
    current_billing_period: { starts_at: new Date().toISOString(), ends_at: new Date(end).toISOString() },
    scheduled_change: cancel ? { action: 'cancel', effective_at: new Date(cancel).toISOString() } : null, items: [{ price: { id: 'pri_m' } }] } });
const TAGS = {};   // 계정 번호 → 서버가 준 결제 표식(/api/me 의 payTag). 결제 창이 custom_data 에 같이 넣는다
async function login(e) {
  const cookie = (await loginDone(e, 'google', 'buyer-' + Math.random(), '2026-12-21')).split(';')[0];
  const me = await (await worker.fetch(new Request(`${ORIGIN}/api/me`, { headers: { cookie } }), e)).json();
  TAGS[me.userId] = me.payTag;
  return { cookie, userId: me.userId };
}
const me = async (e, cookie) => (await worker.fetch(new Request(`${ORIGIN}/api/me`, { headers: { cookie } }), e)).json();
const endTrial = (e, userId) => e.DB.prepare('UPDATE users SET trial_ends_at = ? WHERE id = ?').bind(Date.now() - 1000, userId).run();

test('서명: 맞는 비밀값·시각만 통과', async () => {
  const raw = '{"a":1}', ts = Math.floor(Date.now() / 1000);
  const h = hex(await hmacRaw(SECRET, ts + ':' + raw));
  assert.equal(await verifySignature(raw, `ts=${ts};h1=${h}`, SECRET), true);
  assert.equal(await verifySignature(raw, `ts=${ts};h1=${h}`, 'other'), false);
  assert.equal(await verifySignature(raw + ' ', `ts=${ts};h1=${h}`, SECRET), false);
  assert.equal(await verifySignature(raw, `ts=${ts - 60};h1=${hex(await hmacRaw(SECRET, (ts - 60) + ':' + raw))}`, SECRET), false, '오래된 요청');
  assert.equal(await verifySignature(raw, null, SECRET), false);
});

test('웹훅: 서명이 틀리면 401, 구독이 생기면 체험이 끝나도 올리기 가능', async () => {
  const e = env(); const { cookie, userId } = await login(e);
  assert.equal((await hook(e, subEv(userId, 'active'), { key: 'wrong' })).status, 401);
  await endTrial(e, userId);
  assert.equal((await me(e, cookie)).canPush, false);
  assert.equal((await hook(e, subEv(userId, 'active'))).status, 200);
  const m = await me(e, cookie);
  assert.equal(m.plan, 'pro'); assert.equal(m.canPush, true);
});

test('웹훅: 늦게 온 옛 이벤트는 무시, 해지되면 무료로', async () => {
  const e = env(); const { cookie, userId } = await login(e); await endTrial(e, userId);
  await hook(e, subEv(userId, 'canceled', { at: '2026-12-21T02:00:00Z' }));
  await hook(e, subEv(userId, 'active', { at: '2026-12-21T01:00:00Z' }));
  assert.equal((await me(e, cookie)).plan, 'free');
  await hook(e, subEv(userId, 'active', { at: '2026-12-21T03:00:00Z', custom: false }));   // custom_data 없이도 구독 번호로 찾는다
  assert.equal((await me(e, cookie)).plan, 'pro');
  await hook(e, subEv(userId, 'active', { at: '2026-12-21T04:00:00Z', end: Date.now() - 5 * 86400000 }));
  assert.equal((await me(e, cookie)).plan, 'free', '결제일 + 3일이 지나면 끝');
});

test('웹훅: 모르는 계정·다른 이벤트는 200 으로 받기만', async () => {
  const e = env();
  assert.equal((await hook(e, subEv('nobody', 'active'))).status, 200);
  assert.equal((await hook(e, { event_type: 'transaction.completed', data: {} })).status, 200);
  assert.equal((await e.DB.prepare('SELECT COUNT(*) AS n FROM subscriptions').first()).n, 0);
});

test('계정 삭제: 결제가 이어지는 구독이 있으면 409, 해지 예약 뒤에는 지워진다', async () => {
  const e = env(); const { cookie, userId } = await login(e);
  await hook(e, subEv(userId, 'active'));
  const del = () => worker.fetch(new Request(`${ORIGIN}/api/account`, { method: 'DELETE', headers: { cookie, origin: ORIGIN, 'content-type': 'application/json' } }), e);
  assert.equal((await del()).status, 409);
  await hook(e, subEv(userId, 'active', { cancel: Date.now() + 86400000 }));
  assert.equal((await del()).status, 200);
  assert.equal((await e.DB.prepare('SELECT COUNT(*) AS n FROM subscriptions').first()).n, 0);
});

test('설정·포털: 공개 값만 주고, 포털은 API 키로 Paddle 에 묻는다', async () => {
  const e = env();
  const c = await (await worker.fetch(new Request(`${ORIGIN}/api/billing/config`), e)).json();
  assert.deepEqual(c, { env: 'sandbox', token: 'test_tok', prices: { month: 'pri_m', year: 'pri_y' } });
  const r = await portal({ sub: { id: 'sub_1', customerId: 'ctm_1' } }, e, async (u, opt) => {
    assert.equal(u, 'https://sandbox-api.paddle.com/customers/ctm_1/portal-sessions');
    assert.equal(opt.headers.authorization, 'Bearer pdl_key');
    return Response.json({ data: { urls: { general: { overview: 'https://customer-portal.paddle.com/x' } } } });
  });
  assert.deepEqual(await r.json(), { url: 'https://customer-portal.paddle.com/x' });
  assert.equal((await portal({ sub: null }, e)).status, 404);
});

test('체험 중 구독: 다음 결제일을 남은 체험 끝으로 옮기고, 이미 맞으면 다시 옮기지 않는다', async () => {
  const e = env(); const { cookie, userId } = await login(e);
  const trialEnd = (await e.DB.prepare('SELECT trial_ends_at FROM users WHERE id = ?').bind(userId).first()).trial_ends_at;
  const calls = [];
  const f = async (u, opt) => { calls.push({ u, body: JSON.parse(opt.body) }); return Response.json({ data: {} }); };
  const send = async nextBilled => {
    const ev = subEv(userId, 'trialing'); ev.event_type = 'subscription.created'; ev.data.next_billed_at = new Date(nextBilled).toISOString();
    const raw = JSON.stringify(ev), ts = Math.floor(Date.now() / 1000);
    const req = new Request(`${ORIGIN}/api/paddle/webhook`, { method: 'POST', headers: { 'paddle-signature': `ts=${ts};h1=${hex(await hmacRaw(SECRET, ts + ':' + raw))}` }, body: raw });
    return webhook(req, e, Date.now(), f);
  };
  await send(Date.now() + 14 * 86400000 + 5 * 3600000);   // Paddle 의 14일 체험이 우리 체험보다 몇 시간 늦음
  assert.equal(calls.length, 1);
  assert.equal(calls[0].u, 'https://sandbox-api.paddle.com/subscriptions/sub_1');
  assert.deepEqual(calls[0].body, { next_billed_at: new Date(trialEnd).toISOString(), proration_billing_mode: 'do_not_bill' });
  await send(trialEnd);   // 옮긴 뒤 오는 이벤트
  assert.equal(calls.length, 1, '다시 옮기지 않는다');
  assert.equal((await me(e, cookie)).plan, 'pro');
  const c = await (await worker.fetch(new Request(`${ORIGIN}/api/billing/config`), { ...e, PADDLE_PRICE_MONTH_TRIAL: 'pri_mt', PADDLE_PRICE_YEAR_TRIAL: 'pri_yt' })).json();
  assert.deepEqual(c.prices, { month: 'pri_m', year: 'pri_y', monthTrial: 'pri_mt', yearTrial: 'pri_yt' });
});

test('결제 표식: 서버가 준 서명이 없거나 남의 것이면 custom_data 의 계정 번호를 믿지 않는다', async () => {
  const e = env();
  const victim = await login(e), attacker = await login(e);
  await endTrial(e, victim.userId); await endTrial(e, attacker.userId);
  assert.match(TAGS[victim.userId], /^[0-9a-f]{32}$/);
  assert.notEqual(TAGS[victim.userId], TAGS[attacker.userId]);
  const forged = (tag, id = 'sub_evil') => { const ev = subEv(victim.userId, 'active'); ev.data.id = id; ev.data.customer_id = 'ctm_evil'; ev.data.custom_data = tag === undefined ? { user_id: victim.userId } : { user_id: victim.userId, tag }; return ev; };
  for (const tag of [undefined, '', 'x'.repeat(32), TAGS[attacker.userId]]) {
    const r = await (await hook(e, forged(tag))).json();
    assert.equal(r.ignored, 'no-user', '표식이 틀리면 무시: ' + tag);
  }
  assert.equal((await me(e, victim.cookie)).plan, 'free', '남이 만든 구독이 붙지 않음');
  // 피해자의 진짜 구독이 있을 때도, 위조 이벤트가 그 기록을 덮지 못한다
  await hook(e, subEv(victim.userId, 'active'));
  await hook(e, Object.assign(forged(TAGS[attacker.userId]), { occurred_at: new Date(Date.now() + 60000).toISOString() }));
  const row = await e.DB.prepare('SELECT paddle_sub_id FROM subscriptions WHERE user_id = ?').bind(victim.userId).first();
  assert.equal(row.paddle_sub_id, 'sub_1');
  assert.equal((await me(e, victim.cookie)).plan, 'pro');
  // 표식 이전 구독: custom_data 에 표식이 없어도 이미 아는 구독 번호면 처리
  await hook(e, subEv(victim.userId, 'canceled', { custom: false, at: new Date(Date.now() + 120000).toISOString() }));
  assert.equal((await me(e, victim.cookie)).plan, 'free');
});
