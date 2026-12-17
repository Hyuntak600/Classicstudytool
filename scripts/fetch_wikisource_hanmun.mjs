#!/usr/bin/env node
/* 위키문헌(zh.wikisource.org)에서 한문 사서의 빠진 권을 받아 원문만(plain) 데이터로 쓴다.
   인터넷이 되는 곳(GitHub Actions: .github/workflows/fetch-hanmun.yml)에서 돌린다.
     node scripts/fetch_wikisource_hanmun.mjs [작품키,…] [--limit=N]
   - 이미 있는 data/hanmun/<key>/data-lines<Name><n>.js 는 건드리지 않는다(빠진 권만).
   - 문장(。！？) 단위로 나누고, 한 글자를 낱말 하나로, 문장부호는 앞 글자에 붙인다(여는 괄호는 뒷글자).
   - 각주·머리틀·소제목·校勘記·라이선스 상자·표는 걷어 낸다. 표만 있는 권(사기 表, 삼국사기 年表)은 건너뛰고 기록한다.
   - 파일 첫 줄에 출처(문서 제목·판 번호·받은 날)를 적는다. 원작은 퍼블릭 도메인, 위키문헌의 구두점·교감은 CC BY-SA 4.0. */
import fs from 'node:fs';
import path from 'node:path';
import * as cheerio from 'cheerio';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const API = 'https://zh.wikisource.org/w/api.php';
const UA = 'GenericTextFetcher/1.0 (batch script; public-domain texts)';
const pad = (n, w) => String(n).padStart(w, '0');

const WORKS = {
  shiji:      { name: 'Shiji',      ref: '사기 ',     max: 130, tables: n => n >= 13 && n <= 22, notes: 'long', titles: n => [[`史記/卷${pad(n, 3)}`]] },
  houhanshu:  { name: 'Houhanshu',  ref: '후한서 ',   max: 120, tables: () => false, notes: 'all', titles: n => [[`後漢書/卷${n}上`, `後漢書/卷${n}下`], [`後漢書/卷${n}`]] },
  samguksagi: { name: 'Samguksagi', ref: '삼국사기 ', max: 50,  tables: n => n >= 29 && n <= 31, titles: n => [[`三國史記/卷${pad(n, 2)}`]] },
};

const args = process.argv.slice(2);
const keys = (args.find(a => !a.startsWith('--')) || Object.keys(WORKS).join(',')).split(',').filter(k => WORKS[k]);
const limit = +((args.find(a => a.startsWith('--limit=')) || '=0').split('=')[1]) || Infinity;
const today = new Date().toISOString().slice(0, 10);
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function api(params) {
  const url = API + '?' + new URLSearchParams({ format: 'json', formatversion: '2', ...params });
  for (let i = 0; i < 6; i++) {
    await sleep(1200);
    const r = await fetch(url, { headers: { 'User-Agent': UA, 'Api-User-Agent': UA } });
    if (r.status === 429 || r.status >= 500) { await sleep(5000 * (i + 1)); continue; }
    if (!r.ok) throw new Error(r.status + ' ' + url);
    return r.json();
  }
  throw new Error('재시도 끝: ' + url);
}

async function exists(titles) {
  const j = await api({ action: 'query', titles: titles.join('|') });
  return (j.query.pages || []).every(p => !p.missing && !p.invalid);
}

const DROP = /[◄►←→]|姊妹|维基|維基|數據項|数据项|本作品|公有領域|公有领域|授權|授权|版權|版权|License|PD-old|上一卷|下一卷|返回/;
// 표가 아닌 권인데 본문이 거의 없으면 문서가 본문을 표 틀 안에 넣은 경우다 → keepTables 로 다시 읽는다.
function shape(html) {
  const $ = cheerio.load(html), r = $('.mw-parser-output').first();
  return `표 ${r.find('table').length}개, 문단 ${r.find('p').length}개, dd ${r.find('dd').length}개, 한자 ${(r.text().match(/[\u3400-\u9fff]/g) || []).length}자`;
}
function textOf(html, keepTables = false) {
  const $ = cheerio.load(html);
  const root = $('.mw-parser-output').first();
  // 校勘記 부터 끝까지 뺀다. 머리틀·목차의 '校勘記' 링크에서 자르면 본문이 통째로 사라지므로 링크는 빼고 마지막 것을 쓴다.
  const cut = root.find('h2,h3,h4,.mw-heading,p,b,dt,div,span').filter((_, e) => /^校勘[記记]$/.test($(e).text().trim()) && !$(e).closest('a').length && !$(e).find('a').length).last();
  if (cut.length) { cut.nextAll().remove(); cut.parentsUntil(root).each((_, p) => { $(p).nextAll().remove(); }); cut.remove(); }
  root.find('style,script,link,sup,.reference,.references,.mw-references-wrap,.mw-editsection,.ws-noexport,.noprint,.navbox,.toc,#toc,#headerContainer,#headertemplate,.headertemplate,.wst-header,.ws-header,[class*="license"],[class*="License"],.mw-heading,h1,h2,h3,h4,h5,h6' + (keepTables ? '' : ',table')).remove();
  if (keepTables) root.find('td,th,tr').each((_, e) => { $(e).append('\n'); });   // 소제목은 편집자가 붙인 것이라 뺀다
  root.find('br').replaceWith('\n');
  root.find('p,div,dd,dt,li,h1,h2,h3,h4,h5,h6,pre,blockquote').each((_, e) => { $(e).append('\n'); });
  return root.text().split('\n')
    .map(s => s.replace(/\[\s*\d+\s*\]|\[[一二三四五六七八九十百〇]+\]/g, '').replace(/[ \t\u00a0\u3000]+/g, ' ').trim())
    .map(s => /[\u3400-\u9fff]/.test(s) ? s.replace(/ (?=[\u3000-\u303f\uff00-\uffef\u3400-\u9fff])|(?<=[\u3000-\u303f\uff00-\uffef\u3400-\u9fff]) /g, '') : s)
    .filter(s => s && /[\u3400-\u9fff]/.test(s) && !DROP.test(s));
}

// 표 안의 낱말 '姊妹'·'返回' 등은 본문일 수 있어 좁게 거른다
const ROWDROP = /姊妹[计計][划劃]|維基|维基|數據項|数据项|本作品|公有領域|公有领域|授權|授权|版權|版权|License|PD-old|上一卷|下一卷|^相關作品$|^相关作品$|返回頂部|返回顶部/;
// 연표 권: 표의 한 줄(tr)을 원문 한 행으로. 칸은 전각 빈칸(　)으로 띄운다. 머리틀·자매 계획 표는 뺀다.
function tableLines(html, mode) {
  const $ = cheerio.load(html), root = $('.mw-parser-output').first(), out = [];
  root.find('sup,.reference,.references,style,script').remove();
  root.find('table').each((_, t) => {
    if ($(t).find('table').length) return;                                   // 표를 감싼 바깥 틀
    const tx = $(t).text();
    if (/header|navbox|license/i.test($(t).attr('class') || '') || /[◄►]|姊妹[计計][划劃]|數據項|数据项/.test(tx)) return;
    $(t).find('tr').each((_, tr) => {
      const cells = $(tr).children('td,th').map((_, c) => stripNotes($(c).text(), mode || 'all').replace(/\[\s*\d+\s*\]/g, '').replace(/[\s\u00a0\u3000]+/g, '')).get()
        .filter(x => /[\u3400-\u9fff0-9]/.test(x));
      if (!cells.some(x => /[\u3400-\u9fff]/.test(x))) return;
      const row = cells.join('　');
      if (cells.length && !ROWDROP.test(row) && !row.includes('|')) out.push(row);
    });
  });
  return out;
}

// 〈…〉 안에 섞여 온 주석(후한서 李賢注, 사기 三家注)을 뺀다. mode 'all' = 모두, 'long' = 9자 이상이거나 【索隱】 등이 붙은 것만(짧은 편명 표시는 둔다).
function stripNotes(s, mode) {
  if (!mode) return s;
  let out = '', depth = 0, buf = '';
  for (const ch of s) {
    if (ch === '〈') { if (depth === 0) buf = ''; depth++; buf += ch; continue; }
    if (depth > 0) { buf += ch; if (ch === '〉' && --depth === 0) { const inner = buf.slice(1, -1); if (!(mode === 'all' || inner.length > 8 || inner.includes('【'))) out += buf; } continue; }
    out += ch;
  }
  return depth > 0 ? out + buf : out;
}
// 페이지의 줄들을 문장으로: 문장부호 없이 끝나는 줄(제목 등)만 끊고, 나머지는 이어 붙인 뒤 주석을 빼고 나눈다.
function toSentences(rawLines, mode) {
  const joined = rawLines.filter(t => !/\*$/.test(t)).map(t => t + (/[\p{L}\p{N}]$/u.test(t) ? '\n' : '')).join('');
  return stripNotes(joined, mode).split('\n').flatMap(x => sentences(x.replace(/^[，、；：\s]+/, '')))
    .map(x => x.replace(/^[，、；：]+/, '')).filter(x => /[\p{L}\p{N}]/u.test(x))
    .filter(x => !NOTTEXT.test(x))
    .filter((x, i, arr) => { const c = arr.findIndex(y => PAGELINE.test(y)); return c < 0 || i < c; });
}
// 원문이 아닌 문장: 저작권 안내 틀, 'Publicdomain…false' 찌꺼기, 구두점 저작권 안내. 현대 교감기(「一四二三頁六行…」)는 거기서부터 끝까지 버린다.
const NOTTEXT = /作品在全世界都屬於公有領域|^(Publicdomain|false)+$|^本作品原文沒有句讀|^今人為方便閱讀而添加標點|Template:|\{\{|\}\}/;
const PAGELINE = /^[〇一二三四五六七八九]+頁[〇一二三四五六七八九]+行/;

const END = '。！？', CLOSE = '」』”’）〉》】］〕', OPEN = '「『《（〈“‘【［〔';
function sentences(line) {
  const out = []; let buf = '';
  const cs = [...line];
  for (let i = 0; i < cs.length; i++) {
    buf += cs[i];
    if (END.includes(cs[i])) {
      while (i + 1 < cs.length && (CLOSE.includes(cs[i + 1]) || END.includes(cs[i + 1]))) buf += cs[++i];
      out.push(buf); buf = '';
    } else if (cs[i] === '；' && [...buf].length > 120) { out.push(buf); buf = ''; }
  }
  if (buf.trim()) out.push(buf);
  return out.map(s => s.trim()).filter(Boolean);
}
function words(s) {
  const toks = []; let pend = '';
  for (const ch of s) {
    if (ch === ' ') continue;
    if ('「『'.includes(ch) && toks.length && !pend) { toks[toks.length - 1] += ch; continue; }   // 따옴표는 앞 글자에(기존 데이터와 같게)
    if (OPEN.includes(ch)) { pend += ch; continue; }
    if (/[\p{L}\p{N}]/u.test(ch)) { toks.push(pend + ch); pend = ''; continue; }
    if (pend) pend += ch; else if (toks.length) toks[toks.length - 1] += ch; else pend += ch;
  }
  if (pend) { if (toks.length) toks[toks.length - 1] += pend; else toks.push(pend); }
  return toks.map(g => ({ g }));
}

export { textOf, sentences, words, shape, stripNotes, toSentences, tableLines };
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) await main();

async function main() {
const report = [];
let done = 0;
for (const key of keys) {
  const w = WORKS[key], dir = path.join(ROOT, 'data', 'hanmun', key);
  fs.mkdirSync(dir, { recursive: true });
  for (let n = 1; n <= w.max && done < limit; n++) {
    const id = `data-lines${w.name}${n}`, file = path.join(dir, id + '.js');
    if (fs.existsSync(file)) continue;
    let titles = null;
    for (const cand of w.titles(n)) if (await exists(cand)) { titles = cand; break; }
    if (!titles) { report.push(`${key} ${n}: 위키문헌에 문서 없음`); continue; }
    let lines = [], src = [], htmls = [], how = '';
    for (const t of titles) {
      const j = await api({ action: 'parse', page: t, redirects: '1', prop: 'text|revid', disablelimitreport: '1', disableeditsection: '1' });
      if (!j.parse) { report.push(`${key} ${n}: ${t} 읽기 실패`); continue; }
      src.push(`「${j.parse.title}」(판 ${j.parse.revid})`);
      htmls.push(j.parse.text);
      lines.push(...toSentences(textOf(j.parse.text), w.notes));
    }
    let chars = lines.join('').length;
    if (chars < 300 && !w.tables(n)) {
      const again = [];
      for (const h of htmls) again.push(...toSentences(textOf(h, true), w.notes));
      if (again.join('').length >= 300) { lines = again; chars = again.join('').length; how = ' — 본문이 표 틀 안에 있어 표째 읽음'; }
    }
    if (chars < 300 && w.tables(n)) {
      const rows = htmls.flatMap(h => tableLines(h, w.notes));
      if (rows.length >= 5) { lines = lines.concat(rows); chars = lines.join('').length; how = ` — 연표 권: 앞글 ${lines.length - rows.length}행 + 표 ${rows.length}줄(한 줄 = 표의 한 행, 칸은 전각 빈칸으로 띄움)`; }
    }
    if (chars < 300) { report.push(`${key} ${n}: 본문이 ${chars}자뿐 — ${w.tables(n) ? '표 권이라' : '읽지 못해'} 건너뜀 (${src.join(', ')}; ${htmls.map(shape).join(' / ')})`); continue; }
    const rows = lines.map((s, i) => JSON.stringify({ ref: `${w.ref}${n}권.${i + 1}`, trans: '', words: words(s), plain: true }));
    const head = `// ${w.ref}${n}권 — 원문만. 본문: 위키문헌(zh.wikisource.org) ${src.join(', ')}, ${today} 받음. `
      + `원작은 퍼블릭 도메인, 위키문헌의 구두점·교감은 CC BY-SA 4.0. 각주·머리틀·주석(〈〉 안)은 걷어 냄. scripts/fetch_wikisource_hanmun.mjs 로 받음.\n`;
    fs.writeFileSync(file, head + `window.__RAW_CHAPTER_DATA = window.__RAW_CHAPTER_DATA || {};\nwindow.__RAW_CHAPTER_DATA['${id}'] = [\n${rows.join(',\n')}\n];\n`);
    report.push(`${key} ${n}: ${rows.length}행${how} (${src.join(', ')})`);
    console.log(report[report.length - 1]);
    done++;
  }
}
fs.mkdirSync(path.join(ROOT, 'docs'), { recursive: true });
const log = path.join(ROOT, 'docs', 'hanmun-sources.md');
const prev = fs.existsSync(log) ? fs.readFileSync(log, 'utf8') : '# 한문 원문 받은 기록\n\n위키문헌(zh.wikisource.org)에서 scripts/fetch_wikisource_hanmun.mjs 로 받은 권과 그 문서·판 번호. 원작은 퍼블릭 도메인, 위키문헌의 구두점·교감은 CC BY-SA 4.0.\n';
fs.writeFileSync(log, prev + `\n## ${today}\n\n` + report.map(r => '- ' + r).join('\n') + '\n');
console.log('\n' + report.join('\n'));
}
