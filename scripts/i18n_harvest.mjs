// 화면 문구(한국어) 모으기 → i18n/keys.json. 번역 사전(i18n/<언어>.json)의 키 목록이다.
// shell.html 은 문구가 코드 곳곳에 흩어져 있어 직접 바꾸지 않고, 실행 중에 화면 글자를 사전으로 갈아 끼운다(sj-i18n-js).
// 그래서 키는 "화면에 실제로 보이는 글자"여야 한다:
//   1) 마크업 안의 글자·placeholder·title·aria-label
//   2) 자바스크립트 문자열 중 화면 문구로 보이는 것(앞뒤 공백 없는 완결 문구, 120자 이하)
//   3) 헤드리스 브라우저로 여러 화면을 열어 실제로 그려진 글자. 숫자는 {0},{1}… 로 바꿔 틀로 만든다("5장" → "{0}장")
// 원문·번역·해설 같은 내용(.trans-box, .field-val, .gloss, 원문 단어)은 모으지 않는다.
//
//   node scripts/i18n_harvest.mjs            (BROWSER_PATH 로 Edge/Chrome 위치 지정 가능)
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HANGUL = /[가-힣]/;
const norm = s => s.replace(/\s+/g, ' ').trim();
const keys = new Map();   // 키 → 출처
const add = (s, src) => {
  s = norm(s);
  if (!s || !HANGUL.test(s) || s.length > 160) return;
  if (/[{};=<>]|=>|\(\)|\$\{|\\n|^\/\/|^\/\*/.test(s.replace(/\{\d+\}/g, 'N'))) return;   // 코드 조각({0} 틀은 허용. '({0})' 가 빈 괄호 '()' 로 걸리지 않게 N 으로 바꿔 검사)
  if (/^[-–·•]\s/.test(s) || /^#/.test(s)) return;                   // 프롬프트 목록 줄
  if (!keys.has(s)) keys.set(s, src);
};

// 1·2) 정적 수집
const html = fs.readFileSync(path.join(ROOT, 'shell.html'), 'utf8');
const markup = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' ');
for (const m of markup.matchAll(/>([^<>]+)</g)) add(m[1].replace(/&amp;/g, '&').replace(/&nbsp;/g, ' '), 'html');
for (const m of markup.matchAll(/\b(?:placeholder|title|aria-label|alt)="([^"]+)"/g)) add(m[1], 'attr');
const PROMPT_FN = /(buildPrompt|PROMPT|prompt\s*=|systemInstruction|규격)/;
for (const block of html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)) {
  // /* i18n:off */ … /* i18n:on */ 사이는 화면 문구가 아니다(예: 인용문을 한국어 학술 양식으로 만드는 코드)
  const js = block[1].replace(/\/\* i18n:off \*\/[\s\S]*?\/\* i18n:on \*\//g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:\\'"])\/\/.*$/gm, '$1');
  for (const m of js.matchAll(/'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g)) {
    const raw = m[1] ?? m[2] ?? m[3] ?? '';
    if (raw !== raw.trim() || raw.length > 120) continue;            // 이어 붙이는 조각·긴 프롬프트
    const before = js.slice(Math.max(0, m.index - 200), m.index);
    if (PROMPT_FN.test(before.split('\n').slice(-3).join('\n'))) continue;
    add(raw.replace(/\\'/g, "'").replace(/\\"/g, '"'), 'js');
  }
}

// 3) 실행 중 수집
const BROWSER = process.env.BROWSER_PATH || [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
].find(p => fs.existsSync(p));
const PORT = +(process.env.I18N_PORT || 9345);
const profile = fs.mkdtempSync(path.join(process.env.TEMP || process.env.TMPDIR || '/tmp', 'unstolen-i18n-'));
const proc = BROWSER && spawn(BROWSER, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--no-first-run',
  '--no-default-browser-check', '--disable-extensions', '--remote-allow-origins=*', '--disable-gpu', '--window-size=1280,900', 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));

function grab() {   // 페이지 안에서 실행
  const SKIP = '.trans-box,.field-val,.gloss,.word-greek,textarea,script,style,noscript,[lang]:not(html),.memo-box,.cap-body,[data-noi18n]';
  const out = new Set(), H = /[가-힣]/;
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n; (n = tw.nextNode());) {
    const t = n.textContent; if (!H.test(t)) continue;
    const p = n.parentElement; if (!p || p.closest(SKIP)) continue;
    out.add(t);
  }
  document.querySelectorAll('[placeholder],[title],[aria-label],[alt]').forEach(e => {
    if (e.closest('[lang]:not(html)') && !e.matches('button,input,select')) return;
    ['placeholder', 'title', 'aria-label', 'alt'].forEach(a => { const v = e.getAttribute(a); if (v && H.test(v)) out.add(v); });
  });
  out.add(document.title);
  return [...out];
}
const STEPS = [
  'null', 'document.querySelectorAll("#view-hub .lang > .lang-head").forEach(h=>h.click()),null', 1200,
  'document.querySelectorAll("#view-hub .lang .lang > .lang-head").forEach(h=>h.click()),null', 1200,
  '[...document.querySelectorAll("#view-hub .shelf > .shelf-head")].filter((_, i) => i % 15 === 0).forEach(h=>h.click()),null', 1500,
  'document.getElementById("navMoreBtn")&&document.getElementById("navMoreBtn").click(),null', 500,
  'location.hash="#/iliad/1",null', 4000,
  '(()=>{const w=document.querySelector(".view.active .line-block:not(.dehyd) .greek-word");w&&w.click()})(),null', 900,
  'document.querySelectorAll(".view.active [id^=transToggle], .view.active [id^=myTransToggle]").forEach(b=>b.click()),null', 600,
  '(()=>{const b=document.querySelector(".view.active .cite-open");b&&b.click()})(),null', 800,
  'document.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape"})),null', 300,
  '(()=>{const b=document.querySelector(".view.active .sj-print-open");b&&b.click()})(),null', 900,
  'location.hash="#/matthew/5",null', 4000,
  '(()=>{const w=document.querySelector(".view.active .line-block:not(.dehyd) .greek-word");w&&w.click()})(),null', 900,
  'location.hash="#/genesis/1",null', 3500, 'location.hash="#/sanguo/1",null', 3500, 'location.hash="#/quijote/1",null', 3500,
  'typeof showView==="function"&&showView("view-vocab"),null', 1200,
  '(()=>{const b=document.getElementById("vocabQuizBtn");b&&b.click()})(),null', 900,
  'document.dispatchEvent(new KeyboardEvent("keydown",{key:"k",ctrlKey:true,metaKey:true})),null', 900,
  'document.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape"})),null', 300,
  '(()=>{const o=document.getElementById("aiOverlay");if(o){o.classList.add("show");o.querySelectorAll("button").forEach(b=>{if(/^(원문|코딩)$/.test(b.textContent.trim()))b.click()})}})(),null', 1200,
];

if (proc) {
  try {
    let wsUrl;
    for (let i = 0; i < 60 && !wsUrl; i++) {
      try { const p = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find(t => t.type === 'page'); if (p) wsUrl = p.webSocketDebuggerUrl; } catch (e) {}
      if (!wsUrl) await sleep(500);
    }
    const ws = new WebSocket(wsUrl); let id = 0; const pend = new Map();
    const send = (method, params = {}) => new Promise(res => { const i = ++id; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
    ws.addEventListener('message', ev => {
      const m = JSON.parse(ev.data);
      if (m.method === 'Page.javascriptDialogOpening') { add(m.params.message, 'dialog'); send('Page.handleJavaScriptDialog', { accept: false }); }
      if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
    });
    await new Promise(r => ws.addEventListener('open', r, { once: true }));
    const ev = async expr => (await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result?.result?.value;
    await send('Page.enable');
    await send('Page.navigate', { url: pathToFileURL(path.join(ROOT, 'shell.html')).href });
    for (let i = 0; i < 120; i++) { if (await ev('document.readyState') === 'complete') break; await sleep(250); }
    await sleep(2000);
    const runtime = new Set();
    for (const st of STEPS) {
      if (typeof st === 'number') { await sleep(st); continue; }
      try { await ev(st); } catch (e) {}
      await sleep(150);
      for (const t of (await ev('(' + grab.toString() + ')()')) || []) runtime.add(t);
    }
    // 숫자가 든 문구는 틀로 바꾼다
    for (const t0 of runtime) {
      const t = norm(t0); if (!t) continue;
      if (/\d/.test(t)) { let k = 0; add(t.replace(/(?<!\d)\d+(?:[.,:]\d+)*(?![\d인])/g, () => '{' + (k++) + '}'), 'runtime-tpl'); }
      else add(t, 'runtime');
    }
    ws.close();
  } finally { proc.kill(); await sleep(300); try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) {} }
} else console.warn('브라우저가 없어 화면 수집은 건너뜀(정적 수집만).');

// 합성 문구는 조각으로 나눈다(화면 번역기 sj-i18n-js 도 같은 규칙으로 조각을 찾는다):
//   "마태복음 {0}장 · 원문만" → "마태복음", "{0}장", "원문만" / "마태복음 {0}:{1}" → "마태복음"
// 한자가 든 문구(한문 편명·읽기)는 뺀다 — 다른 언어 화면에서는 한자만 두고 한글 독음은 숨긴다.
const CJK = /[\u3400-\u9fff\uf900-\ufaff]/, parts = new Set();
const put = t => { t = t.trim(); if (t && HANGUL.test(t) && !CJK.test(t)) parts.add(t); };
function dec(t) {
  if (t.includes(' · ')) { t.split(' · ').forEach(dec); return; }
  let m = /^(.+?) \{\d\}(장|권|편|회|막|칸타르)$/.exec(t); if (m) { put(m[1]); put('{0}' + m[2]); return; }
  m = /^(.+?) \{\d\}[:.]\{\d\}(?:[–-]\{\d\})?$/.exec(t); if (m) { put(m[1]); return; }
  m = /^(.+?) \{\d\}$/.exec(t); if (m && !/\{/.test(m[1])) { put(m[1]); return; }
  put(t);
}
[...keys.keys()].forEach(dec);
// 번역할 필요가 없는 것: 한문 편명의 한글 독음(READ·한문 목록), AI 규칙 문구("1) …"), 숫자만 다른 고정 문구("120회", "1부 52장")
const READS = new Set();
for (const m of html.matchAll(/\bREAD = \{([\s\S]*?)\};/g)) for (const q of m[1].matchAll(/"([^"]+)"/g)) READS.add(q[1]);
for (const t of [...parts]) {
  if (READS.has(t) || /^\d+\)\s/.test(t) || /^[\d{}:–.\s]+(장|권|회|부|편|막)( [\d{}]+(장|권))?$/.test(t)) parts.delete(t);
}
const list = [...parts].sort((a, b) => a.localeCompare(b, 'ko'));
fs.mkdirSync(path.join(ROOT, 'i18n'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'i18n', 'keys.json'), JSON.stringify(list, null, 0).replace(/","/g, '",\n"') + '\n');
const by = {}; for (const v of keys.values()) by[v] = (by[v] || 0) + 1;
console.log(`i18n/keys.json: ${list.length}개 (나누기 전 ${keys.size}개)`, by);
