#!/usr/bin/env node
/**
 * 서재(Seojae) 추가 과금 A$0 직접 채우기 헬퍼 (scripts/direct_fill.mjs)
 * ----------------------------------------------------------------------------
 * Claude Code (VS Code) 또는 Antigravity가 외부 유료 API 호출 없이
 * 자체 구독/무료 할당량만으로 초압축 JSON 분석을 생성·검증·저장·푸시할 수 있게 돕는 도구.
 *
 * 특징:
 * - 유료 외부 API 호출 0회 (비용 A$0)
 * - 1줄 압축 단축 키(r,t,w / g,p,l,pp,pa,k,e,s,b,et) + "@" 마스터 렉시콘(7,195어) 치환
 *   + 그리스어 45어군 고정 기능어 3키(g,k,s) 자동 채움 -> AI 출력 토큰 4~5배 절감!
 * - master_builder.mjs의 5단계 검증(validateRow) + node --check + Atomic Write 100% 공유
 * - 권(Book) 완료 시 자동 git commit & push (--push / --push-on-book)
 *
 * 사용법:
 *   1) 다음 미완성 N행 + 마스터 사전 힌트 추출:
 *      node scripts/direct_fill.mjs --next --work=odyssey --limit=20
 *      node scripts/direct_fill.mjs --next --work=odyssey --book=2 --limit=20
 *   2) AI가 생성한 초압축 JSON 적용·검증·저장:
 *      node scripts/direct_fill.mjs --apply=/tmp/chunk.json --work=odyssey --book=2 --push-on-book
 *      cat chunk.json | node scripts/direct_fill.mjs --apply=- --work=odyssey --book=2 --push
 *   3) 작품별 잔여 행 요약:
 *      node scripts/direct_fill.mjs --summary --work=odyssey
 */

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  loadShellMetadata,
  loadChapterState,
  saveChapterState,
  isRowCoded,
  validateRow,
  expandCompactRow,
  extractJsonFromText,
  lookupFixedGreekFunctionWord,
  getExternalGreekLexicon,
  normalizeGreekSurface,
} from './master_builder.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

function parseArgs(argv) {
  const opts = {
    next: false,
    apply: '',
    summary: false,
    work: 'odyssey',
    book: null,
    limit: 20,
    push: false,
    pushOnBook: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => (i + 1 < argv.length ? argv[++i] : '');
    if (a === '--help' || a === '-h') opts.help = true;
    else if (a === '--next') opts.next = true;
    else if (a === '--summary') opts.summary = true;
    else if (a === '--push') opts.push = true;
    else if (a === '--push-on-book') opts.pushOnBook = true;
    else if (a.startsWith('--from=')) opts.from = parseInt(a.slice(7), 10) || 0;   // 이 행 번호부터(시험 지정 범위만 먼저 채울 때)
    else if (a.startsWith('--to=')) opts.to = parseInt(a.slice(5), 10) || 0;     // 이 행 번호까지
    else if (a.startsWith('--apply=')) opts.apply = a.slice(8).trim();
    else if (a === '--apply') opts.apply = next().trim();
    else if (a.startsWith('--work=')) opts.work = a.slice(7).trim().toLowerCase();
    else if (a === '--work' || a === '-w') opts.work = next().trim().toLowerCase();
    else if (a.startsWith('--book=')) opts.book = parseInt(a.slice(7), 10) || null;
    else if (a === '--book' || a === '-b') opts.book = parseInt(next(), 10) || null;
    else if (a.startsWith('--limit=')) opts.limit = Math.max(1, parseInt(a.slice(8), 10) || 20);
    else if (a === '--limit' || a === '-l') opts.limit = Math.max(1, parseInt(next(), 10) || 20);
    else {
      console.error(`[오류] 알 수 없는 옵션: ${a}`);
      process.exit(1);
    }
  }
  return opts;
}

function findNextIncompleteBook(meta, work, requestedBook) {
  if (requestedBook) {
    const st = loadChapterState(meta, work, requestedBook);
    const pending = st.rows.filter(r => !isRowCoded(r));
    return { book: requestedBook, state: st, pending };
  }
  for (let b = 1; b <= work.bookCount; b++) {
    const st = loadChapterState(meta, work, b);
    const pending = st.rows.filter(r => !isRowCoded(r));
    if (pending.length > 0) {
      return { book: b, state: st, pending };
    }
  }
  return null;
}

function runSummary(meta, work) {
  let total = 0;
  let coded = 0;
  const incomplete = [];
  for (let b = 1; b <= work.bookCount; b++) {
    const st = loadChapterState(meta, work, b);
    total += st.rows.length;
    const c = st.rows.filter(isRowCoded).length;
    coded += c;
    const rem = st.rows.length - c;
    if (rem > 0) incomplete.push(`${b}${work.unit}(${c}/${st.rows.length}, 남음 ${rem})`);
  }
  const pct = total ? ((coded / total) * 100).toFixed(1) : '0.0';
  console.log(`[${work.key}] ${work.label} (${work.langGroup}): 완성 ${coded}/${total} (${pct}%) | 남음 ${total - coded}행`);
  if (incomplete.length > 0) {
    console.log(`  미완성 권/장(상위 8개): ${incomplete.slice(0, 8).join(', ')}${incomplete.length > 8 ? ` 외 ${incomplete.length - 8}개` : ''}`);
  } else {
    console.log('  [✓전권 100% 완료!]');
  }
}

function runNext(meta, work, opts) {
  const found = findNextIncompleteBook(meta, work, opts.book);
  if (!found || found.pending.length === 0) {
    console.log(`[완료] ${work.label}${opts.book ? ` ${opts.book}${work.unit}` : ' 전권'}에 남은 미완성 행이 없습니다!`);
    return;
  }
  const { book, state, pending } = found;
  const codedCount = state.rows.length - pending.length;
  const inRange = r => { const n = parseInt(String(r.ref || r.r || '').match(/(\d+)\s*$/)?.[1] || '0', 10); return (!opts.from || n >= opts.from) && (!opts.to || n <= opts.to); };
  const slice = pending.filter(inRange).slice(0, opts.limit);
  const isPunctOnly = s => /^[\p{P}\p{S}\s]+$/u.test(String(s || '').trim());

  const allGreekTokens = [];
  const lineLines = slice.map(r => {
    const rawTokens = Array.isArray(r.words) ? r.words.map(w => w.g).filter(Boolean) : [];
    const tokens = work.langGroup === 'chinese' ? rawTokens : rawTokens.filter(t => !isPunctOnly(t));
    if (work.langGroup === 'greek') allGreekTokens.push(...tokens);
    const joined = work.langGroup === 'chinese' ? rawTokens.join('') : rawTokens.join(' ');
    return `- r:"${r.ref}" | ${joined} | tokens(${tokens.length}):${JSON.stringify(tokens)}`;
  });

  console.log('==============================================================================');
  console.log(` [직접채우기 패킷 · A$0] work=${work.key} (${work.label}) | book=${book}${work.unit} (${work.langGroup})`);
  console.log(` 현재 권 진행: ${codedCount}/${state.rows.length} (남음 ${pending.length}행) | 이번 추출: ${slice.length}행`);
  console.log('==============================================================================');
  if (work.langGroup === 'greek') {
    console.log('출력 규격(한 줄 JSON 배열): [{"r":"...","t":"한국어 번역","w":[...]}]');
    console.log('  · 일반 단어: {"g","p","l","pa","k","e","s","b","et"} (동사류는 "pp" 6슬롯 포함; [사전보유]는 et="@" 및 pp="@")');
    console.log('  · [고정기능어]: {"g","k","s"} 3개 키만 출력! (p,l,pa,e,b,et 자동 채움)');
  } else if (work.langGroup === 'latin') {
    console.log('출력 규격: [{"r":"...","t":"...","w":[{"g","p","l","pp"(동사4슬롯),"pa","k","e","s","b","et"}]}]');
  } else if (work.langGroup === 'hebrew') {
    console.log('출력 규격: [{"r":"...","t":"...","w":[{"g","p","l","rt"(삼자음어근 필수),"pa","k","e","s","b","et"}]}] (pp 금지)');
  } else if (work.langGroup === 'chinese') {
    console.log('출력 규격(그룹B): [{"r":"...","t":"...","w":[{"g","p","l","py","kr","s","m","b","et","si"}]}]');
  } else {
    console.log('출력 규격: [{"r":"...","t":"...","w":[{"g","p","l","pa","k","e","s","b","et"}]}] (pp/rt 금지)');
  }
  console.log('');
  console.log(lineLines.join('\n'));

  if (work.langGroup === 'greek' && allGreekTokens.length > 0) {
    const extLex = getExternalGreekLexicon();
    const seen = new Set();
    const fixedFn = [];
    const dictHits = [];
    for (const tok of allGreekTokens) {
      const norm = normalizeGreekSurface(tok);
      if (!norm || seen.has(norm)) continue;
      seen.add(norm);
      if (lookupFixedGreekFunctionWord(tok)) {
        fixedFn.push(tok);
        continue;
      }
      const lk = extLex.surfaceToLemma[norm];
      const entry = lk ? extLex.byLemma[lk] : null;
      if (!entry) continue;
      const tag = entry.principalParts ? 'et="@",pp="@"' : 'et="@"';
      dictHits.push(`${tok}→${entry.lemma}(${tag})`);
    }
    if (fixedFn.length > 0) {
      console.log(`\n[고정기능어(g,k,s 3키만 출력)]: ${fixedFn.join(', ')}`);
    }
    if (dictHits.length > 0) {
      console.log(`\n[사전보유(문맥일치 시 "@" 출력)]: ${dictHits.join('; ')}`);
    }
  }
  console.log(`\n적용 명령: node scripts/direct_fill.mjs --apply=<json파일> --work=${work.key} --book=${book} --push-on-book`);
}

function gitPushFile(relPath, commitMsg) {
  const add = spawnSync('git', ['add', relPath], { cwd: ROOT_DIR, encoding: 'utf8' });
  if (add.status !== 0) {
    console.error(`[git add 실패] ${add.stderr}`);
    return false;
  }
  const st = spawnSync('git', ['diff', '--cached', '--quiet'], { cwd: ROOT_DIR });
  if (st.status === 0) return false; // 변경 없음
  const cm = spawnSync('git', ['commit', '-m', commitMsg], { cwd: ROOT_DIR, encoding: 'utf8' });
  if (cm.status !== 0) {
    console.error(`[git commit 실패] ${cm.stderr}`);
    return false;
  }
  const ps = spawnSync('git', ['push', 'origin', 'main'], { cwd: ROOT_DIR, encoding: 'utf8' });
  if (ps.status !== 0) {
    console.error(`[git push 실패] ${ps.stderr}`);
    return false;
  }
  console.log(`[Git Push 완료] ${commitMsg}`);
  return true;
}

function runApply(meta, work, opts) {
  const rawInput = opts.apply === '-'
    ? fs.readFileSync(0, 'utf8')
    : fs.readFileSync(path.resolve(opts.apply), 'utf8');

  let decoded;
  try {
    decoded = extractJsonFromText(rawInput);
  } catch (e) {
    console.error(`[JSON 파싱 실패] ${e.message}`);
    process.exit(1);
  }

  const arr = Array.isArray(decoded) ? decoded : [decoded];
  if (arr.length === 0) {
    console.error('[오류] 입력 JSON 배열이 비어 있습니다.');
    process.exit(1);
  }

  // book 미지정 시 첫 번째 항목의 ref에서 권/장 번호 자동 추론
  let targetBook = opts.book;
  if (!targetBook) {
    const firstExp = expandCompactRow(arr[0]);
    const m = /(\d+)\s*[.:]\s*\d+\s*$/.exec(String(firstExp?.ref || ''));
    if (m) targetBook = parseInt(m[1], 10);
  }
  if (!targetBook) {
    console.error('[오류] --book=<번호>를 지정하거나 ref에 권/장 번호가 포함되어야 합니다.');
    process.exit(1);
  }

  const state = loadChapterState(meta, work, targetBook);
  const idxByRef = new Map(state.rows.map((r, i) => [String(r.ref || '').trim(), i]));

  let saved = 0;
  let skipped = 0;
  let failed = 0;

  for (const rawItem of arr) {
    const exp = expandCompactRow(rawItem);
    const ref = String(exp?.ref || '').trim();
    const rIdx = idxByRef.get(ref);
    if (rIdx === undefined) {
      failed += 1;
      console.warn(`  [ref 미일치] "${ref}" — ${work.label} ${targetBook}${work.unit}에 없는 ref`);
      continue;
    }
    const sourceRow = state.rows[rIdx];
    if (isRowCoded(sourceRow)) {
      skipped += 1;
      continue;
    }

    const v = validateRow(exp, sourceRow, work);
    if (!v.ok) {
      failed += 1;
      console.warn(`  [불완전 행 차단] ${ref}: ${v.hardErrors.slice(0, 4).join(' | ')}`);
      continue;
    }
    state.rows[rIdx] = v.cleanedRow;
    saved += 1;
  }

  const codedAfter = state.rows.filter(isRowCoded).length;
  const remainingAfter = state.rows.length - codedAfter;

  if (saved > 0) {
    saveChapterState(state);
  }

  console.log(
    `[적용 완료 · A$0] ${work.label} ${targetBook}${work.unit}: 저장 ${saved}행 | 보류 ${failed}행 | 이미완성 ${skipped}행` +
    ` -> 현재 ${codedAfter}/${state.rows.length} (남음 ${remainingAfter}행)`
  );

  const relFile = path.relative(ROOT_DIR, state.linePath);
  const bookDone = remainingAfter === 0;
  if (bookDone) {
    console.log(`  [✓권 완료!] ${work.label} ${targetBook}${work.unit} 100% 완성!`);
  }
  if (saved > 0 && (opts.push || (opts.pushOnBook && bookDone))) {
    const tag = bookDone
      ? `Complete ${work.key} Book ${targetBook} (${codedAfter}/${state.rows.length} = 100%, direct fill A$0)`
      : `Direct fill ${work.key} Book ${targetBook} (+${saved} rows -> ${codedAfter}/${state.rows.length}, A$0)`;
    gitPushFile(relFile, tag);
  }

  if (failed > 0 && saved === 0) {
    process.exit(2);
  }
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help || (!opts.next && !opts.apply && !opts.summary)) {
    console.log(`서재(Seojae) 추가 과금 A$0 직접 채우기 헬퍼
사용법:
  node scripts/direct_fill.mjs --summary --work=odyssey
  node scripts/direct_fill.mjs --next --work=odyssey [--book=2] [--limit=20]
  node scripts/direct_fill.mjs --apply=<file|-> --work=odyssey [--book=2] [--push | --push-on-book]`);
    return;
  }

  const meta = loadShellMetadata();
  const work = meta.byKey.get(opts.work);
  if (!work) {
    console.error(`[오류] 알 수 없는 작품 키: ${opts.work}`);
    process.exit(1);
  }

  if (opts.summary) {
    runSummary(meta, work);
    return;
  }
  if (opts.next) {
    runNext(meta, work, opts);
    return;
  }
  if (opts.apply) {
    runApply(meta, work, opts);
  }
}

main();
