// 작품 폴더마다 첫 장 파일 머리 주석의 "본문:/출처:" 줄을 모아 같은 출처끼리 묶는다. 사용: node survey-sources.mjs data
import fs from 'node:fs'; import path from 'node:path';
const root = process.argv[2] || 'data', groups = new Map();
for (const lang of fs.readdirSync(root)) { const ld = path.join(root, lang); if (!fs.statSync(ld).isDirectory() || lang === 'lexicons') continue;
  for (const work of fs.readdirSync(ld)) { const wd = path.join(ld, work); if (!fs.statSync(wd).isDirectory()) continue;
    const files = fs.readdirSync(wd).filter(f => f.endsWith('.js')).sort((a, b) => (+(a.match(/(\d+)\.js$/) || [0, 1e9])[1]) - (+(b.match(/(\d+)\.js$/) || [0, 1e9])[1]));
    const f = files.find(x => /^data-lines/.test(x)) || files[0]; if (!f) continue;
    const head = fs.readFileSync(path.join(wd, f), 'utf8').slice(0, 800).split(/\r?\n/).filter(l => /^\s*\/\//.test(l)).join(' ');
    const m = head.match(/(본문|출처|Source)\s*[:：].*/); const key = m ? m[0].replace(/\s+/g, ' ').slice(0, 150) : '(출처 줄 없음 — about.html 표로만 확인)';
    if (!groups.has(key)) groups.set(key, []); groups.get(key).push(lang + '/' + work); } }
for (const [k, v] of groups) console.log('■ ' + k + '\n   ' + v.length + '곳: ' + (v.length > 14 ? v.slice(0, 14).join(', ') + ' …' : v.join(', ')));
