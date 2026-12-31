/* <head> 에서 먼저 실행: iOS 앱에는 '뒤로' 쓸기가 없으므로, shell.html 의 '홈 화면 앱' 왼쪽 끝 쓸기를 그대로 쓴다 */
(function () {
  var C = window.Capacitor;
  if (C && C.getPlatform && C.getPlatform() === 'ios') {
    try { Object.defineProperty(navigator, 'standalone', { configurable: true, get: function () { return true; } }); } catch (e) {}
  }
})();

/* 로그인·동기화: 앱 화면(https://localhost)의 /api 요청을 서버로 보내고, 쿠키 대신 토큰을 싣는다.
   웹 코드는 그대로 fetch('/api/…') 를 부른다. 서버 주소는 build.mjs 가 app/config.js 에 적는다 */
(function () {
  var C = window.Capacitor, SERVER = window.__SJ_SERVER, native = !!(C && C.isNativePlatform && C.isNativePlatform());
  if (!window.__APP_PREVIEW && !(native && SERVER)) return;
  var real = window.fetch.bind(window), KEY = 'sjAppToken';
  // 앱에서는 팔지 않는다(스토어 규칙): 결제 정보를 주지 않으면 내 계정 화면에 구독 단추가 생기지 않는다
  function noBilling(input) { return typeof input === 'string' && input.indexOf('/api/billing/') === 0; }
  if (!native) {   // 브라우저 미리보기: 결제만 앱처럼 막는다
    window.fetch = function (input, init) { return noBilling(input) ? Promise.resolve(new Response('{}', { status: 404 })) : real(input, init); };
    return;
  }
  function get() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  function set(t) { try { if (t) localStorage.setItem(KEY, t); else localStorage.removeItem(KEY); } catch (e) {} }
  window.__SJ_token = set;
  window.fetch = function (input, init) {
    if (typeof input !== 'string' || input.indexOf('/api/') !== 0) return real(input, init);
    if (noBilling(input)) return Promise.resolve(new Response('{}', { status: 404 }));
    var o = {}, k; for (k in init || {}) o[k] = init[k];
    var headers = new Headers(o.headers || {}), token = get(), method = (o.method || 'GET').toUpperCase();
    if (token) headers.set('authorization', 'Bearer ' + token);
    if (method !== 'GET' && !headers.has('content-type')) headers.set('content-type', 'application/json');
    o.headers = headers; o.credentials = 'omit';
    return real(SERVER + input, o).then(function (res) {
      if (res.ok && (input === '/api/auth/logout' || (input === '/api/account' && method === 'DELETE'))) set(null);
      if (res.status === 401 && token && get() === token) set(null);
      if (res.ok && input === '/api/dev/login') return res.clone().json().then(function (j) { if (j.token) set(j.token); return res; });
      return res;
    });
  };
})();
