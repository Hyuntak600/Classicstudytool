// 3단계 결제: Paddle(판매자 Merchant of Record). 구독 상태는 Paddle 웹훅으로만 바뀐다.
//   POST /api/paddle/webhook  — Paddle 서버가 보냄. Paddle-Signature(ts;h1=HMAC-SHA256(비밀값, ts:본문)) 확인, 5초 안쪽만
//   GET  /api/billing/config  — 결제 창을 여는 데 필요한 공개 값(client-side token, 가격 ID)
//   POST /api/billing/portal  — 로그인한 구독자에게 Paddle 고객 포털(해지·결제 수단 변경) 주소를 만들어 준다
import { secret, hmacRaw } from './auth.js';

export const ACTIVE = ['active', 'trialing', 'past_due'];
const TOLERANCE_SEC = 5;
const MAX_WEBHOOK = 512 * 1024;
const enc = new TextEncoder();
const hex = b => [...b].map(x => x.toString(16).padStart(2, '0')).join('');
const apiBase = env => env.PADDLE_ENV === 'live' ? 'https://api.paddle.com' : 'https://sandbox-api.paddle.com';
const j = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

export async function verifySignature(raw, header, key, now = Date.now()) {
  if (!header || !key) return false;
  const parts = {}; const h1 = [];
  for (const kv of header.split(';')) { const [k, v] = kv.split('='); if (k === 'h1') h1.push(v); else parts[k] = v; }
  const ts = Number(parts.ts);
  if (!ts || Math.abs(now / 1000 - ts) > TOLERANCE_SEC || !h1.length) return false;
  const want = hex(await hmacRaw(key, parts.ts + ':' + raw));
  return h1.some(v => v && v.length === want.length && [...v].reduce((d, c, i) => d | (c.charCodeAt(0) ^ want.charCodeAt(i)), 0) === 0);
}

// 결제 표식(2026-12-22): 결제 창의 custom_data.user_id 는 브라우저가 정하는 값이라 그대로 믿으면 남의 계정에 구독을 붙일 수 있다.
// 서버가 그 계정에만 주는 서명(tag = HMAC(SUBJECT_KEY, "paddle-tag:" + 계정 번호) 앞 32자, /api/me 의 payTag)이 맞을 때만 계정 번호를 믿는다.
// 서명이 없거나 틀리면 이미 아는 구독 번호(paddle_sub_id)로만 찾는다 — 표식 이전 구독의 이후 이벤트도 그대로 처리된다.
export async function payTag(env, userId) {
  const k = await secret(env, 'SUBJECT_KEY');
  if (!k || k.length < 32 || typeof userId !== 'string' || !userId) return null;
  return hex(await hmacRaw(k, 'paddle-tag:' + userId)).slice(0, 32);
}
function same(a, b) { return typeof a === 'string' && typeof b === 'string' && a.length === b.length && [...a].reduce((d, c, i) => d | (c.charCodeAt(0) ^ b.charCodeAt(i)), 0) === 0; }
export async function webhook(request, env, now = Date.now(), fetcher = fetch) {
  const raw = await request.text();
  if (raw.length > MAX_WEBHOOK) return j({ error: 'too-large' }, 413);
  const key = await secret(env, 'PADDLE_WEBHOOK_SECRET');
  if (!key) return j({ error: 'not-configured' }, 503);
  if (!await verifySignature(raw, request.headers.get('paddle-signature'), key, now)) return j({ error: 'signature' }, 401);
  let ev; try { ev = JSON.parse(raw); } catch (e) { return j({ error: 'bad-json' }, 400); }
  if (!ev || typeof ev.event_type !== 'string' || !ev.event_type.startsWith('subscription.') || !ev.data) return j({ ok: true });   // 다른 이벤트는 받기만 한다
  const d = ev.data;
  const cd = d.custom_data && typeof d.custom_data === 'object' ? d.custom_data : {};
  let userId = null;
  if (typeof cd.user_id === 'string' && same(cd.tag, await payTag(env, cd.user_id))) userId = cd.user_id;
  if (!userId && d.id) { const r = await env.DB.prepare('SELECT user_id FROM subscriptions WHERE paddle_sub_id = ?').bind(d.id).first(); userId = r && r.user_id; }
  if (!userId || !d.id || !d.customer_id || !d.status) return j({ ok: true, ignored: 'no-user' });
  const at = Date.parse(ev.occurred_at) || now;
  const end = d.current_billing_period && Date.parse(d.current_billing_period.ends_at) || null;
  const cancelAt = d.scheduled_change && d.scheduled_change.action === 'cancel' ? (Date.parse(d.scheduled_change.effective_at) || null) : null;
  const priceId = d.items && d.items[0] && d.items[0].price && d.items[0].price.id || null;
  try {
    // 늦게 도착한 옛 이벤트가 새 상태를 덮지 않게 event_at 을 비교한다
    await env.DB.prepare(`INSERT INTO subscriptions (user_id, paddle_sub_id, paddle_customer_id, status, price_id, period_end, cancel_at, event_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET paddle_sub_id = excluded.paddle_sub_id, paddle_customer_id = excluded.paddle_customer_id, status = excluded.status,
        price_id = excluded.price_id, period_end = excluded.period_end, cancel_at = excluded.cancel_at, event_at = excluded.event_at
      WHERE excluded.event_at >= subscriptions.event_at`).bind(userId, d.id, d.customer_id, d.status, priceId, end, cancelAt, at).run();
  } catch (e) {
    console.error('paddle webhook', e && e.message);   // 지운 계정 등: Paddle 이 계속 다시 보내지 않게 200
    return j({ ok: true, ignored: 'db' });
  }
  // 체험 중에 구독했으면 첫 결제는 우리 체험이 끝나는 날(운영자 결정 2026-12-21).
  // 체험용 가격(14일)으로 만들어진 구독의 다음 결제일을 남은 체험 끝으로 옮긴다. 옮긴 뒤 오는 updated 는 차이가 없어 다시 옮기지 않는다.
  if (d.status === 'trialing' && d.next_billed_at) await alignTrial(env, userId, d.id, Date.parse(d.next_billed_at), now, fetcher);
  return j({ ok: true });
}

const HOUR = 3600000;
export async function alignTrial(env, userId, subId, nextBilled, now, fetcher = fetch) {
  const u = await env.DB.prepare('SELECT trial_ends_at FROM users WHERE id = ?').bind(userId).first();
  const end = u && u.trial_ends_at;
  if (!end || end < now + HOUR || !nextBilled || Math.abs(nextBilled - end) < HOUR) return false;   // Paddle 은 30분 뒤부터만 받는다
  const key = await secret(env, 'PADDLE_API_KEY');
  if (!key) return false;
  const r = await fetcher(`${apiBase(env)}/subscriptions/${encodeURIComponent(subId)}`, {
    method: 'PATCH', headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' },
    body: JSON.stringify({ next_billed_at: new Date(end).toISOString(), proration_billing_mode: 'do_not_bill' }) });
  if (!r.ok) console.error('paddle trial align', r.status);
  return r.ok;
}

export function config(env) {
  if (!env.PADDLE_CLIENT_TOKEN || !env.PADDLE_PRICE_MONTH || !env.PADDLE_PRICE_YEAR) return j({ error: 'not-configured' }, 503);
  const prices = { month: env.PADDLE_PRICE_MONTH, year: env.PADDLE_PRICE_YEAR };
  if (env.PADDLE_PRICE_MONTH_TRIAL && env.PADDLE_PRICE_YEAR_TRIAL) { prices.monthTrial = env.PADDLE_PRICE_MONTH_TRIAL; prices.yearTrial = env.PADDLE_PRICE_YEAR_TRIAL; }
  return j({ env: env.PADDLE_ENV === 'live' ? 'production' : 'sandbox', token: env.PADDLE_CLIENT_TOKEN, prices });
}

export async function portal(user, env, fetcher = fetch) {
  if (!user.sub) return j({ error: 'no-subscription' }, 404);
  const key = await secret(env, 'PADDLE_API_KEY');
  if (!key) return j({ error: 'not-configured' }, 503);
  const r = await fetcher(`${apiBase(env)}/customers/${encodeURIComponent(user.sub.customerId)}/portal-sessions`, {
    method: 'POST', headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' }, body: JSON.stringify({ subscription_ids: [user.sub.id] }) });
  const body = await r.json().catch(() => ({}));
  const url = body && body.data && body.data.urls && body.data.urls.general && body.data.urls.general.overview;
  if (!r.ok || !url) { console.error('paddle portal', r.status); return j({ error: 'portal' }, 502); }
  return j({ url });
}
