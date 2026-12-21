#!/usr/bin/env node
/* 권(장·회)마다 "분석이 붙은 행 수 / 전체 행 수"를 세어 data/coverage.js 로 쓴다.
   서재 화면은 이 파일 하나만 읽어서, 권 칸을 열기 전에도 '원문만 / 일부 분석 / 분석 완료'를 구별해 그린다.
   데이터를 채운 뒤 다시 돌린다:  node scripts/build_coverage.mjs
   - 장 파일(data-lines*.js)이 묶음(data-book*.js)보다 우선(앱의 loadChapterScript 와 같은 규칙)
   - 'delta:' 장 파일(변경분)은 묶음 행 위에 ref 로 겹쳐 쓴다(앱과 같음)
   - 분석된 행: plain 이 아니고, 낱말 중 하나라도 pos·parse·meaning·gloss_kr 가 있는 행
   같은 파일에 window.__TIERS 도 쓴다: 화면 언어마다 권을 세 단계로 나눈 것(서재 권 칸 표시)
     { 작품이름: { 권: "3211111111" } } — 글자 순서는 TIER_LANGS(ko en zh-Hans zh-Hant es pt ru de fr it)
     1 원문만 · 2 번역 있음 · 3 전부(번역 + 파싱·뜻 + 통사·배경·어원) · 0 행 없음. 기준은 그 언어로 읽을 수 있는 것만
     - ko: 행 번역(trans) 95% 이상이면 2, 거기에 파싱·뜻과 통사·배경·어원까지 95% 이상이면 3
     - en: data/trans/en 행 번역, 또는 파싱·영어 뜻(gloss_en)이 95% 이상이면 2 (영어 통사·배경·어원 데이터가 아직 없어 3은 없음)
     - 나머지 8개 언어: data/trans/<언어> 행 번역이 95% 이상이면 2 */
import fs from 'node:fs';
import path from 'node:path';

const TIER_LANGS = ['ko', 'en', 'zh-Hans', 'zh-Hant', 'es', 'pt', 'ru', 'de', 'fr', 'it'], FULL = 0.95;
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const DATA = path.join(ROOT, 'data');

// 파일을 실행하지 않고 글자로 센다(빠름). 한 줄짜리든 들여쓴 JSON이든 "ref": 하나가 행 하나
function scanFile(file) {
  const txt = fs.readFileSync(file, 'utf8'), out = {}, re = /\[['"]((?:delta:)?data-lines[A-Za-z0-9]+)['"]\]\s*=(?!=)/g, marks = [];
  let m; while ((m = re.exec(txt))) marks.push([m.index, m[1]]);
  marks.forEach(([at, key], i) => {
    if (out[key]) return;                                   // d['x'] = d['x'] || [ … ] 의 두 번째 표기는 건너뜀
    const rows = txt.slice(at, i + 1 < marks.length ? marks[i + 1][0] : txt.length).split(/"ref"\s*:/).slice(1);
    // 행마다 [ref, 분석됨, 한국어 번역, 통사·배경·어원, 영어 뜻] — 변경분(delta)을 ref 로 겹쳐 쓰려고 행 단위로 둔다
    out[key] = rows.map(r => {
      const an = !/"plain"\s*:\s*true/.test(r) && /"(pos|parse|meaning|gloss_kr)"\s*:\s*"[^"]/.test(r);
      return [(/^\s*"((?:[^"\\]|\\.)*)"/.exec(r) || [])[1], an,
        /"trans"\s*:\s*"\s*[^"\s]/.test(r),
        an && /"(syntax|background|etymology)"\s*:\s*"[^"]/.test(r),
        an && /"gloss_en"\s*:\s*"[^"]/.test(r)];
    });
  });
  return out;
}

const CAT = JSON.parse(fs.readFileSync(path.join(DATA, 'catalog.json'), 'utf8'));
const NAMES = Object.values(CAT.works || CAT).map(w => w && w.name).filter(n => n && /\d/.test(n)).sort((x, y) => y.length - x.length);
const out = {}, tiers = {};
let files = 0;
// 화면 언어별 행 번역(AI 번역) 파일: data/trans/<언어>/<fileId>.js → 번역이 든 행 수
const trCount = {};
for (const L of TIER_LANGS.slice(1)) {
  const d = path.join(DATA, 'trans', L); if (!fs.existsSync(d)) continue;
  for (const f of fs.readdirSync(d).filter(f => f.endsWith('.js'))) {
    const txt = fs.readFileSync(path.join(d, f), 'utf8'), i = txt.indexOf('= {');
    let n = 0; try { n = Object.values(JSON.parse(txt.slice(i + 2).replace(/;\s*$/, ''))).filter(x => String(x).trim()).length; } catch (e) { console.warn('읽지 못함: ' + L + '/' + f); }
    (trCount[f.slice(0, -3)] = trCount[f.slice(0, -3)] || {})[L] = n;
  }
}
function tierOf(fileId, v) {
  const [an, n, x] = v; if (!n) return '0'.repeat(TIER_LANGS.length);
  const ok = c => c >= n * FULL, tr = trCount[fileId] || {};
  return TIER_LANGS.map(L => {
    if (L === 'ko') return ok(x.ko) ? (ok(an) && ok(x.notes) ? 3 : 2) : 1;
    if (L === 'en') return ok(tr.en || 0) || (ok(an) && ok(x.en)) ? 2 : 1;
    return ok(tr[L] || 0) ? 2 : 1;
  }).join('');
}
for (const lang of fs.readdirSync(DATA)) {
  const ld = path.join(DATA, lang); if (!fs.statSync(ld).isDirectory() || lang === 'lexicons' || lang === 'trans') continue;
  for (const work of fs.readdirSync(ld)) {
    const wd = path.join(ld, work); if (!fs.statSync(wd).isDirectory()) continue;
    const names = fs.readdirSync(wd).filter(f => /^data-(book|lines).*\.js$/.test(f));
    const raw = {};
    for (const f of names.filter(f => f.startsWith('data-book')).concat(names.filter(f => f.startsWith('data-lines')))) {
      const got = scanFile(path.join(wd, f)); files++;
      for (const [k, v] of Object.entries(got)) {
        if (k.startsWith('delta:')) continue;
        // 장 파일이 '변경분'(delta:)이면 묶음 행 위에 ref 로 겹쳐 쓴다(앱의 loadChapterScript 와 같음). 아니면 통째로 바꾼다
        if (got['delta:' + k] && raw[k]) { const m = new Map(raw[k].map(r => [r[0], r])); v.forEach(r => m.set(r[0], r)); raw[k] = [...m.values()]; }
        else raw[k] = v;
      }
    }
    for (const [k, rows] of Object.entries(raw)) {
      const cnt = i => rows.filter(r => r[i]).length, v = [cnt(1), rows.length, { ko: cnt(2), notes: cnt(3), en: cnt(4) }];
      // 이름에 숫자가 든 작품(Vg1Sa 등)은 catalog 이름으로 먼저 가른다
      let m = null;
      const nm = NAMES.find(n => k.startsWith('data-lines' + n) && /^\d*$/.test(k.slice(10 + n.length)));
      if (nm) m = [k, nm, k.slice(10 + nm.length)];
      else m = /^data-lines([A-Za-z]+?)(\d*)$/.exec(k);
      if (!m || !v[1]) continue;
      const book = m[2] ? +m[2] : 1;
      (out[m[1]] = out[m[1]] || {})[book] = [v[0], v[1]];
      (tiers[m[1]] = tiers[m[1]] || {})[book] = tierOf(k, v);
    }
  }
}
const sorted = {};
for (const n of Object.keys(out).sort()) sorted[n] = out[n];
const tsorted = {};
for (const n of Object.keys(sorted)) tsorted[n] = tiers[n];
const body = '/* node scripts/build_coverage.mjs 로 만든 파일. 손으로 고치지 않는다.\n   __COVERAGE { 작품이름: { 권: [분석된 행, 전체 행] } }\n   __TIERS { 작품이름: { 권: 화면 언어별 단계 } } 순서 ' + TIER_LANGS.join(' ') + ' · 1 원문만 2 번역 있음 3 전부 0 없음 */\nwindow.__COVERAGE = ' + JSON.stringify(sorted) + ';\nwindow.__TIER_LANGS = ' + JSON.stringify(TIER_LANGS) + ';\nwindow.__TIERS = ' + JSON.stringify(tsorted) + ';\n';
fs.writeFileSync(path.join(DATA, 'coverage.js'), body);
const books = Object.values(sorted).reduce((n, o) => n + Object.keys(o).length, 0);
console.log('파일 ' + files + '개 → 작품 ' + Object.keys(sorted).length + '개, 권 ' + books + '개 → data/coverage.js (' + body.length + '자)');
