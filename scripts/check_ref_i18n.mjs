// 행 머리 표기(예: "정사삼국지 1권.1")의 작품 이름이 모든 화면 언어 사전에 있는지 검사한다.
// 사전에 없으면 영어 등 화면에서 "정사삼국지 Book 1.1" 처럼 한국어가 그대로 남는다(2026-12-18 고침).
// 쓰는 법: node scripts/check_ref_i18n.mjs  (i18n_build.mjs 도 끝에 부른다)
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export function checkRefI18n() {
  const html = fs.readFileSync(path.join(root, 'shell.html'), 'utf8').replace(/\r\n/g, '\n');   // core.autocrlf=true 로 풀린 작업 사본(CRLF)도 읽게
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
// 단어 정보 창의 칸 이름·품사·형태 분석 칩도 같은 식으로 검사한다(2026-12-18: 포르투갈어 화면에 '니팔'·'와이크톨' 등이 한국어로 남았음).
// 칩은 사전 키 'g·<이름>', 주요형 칸은 'pp·<이름>', 칸 제목은 이름 그대로 찾는다.
export function checkPanelI18n() {
  const html = fs.readFileSync(path.join(root, 'shell.html'), 'utf8'), H = /[가-힣]/;
  const grab = name => {
    const i = html.indexOf('var ' + name + ' = '); if (i < 0) throw new Error('shell.html 에서 ' + name + ' 를 못 찾음');
    const st = i + ('var ' + name + ' = ').length, open = html[st], close = open === '[' ? ']' : '}';
    let depth = 0, j = st;
    for (; j < html.length; j++) { const c = html[j]; if (c === "'") { j = html.indexOf("'", j + 1); continue; } if (c === open) depth++; else if (c === close && --depth === 0) break; }
    return vm.runInNewContext('(' + html.slice(st, j + 1) + ')', {});
  };
  const keys = new Set(), flat = v => Array.isArray(v) ? v : Object.values(v).flatMap(flat);
  for (const t of [...flat(grab('GR_POS')), ...flat(grab('GR_SETS')), ...grab('GR_PERS'), ...grab('LZH_ROLES')]) if (H.test(t)) keys.add('g·' + t);
  for (const t of flat(grab('PP_SLOTS'))) if (H.test(t)) keys.add('pp·' + t);
  for (const t of flat(grab('FILL_FIELDS'))) if (typeof t === 'string' && H.test(t)) keys.add(t);
  for (const t of ['주요형', '어근', '예: 명사 → 동사', '여기에 직접 적어 보세요', '내 메모', 'AI 해설', '직접 채우기', '서재', '서재로']) keys.add(t);
  const dir = path.join(root, 'i18n'), bad = [];
  for (const f of fs.readdirSync(dir).filter(f => /^[a-z]{2}(-[A-Za-z]+)?\.json$/.test(f))) {
    const d = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    const miss = [...keys].filter(n => !(n in d) || H.test(d[n]));
    if (miss.length) bad.push(f.replace('.json', '') + ': ' + miss.join(', '));
  }
  return { count: keys.size, bad };
}
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const p = checkPanelI18n();
  console.log(`단어 정보 창 문구 ${p.count}개 검사`);
  if (p.bad.length) { console.error('사전에 없는 단어 정보 창 문구:\n  ' + p.bad.join('\n  ')); process.exitCode = 1; }
  const r = checkRefI18n();
  console.log(`행 머리 작품 이름 ${r.count}개 검사`);
  if (r.bad.length) { console.error('사전에 없는 행 머리 이름:\n  ' + r.bad.join('\n  ')); process.exit(1); }
  console.log('모든 언어 사전에 있음');
}
