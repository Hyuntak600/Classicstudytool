// 장 읽기(shell.html 의 loadChapterScript): 원문 묶음(data-book)이 다른 권 칸을 원문만 있는 행으로 채워도, 그 권을 열면 장 파일(번역·해설)을 읽어야 한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHELL = fs.readFileSync(path.join(ROOT, 'shell.html'), 'utf8');
const cut = (from, to) => { const a = SHELL.indexOf(from), b = SHELL.indexOf(to, a); assert.ok(a >= 0 && b > a, from + ' 를 shell.html 에서 찾지 못함'); return SHELL.slice(a, b); };
const CODE = 'const __chapterScriptPromises = {};\n' + cut('// 원문만 있는 작품·성경은', '\nfunction loadScriptFile(fileId)')
  + cut('\nfunction loadScriptFile(fileId)', '\n/* ------------------------------------------------------------') + '\n' + cut('function refLineNo(ref)', '\n');

// fetch 는 저장소의 실제 data 파일을 읽고, <script> 를 붙이면 바로 실행한다
function make(dirs) {
  const ctx = { location: { protocol: 'https:' }, SJ_f: s => s };
  ctx.window = ctx;
  const urlOf = id => { const name = id.replace(/^data-(lines|book)/, '').replace(/\d+$/, ''); return 'data/' + dirs[name] + '/' + id + '.js'; };
  ctx.resolveDataUrl = urlOf;
  ctx.fetched = [];
  ctx.fetch = async url => {
    ctx.fetched.push(url);
    const file = path.join(ROOT, url);
    return fs.existsSync(file) ? { ok: true, status: 200, text: async () => fs.readFileSync(file, 'utf8') } : { ok: false, status: 404, text: async () => '' };
  };
  ctx.document = {
    createElement: () => ({}),
    head: { appendChild: s => { if (s.textContent !== undefined) vm.runInContext(s.textContent, ctx); else queueMicrotask(() => s.onerror()); } }
  };
  ctx.HEB_BOOKS = [];
  ctx.GNT_BOOKS = Object.keys(dirs).map(name => ({ name }));
  vm.createContext(ctx); vm.runInContext(CODE, ctx);
  return ctx;
}
// [번역 있는 행 수, 풀이(단어 정보) 있는 단어 수]
const filled = rows => [rows.filter(r => r.trans).length, rows.reduce((n, r) => n + r.words.filter(w => w.pos || w.lemma).length, 0)];

for (const [name, dir, count] of [['Republic', 'greek/republic', 4], ['Herodotus', 'greek/herodotus', 9], ['Odyssey', 'greek/odyssey', 8]]) {
  test(name + ': 새로고침 없이 권을 넘겨도 번역과 풀이가 남는다', async () => {
    const alone = [];   // 새로 열었을 때의 번역 행 수
    for (let n = 1; n <= count; n++) alone.push(filled(await make({ [name]: dir }).loadChapterScript('data-lines' + name + n)));
    assert.ok(alone.every(([t, w]) => t > 0 && w > 0), '번역과 풀이가 있는 권이어야 함: ' + JSON.stringify(alone));
    const page = make({ [name]: dir }), together = [];
    for (let n = 1; n <= count; n++) together.push(filled(await page.loadChapterScript('data-lines' + name + n)));
    assert.deepEqual(together, alone);
    // 한 번 읽은 권은 다시 받지 않는다
    const before = page.fetched.length;
    await page.loadChapterScript('data-lines' + name + '2');
    assert.equal(page.fetched.length, before);
  });
}

test('장 파일이 없는 권은 묶음의 원문을 그대로 쓴다', async () => {
  const dir = fs.mkdtempSync(path.join(ROOT, 'tests', '.tmp-chapter-'));
  try {
    const rel = path.relative(path.join(ROOT, 'data'), dir).split(path.sep).join('/');
    fs.writeFileSync(path.join(dir, 'data-bookTmp.js'), "window.__RAW_CHAPTER_DATA = window.__RAW_CHAPTER_DATA || {};\n(function (d) {\nd['data-linesTmp1'] = d['data-linesTmp1'] || [{\"ref\":\"T 1.1\",\"trans\":\"\"}];\nd['data-linesTmp2'] = d['data-linesTmp2'] || [{\"ref\":\"T 2.1\",\"trans\":\"\"}];\nd['data-bookTmp'] = true;\n})(window.__RAW_CHAPTER_DATA);\n");
    const page = make({ Tmp: rel });
    assert.equal((await page.loadChapterScript('data-linesTmp1'))[0].ref, 'T 1.1');
    assert.equal((await page.loadChapterScript('data-linesTmp2'))[0].ref, 'T 2.1');
    assert.equal((await page.loadChapterScript('data-linesTmp2'))[0].ref, 'T 2.1');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
