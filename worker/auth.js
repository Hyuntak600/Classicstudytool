// 2단계: 소셜 로그인 (Google · Facebook). Apple 은 운영자 결정 뒤에 더한다.
// 외부 인증 서비스·라이브러리 없이 fetch 와 Web Crypto 만 쓴다(빌드 단계·의존성 없음).
// 공급자에게서 고유 ID 하나만 받는다: Google 은 scope "openid" 만(이메일·이름 안 옴), Facebook 은 /me?fields=id 만.
// 비밀값(GOOGLE_CLIENT_SECRET, FACEBOOK_APP_SECRET)은 Worker 비밀값으로만 둔다. ID(GOOGLE_CLIENT_ID, FACEBOOK_APP_ID)는 vars.

const FLOW_COOKIE = '__Host-oauth';
// 비밀값은 Worker 비밀값(문자열)이나 Secrets Store 바인딩(await .get()) 둘 다 받는다.
// 운영 Worker 가 정적 파일만 있을 때는 대시보드가 Worker 비밀값을 못 받아서, 미리보기는 Secrets Store 를 쓴다(2026-12-21).
export async function secret(env, name) {
  const v = env[name];
  if (v && typeof v === 'object' && typeof v.get === 'function') return await v.get();
  return typeof v === 'string' ? v : '';
}
const FLOW_SEC = 600;
const enc = new TextEncoder();

export const PROVIDERS = {
  google: {
    configured: env => !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
    authUrl(env, redirect, state, challenge) {
      const u = new URL('https://accounts.google.com/o/oauth2/v2/auth');
      u.search = new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, redirect_uri: redirect, response_type: 'code', scope: 'openid', state, code_challenge: challenge, code_challenge_method: 'S256', prompt: 'select_account' });
      return u.toString();
    },
    // 토큰은 Google 토큰 엔드포인트에서 TLS 로 직접 받으므로 ID 토큰 서명 대신 aud·iss·exp 를 확인한다(OIDC Core 3.1.3.7).
    async subject(env, code, redirect, verifier, fetcher) {
      const r = await fetcher('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ code, client_id: env.GOOGLE_CLIENT_ID, client_secret: await secret(env, 'GOOGLE_CLIENT_SECRET'), redirect_uri: redirect, grant_type: 'authorization_code', code_verifier: verifier }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.id_token) throw new Error('google-token');
      const c = decodeJwtPayload(j.id_token);
      if (c.aud !== env.GOOGLE_CLIENT_ID) throw new Error('google-aud');
      if (c.iss !== 'https://accounts.google.com' && c.iss !== 'accounts.google.com') throw new Error('google-iss');
      if (!c.exp || c.exp * 1000 < Date.now() || !c.sub) throw new Error('google-exp');
      return String(c.sub);
    }
  },
  facebook: {
    configured: env => !!(env.FACEBOOK_APP_ID && env.FACEBOOK_APP_SECRET),
    authUrl(env, redirect, state) {
      const u = new URL('https://www.facebook.com/dialog/oauth');
      u.search = new URLSearchParams({ client_id: env.FACEBOOK_APP_ID, redirect_uri: redirect, response_type: 'code', scope: 'public_profile', state });
      return u.toString();
    },
    async subject(env, code, redirect, verifier, fetcher) {
      const fbSecret = await secret(env, 'FACEBOOK_APP_SECRET');
      const t = new URL('https://graph.facebook.com/oauth/access_token');
      t.search = new URLSearchParams({ client_id: env.FACEBOOK_APP_ID, client_secret: fbSecret, redirect_uri: redirect, code });
      const r = await fetcher(t.toString());
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.access_token) throw new Error('facebook-token');
      const me = new URL('https://graph.facebook.com/me');
      me.search = new URLSearchParams({ fields: 'id', access_token: j.access_token, appsecret_proof: await hmacHex(fbSecret, j.access_token) });
      const r2 = await fetcher(me.toString());
      const m = await r2.json().catch(() => ({}));
      if (!r2.ok || !m.id) throw new Error('facebook-me');
      return String(m.id);
    }
  }
};

// ---------- 도우미 ----------
export function b64url(bytes) {
  let s = ''; for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function b64urlDecode(s) {
  s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '=';
  const bin = atob(s), out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
export function decodeJwtPayload(jwt) {
  const p = String(jwt).split('.')[1];
  if (!p) throw new Error('jwt');
  return JSON.parse(new TextDecoder().decode(b64urlDecode(p)));
}
export async function hmacRaw(secret, data) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(data)));
}
async function hmacHex(secret, data) { return [...await hmacRaw(secret, data)].map(b => b.toString(16).padStart(2, '0')).join(''); }
const rand = n => b64url(crypto.getRandomValues(new Uint8Array(n)));
async function pkceChallenge(verifier) { return b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(verifier)))); }

// 돌아갈 곳은 같은 사이트의 경로만(다른 사이트로 보내는 데 쓰이지 않게)
export function safeReturn(r) {
  if (typeof r !== 'string' || !r.startsWith('/') || r.startsWith('//') || r.startsWith('/\\') || r.startsWith('/api/')) return '/shell.html';
  return r.slice(0, 300);
}
function flowCookie(value, maxAge) { return `${FLOW_COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`; }
function readCookie(request, name) {
  const c = request.headers.get('cookie') || '';
  for (const part of c.split(';')) { const i = part.indexOf('='); if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim(); }
  return null;
}
function addParam(path, k, v) { return path + (path.includes('?') ? '&' : '?') + k + '=' + v; }

// ---------- 시작 ----------
export async function start(request, env, url, name) {
  const p = PROVIDERS[name];
  if (!p) return new Response('not found', { status: 404 });
  if (!p.configured(env)) return new Response('login not configured', { status: 503 });
  const tv = url.searchParams.get('tv') || '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tv)) return new Response('terms', { status: 400 });   // 약관 동의 창을 거친 로그인만 받는다
  const state = rand(24), verifier = rand(48), ret = safeReturn(url.searchParams.get('return'));
  const redirect = `${url.origin}/api/auth/${name}/callback`;
  const data = { p: name, s: state, v: verifier, r: ret, t: tv };
  if (url.searchParams.get('app') === '1') {   // 휴대폰 앱: 기기 브라우저에서 로그인하고 앱으로 돌아간다
    const ch = url.searchParams.get('challenge') || '';
    if (!/^[A-Za-z0-9_-]{43}$/.test(ch)) return new Response('challenge', { status: 400 });
    data.a = ch; data.l = (url.searchParams.get('lang') || 'ko').slice(0, 7);
  }
  const flow = b64url(enc.encode(JSON.stringify(data)));
  return new Response(null, { status: 302, headers: { location: p.authUrl(env, redirect, state, await pkceChallenge(verifier)), 'set-cookie': flowCookie(flow, FLOW_SEC), 'cache-control': 'no-store' } });
}

// ---------- 돌아옴 ----------
// done(env, provider, subject, termsVer) → 세션 쿠키 문자열. 실패하면 앱으로 돌려보내며 ?sjLogin=fail 을 붙인다.
export async function callback(request, env, url, name, done, fetcher = fetch, appDone = null) {
  const p = PROVIDERS[name];
  if (!p) return new Response('not found', { status: 404 });
  let flow = null;
  try { flow = JSON.parse(new TextDecoder().decode(b64urlDecode(readCookie(request, FLOW_COOKIE) || ''))); } catch (e) {}
  const clear = flowCookie('', 0);
  const back = (ret, status, extra = []) => {
    if (flow && flow.a) return appPage('error=1', flow.l, clear);
    const h = new Headers({ location: addParam(ret, 'sjLogin', status), 'cache-control': 'no-store' });
    h.append('set-cookie', clear); for (const c of extra) h.append('set-cookie', c);
    return new Response(null, { status: 302, headers: h });
  };
  const ret = flow ? safeReturn(flow.r) : '/shell.html';
  const code = url.searchParams.get('code'), state = url.searchParams.get('state');
  if (!flow || flow.p !== name || !state || state !== flow.s || !code) return back(ret, 'fail');   // 사용자가 취소했거나, 위조된 요청
  try {
    const sub = await p.subject(env, code, `${url.origin}/api/auth/${name}/callback`, flow.v, fetcher);
    if (flow.a) {
      if (!appDone) return back(ret, 'fail');
      return appPage('code=' + encodeURIComponent(await appDone(env, name, sub, flow.t || null, flow.a)), flow.l, clear);
    }
    const cookie = await done(env, name, sub, flow.t || null);
    return back(ret, 'ok', [cookie]);
  } catch (e) {
    console.error('login', name, e && e.message);
    return back(ret, 'fail');
  }
}

// ---------- 휴대폰 앱으로 돌아가기 ----------
// 기기 브라우저가 앱 주소(com.unstolenclassics.app://)를 열게 한다. 자동으로 안 열리는 브라우저를 위해 단추도 둔다
export const APP_SCHEME = 'com.unstolenclassics.app';
const APP_BACK = { ko: '앱으로 돌아가기', en: 'Back to the app', 'zh-Hans': '返回应用', 'zh-Hant': '返回應用程式', es: 'Volver a la aplicación', pt: 'Voltar ao aplicativo', ru: 'Вернуться в приложение', de: 'Zurück zur App', fr: "Revenir à l'application", it: "Torna all'app" };
function appPage(query, lang, clearCookie) {
  const href = APP_SCHEME + '://login?' + query.replace(/[^A-Za-z0-9=&%._-]/g, '');
  const html = '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Unstolen</title>'
    + '<body style="font:16px sans-serif;text-align:center;padding:48px 24px"><p>Unstolen</p>'
    + `<p><a href="${href}" style="display:inline-block;padding:14px 22px;border-radius:8px;background:#1b1a18;color:#ede9e2;text-decoration:none">${APP_BACK[lang] || APP_BACK.en}</a></p>`
    + `<script>location.replace(${JSON.stringify(href)})</script>`;
  return new Response(html, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'set-cookie': clearCookie } });
}

// ---------- Facebook 데이터 삭제 요청 (앱 대시보드의 Data Deletion Request URL) ----------
// signed_request 를 앱 비밀값으로 확인하고 그 사용자를 지운다. 돌려주는 url 로 상태를 볼 수 있다.
export async function parseSignedRequest(signed, secret) {
  const [sig, payload] = String(signed || '').split('.');
  if (!sig || !payload) return null;
  const expect = b64url(await hmacRaw(secret, payload));
  if (expect !== sig) return null;
  try { return JSON.parse(new TextDecoder().decode(b64urlDecode(payload))); } catch (e) { return null; }
}
