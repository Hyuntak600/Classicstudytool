// Unstolen Worker — /api/* 와 운영자 전용 /admin 만 처리하고 나머지는 정적 파일(env.ASSETS)로 넘긴다.
// 1단계: D1 과 동기화 API. 2단계: Google·Facebook 로그인(worker/auth.js). 3단계: Paddle 구독(worker/paddle.js).
// 미리보기·로컬에서만 시험용 로그인 POST /api/dev/login 을 연다(운영에서는 404).
import { isValidRowKey, MAX_VALUE } from './sync-keys.js';
import { start as authStart, callback as authCallback, parseSignedRequest, PROVIDERS, secret, hmacRaw } from './auth.js';
import { webhook as paddleWebhook, config as billingConfig, portal as billingPortal, payTag, ACTIVE } from './paddle.js';
import { page as adminPage, loadUsers, renderUsers } from './admin.js';

const DAY = 86400000;
const SESSION_DAYS = 90;   // 로그인 유지 기간(2026-12-22: 30 → 90일). 쓰는 동안은 반쯤 지났을 때 DB 만료일과 쿠키 둘 다 다시 늘린다
const renewedCookie = new WeakMap();   // 요청 → 이번에 새로 늘린 세션 토큰(응답에 쿠키를 다시 실어 보낸다)
const TRIAL_DAYS = 14;
const COOKIE = '__Host-sid';
const MAX_BODY = 256 * 1024;   // 한 번에 받는 크기(무료 CPU 10ms 안에서 JSON 을 풀 수 있게)
const MAX_ITEMS = 200;          // 한 번에 받는 행 수
const PULL_LIMIT = 500;         // 한 번에 내려주는 행 수 (MAX_ITEMS 보다 커야 한다)
// 남용 막기(2026-12-22): 계정 하나가 새 키를 끝없이 넣어 DB 를 채우거나, 넣었다 빼기를 되풀이해 쓰기 요금을 키우지 못하게 한다.
// rows = 계정당 행 수(삭제 표시 포함), bytes = 값의 UTF-8 바이트 합, daily = 하루(UTC)에 올릴 수 있는 행 수
// 값의 근거·요금 계산은 BUSINESS.md 4.4. 올리기 한 행은 D1 쓰기 2행으로 셈하므로 daily 6,000 = 무료 하루 쓰기의 약 12%다.
// Workers Paid 로 옮기면 daily 는 wrangler.jsonc vars 의 SYNC_LIMIT_DAILY 로 올린다(ROWS·BYTES 도 같은 방식)
const LIMITS = { rows: 300000, bytes: 50 * 1024 * 1024, daily: 6000 };
const limit = (env, n) => Number(env['SYNC_LIMIT_' + n.toUpperCase()]) || LIMITS[n];   // 시험에서 작게 바꿀 수 있게(vars)
const TOMB_KEEP = 30 * DAY;    // 한도에 닿았을 때만, 이보다 오래된 삭제 표시를 지워 자리를 비운다
const RECOUNT_GAP = 3600000;   // 한도에 닿았을 때 정확히 다시 세는 것은 한 시간에 한 번까지(전체 행을 읽으므로)

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const admin = url.pathname === '/admin' || url.pathname === '/admin/';
    if (!admin && !url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    const app = appOrigin(request);
    if (app && request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(app) });
    const withCors = res => { if (!app) return res; const out = new Response(res.body, res); for (const [k, v] of Object.entries(corsHeaders(app))) out.headers.set(k, v); return out; };
    try {
      const res = admin ? await adminRoute(request, env) : await route(request, env, url);
      const tok = renewedCookie.get(request);
      if (app) return withCors(res);   // 앱은 쿠키를 쓰지 않는다
      if (!tok) return res;
      const out = new Response(res.body, res);   // 응답 머리를 고칠 수 있게 복사
      out.headers.append('set-cookie', sessionCookie(tok, SESSION_DAYS * 86400));
      return out;
    } catch (e) {
      console.error('api error', e && e.stack || e);
      return withCors(json({ error: 'server' }, 500));
    }
  }
};

// 운영자 전용 사용자 목록. 권한은 여기(서버)에서만 정한다: 로그인 안 함 → 401(자료 없음), 운영자가 아닌 계정 → 없는 주소처럼 404.
async function adminRoute(request, env) {
  const notFound = () => adminPage('<p>없는 주소예요.</p>', 404);
  if (request.method !== 'GET' && request.method !== 'HEAD') return notFound();
  if (!env.DB) return adminPage('<p>DB 가 연결돼 있지 않아요.</p>', 503);
  const u = await getUser(request, env);
  if (!u) return adminPage('<h1>로그인이 필요해요</h1><p><a href="/shell.html">앱</a>에서 개발자 계정으로 로그인한 뒤 다시 열어 주세요.</p>', 401);
  if (!await isAdmin(u, env)) return notFound();
  if (!await allow(env.RL_USER, 'u:' + u.id)) return tooMany();
  return renderUsers(await loadUsers(env), isPro);
}

// ---------- 휴대폰 앱 (2026-12-27) ----------
// 앱 화면의 출처(Capacitor: 안드로이드 https://localhost, iOS capacitor://localhost)에서 오는 요청만 CORS 를 연다.
// 앱은 쿠키 대신 Authorization: Bearer <세션 토큰> 을 쓴다. 쿠키를 허용하지 않으므로(Allow-Credentials 없음) 다른 쪽에서 로그인 상태를 빌려 쓸 수 없다
const APP_ORIGINS = ['https://localhost', 'capacitor://localhost'];
function appOrigin(request) {
  const o = request.headers.get('origin');
  return APP_ORIGINS.includes(o) ? o : null;
}
function corsHeaders(origin) {
  return { 'access-control-allow-origin': origin, 'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS', 'access-control-allow-headers': 'authorization, content-type', 'access-control-max-age': '86400', vary: 'Origin' };
}
function bearer(request) {
  const m = /^Bearer ([A-Za-z0-9_-]{20,100})$/.exec(request.headers.get('authorization') || '');
  return m ? m[1] : null;
}
// 앱의 쓰기 요청: 토큰을 가졌거나, 로그인 코드를 바꾸는 요청(코드 + 검증값이 있어야 함)이거나, 미리보기 시험 로그인
function appWrite(request, path) {
  return !!appOrigin(request) && (request.headers.get('content-type') || '').toLowerCase().startsWith('application/json')
    && (!!bearer(request) || path === '/api/app/token' || path === '/api/dev/login');
}
const sessionToken = request => appOrigin(request) ? bearer(request) : readCookie(request, COOKIE);

const APP_CODE_MS = 2 * 60000;
async function appCode(env, provider, rawSubject, termsVer, challenge, now = Date.now()) {
  const userId = await loginUser(env, provider, rawSubject, termsVer, now);
  const key = await secret(env, 'SUBJECT_KEY');
  const payload = b64url(enc.encode(JSON.stringify({ u: userId, c: challenge, e: now + APP_CODE_MS })));
  return payload + '.' + b64url(await hmacRaw(key, 'app-login:' + payload));
}
export { appCode as appCodeForTest };
// POST /api/app/token { code, verifier } → { token }. 코드는 2분만 살고, 로그인을 시작한 앱만 검증값을 안다
async function appToken(request, env, now = Date.now()) {
  let body = null;
  try { body = JSON.parse((await request.text()).slice(0, 2000)); } catch (e) {}
  const code = body && typeof body.code === 'string' ? body.code : '', verifier = body && typeof body.verifier === 'string' ? body.verifier : '';
  const [payload, sig] = code.split('.');
  const key = await secret(env, 'SUBJECT_KEY');
  if (!payload || !sig || !verifier || !key || key.length < 32 || sig !== b64url(await hmacRaw(key, 'app-login:' + payload))) return json({ error: 'code' }, 400);
  let c = null;
  try { c = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/'))); } catch (e) {}
  const challenge = b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(verifier))));
  if (!c || !(c.e > now) || c.c !== challenge) return json({ error: 'code' }, 400);
  if (!await env.DB.prepare('SELECT id FROM users WHERE id = ?').bind(c.u).first()) return json({ error: 'code' }, 400);
  return json({ token: await createSession(env, c.u, now) });
}

// Workers Rate Limiting(wrangler.jsonc 의 ratelimits). 지역마다 따로 세는 느슨한 한도라 폭주만 막는다. 바인딩이 없으면(시험·로컬) 통과
async function allow(rl, key) {
  if (!rl || typeof rl.limit !== 'function') return true;
  try { return (await rl.limit({ key })).success !== false; } catch (e) { return true; }
}
const tooMany = () => json({ error: 'rate' }, 429, { 'retry-after': '10' });

async function route(request, env, url) {
  const p = url.pathname, m = request.method;
  // IP 마다 요청 수 한도. Paddle·Facebook 서버가 보내는 요청은 서명으로 확인하므로 빼고(그쪽 IP 에 몰려도 막히지 않게)
  const ip = request.headers.get('cf-connecting-ip') || '';
  const fromServer = p === '/api/paddle/webhook' || p === '/api/auth/facebook/deletion';
  if (ip && !fromServer && !await allow(env.RL_IP, 'ip:' + ip)) return tooMany();
  // 로그인 시도: IP 마다 더 좁게
  if (ip && (/^\/api\/auth\/(google|facebook)\/(start|callback)$/.test(p) || p === '/api/dev/login' || p === '/api/app/token') && !await allow(env.RL_AUTH, 'auth:' + ip)) return tooMany();
  if (p === '/api/health' && m === 'GET') return json({ ok: true, env: env.APP_ENV || 'local', db: !!env.DB, login: env.SUBJECT_KEY ? Object.keys(PROVIDERS).filter(k => PROVIDERS[k].configured(env)) : [] });
  const a = p.match(/^\/api\/auth\/(google|facebook)\/(start|callback)$/);
  if (a && m === 'GET') {
    if (!env.DB) return json({ error: 'no-db' }, 503);
    return a[2] === 'start' ? authStart(request, env, url, a[1]) : authCallback(request, env, url, a[1], loginDone, fetch, appCode);
  }
  // Facebook 이 서버에서 직접 보내는 요청이라 같은 사이트 확인을 하지 않는다(대신 앱 비밀값 서명을 확인)
  if (p === '/api/auth/facebook/deletion' && m === 'POST') return facebookDeletion(request, env, url);
  // Paddle 서버가 직접 보내는 요청(서명으로 확인)
  if (p === '/api/paddle/webhook' && m === 'POST') return env.DB ? paddleWebhook(request, env) : json({ error: 'no-db' }, 503);
  if (p === '/api/billing/config' && m === 'GET') return billingConfig(env);
  if (p === '/api/auth/facebook/deletion-status' && m === 'GET') return json({ status: 'deleted', code: url.searchParams.get('code') || '' });
  if (m !== 'GET' && m !== 'HEAD' && !sameOrigin(request, url) && !appWrite(request, p)) return json({ error: 'origin' }, 403);
  if (p === '/api/dev/login' && m === 'POST') return devLogin(request, env, url);
  if (!env.DB) return json({ error: 'no-db' }, 503);
  if (p === '/api/app/token' && m === 'POST') return appToken(request, env);
  if (p === '/api/me' && m === 'GET') return me(request, env);
  if (p === '/api/me/nickname' && m === 'POST') return setNickname(request, env);
  if (p === '/api/me/study-lang' && m === 'POST') return setStudyLang(request, env);
  if (p === '/api/auth/logout' && m === 'POST') return logout(request, env);
  if (p === '/api/account' && m === 'DELETE') return deleteAccount(request, env);
  if (p === '/api/billing/portal' && m === 'POST') { const u = await getUser(request, env); return u ? billingPortal(u, env) : json({ error: 'auth' }, 401); }
  if (p === '/api/sync' && m === 'GET') return pull(request, env, url);
  if (p === '/api/sync' && m === 'POST') return push(request, env);
  return json({ error: 'not-found' }, 404);
}

// ---------- 응답·보호 ----------
export function json(obj, status = 200, headers = {}) {
  return new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers } });
}
// 쓰기 요청은 같은 사이트에서 온 것만 받는다 (SameSite=Lax 쿠키와 함께 CSRF 막기)
function sameOrigin(request, url) {
  const o = request.headers.get('origin');
  if (!o || o !== url.origin) return false;
  return (request.headers.get('content-type') || '').toLowerCase().startsWith('application/json');
}

// ---------- 세션 ----------
const enc = new TextEncoder();
function b64url(bytes) {
  let s = ''; for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export async function sha256(text) {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(text)));
  return [...d].map(b => b.toString(16).padStart(2, '0')).join('');
}
function readCookie(request, name) {
  const c = request.headers.get('cookie') || '';
  for (const part of c.split(';')) { const i = part.indexOf('='); if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim(); }
  return null;
}
function sessionCookie(token, maxAgeSec) {
  return `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAgeSec}`;
}
export async function createSession(env, userId, now = Date.now()) {
  const token = b64url(crypto.getRandomValues(new Uint8Array(32)));
  await env.DB.prepare('INSERT INTO sessions (id_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)')
    .bind(await sha256(token), userId, now + SESSION_DAYS * DAY, now).run();
  return token;
}
// 세션과 사용자를 한 번에 읽는다(요청당 D1 읽기 최소). 남은 기간이 절반 이하일 때만 늘린다(매 요청 쓰기 금지).
export async function getUser(request, env, now = Date.now()) {
  const token = sessionToken(request);
  if (!token || token.length > 100) return null;
  const h = await sha256(token);
  const row = await env.DB.prepare('SELECT u.id, u.rev, u.mig, u.trial_ends_at, u.last_active_at, u.terms_ver, u.nickname, u.nick_key, u.dev, u.kv_rows, u.kv_bytes, u.kv_checked_at, u.wr_day, u.wr_rows, s.expires_at, b.paddle_sub_id, b.paddle_customer_id, b.status AS sub_status, b.period_end, b.cancel_at FROM sessions s JOIN users u ON u.id = s.user_id LEFT JOIN subscriptions b ON b.user_id = u.id WHERE s.id_hash = ? AND s.expires_at > ?')
    .bind(h, now).first();
  if (!row) return null;
  // 재방문율: 마지막 활동 일시를 하루(UTC)에 한 번만 고친다 — 계정당 하루 쓰기 1행, 추가 읽기 0
  const dayStart = now - (now % DAY);
  if (row.last_active_at == null || row.last_active_at < dayStart) {
    await env.DB.prepare('UPDATE users SET last_active_at = ? WHERE id = ? AND (last_active_at IS NULL OR last_active_at < ?)').bind(now, row.id, dayStart).run();
  }
  if (row.expires_at - now < SESSION_DAYS * DAY / 2) {
    await env.DB.prepare('UPDATE sessions SET expires_at = ? WHERE id_hash = ?').bind(now + SESSION_DAYS * DAY, h).run();
    renewedCookie.set(request, token);   // 쿠키 Max-Age 도 같이 늘려야 한다. 안 그러면 DB 는 살아 있어도 브라우저가 처음 로그인 뒤 30일에 쿠키를 버린다
  }
  return { id: row.id, rev: row.rev, mig: parseMig(row.mig), trialEndsAt: row.trial_ends_at, termsVer: row.terms_ver, nickname: row.nickname || null, idSet: !!row.nick_key, dev: !!row.dev, tokenHash: h,
    kvRows: row.kv_rows || 0, kvBytes: row.kv_bytes || 0, kvCheckedAt: row.kv_checked_at || 0, wrDay: row.wr_day || 0, wrRows: row.wr_rows || 0,
    sub: row.paddle_sub_id ? { id: row.paddle_sub_id, customerId: row.paddle_customer_id, status: row.sub_status, periodEnd: row.period_end, cancelAt: row.cancel_at } : null };
}
function parseMig(s) { try { const a = JSON.parse(s || '[]'); return Array.isArray(a) ? a.filter(x => typeof x === 'string') : []; } catch (e) { return []; } }

// 서버에 올릴 수 있는가. 1단계: 체험 기간만. 3단계에서 구독(subscriptions)을 더한다.
// Free 는 서버 저장 없음(2026-12-20 운영자 결정) — 체험·구독이 끝나면 읽기·내려받기만(Archive Freeze).
// 구독은 다음 결제일이 지나도 3일은 봐준다(갱신 결제·웹훅이 늦게 오는 경우)
const GRACE = 3 * DAY;
export function isPro(user, now = Date.now()) {
  if (user.dev) return true;   // 개발자 계정: 늘 Pro(결제 없음)
  const s = user.sub;
  return !!(s && ACTIVE.includes(s.status) && (!s.periodEnd || s.periodEnd + GRACE > now));
}
export function canPush(user, now = Date.now()) {
  return isPro(user, now) || !!(user.trialEndsAt && user.trialEndsAt > now);
}
// 관리자/통계 API 이중 잠금(2026-12-26): 개발자 계정(dev=1)이면서 ADMIN_USER_ID 가 설정된 경우 그 ID 와 일치해야만 통과
export async function isAdmin(user, env) {
  if (!user || !user.dev) return false;
  const allowId = await secret(env, 'ADMIN_USER_ID');
  return !allowId || user.id === allowId;
}

// ---------- 시험용 로그인 (미리보기·로컬 전용) ----------
async function devLogin(request, env, url) {
  const local = /^(localhost|127\.0\.0\.1)$/.test(url.hostname);   // wrangler dev 는 운영 vars 를 쓰므로 주소로 판단
  if (env.APP_ENV !== 'preview' && !local) return json({ error: 'not-found' }, 404);
  if (!env.DB) return json({ error: 'no-db' }, 503);
  const now = Date.now(), id = crypto.randomUUID();
  await env.DB.prepare('INSERT INTO users (id, created_at, trial_ends_at) VALUES (?, ?, ?)').bind(id, now, now + TRIAL_DAYS * DAY).run();
  const token = await createSession(env, id, now);
  if (appOrigin(request)) return json({ userId: id, token });   // 앱은 토큰으로
  return json({ userId: id }, 200, { 'set-cookie': sessionCookie(token, SESSION_DAYS * 86400) });
}

// ---------- 로그인 완료 · 계정 삭제 ----------
// 공급자 ID 로 계정을 찾고, 없으면 새로 만든다(첫 계정: 체험 14일). 세션 쿠키를 돌려준다.
// 공급자 고유 ID 는 원래 값 대신 HMAC-SHA256(SUBJECT_KEY, "공급자:ID") 로 저장한다(운영자 결정 2026-12-21).
// DB 만으로는 어느 Google 계정인지 알 수 없다. SUBJECT_KEY 를 잃거나 바꾸면 모두 새 계정이 되므로 따로 보관한다.
export async function subjectId(env, provider, raw) {
  const key = await secret(env, 'SUBJECT_KEY');
  if (!key || key.length < 32) throw new Error('subject-key');   // 키 없이 원래 ID 를 저장하지 않는다
  return [...await hmacRaw(key, provider + ':' + raw)].map(b => b.toString(16).padStart(2, '0')).join('');
}
export async function loginDone(env, provider, rawSubject, termsVer = null, now = Date.now()) {
  const userId = await loginUser(env, provider, rawSubject, termsVer, now);
  return sessionCookie(await createSession(env, userId, now), SESSION_DAYS * 86400);
}
// 공급자 ID 로 계정을 찾거나 만든다(웹·앱 공통)
async function loginUser(env, provider, rawSubject, termsVer, now) {
  const subject = await subjectId(env, provider, rawSubject);
  let row = await env.DB.prepare('SELECT user_id FROM identities WHERE provider = ? AND subject = ?').bind(provider, subject).first();
  let userId = row && row.user_id;
  if (!userId) {
    userId = crypto.randomUUID();
    await env.DB.batch([
      env.DB.prepare('INSERT INTO users (id, created_at, trial_ends_at, terms_ver) VALUES (?, ?, ?, ?)').bind(userId, now, now + TRIAL_DAYS * DAY, termsVer),
      env.DB.prepare('INSERT INTO identities (provider, subject, user_id, created_at) VALUES (?, ?, ?, ?)').bind(provider, subject, userId, now)
    ]);
  } else if (termsVer) {   // 새 약관에 동의하고 다시 로그인하면 버전만 올린다
    await env.DB.prepare('UPDATE users SET terms_ver = ? WHERE id = ? AND (terms_ver IS NULL OR terms_ver < ?)').bind(termsVer, userId, termsVer).run();
  }
  return userId;
}
// 계정과 서버의 학습 자료·세션을 모두 지운다(ON DELETE CASCADE). 이 기기의 로컬 자료는 그대로.
// 3단계: 구독이 있으면 결제사에서 먼저 해지한 뒤 지운다.
async function deleteAccount(request, env) {
  const u = await getUser(request, env);
  if (!u) return json({ error: 'auth' }, 401);
  if (!await allow(env.RL_USER, 'u:' + u.id)) return tooMany();
  // 결제가 이어지는 구독이 있으면 먼저 해지(고객 포털)하게 한다 — 계정만 지우고 결제가 남는 일을 막는다
  if (isPro(u) && u.sub && !u.sub.cancelAt && u.sub.status !== 'canceled') return json({ error: 'subscription' }, 409);
  await env.DB.prepare('DELETE FROM users WHERE id = ?').bind(u.id).run();   // D1 은 외래 키를 기본으로 지킨다 → 연결된 행도 지워짐
  return json({ ok: true }, 200, { 'set-cookie': sessionCookie('', 0) });
}
async function facebookDeletion(request, env, url) {
  if (!env.FACEBOOK_APP_SECRET || !env.DB) return json({ error: 'not-configured' }, 503);
  const form = await request.formData().catch(() => null);
  const data = form && await parseSignedRequest(form.get('signed_request'), await secret(env, 'FACEBOOK_APP_SECRET'));
  if (!data || !data.user_id) return json({ error: 'bad-request' }, 400);
  const row = await env.DB.prepare('SELECT user_id FROM identities WHERE provider = ? AND subject = ?').bind('facebook', await subjectId(env, 'facebook', String(data.user_id))).first();
  if (row) await env.DB.prepare('DELETE FROM users WHERE id = ?').bind(row.user_id).run();
  const code = crypto.randomUUID();
  return json({ url: `${url.origin}/api/auth/facebook/deletion-status?code=${code}`, confirmation_code: code });
}

async function me(request, env) {
  const u = await getUser(request, env);
  if (!u) return json({ error: 'auth' }, 401);
  const pro = isPro(u);
  return json({ userId: u.id, rev: u.rev, mig: u.mig, canPush: canPush(u), trialEndsAt: u.trialEndsAt, termsVer: u.termsVer || null, nickname: u.nickname, idSet: u.idSet || u.dev, dev: u.dev, payTag: await payTag(env, u.id),
    studyLang: await studyLang(env, u.id),
    // 내 계정의 '내 저장 공간'(세션 조회에서 이미 읽은 값이라 D1 읽기 추가 없음)
    store: { bytes: u.kvBytes, rows: u.kvRows, maxBytes: limit(env, 'bytes'), maxRows: limit(env, 'rows') },
    plan: pro ? 'pro' : (u.trialEndsAt > Date.now() ? 'trial' : 'free'), sub: pro && u.sub && !u.dev ? { status: u.sub.status, periodEnd: u.sub.periodEnd, cancelAt: u.sub.cancelAt } : null });
}

// 닉네임: 사용자가 직접 정하는 표시 이름. 앞뒤 공백·제어 문자 없애고 20자(코드 포인트)까지, 비우면 지움
export function cleanNickname(v, max = 20) {
  if (typeof v !== 'string') return null;
  const t = v.replace(/[\u0000-\u001f\u007f-\u009f\u200b\u200e\u200f\ufeff\u2028-\u202e\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim();
  if (!t) return '';
  // 글자 수는 화면에 보이는 글자 단위로(이모지·결합 문자도 한 글자). 그 밖의 유니코드는 무엇이든 받는다
  const seg = typeof Intl !== 'undefined' && Intl.Segmenter ? Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(t), x => x.segment) : Array.from(t);
  return seg.slice(0, max).join('').trim();
}
// 닉네임 = 아이디(2026-12-22): 처음 한 번만 정하고, 다른 사람과 겹칠 수 없다(대소문자·공백·전각/반각 차이도 같은 것으로 봄).
// 아이디 칸에 비밀값 DEV_CODE(24자 이상)를 넣으면 개발자 계정이 된다(늘 Pro). 그 글자는 어디에도 저장하지 않는다.
export function nickKey(n) { return n.normalize('NFKC').toLowerCase().replace(/\s+/g, ''); }
const RESERVED = new Set(['개발자계정', '개발자', '운영자', '관리자', 'admin', 'administrator', 'unstolen', 'developer', 'dev', 'support', 'root', 'system', 'moderator'].map(nickKey));
async function setNickname(request, env) {
  const u = await getUser(request, env);
  if (!u) return json({ error: 'auth' }, 401);
  if (!await allow(env.RL_USER, 'u:' + u.id)) return tooMany();   // 개발자 코드 맞히기·닉네임 훑기도 이 한도에 걸린다
  if (u.idSet || u.dev) return json({ error: 'already' }, 409);
  let body; try { body = await request.json(); } catch (e) { return json({ error: 'bad-json' }, 400); }
  const raw = body && body.nickname;
  if (typeof raw !== 'string') return json({ error: 'nickname' }, 400);
  const code = await secret(env, 'DEV_CODE');
  if (code.length >= 24 && raw.trim().length === code.length && await sha256(raw.trim()) === await sha256(code)) {
    await env.DB.prepare('UPDATE users SET dev = 1, nickname = NULL, nick_key = ? WHERE id = ?').bind('dev:' + u.id, u.id).run();
    return json({ nickname: null, dev: true });
  }
  const n = cleanNickname(raw), key = n ? nickKey(n) : '';
  if (Array.from(key).length < 2) return json({ error: 'short' }, 400);
  if (n !== cleanNickname(raw, Infinity)) return json({ error: 'long' }, 400);   // 말없이 잘라서 정하면 바꿀 수 없으니 다시 쓰게 한다
  if (RESERVED.has(key) || key.startsWith('dev:')) return json({ error: 'reserved' }, 409);
  if (await env.DB.prepare('SELECT 1 AS x FROM users WHERE nick_key = ?').bind(key).first()) return json({ error: 'taken' }, 409);
  try {
    await env.DB.prepare('UPDATE users SET nickname = ?, nick_key = ? WHERE id = ? AND nick_key IS NULL').bind(n, key, u.id).run();
  } catch (e) { return json({ error: 'taken' }, 409); }   // 같은 순간 다른 사람이 먼저 정함(유일 색인)
  return json({ nickname: n });
}

// 처음 안내에서 고른 공부 언어(2026-12-29). 'none' = 고르지 않고 안내를 닫음(다시 띄우지 않는다). 0009 를 아직 적용하지 않은 DB 에서는 저장만 건너뛰고 me 에서도 빠진다
const STUDY_LANGS = new Set(['he', 'grc', 'la', 'es', 'pt', 'zh', 'none']);
// null = 고른 적 없음, undefined = 칸이 아직 없음(안내를 띄우지 않는다)
async function studyLang(env, uid) {
  try { const r = await env.DB.prepare('SELECT study_lang FROM users WHERE id = ?').bind(uid).first(); return r ? r.study_lang : undefined; }
  catch (e) { return undefined; }
}
async function setStudyLang(request, env) {
  const u = await getUser(request, env);
  if (!u) return json({ error: 'auth' }, 401);
  if (!await allow(env.RL_USER, 'u:' + u.id)) return tooMany();
  let body; try { body = await request.json(); } catch (e) { return json({ error: 'bad-json' }, 400); }
  const lang = body && body.lang;
  if (!STUDY_LANGS.has(lang)) return json({ error: 'lang' }, 400);
  try { await env.DB.prepare('UPDATE users SET study_lang = ? WHERE id = ?').bind(lang, u.id).run(); }
  catch (e) { console.warn('study_lang', e && e.message || e); return json({ saved: false }); }
  return json({ saved: true });
}

async function logout(request, env) {
  const token = sessionToken(request);
  if (token) await env.DB.prepare('DELETE FROM sessions WHERE id_hash = ?').bind(await sha256(token)).run();
  return json({ ok: true }, 200, { 'set-cookie': sessionCookie('', 0) });
}

// ---------- 동기화 ----------
// GET /api/sync?since=N  → { rev, mig, items:[{k,v,rev,deleted}], next, more }
// GET /api/sync?head=1   → { rev, mig, count }  (처음 합칠 때 서버에 자료가 있는지만)
export async function pull(request, env, url) {
  const u = await getUser(request, env);
  if (!u) return json({ error: 'auth' }, 401);
  if (!u.idSet && !u.dev) return json({ error: 'nickname' }, 403);
  if (!await allow(env.RL_USER, 'u:' + u.id)) return tooMany();
  if (url.searchParams.get('head') === '1') {
    const c = await env.DB.prepare('SELECT COUNT(*) AS n FROM user_kv WHERE user_id = ? AND deleted = 0').bind(u.id).first();
    return json({ rev: u.rev, mig: u.mig, count: c ? c.n : 0 });
  }
  const since = Math.max(0, parseInt(url.searchParams.get('since') || '0', 10) || 0);
  if (since >= u.rev) return json({ rev: u.rev, mig: u.mig, items: [], next: u.rev, more: false });   // 바뀐 것 없음: users 1행만 읽고 끝
  return json({ rev: u.rev, mig: u.mig, ...await changesSince(env, u.id, since, u.rev, 0) });
}

// since 뒤에 바뀐 행(skipRev 는 빼고: 방금 이 요청이 쓴 묶음). 같은 rev(한 번의 올리기)가 두 쪽으로 잘리지 않게 마지막 rev 묶음은 다음 번에 통째로 준다
async function changesSince(env, uid, since, curRev, skipRev) {
  const res = await env.DB.prepare('SELECT k, v, rev, deleted, updated_at FROM user_kv WHERE user_id = ? AND rev > ? AND rev <> ? ORDER BY rev LIMIT ?')
    .bind(uid, since, skipRev, PULL_LIMIT + 1).all();
  let items = res.results || [], more = false, next = curRev;
  if (items.length > PULL_LIMIT) {
    more = true;
    const lastRev = items[PULL_LIMIT].rev;
    items = items.slice(0, PULL_LIMIT).filter(r => r.rev < lastRev);
    next = lastRev - 1;
  }
  return { items: items.map(r => ({ k: r.k, v: r.v, rev: r.rev, deleted: !!r.deleted, t: r.updated_at || 0 })), next, more };
}

// POST /api/sync  { mig:[...], items:[{k, v} | {k, deleted:true}] }  → { rev }
export async function push(request, env) {
  const u = await getUser(request, env);
  if (!u) return json({ error: 'auth' }, 401);
  if (!u.idSet && !u.dev) return json({ error: 'nickname' }, 403);   // 닉네임을 정해야 쓸 수 있다(2026-12-30 운영자)
  if (!canPush(u)) return json({ error: 'plan' }, 402);
  if (!await allow(env.RL_USER, 'u:' + u.id)) return tooMany();
  const len = parseInt(request.headers.get('content-length') || '0', 10);
  if (len > MAX_BODY) return json({ error: 'too-large', max: MAX_BODY }, 413);
  const text = await request.text();
  if (text.length > MAX_BODY) return json({ error: 'too-large', max: MAX_BODY }, 413);
  let body; try { body = JSON.parse(text); } catch (e) { return json({ error: 'bad-json' }, 400); }
  const items = body && Array.isArray(body.items) ? body.items : null;
  if (!items || items.length > MAX_ITEMS) return json({ error: 'bad-items', max: MAX_ITEMS }, 400);
  const clientMig = Array.isArray(body.mig) ? body.mig.filter(x => typeof x === 'string' && x.length < 64) : [];
  // 서버 사본이 이미 거친 ref 이동을 이 기기가 아직 안 거쳤으면 옛 키가 다시 퍼진다 → 앱을 새로 고치게 한다
  const missing = u.mig.filter(f => !clientMig.includes(f));
  if (missing.length) return json({ error: 'upgrade', missing }, 409);
  for (const it of items) {
    if (!it || !isValidRowKey(it.k)) return json({ error: 'bad-key', k: it && it.k }, 400);
    if (!it.deleted && (typeof it.v !== 'string' || it.v.length > MAX_VALUE)) return json({ error: 'bad-value', k: it.k }, 400);
  }
  // since(선택, 2026-12-26 동기화 1단계): 기기가 마지막으로 받은 판 번호. 주면 올리기와 받기를 한 요청으로 한다 —
  // 그 뒤 다른 기기가 고친 키는 쓰지 않고 held 로 돌려주고(기기가 겹칠 때 규칙으로 정한 뒤 다시 올림), 응답에 since 뒤 바뀐 행을 싣는다
  const since = Number.isInteger(body.since) && body.since > 0 ? body.since : null;
  if (!items.length) return json(since == null ? { rev: u.rev } : { rev: u.rev, held: [], ...await changesSince(env, u.id, since, u.rev, 0) });
  const byK = new Map(); for (const it of items) byK.set(it.k, it);   // 같은 키가 두 번 오면 뒤의 것
  let list = [...byK.values()], held = [];
  if (since != null) {
    const old = await env.DB.prepare('SELECT k FROM user_kv WHERE user_id = ? AND rev > ? AND k IN (SELECT value FROM json_each(?))')
      .bind(u.id, since, JSON.stringify(list.map(it => it.k))).all();
    const hs = new Set((old.results || []).map(r => r.k));
    if (hs.size) { held = list.filter(it => hs.has(it.k)).map(it => it.k); list = list.filter(it => !hs.has(it.k)); }
    if (!list.length) return json({ rev: u.rev, held, ...await changesSince(env, u.id, since, u.rev, 0) });
  }
  const now = Date.now(), today = Math.floor(now / DAY);
  // 하루 쓰기 한도: 같은 것을 넣었다 뺐다 되풀이해도 하루에 이만큼까지만 쓴다. 기기는 429 를 받으면 30초 → … → 10분 간격으로 다시 시도한다
  const usedToday = u.wrDay === today ? u.wrRows : 0;
  // 개발자 계정 한정 일괄 올리기(운영자 결정 2026-12-23): DEV_BULK_UNTIL(밀리초 시각)이 지금보다 뒤인 동안만 하루 쓰기·저장 한도를 건너뛴다. 값을 지우면 끝
  const bulk = u.dev && Number(env.DEV_BULK_UNTIL) > now;
  if (!bulk && usedToday + list.length > limit(env, 'daily')) return json({ error: 'daily', max: limit(env, 'daily') }, 429, { 'retry-after': String(Math.ceil(((today + 1) * DAY - now) / 1000)) });
  // 저장 한도: 이번에 새로 생기는 행 수와 늘어나는 바이트를 미리 잰다(이미 있는 키는 크기 차이만). 지우기·줄이기는 늘 받는다
  let d = await growth(env, u.id, list), rows = u.kvRows, bytes = u.kvBytes;
  const over = () => (d.rows > 0 && rows + d.rows > limit(env, 'rows')) || (d.bytes > 0 && bytes + d.bytes > limit(env, 'bytes'));
  if (over() && now - u.kvCheckedAt > RECOUNT_GAP) {
    // 세어 둔 숫자가 어긋났거나 오래된 삭제 표시가 자리를 차지했을 수 있다 → 한 번 정리하고 정확히 센다
    const c = await tidy(env, u.id, now); rows = c.rows; bytes = c.bytes;
    if (c.purged) d = await growth(env, u.id, list);
  }
  if (!bulk && over()) return json({ error: 'quota', rows, bytes, maxRows: limit(env, 'rows'), maxBytes: limit(env, 'bytes') }, 413);
  const mig = JSON.stringify([...new Set([...u.mig, ...clientMig])].sort());
  const stmts = [env.DB.prepare('UPDATE users SET rev = rev + 1, mig = ?, kv_rows = MAX(0, kv_rows + ?), kv_bytes = MAX(0, kv_bytes + ?), wr_day = ?, wr_rows = ? WHERE id = ?')
    .bind(mig, d.rows, d.bytes, today, usedToday + list.length, u.id)];
  const up = env.DB.prepare(
    'INSERT INTO user_kv (user_id, k, v, rev, updated_at, deleted) VALUES (?, ?, ?, (SELECT rev FROM users WHERE id = ?), ?, ?) ' +
    'ON CONFLICT (user_id, k) DO UPDATE SET v = excluded.v, rev = excluded.rev, updated_at = excluded.updated_at, deleted = excluded.deleted ' +
    'WHERE user_kv.v IS NOT excluded.v OR user_kv.deleted <> excluded.deleted');   // 같은 값을 다시 올리면 쓰지 않는다
  for (const it of list) stmts.push(up.bind(u.id, it.k, it.deleted ? null : it.v, u.id, now, it.deleted ? 1 : 0));
  stmts.push(env.DB.prepare('SELECT rev FROM users WHERE id = ?').bind(u.id));
  const out = await env.DB.batch(stmts);   // 한 번의 batch = 한 트랜잭션 = 쿼리 1회로 셈
  const last = out[out.length - 1], rev = last && last.results && last.results[0] ? last.results[0].rev : u.rev + 1;
  if (since == null) return json({ rev });
  return json({ rev, held, ...await changesSince(env, u.id, since, rev, rev) });
}

// 이번 올리기로 늘어나는 행 수·바이트(UTF-8). 이미 있는 키는 크기 차이만, 새 키(삭제 표시 포함)는 한 행
async function growth(env, uid, list) {
  const old = await env.DB.prepare('SELECT k, length(CAST(v AS BLOB)) AS n FROM user_kv WHERE user_id = ? AND k IN (SELECT value FROM json_each(?))')
    .bind(uid, JSON.stringify(list.map(it => it.k))).all();
  const had = new Map((old.results || []).map(r => [r.k, r.n || 0]));
  let rows = 0, bytes = 0;
  for (const it of list) {
    const nb = it.deleted ? 0 : enc.encode(it.v).length;
    if (had.has(it.k)) bytes += nb - had.get(it.k); else { rows++; bytes += nb; }
  }
  return { rows, bytes };
}
// 한도에 닿았을 때: 오래된 삭제 표시를 지우고, 이 계정의 행 수·바이트를 정확히 다시 센다
// (그 사이 오래 꺼져 있던 기기는 그 삭제를 받지 못할 수 있다 — 한도에 닿은 계정에서만 일어난다)
async function tidy(env, uid, now) {
  const del = await env.DB.prepare('DELETE FROM user_kv WHERE user_id = ? AND deleted = 1 AND updated_at < ?').bind(uid, now - TOMB_KEEP).run();
  const c = await env.DB.prepare('SELECT COUNT(*) AS nr, COALESCE(SUM(length(CAST(v AS BLOB))), 0) AS nb FROM user_kv WHERE user_id = ?').bind(uid).first();
  await env.DB.prepare('UPDATE users SET kv_rows = ?, kv_bytes = ?, kv_checked_at = ? WHERE id = ?').bind(c.nr, c.nb, now, uid).run();
  return { rows: c.nr, bytes: c.nb, purged: !!(del && del.meta && del.meta.changes) };
}
