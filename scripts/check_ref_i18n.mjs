// 행 머리 표기(예: "정사삼국지 1권.1")의 작품 이름이 모든 화면 언어 사전에 있는지 검사한다.
// 사전에 없으면 영어 등 화면에서 "정사삼국지 Book 1.1" 처럼 한국어가 그대로 남는다(2026-12-18 고침).
// 쓰는 법: node scripts/check_ref_i18n.mjs  (i18n_build.mjs 도 끝에 부른다)
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export function checkRefI18n() {
  const html = fs.readFileSync(path.join(root, 'shell.html'), 'utf8');
  const grab = name => {
    const m = new RegExp('const ' + name + ' = \\[').exec(html);
    if (!m) throw new Error('shell.html 에서 ' + name + ' 를 못 찾음');
    const src = html.slice(m.index + m[0].length - 1, html.indexOf('];\n', m.index) + 1);   // '[' 부터 그 배열을 닫는 '];' 까지
    return vm.runInNewContext('(' + src + ')', {});
  };
  const names = new Set(), H = /[가-힣]/;
  for (const w of [...grab('HAN_WORKS'), ...grab('ROM_WORKS')]) if (w.ref && H.test(w.ref)) names.add(w.ref.trim());
  for (const b of [...grab('HEB_BOOKS'), ...grab('GNT_BOOKS')]) if (b.label && H.test(b.label)) names.add(b.label.trim());
  const fm = /var REF_FMT = \{([^\n]*)\};/.exec(html);
  if (fm) for (const m of fm[1].matchAll(/\['([^']+)'/g)) if (H.test(m[1])) names.add(m[1].trim());
  const dir = path.join(root, 'i18n'), bad = [];
  for (const f of fs.readdirSync(dir).filter(f => /^[a-z]{2}(-[A-Za-z]+)?\.json$/.test(f))) {
    const d = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    const miss = [...names].filter(n => !(n in d) || H.test(d[n]));
    if (miss.length) bad.push(f.replace('.json', '') + ': ' + miss.join(', '));
  }
  return { count: names.size, bad };
}
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const r = checkRefI18n();
  console.log(`행 머리 작품 이름 ${r.count}개 검사`);
  if (r.bad.length) { console.error('사전에 없는 행 머리 이름:\n  ' + r.bad.join('\n  ')); process.exit(1); }
  console.log('모든 언어 사전에 있음');
}
