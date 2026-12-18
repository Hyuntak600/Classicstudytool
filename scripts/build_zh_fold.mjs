// 간체·번체를 같이 찾기 위한 글자 대응표(data/zh-fold.js)를 만든다.
// 출처: OpenCC(Open Chinese Convert, BYVoid 외) data/dictionary/TSCharacters.txt — Apache License 2.0
//   https://github.com/BYVoid/OpenCC  (라이선스 전문: licenses/OpenCC-LICENSE.txt, 배포본에도 같이 올림)
// 바꾼 것: 번체(이체자 포함) → 간체 첫 번째 값만 남겨 "번체간체번체간체…" 한 줄로 줄였다. 글자가 같은 쌍은 뺐다.
//
//   node scripts/build_zh_fold.mjs <TSCharacters.txt 가 있는 폴더>
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
const dir = process.argv[2];
if (!dir) { console.error('사용법: node scripts/build_zh_fold.mjs <폴더>'); process.exit(1); }
const src = fs.readFileSync(path.join(dir, 'TSCharacters.txt'), 'utf8');
const sha = crypto.createHash('sha256').update(src).digest('hex');
let out = '', n = 0;
for (const line of src.split('\n')) {
  if (!line || line[0] === '#') continue;
  const [t, v] = line.split('\t'); if (!t || !v) continue;
  const s = v.split(' ')[0];
  if ([...t].length !== 1 || [...s].length !== 1 || t === s) continue;
  out += t + s; n++;
}
const head = `/* 간체·번체 검색 대응표 (scripts/build_zh_fold.mjs 로 만듦)
   출처: OpenCC — Open Chinese Convert (https://github.com/BYVoid/OpenCC), data/dictionary/TSCharacters.txt
   라이선스: Apache License 2.0 — 전문은 licenses/OpenCC-LICENSE.txt
   받은 날: ${new Date().toISOString().slice(0, 10)} (master), 원본 sha256 ${sha}
   바꾼 것: 번체(이체자 포함)마다 간체 첫 번째 값만 남겨 두 글자씩 이어 붙였다(${n}쌍). */\n`;
fs.writeFileSync(path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'data', 'zh-fold.js'), head + 'window.__SJ_ZHFOLD=' + JSON.stringify(out) + ';\n');
console.log('data/zh-fold.js', n, '쌍');
