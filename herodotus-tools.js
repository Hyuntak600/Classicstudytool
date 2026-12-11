// 헤로도토스 1권 작업 도구: show / apply / check / dump
const fs = require('fs');
const { execFileSync } = require('child_process');
const ROOT = 'C:/Users/Windows10/Desktop/Classicstudytool';
const F = ROOT + '/data/greek/herodotus/data-linesHerodotus1.js';
const BOOK = ROOT + '/data/greek/herodotus/data-bookHerodotus.js';
const PROG = ROOT + '/herodotus-progress.txt';
const HMAP = JSON.parse(fs.readFileSync(__dirname + '/herodotus-hmap.json', 'utf8'));
const KEY = 'data-linesHerodotus1';

function evalFile(f) { const w = {}; new Function('window', fs.readFileSync(f, 'utf8'))(w); return w.__RAW_CHAPTER_DATA; }
function loadAll() {
  const t = fs.readFileSync(F, 'utf8');
  const a = evalFile(F)[KEY];
  const js = JSON.stringify(a, null, 1);
  const k = t.indexOf(js);
  if (k < 0) throw new Error('직렬화 형식 불일치');
  return { a, head: t.slice(0, k), foot: t.slice(k + js.length) };
}
let _book;
function book() { return _book || (_book = evalFile(BOOK)[KEY]); }
const num = r => +r.split('.').pop();
const disp = n => '1.' + HMAP[n - 1];

function sents(s) {
  return (s || '').replace(/\s+/g, ' ').trim().split(/(?<=[다요음함됨임\]\)'’”0-9a-zα-ω]\.)\s+(?=\S)/).map(x => x.trim()).filter(Boolean);
}
const BANNED = ['단순하다', '반복이다', '소사다', '특정한다'];
const REQ = ['g', 'pos', 'lemma', 'parse', 'gloss_kr', 'gloss_en', 'syntax', 'background', 'etymology'];
const VERBISH = /(inf\.|part\.(sg|pl|du)|ind\.|subj\.|opt\.|imp\.)/;

function checkRef(r) {
  const errs = [];
  const n = num(r.ref);
  const b = book()[n - 1];
  if (!b || b.ref !== r.ref) errs.push('ref 불일치');
  else if (r.words.map(w => w.g).join('\u0001') !== b.words.map(w => w.g).join('\u0001')) errs.push('g 불일치');
  if (r.plain) errs.push('plain 남음');
  if (!r.trans || r.trans.length < 10) errs.push('trans 없음');
  const seen = new Map();
  r.words.forEach((w, i) => {
    const tag = `#${i}(${w.g})`;
    if (w.plain) errs.push(tag + ' plain 남음');
    for (const f of REQ) if (!w[f] || !String(w[f]).trim() || /^(-|null|해당없음)$/.test(String(w[f]).trim())) errs.push(`${tag} ${f} 비었음`);
    if (VERBISH.test(w.parse || '') && !w.principalParts) errs.push(`${tag} principalParts 없음`);
    if (w.principalParts && w.principalParts.split(' – ').length !== 6) errs.push(`${tag} principalParts 6슬롯 아님`);
    for (const f of ['syntax', 'background']) {
      const v = w[f] || '';
      const ss = sents(v);
      if (ss.length < 3) errs.push(`${tag} ${f} 문장 ${ss.length}`);
      for (const bw of BANNED) if (v.includes(bw)) errs.push(`${tag} ${f} 빈말 '${bw}'`);
      for (const s of ss) {
        if (s.replace(/\[[^\]]*\]/g, '').length < 12) errs.push(`${tag} ${f} 짧은문장 '${s}'`);
        const key = s.replace(/\s+/g, '');
        if (key.length > 25) {
          if (seen.has(key)) errs.push(`${tag} ${f} 중복문장(${seen.get(key)})`);
          else seen.set(key, `#${i}`);
        }
      }
      const min = f === 'syntax' ? 110 : 90;
      if (v.length < min) errs.push(`${tag} ${f} 짧음 ${v.length}`);
      if (/역사 1\.\d/.test(v)) errs.push(`${tag} ${f} 내부번호 참조`);
      for (const m of v.matchAll(/(?<![\d.])1\.(\d+\.\d+)(?![\d.]*\d)/g)) if (!HMAP.includes(m[1])) errs.push(`${tag} ${f} 없는 절 1.${m[1]}`);
    }
    if (!/\[/.test(w.syntax || '')) errs.push(`${tag} 형식표기 없음`);
    const et = w.etymology || '';
    if (!/항목 참조/.test(et)) {
      if (sents(et).length < 4) errs.push(`${tag} etymology 문장 ${sents(et).length}`);
      if (!/(LSJ|Chantraine|Beekes|Frisk|원전 미확인)/.test(et)) errs.push(`${tag} etymology 실명인용 없음`);
    }
  });
  return errs;
}

function save(head, a, foot) {
  const tmp = F + '.tmp.js';
  fs.writeFileSync(tmp, head + JSON.stringify(a, null, 1) + foot, 'utf8');
  execFileSync(process.execPath, ['--check', tmp], { stdio: 'pipe' });
  fs.renameSync(tmp, F);
  execFileSync(process.execPath, ['--check', F], { stdio: 'pipe' });
}
function progress(line) { fs.appendFileSync(PROG, line + '\n', 'utf8'); }

const cmd = process.argv[2];
if (cmd === 'show') {
  const n = +process.argv[3];
  const { a } = loadAll();
  const r = a[n - 1] || book()[n - 1];
  console.log(`${r.ref} = 화면 ${disp(n)} | 이전 ${n > 1 ? disp(n - 1) : '-'} 다음 ${n < 710 ? disp(n + 1) : '-'}`);
  console.log('TRANS: ' + (r.trans || ''));
  console.log('TEXT: ' + book()[n - 1].words.map(w => w.g).join(' '));
  r.words.forEach((w, i) => {
    let s = `${i}\t${w.g}\t${w.pos || ''}\t${w.lemma || ''}\t${w.parse || ''}\t${w.gloss_kr || '∅'}/${w.gloss_en || '∅'}`;
    if (w.principalParts) s += `\tPP:${w.principalParts}`;
    if (process.argv[4] === 'full') s += `\n   S:${w.syntax}\n   B:${w.background}\n   E:${(w.etymology || '').slice(0, 80)}`;
    console.log(s);
  });
} else if (cmd === 'apply') {
  const p = JSON.parse(fs.readFileSync(process.argv[3], 'utf8'));
  const phase = process.argv[4] || 'p1';
  const { a, head, foot } = loadAll();
  const n = num(p.ref);
  let r;
  if (n <= a.length) r = JSON.parse(JSON.stringify(a[n - 1]));
  else {
    if (n !== a.length + 1) throw new Error(`새 ref는 ${a.length + 1}이어야 함`);
    const b = book()[n - 1];
    r = { ref: b.ref, trans: '', words: b.words.map(w => ({ g: w.g })) };
  }
  if (p.trans) r.trans = p.trans;
  if (p.textcrit) r.textcrit = p.textcrit;
  delete r.plain;
  const ORDER = ['g', 'pos', 'lemma', 'principalParts', 'parse', 'gloss_kr', 'gloss_en', 'syntax', 'background', 'etymology'];
  for (const pw of p.words) {
    const w = r.words[pw.i];
    if (!w) throw new Error('없는 인덱스 ' + pw.i);
    if (pw.g !== w.g) throw new Error(`g 불일치 #${pw.i}: ${pw.g} ≠ ${w.g}`);
    for (const [k, v] of Object.entries(pw)) if (k !== 'i' && k !== 'g') w[k] = v;
    delete w.plain;
    const o = {}; for (const k of ORDER) if (w[k] !== undefined) o[k] = w[k];
    for (const k of Object.keys(w)) if (!(k in o)) o[k] = w[k];
    r.words[pw.i] = o;
  }
  const covered = new Set(p.words.map(x => x.i));
  const errs = checkRef(r);
  if (p.partial !== true && covered.size !== r.words.length) errs.push(`패치가 ${covered.size}/${r.words.length} 단어만 다룸`);
  if (errs.length) { console.log('검사 실패 ' + r.ref + ' (' + errs.length + ')\n' + errs.slice(0, 60).join('\n')); process.exit(1); }
  if (n <= a.length) a[n - 1] = r; else a.push(r);
  save(head, a, foot);
  progress(`${new Date().toISOString()}\t${phase}\t${r.ref}\t(화면 ${disp(n)})\t완료\t단어 ${r.words.length}`);
  console.log(`저장 완료 ${r.ref} (화면 ${disp(n)}) 단어 ${r.words.length}`);
} else if (cmd === 'check') {
  const { a } = loadAll();
  execFileSync(process.execPath, ['--check', F], { stdio: 'pipe' });
  const s = +process.argv[3], e = +process.argv[4];
  let bad = 0;
  for (let n = s; n <= e; n++) { const er = checkRef(a[n - 1]); if (er.length) { bad++; console.log(a[n - 1].ref, er.length, er.slice(0, 3).join(' | ')); } }
  console.log(`node --check 통과, 검사 ${s}~${e}: 실패 ${bad}`);
} else if (cmd === 'dump') {
  const { a } = loadAll();
  const s = +process.argv[3], e = +process.argv[4];
  for (let n = s; n <= e; n++) {
    const r = a[n - 1];
    console.log(`=== ${r.ref} (화면 ${disp(n)})\nTEXT: ${r.words.map(w => w.g).join(' ')}\nTRANS: ${r.trans}`);
    r.words.forEach((w, i) => console.log(`[${i}] ${w.g} | ${w.pos} | ${w.lemma} | ${w.parse} | ${w.gloss_kr} | PP:${w.principalParts || ''}\n S: ${w.syntax}\n B: ${w.background}${/항목 참조/.test(w.etymology) ? '' : '\n E: ' + w.etymology}`));
  }
}
module.exports = { checkRef, sents };
