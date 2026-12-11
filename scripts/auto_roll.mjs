#!/usr/bin/env node
/**
 * 서재(Seojae) 다국어 Batch API 자동 순환 러너 (scripts/auto_roll.mjs)
 * ----------------------------------------------------------------------------
 * - 1회 실행으로 [미수집 Batch 수거 → 청크 단위 Batch 제출 → 완료 대기(무료) →
 *   수집 · 검증 · 즉시 Git Push → 무료 렉시콘 갱신 → 다음 청크 진행]을 안전하게 자동화한다.
 * - 429 일시 속도/지출예방 제한 발생 시 master_builder.mjs의 자동 대기·재시도(--wait-429)를
 *   그대로 활용하며, 13분 대기 후에도 지속되면(종료코드 42) 과금 없이 깔끔히 중단한다.
 * - 모든 요금 방어막(--monthly-cap-aud, --max-aud, 1.25배 사전예약)을 100% 그대로 준수한다.
 *
 * 예시:
 *   GEMINI_API_KEY="$GEMINI_API_KEY_REAL" node scripts/auto_roll.mjs \
 *     --work=iliad --book=18-24 --model=lite --monthly-cap-aud=15.00 \
 *     --chunk-rows=450 --pace-sec=45 --push
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadShellMetadata, loadChapterState, isRowCoded } from './master_builder.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const BUILDER_PATH = path.join(__dirname, 'master_builder.mjs');
const LEXICON_GREEK_BUILDER = path.join(__dirname, 'build_greek_lexicon.mjs');
const BATCH_JOBS_PATH = path.join(ROOT_DIR, 'data', '.batch-jobs.json');

function parseArgs(argv) {
  const opts = {
    work: 'iliad',
    book: '',
    model: 'lite',
    monthlyCapAud: 15.00,
    maxAud: 3.50,
    chunkRows: 450,
    pollSec: 35,
    paceSec: 45,
    backoff: '120,240,420',
    push: false,
    lexiconEvery: 2,
    maxCycles: 40,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => (i + 1 < argv.length ? argv[++i] : '');
    if (a === '--help' || a === '-h') opts.help = true;
    else if (a === '--push') opts.push = true;
    else if (a === '--no-push') opts.push = false;
    else if (a.startsWith('--work=')) opts.work = a.slice(7).trim().toLowerCase();
    else if (a === '--work' || a === '-w') opts.work = next().trim().toLowerCase();
    else if (a.startsWith('--book=')) opts.book = a.slice(7).trim();
    else if (a === '--book' || a === '-b') opts.book = next().trim();
    else if (a.startsWith('--model=')) opts.model = a.slice(8).trim();
    else if (a === '--model' || a === '-m') opts.model = next().trim();
    else if (a.startsWith('--monthly-cap-aud=')) opts.monthlyCapAud = parseFloat(a.slice(18)) || 15.00;
    else if (a.startsWith('--max-aud=')) opts.maxAud = parseFloat(a.slice(10)) || 3.50;
    else if (a.startsWith('--chunk-rows=')) opts.chunkRows = Math.max(20, parseInt(a.slice(13), 10) || 450);
    else if (a.startsWith('--poll-sec=')) opts.pollSec = Math.max(15, parseInt(a.slice(11), 10) || 35);
    else if (a.startsWith('--pace-sec=')) opts.paceSec = Math.max(0, parseInt(a.slice(11), 10) || 45);
    else if (a.startsWith('--429-backoff=')) opts.backoff = a.slice(14).trim();
    else if (a.startsWith('--lexicon-every=')) opts.lexiconEvery = Math.max(0, parseInt(a.slice(16), 10) || 0);
    else if (a.startsWith('--max-cycles=')) opts.maxCycles = Math.max(1, parseInt(a.slice(13), 10) || 40);
    else {
      console.error(`[오류] 알 수 없는 옵션: ${a}`);
      process.exit(1);
    }
  }
  return opts;
}

function sleep(sec) {
  return new Promise(resolve => setTimeout(resolve, sec * 1000));
}

function runNode(scriptPath, args) {
  const res = spawnSync(process.execPath, [scriptPath, ...args], {
    cwd: ROOT_DIR,
    env: process.env,
    encoding: 'utf8',
  });
  if (res.stdout) process.stdout.write(res.stdout);
  if (res.stderr) process.stderr.write(res.stderr);
  return { status: res.status ?? 1, stdout: res.stdout || '', stderr: res.stderr || '' };
}

function runGit(args) {
  const res = spawnSync('git', args, { cwd: ROOT_DIR, env: process.env, encoding: 'utf8' });
  return { status: res.status ?? 1, stdout: (res.stdout || '').trimEnd(), stderr: (res.stderr || '').trim() };
}

function getUncollectedJobs() {
  if (!fs.existsSync(BATCH_JOBS_PATH)) return [];
  try {
    const store = JSON.parse(fs.readFileSync(BATCH_JOBS_PATH, 'utf8'));
    return (store.jobs || []).filter(j => !j.collected);
  } catch {
    return [];
  }
}

function countRemainingRows(workKey, bookFilterRaw) {
  const meta = loadShellMetadata();
  const work = meta.byKey.get(workKey);
  if (!work) return { work: null, remaining: 0 };
  const bookSet = new Set();
  if (bookFilterRaw) {
    for (const part of bookFilterRaw.split(',')) {
      const m = /^(\d+)-(\d+)$/.exec(part.trim());
      if (m) {
        const a = parseInt(m[1], 10);
        const b = parseInt(m[2], 10);
        for (let k = Math.min(a, b); k <= Math.max(a, b); k++) bookSet.add(k);
      } else if (/^\d+$/.test(part.trim())) {
        bookSet.add(parseInt(part.trim(), 10));
      }
    }
  }
  let remaining = 0;
  for (let b = 1; b <= work.bookCount; b++) {
    if (bookSet.size > 0 && !bookSet.has(b)) continue;
    const st = loadChapterState(meta, work, b);
    for (const r of st.rows) {
      if (!isRowCoded(r)) remaining += 1;
    }
  }
  return { work, remaining };
}

function pushChangedDataFiles(label) {
  const st = runGit(['status', '--porcelain', 'data/']);
  if (!st.stdout) return false;
  const changed = st.stdout
    .split('\n')
    .filter(Boolean)
    .map(l => l.slice(3).trim().replace(/^"(.*)"$/, '$1'))
    .filter(f => f.startsWith('data/') && (path.basename(f).startsWith('data-lines') || path.basename(f).startsWith('lexicon-')));
  if (changed.length === 0) return false;

  runGit(['add', ...changed]);
  const msg = `Auto-roll ${label}: update ${changed.map(f => path.basename(f)).join(', ')}`;
  const cm = runGit(['commit', '-m', msg]);
  if (cm.status !== 0) {
    console.error(`[git commit 경고] ${cm.stderr}`);
    return false;
  }
  const ps = runGit(['push', 'origin', 'main']);
  if (ps.status !== 0) {
    console.error(`[git push 경고] ${ps.stderr}`);
    return false;
  }
  console.log(`[Git Push 완료] ${msg}`);
  return true;
}

async function waitAndCollectPending(opts, label) {
  while (getUncollectedJobs().length > 0) {
    const st = runNode(BUILDER_PATH, ['--batch-status']);
    const combined = `${st.stdout}\n${st.stderr}`;
    if (/HTTP\s*403|Spend cap breached/i.test(combined)) {
      console.log('\n==============================================================================');
      console.log(' [프로젝트 지출 한도 도달(HTTP 403)] Google AI Studio 프로젝트 Spend Cap이 발동되었습니다.');
      console.log('  · 미수집 Batch 작업은 data/.batch-jobs.json에 안전하게 보관되어 있습니다.');
      console.log('  · Google AI Studio Billing/Spend 확인·조정 후 --batch-collect로 무료 수거 가능합니다.');
      console.log('==============================================================================');
      process.exit(43);
    }
    if (st.status !== 0) {
      console.error('[경고] --batch-status 실패, 잠시 후 재확인합니다.');
      await sleep(opts.pollSec);
      continue;
    }
    if (st.stdout.includes('[✓수집가능]') || st.stdout.includes('BATCH_STATE_FAILED') || st.stdout.includes('BATCH_STATE_EXPIRED') || st.stdout.includes('BATCH_STATE_CANCELLED')) {
      runNode(BUILDER_PATH, ['--batch-collect', `--monthly-cap-aud=${opts.monthlyCapAud.toFixed(2)}`]);
      if (opts.push) pushChangedDataFiles(label);
      if (getUncollectedJobs().length === 0) break;
    }
    console.log(`[대기] 미수집 Batch ${getUncollectedJobs().length}건 처리 중 — ${opts.pollSec}초 후 재확인(무료)...`);
    await sleep(opts.pollSec);
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log(`서재(Seojae) 다국어 Batch API 자동 순환 러너
사용법: node scripts/auto_roll.mjs --work=<key> [--book=18-24] [--model=lite] [--monthly-cap-aud=15.00] [--chunk-rows=450] [--pace-sec=45] [--push]`);
    return;
  }

  console.log('==============================================================================');
  console.log(` 서재(Seojae) 자동 순환 러너 시작: work=${opts.work} book=${opts.book || 'all'} model=${opts.model}`);
  console.log(` 설정: 청크=${opts.chunkRows}행 | 월한도=A$${opts.monthlyCapAud.toFixed(2)} | 1회=A$${opts.maxAud.toFixed(2)} | 간격=${opts.paceSec}초 | 자동Push=${opts.push}`);
  console.log('==============================================================================');

  let completedBatches = 0;

  // 1) 이미 진행 중인 Batch가 있으면 먼저 수거
  if (getUncollectedJobs().length > 0) {
    await waitAndCollectPending(opts, `${opts.work} pending`);
  }

  for (let cycle = 1; cycle <= opts.maxCycles; cycle++) {
    const { work, remaining } = countRemainingRows(opts.work, opts.book);
    if (!work) {
      console.error(`[오류] 알 수 없는 작품 키: ${opts.work}`);
      process.exit(1);
    }
    if (remaining === 0) {
      console.log(`\n[완료] ${opts.work}${opts.book ? ` (${opts.book}권)` : ''} 남은 미완성 행 0건! 자동 순환을 종료합니다.`);
      break;
    }

    console.log(`\n--- [사이클 ${cycle}/${opts.maxCycles}] 남은 행 ${remaining}행 (최대 ${opts.chunkRows}행 제출) ---`);
    const submitArgs = [
      `--work=${opts.work}`,
      `--model=${opts.model}`,
      '--batch-submit',
      `--limit=${opts.chunkRows}`,
      `--max-aud=${opts.maxAud.toFixed(2)}`,
      `--monthly-cap-aud=${opts.monthlyCapAud.toFixed(2)}`,
      '--wait-429',
      `--429-backoff=${opts.backoff}`,
    ];
    if (opts.book) submitArgs.push(`--book=${opts.book}`);

    const sub = runNode(BUILDER_PATH, submitArgs);
    if (sub.status === 42) {
      console.log('\n[종료] Google 429 제한이 지속되어 안전 중단했습니다. 나중에 동일 명령으로 그대로 재개하세요.');
      process.exit(42);
    }
    if (sub.status !== 0) {
      console.error(`[중단] Batch 제출 오류 (exit=${sub.status})`);
      process.exit(sub.status);
    }
    if (sub.stdout.includes('제출할 미완성(plain) 행이 없거나 잔여 안전 예산 한도를 초과했습니다')) {
      console.log('\n[완료/한도도달] 로컬 안전 예산 한도 도달 또는 제출 대상 없음 — 안전 종료합니다.');
      break;
    }

    // 2) 완료 대기 → 수집 → 즉시 Push
    await waitAndCollectPending(opts, `${opts.work} cycle-${cycle}`);
    completedBatches += 1;

    // 3) 그리스어 작품이면 주기적으로 무료 렉시콘 자동 갱신
    if (work.langGroup === 'greek' && opts.lexiconEvery > 0 && completedBatches % opts.lexiconEvery === 0) {
      console.log('\n[렉시콘 자동 갱신] 무료 그리스어 마스터 렉시콘 리빌드...');
      const lexRes = runNode(LEXICON_GREEK_BUILDER, []);
      if (lexRes.status === 0 && opts.push) {
        pushChangedDataFiles(`${opts.work} lexicon-refresh`);
      }
    }

    // 4) Google 10분 롤링 속도 제한 예방을 위한 쿨다운
    if (opts.paceSec > 0) {
      console.log(`[쿨다운] Google 속도 제한 예방을 위해 ${opts.paceSec}초 대기...`);
      await sleep(opts.paceSec);
    }
  }
}

main().catch(err => {
  console.error('[치명적 오류]', err);
  process.exit(1);
});
