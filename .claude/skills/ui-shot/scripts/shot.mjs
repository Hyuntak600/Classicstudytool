// 헤드리스 Edge(CDP)로 shell.html 화면을 찍는다. 사용: node shot.mjs <plan.json> <outDir>
// 환경변수: EDGE_PATH(Edge 위치), SHOT_PORT(기본 9333), SHOT_URL(다른 페이지를 찍을 때)
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
const [planFile, outDir] = process.argv.slice(2);
const plan = JSON.parse(fs.readFileSync(planFile, 'utf8'));
const EDGE = process.env.EDGE_PATH || ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(p => fs.existsSync(p));
const PORT = +(process.env.SHOT_PORT || 9333);
const profile = path.join(process.env.TEMP || process.env.TMPDIR || '/tmp', 'unstolen-shot-profile');
// 저장소 뿌리 = 이 파일에서 네 단계 위(.claude/skills/ui-shot/scripts)
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const URL = process.env.SHOT_URL || pathToFileURL(path.join(ROOT, 'shell.html')).href;
const proc = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--hide-scrollbars', '--remote-allow-origins=*', '--disable-gpu', 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pageWs, browserWs, lastErr;
for (let i = 0; i < 60 && !pageWs; i++) {
  try {
    const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
    const p = list.find(t => t.type === 'page'); if (p) pageWs = p.webSocketDebuggerUrl;
    browserWs = (await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json()).webSocketDebuggerUrl;
  } catch (e) { lastErr = e; }
  if (!pageWs) await sleep(500);
}
if (!pageWs) { proc.kill(); throw new Error('devtools not reachable: ' + (lastErr && (lastErr.cause?.code || lastErr.message))); }
function client(url) {
  const ws = new WebSocket(url); let id = 0; const pend = new Map();
  ws.addEventListener('message', ev => {
    const m = JSON.parse(ev.data);
    if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails; console.log('  [page error] ' + ((d.exception && d.exception.description) || d.text).split('\n')[0] + ' @' + d.lineNumber); }
    if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
  });
  const ready = new Promise(r => ws.addEventListener('open', r, { once: true }));
  const send = (method, params = {}) => new Promise(res => { const i = ++id; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
  return { ws, ready, send };
}
const pg = client(pageWs); await pg.ready;
await pg.send('Page.enable'); await pg.send('Runtime.enable');
const ev = async expr => (await pg.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result?.result?.value;
for (const s of plan) {
  await pg.send('Emulation.setDeviceMetricsOverride', { width: s.w, height: s.h, deviceScaleFactor: s.dsf || 1, mobile: !!s.mobile });
  // 기본은 이 PC 설정(애니메이션 효과 꺼짐 → reduce). motion:"full"이면 동작 켜진 일반 사용자 환경을 흉내
  const rm = s.reducedMotion ? 'reduce' : s.motion === 'full' ? 'no-preference' : null;
  await pg.send('Emulation.setEmulatedMedia', { features: rm ? [{ name: 'prefers-reduced-motion', value: rm }] : [] });
  await pg.send('Emulation.setCPUThrottlingRate', { rate: s.cpu || 1 });   // cpu: 4 = 중급 휴대폰 흉내
  if (!s.noNav) {
    await pg.send('Page.navigate', { url: URL + (s.hash || '') });
    for (let i = 0; i < 80; i++) { if (await ev('document.readyState') === 'complete') break; await sleep(150); }
    await ev('document.fonts.ready.then(()=>1)');
    await sleep(s.settle ?? 1600);
  }
  for (const a of s.actions || []) {
    if (typeof a === 'number') { await sleep(a); continue; }
    const r = await ev(a); if (r !== undefined && r !== null) console.log(`  [${s.name}] ${String(r).slice(0, +(process.env.SHOT_MAX||300))}`);
  }
  const m = await pg.send('Page.getLayoutMetrics');
  const cs = m.result.cssContentSize || m.result.contentSize;
  const height = s.full ? Math.min(Math.ceil(cs.height), s.maxH || 3600) : s.h;
  const clip = s.clip || { x: 0, y: s.y || 0, width: s.w, height };
  // 전체 캡처는 문서 좌표, 화면 캡처(full:false)는 지금 스크롤된 화면 그대로
  const shot = s.full || s.clip
    ? await pg.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { ...clip, scale: 1 } })
    : await pg.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  fs.writeFileSync(path.join(outDir, s.name + '.png'), Buffer.from(shot.result.data, 'base64'));
  console.log(`saved ${s.name}.png ${clip.width}x${clip.height} (content ${Math.ceil(cs.width)}x${Math.ceil(cs.height)})`);
}
try { const b = client(browserWs); await b.ready; await Promise.race([b.send('Browser.close'), sleep(1500)]); } catch {}
await sleep(400); try { proc.kill(); } catch {}
process.exit(0);
