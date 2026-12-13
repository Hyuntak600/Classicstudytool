// 분석본 본문을 원본 TEI(운문)와 행 단위로 대조한다. 사용:
//   node compare-tei.mjs data/greek/iliad https://raw.githubusercontent.com/PerseusDL/canonical-greekLit/master/data/tlg0012/tlg001/tlg0012.tlg001.perseus-grc2.xml [grc|lat] [예시 개수]
// 산문(헤로도토스·플라톤 등)은 TEI가 <p> 단락이라 이 행 대조가 맞지 않는다.
import fs from 'node:fs'; import path from 'node:path'; import { loadRows, lineText, refKey, teiLines } from './lib.mjs';
const [dir, url, lang = 'grc', nEx = '8'] = process.argv.slice(2);
const files = fs.readdirSync(dir).filter(f => /^data-lines.*\.js$/.test(f)); const rows = files.flatMap(f => loadRows(path.join(dir, f)));
const src = await teiLines(url);
const grc = (s, loose) => { s = s.normalize('NFC').replace(/[’'ʼ᾽̓]/g, "'").toLowerCase().replace(/[^\p{L}\p{M}' ]+/gu, ' '); if (loose) s = s.normalize('NFD').replace(/\p{M}/gu, '').replace(/ς/g, 'σ'); return s.replace(/\s+/g, ' ').trim(); };
const lat = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/v/g, 'u').replace(/j/g, 'i').replace(/æ/g, 'ae').replace(/œ/g, 'oe').replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim();
const exact = lang === 'lat' ? lat : s => grc(s, false), loose = lang === 'lat' ? lat : s => grc(s, true);
const elideEq = (a, b) => { const A = a.split(' '), B = b.split(' '); return A.length === B.length && A.every((w, i) => w === B[i] || (B[i].endsWith("'") && w.startsWith(B[i].slice(0, -1)) && w.length - B[i].length <= 1) || (w.endsWith("'") && B[i].startsWith(w.slice(0, -1)) && B[i].length - w.length <= 1)); };
const per = {}; let n = 0, ex = 0, lo = 0, el = 0; const miss = [], diff = [];
for (const r of rows) { const k = refKey(r); if (!k) continue; n++; const b = k.split('.')[0]; per[b] = per[b] || [0, 0]; per[b][0]++; const s = src.get(k); if (s == null) { miss.push(r.ref); continue; }
  const t = lineText(r); if (exact(t) === exact(s)) { ex++; lo++; per[b][1]++; continue; } if (loose(t) === loose(s)) { lo++; per[b][1]++; continue; }
  if (lang !== 'lat' && elideEq(loose(t), loose(s))) { el++; per[b][1]++; continue; } diff.push(`${r.ref}\n     데이터: ${t}\n     원본  : ${s}`); }
console.log(`${dir}: ${n}행 · 완전일치 ${ex} (${(ex / n * 100).toFixed(1)}%) · 악센트 무시 일치 ${lo} · 생략부호만 다름 ${el} · 낱말이 다름 ${diff.length} · 원본에 없는 번호 ${miss.length}`);
console.log('권별 일치: ' + Object.entries(per).map(([b, [a, ok]]) => b + '권 ' + Math.round(ok / a * 100) + '%').join(' · '));
if (miss.length) console.log('원본에 없는 번호(권 번호가 틀린 ref일 수 있음) 예: ' + miss.slice(0, 6).join(', '));
const step = Math.max(1, Math.floor(diff.length / +nEx)); diff.filter((_, i) => i % step === 0).slice(0, +nEx).forEach(d => console.log('  · ' + d));
