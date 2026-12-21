// srs/config.js + srs/model.js 를 shell.html 의 <script id="sj-srs-js"> 안 표시 사이에 그대로 복사한다(빌드 단계가 없어서).
// 점수 설정·계산을 고치면: node scripts/srs_inline.mjs  →  npm test (두 사본이 같은지 검사함)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const START = '/* SRS-MODEL-START (scripts/srs_inline.mjs 가 srs/config.js·srs/model.js 에서 복사) */';
export const END = '/* SRS-MODEL-END */';

export function inlineSrsCode() {
  const strip = f => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n')
    .replace(/^import .*$/gm, '').replace(/^export /gm, '').trim();
  return strip('srs/config.js') + '\n\n' + strip('srs/model.js');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const f = path.join(ROOT, 'shell.html');
  const s = fs.readFileSync(f, 'utf8');
  const a = s.indexOf(START), b = s.indexOf(END);
  if (a < 0 || b < a) { console.error('shell.html 에 SRS-MODEL 표시가 없습니다'); process.exit(1); }
  const nl = s.includes('\r\n') ? '\r\n' : '\n';
  const next = s.slice(0, a + START.length) + nl + inlineSrsCode().replace(/\n/g, nl) + nl + s.slice(b);
  if (next !== s) { fs.writeFileSync(f, next); console.log('shell.html 의 점수 계산을 갱신했습니다'); } else console.log('이미 같습니다');
}
