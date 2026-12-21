// worker/sync-keys.js 를 shell.html 의 <script id="sj-sync-js"> 안 표시 사이에 그대로 복사한다(빌드 단계가 없어서).
// 키 규칙을 고치면: node scripts/sync_inline.mjs  →  npm test (두 사본이 같은지 검사함)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const START = '/* SYNC-KEYS-START (scripts/sync_inline.mjs 가 worker/sync-keys.js 에서 복사) */';
export const END = '/* SYNC-KEYS-END */';

export function inlineKeysCode() {
  return fs.readFileSync(path.join(ROOT, 'worker/sync-keys.js'), 'utf8').replace(/^export /gm, '').trim();
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const f = path.join(ROOT, 'shell.html');
  const s = fs.readFileSync(f, 'utf8');
  const a = s.indexOf(START), b = s.indexOf(END);
  if (a < 0 || b < a) { console.error('shell.html 에 SYNC-KEYS 표시가 없습니다'); process.exit(1); }
  const next = s.slice(0, a + START.length) + '\n' + inlineKeysCode() + '\n' + s.slice(b);
  if (next !== s) { fs.writeFileSync(f, next); console.log('shell.html 의 키 규칙을 갱신했습니다'); } else console.log('이미 같습니다');
}
