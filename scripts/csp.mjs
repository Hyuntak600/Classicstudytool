// 공개 사이트의 Content-Security-Policy (2026-12-22). build_public.mjs 가 public/_headers 에 넣고, tests/csp.test.mjs 가 지킨다.
//
// 왜 이 모양인가
// - shell.html 은 인라인 스크립트 66개·인라인 on*= 핸들러 52개라 script-src 에서 'unsafe-inline' 을 뺄 수 없다.
//   그래서 "글자 한 줄이 끼어들어도 아무 데나 못 보낸다"에 무게를 둔다: 밖으로 나가는 길(connect-src·form-action·img-src·frame-src)과
//   불러올 수 있는 스크립트 출처(script-src)를 이 앱이 실제로 쓰는 곳으로만 좁혔다.
//   사용자 기기에 저장된 Gemini 열쇠가 XSS 로 새는 길을 막는 것이 목적이다(docs/research/commercial-use-risks.md).
// - 'unsafe-eval' 은 넣지 않는다(앱이 eval·new Function 을 쓰지 않음, 2026-12-22 확인).
// - Paddle 은 공식 CSP 목록이 없어서 *.paddle.com 으로 넉넉히 연다(cdn·buy·checkout-service·api, 샌드박스 포함).
//   Paddle 쪽 출처를 좁히려면 먼저 운영 결제 창을 열어 보고 위반이 없는지 확인할 것.
// - 앱에 새 외부 주소(fetch·스크립트·iframe)를 넣으면 여기에도 넣어야 한다. 빠지면 tests/csp.test.mjs 가 실패한다.
export const CSP_DIRECTIVES = {
  'default-src': ["'self'"],
  'script-src': ["'self'", "'unsafe-inline'", 'https://*.paddle.com'],
  'style-src': ["'self'", "'unsafe-inline'", 'https://*.paddle.com'],
  'img-src': ["'self'", 'data:', 'blob:', 'https://*.paddle.com'],
  'font-src': ["'self'", 'data:'],
  'connect-src': ["'self'", 'https://generativelanguage.googleapis.com', 'https://api.github.com', 'https://*.paddle.com'],
  'frame-src': ['https://*.paddle.com'],
  'worker-src': ["'self'", 'blob:'],
  'media-src': ["'self'", 'blob:'],
  'object-src': ["'none'"],
  'base-uri': ["'self'"],
  'form-action': ["'self'"],
  'frame-ancestors': ["'self'"],
};
export const CSP = Object.entries(CSP_DIRECTIVES).map(([k, v]) => k + ' ' + v.join(' ')).join('; ');
