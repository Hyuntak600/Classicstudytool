#!/usr/bin/env node
/* 권(장·회)마다 "분석이 붙은 행 수 / 전체 행 수"를 세어 data/coverage.js 로 쓴다.
   서재 화면은 이 파일 하나만 읽어서, 권 칸을 열기 전에도 '원문만 / 일부 분석 / 분석 완료'를 구별해 그린다.
   데이터를 채운 뒤 다시 돌린다:  node scripts/build_coverage.mjs
   - 장 파일(data-lines*.js)이 묶음(data-book*.js)보다 우선(앱의 loadChapterScript 와 같은 규칙)
   - 'delta:' 장 파일(변경분)은 분석 행 수만 묶음 위에 더한다(근사)
   - 분석된 행: plain 이 아니고, 낱말 중 하나라도 pos·parse·meaning·gloss_kr 가 있는 행 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const DATA = path.join(ROOT, 'data');

// 파일을 실행하지 않고 글자로 센다(빠름). 한 줄짜리든 들여쓴 JSON이든 "ref": 하나가 행 하나
function scanFile(file) {
  const txt = fs.readFileSync(file, 'utf8'), out = {}, re = /\[['"]((?:delta:)?data-lines[A-Za-z0-9]+)['"]\]\s*=(?!=)/g, marks = [];
  let m; while ((m = re.exec(txt))) marks.push([m.index, m[1]]);
  marks.forEach(([at, key], i) => {
    if (out[key]) return;                                   // d['x'] = d['x'] || [ … ] 의 두 번째 표기는 건너뜀
    const rows = txt.slice(at, i + 1 < marks.length ? marks[i + 1][0] : txt.length).split(/"ref"\s*:/).slice(1);
    out[key] = [rows.filter(r => !/"plain"\s*:\s*true/.test(r) && /"(pos|parse|meaning|gloss_kr)"\s*:\s*"[^"]/.test(r)).length, rows.length];
  });
  return out;
}

const CAT = JSON.parse(fs.readFileSync(path.join(DATA, 'catalog.json'), 'utf8'));
const NAMES = Object.values(CAT.works || CAT).map(w => w && w.name).filter(n => n && /\d/.test(n)).sort((x, y) => y.length - x.length);
const out = {};
let files = 0;
for (const lang of fs.readdirSync(DATA)) {
  const ld = path.join(DATA, lang); if (!fs.statSync(ld).isDirectory() || lang === 'lexicons' || lang === 'trans') continue;
  for (const work of fs.readdirSync(ld)) {
    const wd = path.join(ld, work); if (!fs.statSync(wd).isDirectory()) continue;
    const names = fs.readdirSync(wd).filter(f => /^data-(book|lines).*\.js$/.test(f));
    const raw = {};
    for (const f of names.filter(f => f.startsWith('data-book')).concat(names.filter(f => f.startsWith('data-lines')))) {
      const got = scanFile(path.join(wd, f)); files++;
      for (const [k, v] of Object.entries(got)) {
        if (k.startsWith('delta:')) { const b = raw[k.slice(6)]; if (b) b[0] = Math.min(b[1], b[0] + v[0]); continue; }
        raw[k] = v;
      }
    }
    for (const [k, v] of Object.entries(raw)) {
      // 이름에 숫자가 든 작품(Vg1Sa 등)은 catalog 이름으로 먼저 가른다
      let m = null;
      const nm = NAMES.find(n => k.startsWith('data-lines' + n) && /^\d*$/.test(k.slice(10 + n.length)));
      if (nm) m = [k, nm, k.slice(10 + nm.length)];
      else m = /^data-lines([A-Za-z]+?)(\d*)$/.exec(k);
      if (!m || !v[1]) continue;
      (out[m[1]] = out[m[1]] || {})[m[2] ? +m[2] : 1] = v;
    }
  }
}
const sorted = {};
for (const n of Object.keys(out).sort()) sorted[n] = out[n];
const body = '/* node scripts/build_coverage.mjs 로 만든 파일. 손으로 고치지 않는다.\n   { 작품이름: { 권: [분석된 행, 전체 행] } } */\nwindow.__COVERAGE = ' + JSON.stringify(sorted) + ';\n';
fs.writeFileSync(path.join(DATA, 'coverage.js'), body);
const books = Object.values(sorted).reduce((n, o) => n + Object.keys(o).length, 0);
console.log('파일 ' + files + '개 → 작품 ' + Object.keys(sorted).length + '개, 권 ' + books + '개 → data/coverage.js (' + body.length + '자)');
