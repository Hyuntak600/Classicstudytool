// 언어별 첫 화면 문구(scripts/seo_home.mjs)가 10개 언어에 빠짐없이 있고, 검색 결과에 보이기 좋은 길이인지 지킨다.
// 구글 결과에서 제목은 약 60자(한·중·일은 2칸), 설명은 약 160자 안팎에서 잘린다(scripts/seo_titles.mjs 의 wlen 과 같은 기준).
import test from 'node:test';
import assert from 'node:assert/strict';
import { HOME } from '../scripts/seo_home.mjs';
import { wlen } from '../scripts/seo_titles.mjs';

const LANGS = ['ko', 'en', 'zh-Hans', 'zh-Hant', 'es', 'pt', 'ru', 'de', 'fr', 'it'];
const HANGUL = /[가-힣]/;

test('홈 문구: 10개 언어가 모두 있고 항목이 빠지지 않았다', () => {
  assert.deepEqual(Object.keys(HOME).sort(), [...LANGS].sort());
  for (const l of LANGS) {
    const h = HOME[l];
    for (const k of ['title', 'desc', 'h', 'lead', 'loginH', 'loginP']) assert.ok(typeof h[k] === 'string' && h[k].trim().length > 1, `${l}.${k} 가 비었다`);
    assert.equal(h.pts.length, 3, `${l}.pts 는 3개`);
    h.pts.forEach((p, i) => assert.ok(p.trim().length > 10, `${l}.pts[${i}] 가 너무 짧다`));
  }
});

test('홈 문구: 한국어 아닌 언어에 한글이 섞이지 않았다', () => {
  for (const l of LANGS.filter(l => l !== 'ko')) {
    const all = [HOME[l].title, HOME[l].desc, HOME[l].h, HOME[l].lead, HOME[l].loginH, HOME[l].loginP, ...HOME[l].pts].join(' ');
    assert.ok(!HANGUL.test(all), `${l} 에 한글이 있다`);
  }
});

test('홈 문구: 제목은 68칸 이하, 설명은 표시 폭 90~170칸이고 제목은 Unstolen 으로 시작한다', () => {
  for (const l of LANGS) {
    const { title, desc } = HOME[l];
    assert.ok(title.startsWith('Unstolen'), `${l} 제목은 Unstolen 으로 시작`);
    assert.ok(wlen(title) <= 68, `${l} 제목이 길다(${wlen(title)}): ${title}`);
    assert.ok(wlen(desc) >= 90 && wlen(desc) <= 170, `${l} 설명 표시 폭 ${wlen(desc)}`);
  }
});

test('홈 문구: 로그인 혜택(14일 체험·로그인 수단)과 AI 해설 표시를 빠뜨리지 않았다', () => {
  for (const l of LANGS) {
    const { loginP, pts } = HOME[l];
    assert.ok(/14/.test(loginP), `${l} 로그인 문구에 14일 체험이 없다`);
    assert.ok(/Google/.test(loginP) && !/Facebook/.test(loginP), `${l} 로그인 수단 표시(Facebook 단추는 숨겨 둠 — 다시 켜면 함께 되돌린다)`);
    assert.ok(/AI|IA|KI|ИИ/.test(pts[0]), `${l} 첫 항목에 AI 생성 표시가 없다`);
  }
});
