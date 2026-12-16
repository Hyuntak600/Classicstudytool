// 작품·권 목록을 shell.html 에서 그대로 뽑아 data/catalog.json 으로 쓴다. 정적 SEO 페이지(build_seo_pages.mjs)가 이 목록을 읽는다.
// 책 목록은 shell.html 안의 여러 표(HEB_BOOKS·GNT_BOOKS·HAN_WORKS·ROM_WORKS·EXTRA_WORKS…)를 조합해 만들어지므로
// 따로 다시 짜지 않고 헤드리스 브라우저로 페이지를 열어 실제 값을 읽는다. 작품·권을 새로 등록하면 다시 돌린다.
// 권 목록은 작품의 모든 권 번호를 파일 이름 규칙(data-lines<Name><N>)으로 만든다. 데이터가 없는 권은 build_seo_pages 가 건너뛴다.
//
//   node scripts/dump_catalog.mjs            (BROWSER_PATH 로 Edge/Chrome 위치 지정 가능)
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BROWSER = process.env.BROWSER_PATH || [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
].find(p => fs.existsSync(p));
if (!BROWSER) throw new Error('브라우저를 찾지 못했습니다. BROWSER_PATH 를 지정하세요.');
const PORT = +(process.env.CATALOG_PORT || 9344);
const profile = fs.mkdtempSync(path.join(process.env.TEMP || process.env.TMPDIR || '/tmp', 'unstolen-catalog-'));
const proc = spawn(BROWSER, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--no-first-run',
  '--no-default-browser-check', '--disable-extensions', '--remote-allow-origins=*', '--disable-gpu', 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));

// 페이지 안에서 돌릴 함수(문자열로 넘긴다)
function collect() {
  const BASE = {
    iliad: ['일리아스', '고대 그리스어', 'grc', '권', '호메로스', 'Iliad'], meta: ['변신 이야기', '라틴어', 'la', '권', '오비디우스', 'Meta'],
    genesis: ['창세기', '고전 히브리어', 'he', '장', '', 'Genesis'], cid: ['엘 시드의 노래', '고대 카스티야어', 'es', '칸타르', '', 'Cid'],
    lusiadas: ['우스 루지아다스', '고전 포르투갈어', 'pt', '권', '루이스 드 카몽이스', 'Lusiadas'], sanguo: ['삼국지연의', '한자문어', 'zh-Hant', '회', '나관중', 'Sanguo'],
    sanguozhi: ['정사 삼국지', '한자문어', 'zh-Hant', '권', '진수', 'Sanguozhi']
  };
  const W = {};
  const put = (key, o) => { W[key] = Object.assign(W[key] || {}, o); };
  Object.entries(BASE).forEach(([k, v]) => put(k, { title: v[0], langName: v[1], lang: v[2], unit: v[3], author: v[4], name: v[5] }));
  HEB_BOOKS.forEach(b => put(b.key, { title: b.label, langName: '고전 히브리어', lang: 'he', unit: b.unit, name: b.name, cat: b.sec || '', note: b.note || '', max: (b.counts || []).length }));
  GNT_BOOKS.forEach(b => put(b.key, { title: b.label, langName: b.lang || (b.lat ? '라틴어' : '코이네 그리스어'), lang: b.lat ? 'la' : 'grc', unit: b.unit, name: b.name, cat: b.sec || '', note: b.note || '', abbr: b.abbr || '', max: (b.counts || []).length }));
  (typeof HAN_WORKS !== 'undefined' ? HAN_WORKS : []).forEach(w => put(w.key, { title: w.label, langName: '한자문어', lang: w.grp === 'kr' ? 'ko-Hani' : 'zh-Hant', unit: w.unit, name: w.name, cat: w.genre || '', author: w.author || '', orig: w.orig || '', max: w.max }));
  (typeof ROM_WORKS !== 'undefined' ? ROM_WORKS : []).forEach(w => put(w.key, { title: w.label, langName: w.lang === 'pt' ? '포르투갈어' : '스페인어', lang: w.lang, unit: w.unit, name: w.name, cat: w.genre || '', author: w.author || '', orig: w.orig || '', max: w.max }));
  if (typeof ORIG !== 'undefined') Object.values(W).forEach(w => { const o = ORIG['shelf' + w.name]; if (o && !w.orig) w.orig = o[1]; });
  Object.entries(EXTRA_WORKS).forEach(([k, e]) => { if (W[k] && !W[k].max) W[k].max = e.grid[1]; });
  const bundled = HEB_BOOKS.concat(GNT_BOOKS, { name: 'Genesis' }, { name: 'Meta' }, { name: 'Lusiadas' });
  const ch = [], seen = new Set();
  const add = (key, book, fid) => {
    if (!fid || !W[key] || seen.has(key + ':' + book)) return;
    seen.add(key + ':' + book);
    const b = bundled.find(x => fid === 'data-lines' + x.name + book);
    ch.push({ key, book, id: fid, file: resolveDataUrl(fid), bundleId: b ? 'data-book' + b.name : null, bundle: b ? resolveDataUrl('data-book' + b.name) : null });
  };
  STUDY_CHAPTERS.forEach(c => add(c.workKey, c.book, CHAPTER_DATA_IDS[c.dataVar]));
  Object.entries(W).forEach(([k, w]) => { for (let n = 1; n <= (w.max || 0); n++) add(k, n, 'data-lines' + w.name + n); });
  ch.sort((a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : a.book - b.book);
  Object.keys(W).forEach(k => { if (!ch.some(c => c.key === k)) delete W[k]; });
  return { works: W, chapters: ch };
}

try {
  let wsUrl;
  for (let i = 0; i < 60 && !wsUrl; i++) {
    try { const p = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find(t => t.type === 'page'); if (p) wsUrl = p.webSocketDebuggerUrl; } catch (e) {}
    if (!wsUrl) await sleep(500);
  }
  if (!wsUrl) throw new Error('브라우저 디버깅 포트에 연결하지 못했습니다.');
  const ws = new WebSocket(wsUrl); let id = 0; const pend = new Map();
  ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } });
  await new Promise(r => ws.addEventListener('open', r, { once: true }));
  const send = (method, params = {}) => new Promise(res => { const i = ++id; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async expr => {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || 'evaluate 실패');
    return r.result?.result?.value;
  };
  await send('Page.enable');
  await send('Page.navigate', { url: pathToFileURL(path.join(ROOT, 'shell.html')).href });
  for (let i = 0; i < 120; i++) { if (await ev('document.readyState') === 'complete') break; await sleep(250); }
  await sleep(1500);
  const cat = await ev('(' + collect.toString() + ')()');
  cat.generated = new Date().toISOString().slice(0, 10);
  fs.writeFileSync(path.join(ROOT, 'data', 'catalog.json'), JSON.stringify(cat).replace(/\},\{/g, '},\n{') + '\n');
  console.log(`data/catalog.json: 작품 ${Object.keys(cat.works).length}개, 권·장 ${cat.chapters.length}개`);
  ws.close();
} finally {
  proc.kill();
  await sleep(300);
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) {}
}
