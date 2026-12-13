#!/usr/bin/env node
/**
 * 배포 전 점검 (읽기 전용). 값은 고치지 않고 빠진 항목만 목록으로 보여준다.
 *   node scripts/pre_deploy_check.mjs
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const read = (f) => { try { return fs.readFileSync(path.join(ROOT, f), 'utf8'); } catch { return null; } };
const issues = [];
const ok = [];

// 1. 필수 파일
for (const f of ['sitemap.xml', 'robots.txt', 'sw.js', 'manifest.json', 'about.html', 'privacy.html', 'contact.html']) {
  (read(f) === null ? issues : ok).push(read(f) === null ? `파일 없음: ${f}` : `파일 있음: ${f}`);
}

// 2. shell.html CFG 값
const shell = read('shell.html') || '';
const kofi = /kofi:\s*'([^']*)'/.exec(shell);
const tag = /amazonTag:\s*'([^']*)'/.exec(shell);
if (!kofi) issues.push('shell.html: CFG.kofi 항목을 찾지 못함');
else if (kofi[1].includes('YOUR')) issues.push(`CFG.kofi 미입력: ${kofi[1]}`);
else ok.push('CFG.kofi 입력됨');
if (!tag) issues.push('shell.html: CFG.amazonTag 항목을 찾지 못함');
else if (tag[1].includes('YOUR')) issues.push(`CFG.amazonTag 미입력: ${tag[1]} (Amazon Associates 가입 가능 여부 확인 필요)`);
else ok.push('CFG.amazonTag 입력됨');

// 3. contact.html 이메일
const contact = read('contact.html') || '';
const placeholderMail = (contact.match(/YOUR_EMAIL@example\.com/g) || []).length;
if (placeholderMail) issues.push(`contact.html: 임시 이메일 ${placeholderMail}곳 (YOUR_EMAIL@example.com)`);
else ok.push('contact.html 이메일 입력됨');

// 4. about.html 확인 칸
const about = read('about.html') || '';
const todos = (about.match(/class="todo"/g) || []).length;
if (todos) issues.push(`about.html: 확인 필요 칸(todo) ${todos}곳 — 사용한 판본을 직접 확인해 채워야 함`);
else ok.push('about.html 확인 필요 칸 없음');

// 5. 전체 placeholder 잔존
for (const f of ['shell.html', 'about.html', 'privacy.html', 'contact.html', 'index.html']) {
  const s = read(f) || '';
  const n = (s.match(/YOUR_[A-Z_]+|example\.com/g) || []).length;
  if (n) issues.push(`${f}: 임시 값(YOUR_/example.com) ${n}곳`);
}

// 6. sitemap/robots 내용 점검 (있을 때)
const robots = read('robots.txt');
if (robots !== null && !/Sitemap:/i.test(robots)) issues.push('robots.txt: Sitemap 줄 없음');

console.log('== 배포 점검 결과 ==');
if (issues.length === 0) console.log('미입력 항목 없음. 배포 점검 통과.');
else {
  console.log(`미완료 ${issues.length}건:`);
  issues.forEach((x, i) => console.log(`  ${i + 1}. ${x}`));
}
console.log(`\n통과 ${ok.length}건:`);
ok.forEach((x) => console.log(`  - ${x}`));
process.exit(issues.length ? 1 : 0);
