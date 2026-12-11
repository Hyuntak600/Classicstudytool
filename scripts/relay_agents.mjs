#!/usr/bin/env node
/**
 * 서재(Seojae) 멀티 에이전트 구독 토큰 자동 릴레이 러너 (scripts/relay_agents.mjs)
 * ----------------------------------------------------------------------------
 * 사용자 로컬 PC에 설치된 CLI 에이전트들의 구독/포함 할당량을 순서대로 끌어다 쓰며
 * 한 모델의 토큰/사용량 한도에 걸리면 자동으로 다음 모델(Opus -> Sonnet -> ChatGPT Codex -> Gemini CLI)로
 * 바통을 넘겨 무중단으로 원문 데이터를 채우고 권 완료마다 Git Push합니다.
 *
 * 특징:
 * - 기본값으로 유료 API 키 환경변수(ANTHROPIC_API_KEY / OPENAI_API_KEY / GEMINI_API_KEY)를
 *   자식 프로세스에서 제거하여, 실수로 종량제 API 과금이 나지 않고 구독 할당량만 쓰도록 방어합니다.
 * - 매 턴마다 남은 미완성 행 수를 측정해 실제 진척을 확인하며,
 *   할당량 소진(429/rate limit/usage limit) 또는 2회 연속 0행 진척 시 해당 에이전트를 쿨다운 처리하고
 *   즉시 다음 에이전트로 자동 전환합니다.
 * - 모든 에이전트가 쿨다운이면 가장 빨리 풀리는 에이전트까지 대기 후 자동 재개합니다.
 *
 * 사용 예시 (로컬 PC 터미널 / VS Code 터미널):
 *   node scripts/relay_agents.mjs --works=odyssey,herodotus,meta
 *   node scripts/relay_agents.mjs --works=odyssey --agents=claude-opus,claude-sonnet,codex --batch=20
 *   node scripts/relay_agents.mjs --works=odyssey --dry-run
 */

import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  loadShellMetadata,
  loadChapterState,
  isRowCoded,
} from './master_builder.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const QUOTA_ERROR_RE = /rate\s*limit|usage\s*limit|quota|429|limit\s*reached|too\s*many\s*requests|credit|exhausted|capacity|try\s*again\s*later|hit\s*your\s*limit|resets?\s+at/i;

const AGENT_DEFS = {
  'claude-opus': {
    label: 'Claude Code (Opus)',
    bin: 'claude',
    buildArgs: (prompt, opts) => {
      const args = ['-p', prompt, '--model', 'opus'];
      if (opts.yolo) {
        args.push('--dangerously-skip-permissions');
      } else {
        args.push(
          '--allowedTools',
          'Bash(node scripts/direct_fill.mjs:*),Bash(node scripts/build_greek_lexicon.mjs:*),Bash(git:*),Read'
        );
      }
      return args;
    },
  },
  'claude-sonnet': {
    label: 'Claude Code (Sonnet)',
    bin: 'claude',
    buildArgs: (prompt, opts) => {
      const args = ['-p', prompt, '--model', 'sonnet'];
      if (opts.yolo) {
        args.push('--dangerously-skip-permissions');
      } else {
        args.push(
          '--allowedTools',
          'Bash(node scripts/direct_fill.mjs:*),Bash(node scripts/build_greek_lexicon.mjs:*),Bash(git:*),Read'
        );
      }
      return args;
    },
  },
  'codex': {
    label: 'OpenAI Codex CLI (ChatGPT 구독)',
    bin: 'codex',
    buildArgs: (prompt, opts) => {
      const args = ['exec'];
      if (opts.yolo) args.push('--dangerously-bypass-approvals-and-sandbox');
      else args.push('--full-auto');
      args.push(prompt);
      return args;
    },
  },
  'gemini-cli': {
    label: 'Gemini CLI (무료 할당량)',
    bin: 'gemini',
    buildArgs: (prompt, opts) => {
      const args = ['-p', prompt];
      if (opts.yolo) args.push('--yolo');
      return args;
    },
  },
};

function parseArgs(argv) {
  const opts = {
    works: ['odyssey', 'herodotus', 'meta'],
    agents: ['claude-opus', 'claude-sonnet', 'codex', 'gemini-cli'],
    batch: 20,
    turnsPerRun: 3, // 한 에이전트 호출당 목표 청크 수 (3청크 = 60행)
    cooldownMin: 60,
    maxLoops: 0, // 0 = 무제한(전 작품 완료까지)
    turnTimeoutMin: 15,
    yolo: false,
    allowApiKeys: false,
    noPull: false,
    dryRun: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => (i + 1 < argv.length ? argv[++i] : '');
    if (a === '--help' || a === '-h') opts.help = true;
    else if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--yolo') opts.yolo = true;
    else if (a === '--allow-api-keys') opts.allowApiKeys = true;
    else if (a === '--no-pull') opts.noPull = true;
    else if (a.startsWith('--works=')) opts.works = a.slice(8).split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
    else if (a.startsWith('--work=')) opts.works = [a.slice(7).trim().toLowerCase()].filter(Boolean);
    else if (a.startsWith('--agents=')) opts.agents = a.slice(9).split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
    else if (a.startsWith('--batch=')) opts.batch = Math.max(5, parseInt(a.slice(8), 10) || 20);
    else if (a.startsWith('--chunks=')) opts.turnsPerRun = Math.max(1, parseInt(a.slice(9), 10) || 3);
    else if (a.startsWith('--cooldown-min=')) opts.cooldownMin = Math.max(1, parseInt(a.slice(15), 10) || 60);
    else if (a.startsWith('--max-loops=')) opts.maxLoops = Math.max(0, parseInt(a.slice(12), 10) || 0);
    else if (a.startsWith('--timeout-min=')) opts.turnTimeoutMin = Math.max(2, parseInt(a.slice(14), 10) || 15);
    else if (a === '--works' || a === '--work') opts.works = next().split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
    else if (a === '--agents') opts.agents = next().split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
    else {
      console.error(`[오류] 알 수 없는 옵션: ${a}`);
      process.exit(1);
    }
  }
  return opts;
}

function printHelp() {
  console.log(`
서재(Seojae) 멀티 에이전트 구독 토큰 자동 릴레이 러너 (scripts/relay_agents.mjs)

옵션:
  --works=odyssey,herodotus,meta              순차 진행할 작품 목록 (기본: odyssey,herodotus,meta)
  --agents=claude-opus,claude-sonnet,codex    시도할 에이전트 우선순위 (기본: claude-opus,claude-sonnet,codex,gemini-cli)
  --batch=20                                  1청크당 추출 행 수 (기본: 20)
  --chunks=3                                  1회 에이전트 호출당 목표 청크 수 (기본: 3 = 60행)
  --cooldown-min=60                           토큰 한도 도달 시 해당 에이전트 쿨다운(분, 기본: 60)
  --timeout-min=15                            1회 에이전트 호출 최대 대기 시간(분, 기본: 15)
  --max-loops=0                               최대 반복 횟수 (0=전 작품 완료까지 무한 반복)
  --yolo                                      비대화형 완전 자동 권한 허용 플래그 전달
  --allow-api-keys                            API 키 환경변수 유지 (기본은 구독 전용 보호를 위해 제거!)
  --no-pull                                   매 턴 git pull --rebase 생략
  --dry-run                                   설치된 에이전트·남은 행·실행 명령만 확인하고 종료

사전 준비 (로컬 PC에서 각 구독 로그인 1회):
  - Claude Code (Opus/Sonnet): npm i -g @anthropic-ai/claude-code && claude login
  - OpenAI Codex (ChatGPT):    npm i -g @openai/codex && codex login
  - Gemini CLI (무료):         npm i -g @google/gemini-cli && gemini
`);
}

function commandExists(bin) {
  const probe = process.platform === 'win32' ? 'where' : 'which';
  const res = spawnSync(probe, [bin], { stdio: 'pipe', encoding: 'utf8' });
  return res.status === 0;
}

function runGit(args) {
  return spawnSync('git', args, { cwd: ROOT_DIR, encoding: 'utf8', stdio: 'pipe' });
}

function getWorkProgress(meta, workKey) {
  const work = meta.byKey.get(workKey);
  if (!work) throw new Error(`알 수 없는 작품 키: ${workKey}`);
  let total = 0;
  let coded = 0;
  let nextBook = null;
  let nextBookRem = 0;
  for (let b = 1; b <= work.bookCount; b++) {
    const st = loadChapterState(meta, work, b);
    let bookCoded = 0;
    for (const r of st.rows) {
      if (isRowCoded(r)) bookCoded += 1;
    }
    total += st.rows.length;
    coded += bookCoded;
    const rem = st.rows.length - bookCoded;
    if (nextBook === null && rem > 0) {
      nextBook = b;
      nextBookRem = rem;
    }
  }
  return { work, total, coded, remaining: total - coded, nextBook, nextBookRem };
}

function buildAgentPrompt(workKey, book, batch, chunks) {
  return [
    `AGENTS.md와 .claude/commands/fill.md 규칙에 따라 서재(Seojae) 무과금(A$0) 직접 채우기를 실행하세요.`,
    `대상: work=${workKey}, 현재 미완성 권=${book}권. 외부 유료 API는 절대 호출하지 말고 shell.html도 수정하지 마세요.`,
    `1) node scripts/direct_fill.mjs --next --work=${workKey} --book=${book} --limit=${batch} 로 다음 미완성 행과 마스터 사전 힌트를 추출하세요.`,
    `2) [고정기능어]는 {"g","k","s"} 3키만, [사전보유]는 "et":"@"/"pp":"@" 1글자만 쓰는 초압축 한 줄 JSON을 직접 작성해 node scripts/direct_fill.mjs --apply=- --work=${workKey} --book=${book} --push-on-book 으로 적용·검증·저장하세요.`,
    `3) 이 과정을 이번 호출에서 최대 ${chunks}회 청크(약 ${batch * chunks}행) 또는 ${book}권이 100% 완료될 때까지 반복하세요. 마지막 청크에는 --push를 붙여 원격 저장소(origin main)에 중간 세이브 푸시하세요.`,
    `4) 권이 100% 완료되면 2권마다 node scripts/build_greek_lexicon.mjs 를 무료 실행해 사전도 갱신·푸시하세요.`,
  ].join('\n');
}

function buildSafeEnv(allowApiKeys) {
  const env = { ...process.env };
  if (!allowApiKeys) {
    // 구독 토큰만 사용하도록 종량제 API 키 환경변수를 자식 프로세스에서 제거
    delete env.ANTHROPIC_API_KEY;
    delete env.OPENAI_API_KEY;
    delete env.GEMINI_API_KEY;
    delete env.GEMINI_API_KEY_REAL;
    delete env.GOOGLE_API_KEY;
  }
  return env;
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    return;
  }

  const meta = loadShellMetadata();
  const available = [];
  console.log('==============================================================================');
  console.log(' 서재(Seojae) 멀티 에이전트 구독 토큰 자동 릴레이 러너');
  console.log('==============================================================================');
  console.log(` 대상 작품 : ${opts.works.join(' → ')}`);
  console.log(` 과금 방어 : ${opts.allowApiKeys ? 'API 키 허용(--allow-api-keys)' : '구독 할당량 전용 (종량제 API 키 자동 차단 ✓)'}`);
  console.log('');
  console.log(' [에이전트 감지 현황]');
  for (const id of opts.agents) {
    const def = AGENT_DEFS[id];
    if (!def) {
      console.log(`  - ${id}: 알 수 없는 에이전트 (지원: ${Object.keys(AGENT_DEFS).join(', ')})`);
      continue;
    }
    const ok = commandExists(def.bin);
    console.log(`  - ${id.padEnd(14)} (${def.label}): ${ok ? '✓ 사용 가능' : '✗ 미설치 (' + def.bin + ')'}`);
    if (ok) available.push({ id, ...def, cooldownUntil: 0, zeroStreak: 0 });
  }

  console.log('');
  console.log(' [작품 잔여 현황]');
  for (const w of opts.works) {
    const p = getWorkProgress(meta, w);
    const nextStr = p.nextBook ? `다음: ${p.nextBook}권(남음 ${p.nextBookRem}행)` : '전권 완료 ✓';
    console.log(`  - ${w.padEnd(12)} ${p.work.label}: ${p.coded.toLocaleString()}/${p.total.toLocaleString()} (남음 ${p.remaining.toLocaleString()}행) | ${nextStr}`);
  }

  if (opts.dryRun) {
    console.log('\n[dry-run] 실제 실행 없이 종료합니다.');
    return;
  }

  if (available.length === 0) {
    console.error('\n[오류] 실행 가능한 CLI 에이전트가 없습니다. claude / codex / gemini 중 하나 이상 설치·로그인 후 다시 실행하세요.');
    process.exit(1);
  }

  const childEnv = buildSafeEnv(opts.allowApiKeys);
  let loopCount = 0;

  while (true) {
    if (opts.maxLoops > 0 && loopCount >= opts.maxLoops) {
      console.log(`\n[종료] 지정된 최대 반복 횟수(${opts.maxLoops})에 도달했습니다.`);
      break;
    }

    if (!opts.noPull) {
      const pl = runGit(['pull', '--rebase', 'origin', 'main']);
      if (pl.status !== 0) {
        console.warn(`[git pull 경고] ${pl.stderr.trim()}`);
      }
    }

    // 다음 미완성 작품·권 찾기
    let target = null;
    for (const w of opts.works) {
      const p = getWorkProgress(meta, w);
      if (p.remaining > 0) {
        target = p;
        break;
      }
    }
    if (!target) {
      console.log('\n[🎉 전체 완료!] 지정된 모든 작품이 100% 채워졌습니다.');
      break;
    }

    // 사용 가능한(쿨다운 지난) 에이전트 선택
    const now = Date.now();
    let agent = available.find(a => a.cooldownUntil <= now);
    if (!agent) {
      const earliest = available.reduce((min, a) => (a.cooldownUntil < min.cooldownUntil ? a : min), available[0]);
      const waitMs = Math.max(10_000, earliest.cooldownUntil - now);
      console.log(`\n[쿨다운 대기] 모든 에이전트가 한도에 도달했습니다. ${earliest.id} 재개까지 ${Math.ceil(waitMs / 60000)}분 대기...`);
      await sleep(waitMs);
      continue;
    }

    loopCount += 1;
    const beforeRem = target.remaining;
    const prompt = buildAgentPrompt(target.work.key, target.nextBook, opts.batch, opts.turnsPerRun);
    const args = agent.buildArgs(prompt, opts);

    console.log(`\n------------------------------------------------------------------------------`);
    console.log(`[루프 #${loopCount}] 에이전트: ${agent.id} (${agent.label}) | 대상: ${target.work.key} ${target.nextBook}권 (남음 ${target.nextBookRem}행)`);
    console.log(`------------------------------------------------------------------------------`);

    const res = spawnSync(agent.bin, args, {
      cwd: ROOT_DIR,
      env: childEnv,
      encoding: 'utf8',
      timeout: opts.turnTimeoutMin * 60 * 1000,
      maxBuffer: 20 * 1024 * 1024,
    });

    const combined = `${res.stdout || ''}\n${res.stderr || ''}`;
    if (res.stdout) process.stdout.write(res.stdout.slice(-2000));
    if (res.stderr) process.stderr.write(res.stderr.slice(-1000));

    const after = getWorkProgress(meta, target.work.key);
    const delta = beforeRem - after.remaining;
    console.log(`\n[결과] ${agent.id} 종료코드=${res.status} | 이번 진척: +${delta}행 (작품 잔여 ${after.remaining.toLocaleString()}행)`);

    const hitQuota = QUOTA_ERROR_RE.test(combined);
    if (delta > 0) {
      agent.zeroStreak = 0;
    } else {
      agent.zeroStreak += 1;
    }

    if (hitQuota || res.status !== 0 && delta === 0 || agent.zeroStreak >= 2) {
      const reason = hitQuota
        ? '토큰/사용량 한도 감지'
        : (agent.zeroStreak >= 2 ? '2회 연속 0행 진척' : `비정상 종료(${res.status})`);
      agent.cooldownUntil = Date.now() + opts.cooldownMin * 60 * 1000;
      agent.zeroStreak = 0;
      console.log(`[바통 터치] ${agent.id} → ${reason}으로 ${opts.cooldownMin}분 쿨다운. 다음 에이전트로 즉시 전환합니다!`);
    }
  }
}

main().catch(err => {
  console.error('[치명적 오류]', err);
  process.exit(1);
});
