// CSP(scripts/csp.mjs)가 앱이 실제로 쓰는 외부 주소와 어긋나지 않는지 지킨다.
// 새 외부 fetch·스크립트·iframe 을 shell.html 에 넣고 csp.mjs 를 깜빡하면 운영에서 조용히 막히므로, 여기서 먼저 실패하게 한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { CSP, CSP_DIRECTIVES } from '../scripts/csp.mjs';

const shell = fs.readFileSync(new URL('../shell.html', import.meta.url), 'utf8');
const covered = (origin, list) => list.some(s => s === origin
  || (s.startsWith('https://*.') && origin.startsWith('https://') && origin.endsWith(s.slice('https://*'.length))));
const noComments = shell.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, '');

test('CSP: 플러그인·base 태그·양식·액자 삽입을 막는 기본 줄이 있다', () => {
  assert.deepEqual(CSP_DIRECTIVES['object-src'], ["'none'"]);
  assert.deepEqual(CSP_DIRECTIVES['base-uri'], ["'self'"]);
  assert.deepEqual(CSP_DIRECTIVES['form-action'], ["'self'"]);
  assert.deepEqual(CSP_DIRECTIVES['frame-ancestors'], ["'self'"]);
  assert.deepEqual(CSP_DIRECTIVES['default-src'], ["'self'"]);
});

test('CSP: 나가는 길(script·connect·img·frame·style)에 통째 허용이 없다', () => {
  for (const d of ['script-src', 'connect-src', 'img-src', 'frame-src', 'style-src']) {
    for (const s of CSP_DIRECTIVES[d]) {
      assert.ok(!['*', 'https:', 'http:'].includes(s), d + ' 에 ' + s + ' 은 허용하지 않는다');
      assert.ok(!/^https?:\/\/\*$/.test(s), d + ' 에 모든 호스트 와일드카드는 안 된다');
    }
  }
  assert.ok(!CSP.includes("'unsafe-eval'"), "'unsafe-eval' 은 넣지 않는다");
  assert.ok(!CSP_DIRECTIVES['connect-src'].includes('data:'), 'connect-src 에 data: 는 안 된다');
});

test('CSP: shell.html 의 외부 fetch 주소는 connect-src 에 있다', () => {
  // fetch('https://…') 처럼 바로 적은 것 + const api = 'https://…' 처럼 변수에 담았다가 fetch(api + …) 하는 것
  const hosts = new Set([
    ...shell.matchAll(/fetch\(\s*['"](https:\/\/[^/'"?#]+)/g),
    ...shell.matchAll(/\b(?:api|apiUrl|endpoint|base\w*)\s*=\s*['"](https:\/\/[^/'"?#]+)/g),
  ].map(m => m[1]));
  for (const known of ['https://generativelanguage.googleapis.com', 'https://api.github.com']) assert.ok(hosts.has(known), known + ' 호출을 찾지 못함(정규식이 낡았을 수 있음): ' + [...hosts]);
  for (const h of hosts) assert.ok(covered(h, CSP_DIRECTIVES['connect-src']), h + ' 이(가) connect-src 에 없다');
});

test('CSP: shell.html 이 붙이는 외부 스크립트·iframe 은 script-src·frame-src 에 있다', () => {
  const scripts = new Set([...shell.matchAll(/\.src\s*=\s*['"](https:\/\/[^/'"?#]+)/g)].map(m => m[1]));
  assert.ok([...scripts].some(h => h.endsWith('paddle.com')), 'Paddle 스크립트 로드를 찾지 못함');
  for (const h of scripts) assert.ok(covered(h, CSP_DIRECTIVES['script-src']), h + ' 이(가) script-src 에 없다');
  const frames = new Set([...shell.matchAll(/<iframe[^>]+src=["'](https:\/\/[^/"'?#]+)/g)].map(m => m[1]));
  for (const h of frames) assert.ok(covered(h, CSP_DIRECTIVES['frame-src']), h + ' 이(가) frame-src 에 없다');
});

test('CSP: shell.html 코드에 문자열을 코드로 바꿔 실행하는 호출이 없다(있으면 unsafe-eval 이 필요해진다)', () => {
  assert.ok(!/[^.\w]eval\(/.test(noComments), 'eval( 사용 발견');
  assert.ok(!/new Function\(/.test(noComments), 'Function 생성자 사용 발견');
});

test('CSP: build_public.mjs 가 _headers 에 CSP 를 넣는다', () => {
  const b = fs.readFileSync(new URL('../scripts/build_public.mjs', import.meta.url), 'utf8');
  assert.ok(b.includes("import { CSP } from './csp.mjs'"));
  assert.ok(b.includes("Content-Security-Policy: ' + CSP"));
});
