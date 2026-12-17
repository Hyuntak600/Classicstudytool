// 표지 그림 받기: img/covers/covers.js 에서 fetch 주소가 있는 책의 그림을 img/covers/ 에 받고 fetch 를 지운다.
// covers.html 에서 새 그림을 고르고 "covers.js 내려받기"로 파일을 바꾼 다음 실행한다.
//   node scripts/fetch_covers.mjs
// 위키미디어 공용 썸네일만, 퍼블릭 도메인·CC0만 받는다. 같은 이름 파일이 있으면 덮어쓴다(그림을 바꾼 경우).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILE = path.join(ROOT, 'img', 'covers', 'covers.js');
const UA = { 'User-Agent': 'CoverFetcher/1.0 (generic client)' };

const src = fs.readFileSync(FILE, 'utf8');
const i = src.indexOf('window.__COVERS = ');
if (i < 0) throw new Error('covers.js 형식이 다릅니다 (window.__COVERS = 가 없음)');
const head = src.slice(0, i), json = src.slice(i + 'window.__COVERS = '.length).trim().replace(/;\s*$/, '');
const covers = JSON.parse(json);

let got = 0, fail = 0;
for (const [id, c] of Object.entries(covers)) {
  if (!c.fetch) continue;
  if (!/^https:\/\/upload\.wikimedia\.org\//.test(c.fetch)) { console.log('건너뜀(위키미디어 주소 아님)', id, c.fetch); fail++; continue; }
  if (!/public domain|cc0/i.test(c.license || '')) { console.log('건너뜀(라이선스)', id, c.license); fail++; continue; }
  const out = path.join(ROOT, c.img);
  if (!out.startsWith(path.join(ROOT, 'img', 'covers'))) { console.log('건너뜀(저장 경로)', id, c.img); fail++; continue; }
  try {
    let r;
    for (const wait of [0, 10000, 30000, 60000]) {   // 429(요청 너무 많음)이면 기다렸다 다시
      if (wait) { console.log('  429, 기다림', wait / 1000 + '초'); await new Promise(z => setTimeout(z, wait)); }
      r = await fetch(c.fetch, { headers: UA });
      if (r.status !== 429) break;
    }
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const buf = Buffer.from(await r.arrayBuffer());
    fs.writeFileSync(out, buf);
    delete c.fetch; got++;
    console.log('받음', id, c.img, Math.round(buf.length / 1024) + 'KB');
  } catch (e) { console.log('실패', id, e.message); fail++; }
  await new Promise(r => setTimeout(r, 3000));   // 요청 제한(429) 피하기
}
fs.writeFileSync(FILE, head + 'window.__COVERS = ' + JSON.stringify(covers, null, 1) + ';\n');
console.log(`완료: 받음 ${got} · 못 받음 ${fail}`);
