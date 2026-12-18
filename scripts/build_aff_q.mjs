// 아마존 검색어 표(AFF_Q)를 만든다. 방문자가 가는 매장(나라)의 언어로 검색해야 책이 나온다
// (한국어 화면이어도 호주 아마존에서는 영어 제목으로). 화면에 보이는 책 이름은 그대로 화면 언어.
// 작품명·작가명은 앱 사전 i18n/<언어>.json 에서 가져오고, 사전 이름이 검색에 안 맞는 몇 작품만 아래 OVR 로 고친다.
// 작품을 새로 넣으면: node scripts/build_aff_q.mjs  (shell.html 의 AFF_Q 블록을 다시 씀)
import fs from 'node:fs';
const root = new URL('..', import.meta.url).pathname;
const shellP = root + 'shell.html';
let s = fs.readFileSync(shellP, 'utf8');
const W = JSON.parse(s.match(/var AFF_WORKS = (\{[\s\S]*?\});/)[1]);
const LANGS = ['en', 'de', 'fr', 'it', 'es', 'pt'];
const D = Object.fromEntries(LANGS.map(l => [l, JSON.parse(fs.readFileSync(root + 'i18n/' + l + '.json', 'utf8'))]));
// 사전 이름이 책 검색에 맞지 않는 것만(제목 그대로 검색어가 됨)
const OVR = {
  herodotus: { en: 'Histories', de: 'Historien', fr: 'Histoires', it: 'Storie', es: 'Historia', pt: 'Histórias' },
  thucydides: { en: 'History of the Peloponnesian War', de: 'Der Peloponnesische Krieg', fr: 'La Guerre du Péloponnèse', it: 'La guerra del Peloponneso', es: 'Historia de la guerra del Peloponeso', pt: 'História da Guerra do Peloponeso' },
  odes: { en: 'Odes', de: 'Oden', fr: 'Odes', it: 'Odi', es: 'Odas', pt: 'Odes' },
  lunyu: { en: 'Analects of Confucius', de: 'Gespräche des Konfuzius', fr: 'Entretiens de Confucius', it: 'Dialoghi di Confucio', es: 'Analectas de Confucio', pt: 'Analectos de Confúcio' },
  cid: { en: 'The Poem of the Cid' }
};
// 일본 아마존: 일본어 번역본 제목이 확실한 것만. 나머지는 한문 원제 또는 영어 제목.
const JA = {
  iliad: 'イリアス ホメロス', odyssey: 'オデュッセイア ホメロス', meta: '変身物語 オウィディウス', aeneid: 'アエネーイス ウェルギリウス',
  herodotus: '歴史 ヘロドトス', thucydides: '戦史 トゥキュディデス', apology: 'ソクラテスの弁明 プラトン', symposium: '饗宴 プラトン',
  republic: '国家 プラトン', ethics: 'ニコマコス倫理学 アリストテレス', oedipus: 'オイディプス王 ソポクレス', gallic: 'ガリア戦記 カエサル',
  conf: '告白 アウグスティヌス', quijote: 'ドン・キホーテ セルバンテス', sanguo: '三国志演義', sanguozhi: '三国志 陳寿',
  shiji: '史記 司馬遷', lunyu: '論語', mengzi: '孟子', daodejing: '老子', sunzi: '孫子'
};
const NOAU = { mengzi: 1, hunminjeongeum: 1 };
const out = {};
for (const [k, v] of Object.entries(W)) {
  const p = v.split('|');
  if (!p[1]) continue;   // 성경은 AFF_BIBLE_Q
  const q = {};
  for (const l of LANGS) {
    const t = (OVR[k] && OVR[k][l]) || (OVR[k] && OVR[k].en && l === 'en' && OVR[k].en) || D[l][p[1]] || D.en[p[1]] || p[3];
    let a = (p[2] && D[l][p[2]]) || (p[2] && D.en[p[2]]) || p[4] || '';
    if (NOAU[k] || /·/.test(p[2] || '') || p[2] === '사도 교부') a = '';   // 여러 사람·묶음 이름, 제목이 곧 사람 이름인 것은 뺀다
    if (!t) continue;
    q[l] = (a && t.indexOf(a) < 0 ? a + ' ' + t : t).replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim();
  }
  q.ja = JA[k] || (p[0] === 'hanmun' ? p[3] : q.en);
  if (p[0] === 'hanmun' && p[3]) q.orig = p[3] + ' ' + (OVR[k] && OVR[k].en || D.en[p[1]] || '');   // 원문 공부용: 원제+영어 제목
  out[k] = q;
}
const block = '/* AFF_Q:begin — scripts/build_aff_q.mjs 가 만듦. 고치지 말고 스크립트를 돌릴 것 */\nvar AFF_Q = ' +
  JSON.stringify(out).replace(/\},"/g, '},\n "') + ';\n/* AFF_Q:end */';
const re = /\/\* AFF_Q:begin[\s\S]*?\/\* AFF_Q:end \*\//;
if (re.test(s)) s = s.replace(re, () => block);
else { const i = s.indexOf('var AFF_BIBLE = '); if (i < 0) throw new Error('AFF_BIBLE 자리 없음'); s = s.slice(0, i) + block + '\n' + s.slice(i); }
fs.writeFileSync(shellP, s);
console.log('AFF_Q 작품', Object.keys(out).length);
