// 화면 문구 사전 굽기: i18n/<언어>.json(한국어 원문 → 번역) → i18n/<언어>.js
// shell.html 머리의 sj-i18n-boot 가 <script src="i18n/<언어>.js"> 로 읽는다(첫 그리기 전, fetch 없이 file:// 에서도 동작).
// 쓰는 법: node scripts/i18n_build.mjs   (json 을 고친 뒤 다시 돌리고 .json·.js 를 같이 커밋)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'i18n');
const keys = JSON.parse(fs.readFileSync(path.join(dir, 'keys.json'), 'utf8'));
const files = fs.readdirSync(dir).filter(f => /^[a-z]{2}(-[A-Za-z]+)?\.json$/.test(f));
const ph = s => (s.match(/\{\d\}/g) || []).sort().join();

for (const f of files) {
  const lang = f.replace(/\.json$/, '');
  const d = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  const miss = keys.filter(k => !(k in d));
  for (const [k, v] of Object.entries(d)) {
    if (typeof v !== 'string') throw new Error(`${lang}: 값이 문자열이 아님 — ${k}`);
    if (ph(k) !== ph(v)) throw new Error(`${lang}: 자리표시 {n} 이 다름 — ${k} → ${v}`);
  }
  const body = JSON.stringify(d);   // ES2019부터 문자열 안 U+2028·2029 허용
  fs.writeFileSync(path.join(dir, lang + '.js'),
    `/* 자동 생성: scripts/i18n_build.mjs (원본 i18n/${f}) */\nwindow.__I18N=window.__I18N||{};window.__I18N[${JSON.stringify(lang)}]=${body};\n`);
  console.log(`${lang}.js  ${Object.keys(d).length}개` + (miss.length ? `  (빠진 키 ${miss.length})` : ''));
}

// 행 머리 표기의 작품 이름(예: 정사삼국지)이 사전마다 있는지 — 없으면 다른 언어 화면에 한국어가 남는다
const { checkRefI18n } = await import('./check_ref_i18n.mjs');
const rc = checkRefI18n();
if (rc.bad.length) { console.error('⚠ 사전에 없는 행 머리 작품 이름:\n  ' + rc.bad.join('\n  ')); process.exitCode = 1; }
else console.log(`행 머리 작품 이름 ${rc.count}개: 모든 언어에 있음`);
const { checkPanelI18n } = await import('./check_ref_i18n.mjs');
const pc = checkPanelI18n();
if (pc.bad.length) { console.error('⚠ 사전에 없는 단어 정보 창 문구(칸 이름·칩):\n  ' + pc.bad.join('\n  ')); process.exitCode = 1; }
else console.log(`단어 정보 창 문구 ${pc.count}개: 모든 언어에 있음`);
