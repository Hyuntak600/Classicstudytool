#!/usr/bin/env node
/* 빠른 검색(⌘K)용 작품별 색인: data/<언어>/<작품>/_search.js
   앱은 검색할 때 원문·해설 파일(일리아스만 140MB) 대신 이 색인만 읽는다. 색인이 없으면(로컬 개발 등) 예전처럼 원문을 읽는다.
     node scripts/build_search_index.mjs [--out=public]     (기본: 저장소의 data/ 옆에 쓴다. build_public.mjs 는 public/ 에 쓴다)
   - 장 파일(data-lines*.js)이 묶음(data-book*.js)보다 우선, 'delta:' 장 파일은 묶음 위에 ref 기준으로 덮어쓴다(앱의 loadChapterScript 와 같은 규칙)
   - 한 행 = [ref, 번역, 원문(낱말을 이은 것), 덧붙일 검색어(원형·뜻 — 원문·번역에 이미 있는 것은 뺌)]
   - 정규화는 앱의 qsNorm 과 같다(NFD → 결합 부호·히브리어 점 제거 → 소문자). 원문·번역은 화면에 보여 줄 글자라 그대로 둔다 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const norm = t => String(t || '').normalize('NFD').replace(/[̀-֑ͯ-ׇ]/g, '').toLowerCase();
const CJK = /[㐀-鿿豈-﫿]/;
const lineNo = ref => { const m = /(\d+)\D*$/.exec(String(ref || '')); return m ? +m[1] : 0; };

// 실행 맥락은 작품마다 하나만 만들어 다시 쓴다(파일마다 새로 만들면 수천 개가 쌓여 메모리·GC 때문에 수십 분 걸렸다)
function runFile(ctx, file, raw) {
  ctx.window.__RAW_CHAPTER_DATA = raw;
  vm.runInContext(fs.readFileSync(file, 'utf8'), ctx, { filename: file });
  ctx.window.__RAW_CHAPTER_DATA = null;
}

function rowOf(r) {
  const w = Array.isArray(r.words) ? r.words : [], gs = w.map(x => x && x.g || '').filter(Boolean);
  const text = gs.join(gs.some(g => CJK.test(g)) ? '' : ' ');
  const trans = String(r.trans || '').trim(), base = norm(text + ' ' + trans), long = base.length > 1500, seen = new Set(), extra = [];
  for (const x of w) {
    if (!x) continue;
    // 원형은 첫 낱말만(사전 표제 'μηνις, μηνιδος, η' → μηνις), 영어 뜻은 괄호를 뺀다. 한국어 뜻은 번역과 겹쳐 뺀다(색인이 40% 줄어듦)
    const lem = String(x.lemma || '').split(/[,(（/;]|\s-/)[0];
    for (const v of [lem, String(x.gloss_en || '').replace(/\([^)]*\)/g, '')]) {
      const s = norm(v).replace(/\s+/g, ' ').trim();
      if (!s || s.length > 60 || seen.has(s) || (long ? false : base.includes(s))) continue;   // 긴 문단(삼국사기 등)은 겹침 검사를 건너뛴다(낱말 수 × 문단 길이라 몇 분씩 걸렸다)
      seen.add(s); extra.push(s);
    }
  }
  return [r.ref || '', trans, text, extra.join(' ')];
}

export function buildSearchIndex({ root = ROOT, out = root, log = console.log, only = '' } = {}) {
  const DATA = path.join(root, 'data');
  let works = 0, rows = 0, bytes = 0;
  for (const lang of fs.readdirSync(DATA)) {
    const ld = path.join(DATA, lang); if (!fs.statSync(ld).isDirectory() || lang === 'lexicons' || lang === 'trans') continue;
    for (const work of fs.readdirSync(ld)) {
      const wd = path.join(ld, work); if ((only && lang + '/' + work !== only) || !fs.statSync(wd).isDirectory()) continue;
      const files = fs.readdirSync(wd).filter(f => /^data-(book|lines)[A-Za-z]+\d*\.js$/.test(f));
      if (!files.length) continue;
      const bookRaw = {}, idx = {}, win = {}; win.window = win; const ctx = vm.createContext({ window: win });
      for (const f of files.filter(f => f.startsWith('data-book'))) runFile(ctx, path.join(wd, f), bookRaw);
      for (const f of files.filter(f => f.startsWith('data-lines'))) {
        const one = {}; try { runFile(ctx, path.join(wd, f), one); } catch (e) { log('  건너뜀 ' + lang + '/' + work + '/' + f + ': ' + e.message); continue; }
        for (const [k, v] of Object.entries(one)) {
          if (k.startsWith('delta:') || !Array.isArray(v)) continue;
          if (one['delta:' + k] && Array.isArray(bookRaw[k])) {   // 변경분만 있는 장 파일
            const m = new Map(bookRaw[k].map(r => [r.ref, r])); v.forEach(r => m.set(r.ref, r));
            idx[k] = Array.from(m.values()).sort((x, y) => lineNo(x.ref) - lineNo(y.ref)).map(rowOf);
          } else idx[k] = v.map(rowOf);   // 바로 색인 행으로 바꾸고 원본은 버린다
          rows += idx[k].length;
        }
      }
      for (const [k, v] of Object.entries(bookRaw)) { if (!idx[k] && /^data-lines/.test(k) && Array.isArray(v)) { idx[k] = v.map(rowOf); rows += v.length; } }
      if (!Object.keys(idx).length) continue;
      const id = lang + '/' + work;
      const body = '/* node scripts/build_search_index.mjs 로 만든 검색 색인. 손으로 고치지 않는다 */\n(window.__SJ_SEARCH=window.__SJ_SEARCH||{})[' + JSON.stringify(id) + ']=' + JSON.stringify(idx) + ';\n';
      const dest = path.join(out, 'data', lang, work, '_search.js');
      fs.mkdirSync(path.dirname(dest), { recursive: true }); fs.writeFileSync(dest, body);
      works++; bytes += Buffer.byteLength(body);
    }
  }
  log('검색 색인: 작품 ' + works + '개, ' + rows + '행, ' + (bytes / 1e6).toFixed(1) + 'MB');
  return { works, rows, bytes };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const o = (process.argv.find(a => a.startsWith('--out=')) || '').slice(6);
  const only = (process.argv.find(a => a.startsWith('--only=')) || '').slice(7);   // 예: --only=greek/iliad
  buildSearchIndex({ out: o ? path.resolve(ROOT, o) : ROOT, only });
}
