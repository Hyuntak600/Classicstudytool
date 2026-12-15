// 정적 SEO 페이지: 작품·권마다 원문과 한국어 번역을 담은 HTML 을 만든다(검색엔진이 읽을 수 있는 주소).
// 앱(shell.html)은 한 장짜리 SPA 라 크롤러가 볼 주소가 거의 없다. 이 페이지들이 검색 유입 입구가 되고, 단어 분석은 앱으로 보낸다.
//   /library/          전체 작품 목록
//   /<work>/           작품 하나의 권·장 목록
//   /<work>/<n>/       권·장 하나의 원문·번역 (앱 주소 shell.html#/<work>/<n> 과 같은 짝)
// build_public.mjs 가 부른다. 작품 목록은 data/catalog.json(scripts/dump_catalog.mjs 로 만듦).
import fs from 'node:fs';
import path from 'node:path';

const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const CJK = /[\u3400-\u9fff\uf900-\ufaff]/;
const joinWords = ws => ws.map(w => w.g || '').join(ws[0] && CJK.test(ws[0].g || '') ? '' : ' ').normalize('NFC');
const RTL = new Set(['he']);
const LANG_ORDER = [['he', '히브리어'], ['grc', '그리스어'], ['la', '라틴어'], ['zh-Hant', '한문'], ['ko-Hani', '한문(한국)'], ['es', '스페인어'], ['pt', '포르투갈어']];

const CSS = `:root{--bg:#fafaf8;--text:#1b1d23;--sub:#5a5f6b;--accent:#2f5aa0;--line:#dcdcd5;color-scheme:light dark}
@media(prefers-color-scheme:dark){:root{--bg:#121316;--text:#e9e9e6;--sub:#a0a4b0;--accent:#8fb0ee;--line:#33363f}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);font:16px/1.75 "Pretendard Variable",Pretendard,"Noto Sans KR",system-ui,sans-serif;word-break:keep-all;-webkit-font-smoothing:antialiased}
.wrap{max-width:44rem;margin:0 auto;padding:1.25rem 1.25rem 4rem}
header{display:flex;align-items:baseline;gap:1rem;padding-bottom:.9rem;border-bottom:1px solid var(--line);font-size:.875rem}
header .brand{font:600 1.2rem/1 Georgia,"Times New Roman",serif;color:var(--text);text-decoration:none;margin-right:auto}
header a{color:var(--sub);text-decoration:none}
.crumb{font-size:.8125rem;color:var(--sub);margin:1.5rem 0 0}
.crumb a{color:var(--sub)}
h1{font:700 1.9rem/1.25 "Pretendard Variable",Pretendard,system-ui,sans-serif;margin:.5rem 0 .4rem}
.sub{color:var(--sub);font-size:.9rem;margin:0 0 1.25rem}
.open{display:inline-block;padding:.55rem 1.1rem;border-radius:999px;background:var(--text);color:var(--bg);text-decoration:none;font-size:.9rem;margin:0 0 1.5rem}
.ln{padding:.9rem 0;border-top:1px solid var(--line)}
.ref{font-size:.75rem;color:var(--sub);font-variant-numeric:tabular-nums}
.tx{font:1.25rem/1.85 "Gentium Plus","GFS Didot","Noto Serif","Palatino Linotype","Times New Roman",serif;margin:.15rem 0}
.tx:lang(he){font-family:"SBL Hebrew","Ezra SIL","Noto Serif Hebrew","Times New Roman",serif;font-size:1.45rem;text-align:right}
.tx:lang(zh-Hant),.tx:lang(ko-Hani){font-family:"Noto Serif CJK TC","Noto Serif TC","Songti TC","MingLiU",serif;letter-spacing:.04em}
.wd b,.wd i{font-family:"Gentium Plus","Noto Serif","Palatino Linotype","Times New Roman",serif}
.wd i{font-style:normal}
.tr{font-size:.95rem;color:var(--text);opacity:.86}
.wd{font-size:.82rem;color:var(--sub);margin:.3rem 0 0;line-height:1.6}
.wd b{font-weight:600;color:var(--text)}
.pager{display:flex;justify-content:space-between;gap:1rem;margin:2rem 0 0;font-size:.9rem}
.pager a{color:var(--accent);text-decoration:none}
.grid{display:flex;flex-wrap:wrap;gap:.4rem;margin:.5rem 0 1.5rem;padding:0;list-style:none}
.grid a{display:block;min-width:2.75rem;padding:.4rem .6rem;text-align:center;border:1px solid var(--line);border-radius:6px;color:var(--text);text-decoration:none;font-variant-numeric:tabular-nums}
.grid a:hover{border-color:var(--sub)}
.works{list-style:none;padding:0;margin:.25rem 0 1.75rem;columns:2 15rem;column-gap:2rem}
.works li{break-inside:avoid;padding:.2rem 0}
.works a{color:var(--text);text-decoration:none}
.works a:hover{text-decoration:underline}
.works small{color:var(--sub)}
h2{font-size:.85rem;font-weight:600;color:var(--sub);margin:2.25rem 0 .25rem}
a:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
footer{margin-top:3rem;padding-top:1rem;border-top:1px solid var(--line);font-size:.8rem;color:var(--sub)}
footer a{color:var(--sub)}`;

function loadFile(file, cache) {
  if (cache.has(file)) return cache.get(file);
  const win = { __RAW_CHAPTER_DATA: {} };
  try { new Function('window', fs.readFileSync(file, 'utf8'))(win); } catch (e) { console.warn('읽기 실패:', file, e.message); }
  cache.set(file, win.__RAW_CHAPTER_DATA);
  return win.__RAW_CHAPTER_DATA;
}
const lineNo = ref => +((/(\d+)\s*$/.exec(ref || '') || [])[1] || 0);
// 앱의 loadChapterScript 와 같은 순서: 장 파일 → (없거나 '변경분'만 있으면) 책 묶음
function rowsOf(root, c, cache) {
  const f = path.join(root, c.file);
  let rows = fs.existsSync(f) ? loadFile(f, cache) : null, delta = false;
  if (rows) { delta = !!rows['delta:' + c.id]; rows = rows[c.id]; }
  if ((!rows || delta) && c.bundle && fs.existsSync(path.join(root, c.bundle))) {
    const base = loadFile(path.join(root, c.bundle), cache)[c.id];
    if (base && delta && Array.isArray(rows)) { const m = new Map(base.map(r => [r.ref, r])); rows.forEach(r => m.set(r.ref, r)); rows = [...m.values()].sort((a, b) => lineNo(a.ref) - lineNo(b.ref)); }
    else if (!rows) rows = base;
  }
  return Array.isArray(rows) ? rows.filter(r => r && Array.isArray(r.words) && r.words.length) : [];
}

const page = ({ depth, title, desc, canonical, ld, body, noindex }) => {
  const up = '../'.repeat(depth);
  return `<!DOCTYPE html>
<html lang="ko"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}">${noindex ? '<meta name="robots" content="noindex,follow">' : ''}
${canonical ? `<link rel="canonical" href="${esc(canonical)}">\n<meta property="og:url" content="${esc(canonical)}">\n` : ''}<meta property="og:type" content="article"><meta property="og:site_name" content="Unstolen"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">
<link rel="icon" href="${up}img/icon-192.png"><link rel="manifest" href="${up}manifest.json">
<style>${CSS}</style>
${ld ? `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>\n` : ''}</head>
<body><div class="wrap">
<header><a class="brand" href="${up}shell.html">Unstolen</a><a href="${up}library/">작품 목록</a><a href="${up}about.html">About</a></header>
${body}
<footer>단어별 분석·해설은 AI의 도움으로 만든 참고 자료입니다. 학술 인용 전에는 사전과 비판 교감본으로 확인하세요. 원문 출처와 라이선스는 <a href="${up}about.html">About &amp; License</a>에 있습니다. · <a href="${up}privacy.html">Privacy</a> · <a href="${up}contact.html">Contact</a></footer>
</div></body></html>
`;
};

export function buildSeoPages({ root, out, site }) {
  const cat = JSON.parse(fs.readFileSync(path.join(root, 'data', 'catalog.json'), 'utf8'));
  const url = rel => site ? site + '/' + rel : '';
  const urls = [], cache = new Map(), done = {};
  let thin = 0;   // done[key] = [{ book, rows }]
  const byWork = {};
  cat.chapters.forEach(c => (byWork[c.key] = byWork[c.key] || []).push(c));
  let pages = 0, bytes = 0;
  const write = (rel, html) => { const p = path.join(out, rel, 'index.html'); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, html); pages++; bytes += Buffer.byteLength(html); };

  for (const [key, chs] of Object.entries(byWork)) {
    const w = cat.works[key]; if (!w) continue;
    const have = [];
    for (const c of chs) { const rows = rowsOf(root, c, cache); if (rows.length) have.push({ c, rows }); }
    cache.clear();   // 작품이 바뀌면 묶음을 비운다(메모리)
    if (!have.length) continue;
    done[key] = have.map(h => h.c.book);
    const unit = w.unit || '권', dir = RTL.has(w.lang) ? 'rtl' : 'ltr';
    const author = w.author || w.cat || '';
    const book = { '@type': 'Book', name: w.title, ...(w.orig ? { alternateName: w.orig } : {}), inLanguage: w.lang, ...(w.author ? { author: { '@type': 'Person', name: w.author } } : {}), url: url(key + '/') || undefined };

    have.forEach(({ c, rows }, i) => {
      const n = c.book, label = `${w.title} ${n}${unit}`;
      const analyzed = rows.some(r => r.words.some(x => x.gloss_kr || x.meaning));
      const firstTr = (rows.find(r => r.trans) || {}).trans || '';
      // 번역도 분석도 없는 원문만의 장은 공개 원문과 똑같은 얇은 페이지라 색인하지 않는다(따라가기는 허용). 번역·분석이 붙으면 저절로 색인된다
      const noindex = !firstTr && !analyzed; if (noindex) thin++;
      const title = `${label} 원문${firstTr ? '·번역' : ''}${analyzed ? '·단어 분석' : ''} | Unstolen`;
      const desc = (firstTr ? `${label}: ${firstTr}`.slice(0, 120) + '… ' : '') + `${w.langName} 원문${analyzed ? '을 단어별 문법 분석과 함께' : '을'} 읽는 학습 페이지.`;
      const lines = rows.map(r => {
        const ref = r.sec != null ? `${w.title} ${n}.${r.sec}` : r.ref;
        const wd = r.words.filter(x => x.lemma && (x.gloss_kr || x.meaning));
        return `<div class="ln" id="l${lineNo(r.ref)}"><div class="ref">${esc(ref)}</div><p class="tx" lang="${esc(w.lang)}" dir="${dir}">${esc(joinWords(r.words))}</p>`
          + (r.trans ? `<p class="tr">${esc(r.trans)}</p>` : '')
          + (wd.length ? `<p class="wd">${wd.map(x => `<b lang="${esc(w.lang)}">${esc(String(x.g).normalize('NFC'))}</b> <i lang="${esc(w.lang)}">${esc(String(x.lemma).normalize('NFC'))}</i> — ${esc(x.gloss_kr || x.meaning)}`).join(' · ')}</p>` : '')
          + '</div>';
      }).join('\n');
      const prev = have[i - 1], next = have[i + 1];
      const ld = { '@context': 'https://schema.org', '@graph': [
        { '@type': 'Chapter', name: label, position: n, inLanguage: [w.lang, 'ko'], isPartOf: book, url: url(`${key}/${n}/`) || undefined, publisher: { '@type': 'Organization', name: 'Unstolen' } },
        { '@type': 'BreadcrumbList', itemListElement: [
          { '@type': 'ListItem', position: 1, name: '작품 목록', item: url('library/') || undefined },
          { '@type': 'ListItem', position: 2, name: w.title, item: url(key + '/') || undefined },
          { '@type': 'ListItem', position: 3, name: `${n}${unit}` }] }] };
      write(`${key}/${n}`, page({ depth: 2, title, desc, canonical: url(`${key}/${n}/`), ld, noindex, body:
        `<p class="crumb"><a href="../../library/">작품 목록</a> › <a href="../">${esc(w.title)}</a></p>
<h1>${esc(label)}</h1>
<p class="sub">${esc([w.langName, w.orig, author, w.note].filter(Boolean).join(' · '))}</p>
<a class="open" href="../../shell.html#/${esc(key)}/${n}">앱에서 ${analyzed ? '단어별 분석으로 ' : ''}읽기</a>
${lines}
<nav class="pager">${prev ? `<a href="../${prev.c.book}/">← ${prev.c.book}${esc(unit)}</a>` : '<span></span>'}${next ? `<a href="../${next.c.book}/">${next.c.book}${esc(unit)} →</a>` : '<span></span>'}</nav>` }));
      if (!noindex) urls.push(`${key}/${n}/`);
    });

    write(key, page({ depth: 1, title: `${w.title}${w.orig ? ' (' + w.orig + ')' : ''} 원문 읽기 | Unstolen`, desc: `${w.title} — ${w.langName} 원문을 ${unit}별로 읽는 학습 페이지. ${have.length}${unit} 수록.`,
      canonical: url(key + '/'), ld: { '@context': 'https://schema.org', ...book }, body:
      `<p class="crumb"><a href="../library/">작품 목록</a></p>
<h1>${esc(w.title)}</h1>
<p class="sub">${esc([w.langName, w.orig, author, w.note].filter(Boolean).join(' · '))}</p>
<ul class="grid">${have.map(h => `<li><a href="${h.c.book}/" aria-label="${esc(w.title + ' ' + h.c.book + unit)}">${h.c.book}</a></li>`).join('')}</ul>` }));
    urls.push(key + '/');
  }

  // 전체 작품 목록: 언어별
  const groups = LANG_ORDER.map(([lang, name]) => [name, Object.entries(cat.works).filter(([k, w]) => w.lang === lang && done[k])]).filter(g => g[1].length);
  write('library', page({ depth: 1, title: '작품 목록 — 고전·성경 원문 읽기 | Unstolen', desc: '히브리어·그리스어·라틴어·한문·스페인어·포르투갈어 고전과 성경 원문을 번역·단어 분석과 함께 읽는 Unstolen의 전체 작품 목록.',
    canonical: url('library/'), body: `<h1>작품 목록</h1>\n<p class="sub">원문 ${Object.keys(done).length}종</p>\n`
      + groups.map(([name, ws]) => `<h2>${esc(name)}</h2><ul class="works">${ws.map(([k, w]) => `<li><a href="../${k}/">${esc(w.title)}</a>${w.orig ? ` <small lang="${esc(w.lang)}">${esc(w.orig)}</small>` : ''}</li>`).join('')}</ul>`).join('\n') }));
  urls.unshift('library/');
  return { urls, pages, bytes, thin };
}
