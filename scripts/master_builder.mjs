#!/usr/bin/env node
/**
 * 서재(Seojae) 전 작품 원문 데이터 자동화 마스터 빌더
 * ----------------------------------------------------------------------------
 * - 기준 문서: CLAUDE.md, classics_data_generation_prompt.md (v5), iliad_prompt_v6.md (v6), shell.html
 * - 외부 npm 의존성 없음 (Node.js 22 내장 fetch/fs/vm/child_process 사용)
 * - shell.html은 읽기 전용으로만 파싱하며 절대 수정하지 않음
 * - 활성 모델 (2026-12 기준):
 *   · 기본(lite)    : gemini-3.1-flash-lite ($0.25 / $1.50 per 1M, 최저가)
 *   · 고품질(quality): gemini-3.5-flash-lite ($0.30 / $2.50 per 1M, --quality)
 *   · 상위(flash)   : gemini-3.8-flash      ($0.75 / $3.75 per 1M, --model=flash, 12/31까지 특가)
 * - Batch API 50% 반값 모드 지원 (--batch-submit / --batch-status / --batch-collect)
 * - Explicit Context Caching 미사용 (32K 미만 프롬프트)
 * - 2행(절) 단위 × 동시 3개 병렬 호출 × 재시도 0회
 * - 검증 통합: checkRef, sents, BANNED 필터, 그리스어 6슬롯 / 라틴어 4슬롯 principalParts,
 *   히브리어 root 필수, 언어별 실명 서지 인용, node --check + .tmp.js -> rename Atomic Write
 * - 3중 요금 브레이크 (1 USD = 1.55 AUD, 호주 멜버른 AEDT/AEST 기준 월별 집계):
 *   (1) 1회 실행 한도 (기본 A$2.50, --max-aud)
 *   (2) 월 누적 총한도 A$12.00 (--monthly-cap-aud)
 *   (3) 연속 3회 에러 시 즉시 안전 종료
 */

import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

// ============================================================================
// 1. 경로 및 상수 설정
// ============================================================================
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const SHELL_HTML_PATH = path.join(ROOT_DIR, 'shell.html');
const ENV_PATH = path.join(ROOT_DIR, '.env');

const COST_LEDGER_PATH = path.join(DATA_DIR, '.cost-ledger.json');
const REVIEW_NOTES_PATH = path.join(DATA_DIR, '.review-notes.json');
const BUILD_PROGRESS_PATH = path.join(DATA_DIR, '.build-progress.json');
const BATCH_JOBS_PATH = path.join(DATA_DIR, '.batch-jobs.json');

const USD_TO_AUD = 1.55;
const DEFAULT_MAX_RUN_AUD = 2.50;
const DEFAULT_MONTHLY_CAP_AUD = 12.00;
const MAX_CONSECUTIVE_ERRORS = 3;
const DEFAULT_BATCH_SIZE = 4;
const DEFAULT_CONCURRENCY = 3;
const MAX_RETRIES = 0; // 재시도 0회 직진 원칙
const API_TIMEOUT_MS = 120_000;
const BATCH_PRICE_MULTIPLIER = 0.5; // Gemini Batch API 공식 50% 할인
const BATCH_SAFETY_MARGIN = 1.25;   // 미수집 Batch 예산 예약 및 사전 차단 시 25% 안전 마진
const MAX_INLINE_BATCH_BYTES = 15 * 1024 * 1024; // Google 20MB 한도 대비 15MB 안전 상한
const EST_IN_TOKENS_PER_ROW = 550;   // 6행 묶음 + 압축 프롬프트 실측(~280) 기반 보수적 추정
const EST_OUT_TOKENS_PER_ROW = 1350; // 1줄 압축 JSON + 사전생략 + 고정기능어 실측(~680) 기반 보수적 추정
const TZ_AU = 'Australia/Melbourne';

// Google Gemini 공식 활성 모델 ID 및 단가 (USD per 1M tokens, 2026-12 기준)
const MODELS = {
  lite: {
    key: 'lite',
    id: 'gemini-3.1-flash-lite',
    inputPer1M: 0.25,
    cachedInputPer1M: 0.025,
    outputPer1M: 1.50,
    thinkingLevel: 'minimal',
    batchDiscount: 0.5,
  },
  quality: {
    key: 'quality',
    id: 'gemini-3.5-flash-lite',
    inputPer1M: 0.30,
    cachedInputPer1M: 0.03,
    outputPer1M: 2.50, // thinking 토큰 포함 과금
    thinkingLevel: 'minimal',
    batchDiscount: 0.5,
  },
  flash: {
    key: 'flash',
    id: 'gemini-3.8-flash',
    inputPer1M: 0.75, // 2026-12-31(UTC)까지 프로모션 단가
    cachedInputPer1M: 0.075,
    outputPer1M: 3.75, // thinking 토큰 포함 과금
    promoUntil: '2026-12-31',
    postPromoPricing: {
      inputPer1M: 1.50,
      cachedInputPer1M: 0.15,
      outputPer1M: 7.50,
    },
    thinkingLevel: 'low', // gemini-3.8-flash는 minimal 미지원 (low가 최소)
    batchDiscount: 0.5,
  },
};

function getUtcDateKey(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

/**
 * 프로모션 종료일(promoUntil) 경과 시 자동으로 정가(postPromoPricing)로 전환해
 * 요금 장부 과소계산 및 한도 초과 과금을 원천 차단한다.
 */
function getEffectiveModelPricing(modelCfg, now = new Date()) {
  const todayUtc = getUtcDateKey(now);
  if (modelCfg.promoUntil && modelCfg.postPromoPricing && todayUtc > modelCfg.promoUntil) {
    return {
      inputPer1M: modelCfg.postPromoPricing.inputPer1M,
      cachedInputPer1M: modelCfg.postPromoPricing.cachedInputPer1M,
      outputPer1M: modelCfg.postPromoPricing.outputPer1M,
      promoExpired: true,
    };
  }
  return {
    inputPer1M: modelCfg.inputPer1M,
    cachedInputPer1M: modelCfg.cachedInputPer1M,
    outputPer1M: modelCfg.outputPer1M,
    promoExpired: false,
  };
}

function resolveModelConfig(opts = {}) {
  const raw = String(opts.model || '').trim().toLowerCase();
  if (raw) {
    if (raw === 'lite' || raw === '3.1' || raw === '3.1-flash-lite' || raw === 'gemini-3.1-flash-lite') {
      return MODELS.lite;
    }
    if (raw === 'quality' || raw === '3.5' || raw === '3.5-flash-lite' || raw === 'gemini-3.5-flash-lite') {
      return MODELS.quality;
    }
    if (raw === 'flash' || raw === '3.8' || raw === '3.8-flash' || raw === 'gemini-3.8-flash') {
      return MODELS.flash;
    }
    throw new Error(
      `지원하지 않는 모델 지정입니다: '${opts.model}' (허용: lite|3.1-flash-lite, quality|3.5-flash-lite, flash|3.8-flash)`
    );
  }
  return opts.quality ? MODELS.quality : MODELS.lite;
}

// ============================================================================
// 2. 시간·환경변수·CLI 인자 유틸
// ============================================================================
function getAuMonthKey(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ_AU,
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(date);
  const y = parts.find(p => p.type === 'year')?.value || '2026';
  const m = parts.find(p => p.type === 'month')?.value || '01';
  return `${y}-${m}`;
}

function getAuTimestamp(date = new Date()) {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: TZ_AU,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(date).replace(' ', 'T') + ' (Australia/Melbourne)';
}

function loadDotEnv() {
  if (!fs.existsSync(ENV_PATH)) return;
  const raw = fs.readFileSync(ENV_PATH, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env) || !process.env[key]) {
      process.env[key] = val;
    }
  }
}

function isPlaceholderApiKey(key) {
  if (!key) return true;
  const k = key.trim();
  return !k || k.includes('[여기에_API키_붙여넣기]') || k.includes('YOUR_API_KEY') || k.length < 15;
}

function parseBookFilter(raw) {
  if (!raw) return null;
  const set = new Set();
  for (const part of String(raw).split(',')) {
    const p = part.trim();
    if (!p) continue;
    const range = /^(\d+)-(\d+)$/.exec(p);
    if (range) {
      const a = parseInt(range[1], 10);
      const b = parseInt(range[2], 10);
      for (let i = Math.min(a, b); i <= Math.max(a, b); i++) set.add(i);
    } else if (/^\d+$/.test(p)) {
      set.add(parseInt(p, 10));
    }
  }
  return set.size > 0 ? set : null;
}

function parseArgs(argv) {
  const opts = {
    status: false,
    detail: false,
    dryRun: false,
    quality: false,
    model: '',
    batchSubmit: false,
    batchStatus: false,
    batchCollect: false,
    job: '',
    help: false,
    works: null,
    books: null,
    limit: Infinity,
    maxAud: DEFAULT_MAX_RUN_AUD,
    monthlyCapAud: DEFAULT_MONTHLY_CAP_AUD,
    batchSize: DEFAULT_BATCH_SIZE,
    concurrency: DEFAULT_CONCURRENCY,
    wait429: true,
    rateLimitBackoffSec: [120, 240, 420],
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const nextVal = () => (i + 1 < argv.length ? argv[++i] : '');
    if (arg === '--status' || arg === '-s') opts.status = true;
    else if (arg === '--detail' || arg === '-d') opts.detail = true;
    else if (arg === '--dry-run') opts.dryRun = true;
    else if (arg === '--quality' || arg === '-q') opts.quality = true;
    else if (arg === '--batch-submit') opts.batchSubmit = true;
    else if (arg === '--batch-status') opts.batchStatus = true;
    else if (arg === '--batch-collect') opts.batchCollect = true;
    else if (arg === '--wait-429') opts.wait429 = true;
    else if (arg === '--no-wait-429') opts.wait429 = false;
    else if (arg === '--help' || arg === '-h') opts.help = true;
    else if (arg.startsWith('--429-backoff=')) {
      const parsed = arg.slice(14).split(',').map(v => parseInt(v.trim(), 10)).filter(n => Number.isFinite(n) && n >= 0);
      if (parsed.length > 0) opts.rateLimitBackoffSec = parsed;
    }
    else if (arg.startsWith('--model=')) opts.model = arg.slice(8).trim();
    else if (arg === '--model' || arg === '-m') opts.model = nextVal().trim();
    else if (arg.startsWith('--job=')) opts.job = arg.slice(6).trim();
    else if (arg === '--job') opts.job = nextVal().trim();
    else if (arg.startsWith('--work=')) opts.works = arg.slice(7).split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
    else if (arg === '--work' || arg === '-w') opts.works = nextVal().split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
    else if (arg.startsWith('--book=')) opts.books = parseBookFilter(arg.slice(7));
    else if (arg === '--book' || arg === '-b') opts.books = parseBookFilter(nextVal());
    else if (arg.startsWith('--limit=')) opts.limit = Math.max(1, parseInt(arg.slice(8), 10) || Infinity);
    else if (arg === '--limit') opts.limit = Math.max(1, parseInt(nextVal(), 10) || Infinity);
    else if (arg.startsWith('--max-aud=')) opts.maxAud = Math.max(0.01, parseFloat(arg.slice(10)) || DEFAULT_MAX_RUN_AUD);
    else if (arg === '--max-aud') opts.maxAud = Math.max(0.01, parseFloat(nextVal()) || DEFAULT_MAX_RUN_AUD);
    else if (arg.startsWith('--monthly-cap-aud=')) opts.monthlyCapAud = Math.max(0.01, parseFloat(arg.slice(18)) || DEFAULT_MONTHLY_CAP_AUD);
    else if (arg === '--monthly-cap-aud') opts.monthlyCapAud = Math.max(0.01, parseFloat(nextVal()) || DEFAULT_MONTHLY_CAP_AUD);
    else if (arg.startsWith('--batch-size=')) opts.batchSize = Math.max(1, parseInt(arg.slice(13), 10) || DEFAULT_BATCH_SIZE);
    else if (arg === '--batch-size') opts.batchSize = Math.max(1, parseInt(nextVal(), 10) || DEFAULT_BATCH_SIZE);
    else if (arg.startsWith('--concurrency=')) opts.concurrency = Math.max(1, parseInt(arg.slice(14), 10) || DEFAULT_CONCURRENCY);
    else if (arg === '--concurrency') opts.concurrency = Math.max(1, parseInt(nextVal(), 10) || DEFAULT_CONCURRENCY);
    else {
      console.error(`[오류] 알 수 없는 옵션: ${arg}`);
      process.exit(1);
    }
  }
  return opts;
}

function printHelp() {
  console.log(`
서재(Seojae) 전 작품 데이터 자동화 마스터 빌더
사용법: node scripts/master_builder.mjs [옵션]

주요 옵션:
  --status, -s              전 작품 현황 및 비용 장부 조회 (API 호출 0회)
  --detail, -d              --status와 함께 사용 시 작품·권별 세부 현황 출력
  --work=<key[,key2]>       특정 작품만 조회/처리 (예: --work=iliad,herodotus,genesis)
  --book=<N|A-B|A,B>        특정 권·장만 처리 (예: --book=4 또는 --book=1-3)
  --limit=<N>               이번 실행에서 처리할 최대 행 수 제한
  --quality, -q             고품질 모델 사용 (${MODELS.quality.id}; 기본: ${MODELS.lite.id})
  --model=<별칭|ID>, -m     모델 직접 지정: lite(${MODELS.lite.id}) | quality(${MODELS.quality.id}) | flash(${MODELS.flash.id})
  --max-aud=<금액>          1회 실행 요금 상한 AUD (기본: A$${DEFAULT_MAX_RUN_AUD.toFixed(2)})
  --monthly-cap-aud=<금액>  월 누적 요금 상한 AUD (기본: A$${DEFAULT_MONTHLY_CAP_AUD.toFixed(2)})
  --batch-size=<N>          API 1회 호출당 행 수 (기본: ${DEFAULT_BATCH_SIZE})
  --concurrency=<N>         실시간 모드 동시 병렬 호출 수 (기본: ${DEFAULT_CONCURRENCY})
  --dry-run                 API 호출 없이 처리 예정 배치 및 예상 비용만 확인
  --help, -h                도움말 출력

Batch API 50% 반값 비동기 모드:
  --batch-submit            미완성 행을 Gemini Batch API(50% 할인) 작업으로 제출 (data/.batch-jobs.json 기록)
  --batch-status            제출된 Batch API 작업 상태 조회 (무료)
  --batch-collect           완료된 Batch API 결과 수집 · 검증 · Atomic Write 저장 · 50% 단가 장부 기록
  --job=<batches/...>       특정 Batch 작업 ID만 지정 (미지정 시 미수집 작업 전체 대상)
  --wait-429 / --no-wait-429  Batch 제출 시 일시적 429(속도/지출예방 제한) 자동 대기·재시도 (기본: 켜짐)
  --429-backoff=<초,...>    429 대기 간격(초) 목록 (기본: 120,240,420 = 총 13분)

예시:
  node scripts/master_builder.mjs --status
  node scripts/master_builder.mjs --work=iliad --book=2,4,6 --max-aud=1.00
  node scripts/master_builder.mjs --work=iliad --book=3 --model=quality --limit=10
  node scripts/master_builder.mjs --work=iliad --book=3 --batch-submit --max-aud=2.50
  node scripts/master_builder.mjs --batch-status
  node scripts/master_builder.mjs --batch-collect
`);
}

// ============================================================================
// 3. shell.html 파싱 — CHAPTER_DATA_IDS / HEB_BOOKS / GNT_BOOKS / EXTRA_WORKS
// ============================================================================
let _cachedGreekLexicon = null;
let _cachedExternalGreekLexicon = null;
const GREEK_LEXICON_PATH = path.join(DATA_DIR, 'lexicons', 'lexicon-greek.json');

function normalizeGreekSurface(raw) {
  return String(raw || '')
    .replace(/[.,;·:!?«»"'()[\]—–-]/g, '')
    .replace(/[‘’`′ʼ]/g, '᾽')
    .trim()
    .normalize('NFC')
    .toLowerCase();
}

function getExternalGreekLexicon() {
  if (!_cachedExternalGreekLexicon) {
    const data = readJsonSafe(GREEK_LEXICON_PATH, null);
    _cachedExternalGreekLexicon = (data && data.byLemma && data.surfaceToLemma)
      ? data
      : { meta: null, byLemma: {}, surfaceToLemma: {} };
  }
  return _cachedExternalGreekLexicon;
}

function parseGreekLexiconFromHtml(html) {
  const startToken = 'const GEM_ETY = {';
  const endToken = 'const isFnWord =';
  const s = html.indexOf(startToken);
  const e = s >= 0 ? html.indexOf(endToken, s) : -1;
  if (s < 0 || e < 0) {
    return { entries: {}, aliases: {}, etyRule: '', fnRule: '' };
  }
  const block = html.slice(s, e);
  const lexCtx = {};
  vm.runInNewContext(
    `${block}\n` +
    `this.GEM_ETY = GEM_ETY;\n` +
    `this.GEM_ETY_ALIAS = GEM_ETY_ALIAS;\n` +
    `this.GEM_ETY_RULE = GEM_ETY_RULE;\n` +
    `this.GEM_FN_RULE = GEM_FN_RULE;\n`,
    lexCtx
  );
  return {
    entries: lexCtx.GEM_ETY || {},
    aliases: lexCtx.GEM_ETY_ALIAS || {},
    etyRule: String(lexCtx.GEM_ETY_RULE || ''),
    fnRule: String(lexCtx.GEM_FN_RULE || ''),
  };
}

function getGreekLexicon() {
  if (!_cachedGreekLexicon) {
    const html = fs.readFileSync(SHELL_HTML_PATH, 'utf8');
    _cachedGreekLexicon = parseGreekLexiconFromHtml(html);
  }
  return _cachedGreekLexicon;
}

function getGreekLexiconKey(w) {
  const lex = getGreekLexicon();
  const l = String((w && w.lemma) || '').split(/[,/]/)[0].replace(/\(.*$/, '').trim().normalize('NFC');
  return lex.aliases[l] || l;
}

function loadShellMetadata() {
  const html = fs.readFileSync(SHELL_HTML_PATH, 'utf8');
  _cachedGreekLexicon = parseGreekLexiconFromHtml(html);

  const extractBetween = (startToken, endToken) => {
    const s = html.indexOf(startToken);
    if (s < 0) throw new Error(`shell.html에서 '${startToken}'을 찾을 수 없습니다.`);
    const e = html.indexOf(endToken, s);
    if (e < 0) throw new Error(`shell.html에서 '${endToken}'을 찾을 수 없습니다.`);
    return html.slice(s, e);
  };

  const hebCode = extractBetween('const HEB_BOOKS = [', 'const HEB_KEYS =');
  const gntCode = extractBetween('const GNT_BOOKS = [', 'const GNT_KEYS =');

  // CHAPTER_DATA_IDS 정적 매핑 추출
  const cdiStart = html.indexOf('const CHAPTER_DATA_IDS = {');
  const cdiEnd = html.indexOf('};', cdiStart) + 2;
  const cdiCode = html.slice(cdiStart, cdiEnd);

  // EXTRA_WORKS 정적 매핑 추출
  const ewStart = html.indexOf('const EXTRA_WORKS = {');
  const ewEnd = html.indexOf('};', ewStart) + 2;
  const ewCode = html.slice(ewStart, ewEnd);

  // STUDY_CHAPTERS 초기 정적 항목 추출 (iliad 1권 -> data-linesIliad 등 예외 매핑 보존)
  const scStart = html.indexOf('const STUDY_CHAPTERS = [');
  const scEnd = html.indexOf('];', scStart) + 2;
  const scCode = html.slice(scStart, scEnd);

  // 핵심 6대 작품 LINE_COUNTS 추출
  const lcStart = html.indexOf('const LINE_COUNTS = {');
  const lcEnd = html.indexOf('};', lcStart) + 2;
  const lcCode = html.slice(lcStart, lcEnd);

  // HAN_WORKS 추출 (정사 삼국지 외 한문 고전 11작품)
  const hwStart = html.indexOf('const HAN_WORKS = [');
  const hwEnd = hwStart >= 0 ? html.indexOf('];', hwStart) + 2 : -1;
  const hwCode = hwStart >= 0 && hwEnd > hwStart ? html.slice(hwStart, hwEnd) : 'const HAN_WORKS = [];';

  const ctx = {};
  vm.runInNewContext(
    `${hebCode}\n${gntCode}\n${cdiCode}\n${ewCode}\n${scCode}\n${lcCode}\n${hwCode}\n` +
    `this.HEB_BOOKS = HEB_BOOKS;\n` +
    `this.GNT_BOOKS = GNT_BOOKS;\n` +
    `this.CHAPTER_DATA_IDS = CHAPTER_DATA_IDS;\n` +
    `this.EXTRA_WORKS = EXTRA_WORKS;\n` +
    `this.STUDY_CHAPTERS = STUDY_CHAPTERS;\n` +
    `this.LINE_COUNTS = LINE_COUNTS;\n` +
    `this.HAN_WORKS = HAN_WORKS;\n`,
    ctx
  );

  // 정적 CHAPTER_DATA_IDS 기반 예외 (workKey:book -> fileId) 매핑 구성
  const staticFileIdMap = new Map();
  for (const ch of ctx.STUDY_CHAPTERS) {
    const fid = ctx.CHAPTER_DATA_IDS[ch.dataVar];
    if (fid) staticFileIdMap.set(`${ch.workKey}:${ch.book}`, fid);
  }

  // 전 작품 카탈로그 생성
  const works = [];

  // (A) 핵심 작품 + 정사 삼국지 + HAN_WORKS
  const coreDefs = [
    {
      key: 'iliad', name: 'Iliad', label: '일리아드', unit: '권',
      category: 'core', categoryLabel: '핵심 6대 작품',
      langGroup: 'greek', dialectNote: '호메로스 서사시 그리스어 (일리아스 v6 규격 적용)',
      refPrefix: 'Iliad ', refSep: '.', bookCount: 24,
      counts: ctx.LINE_COUNTS.iliad || [],
    },
    {
      key: 'meta', name: 'Meta', label: '변신 이야기', unit: '권',
      category: 'core', categoryLabel: '핵심 6대 작품',
      langGroup: 'latin', dialectNote: '고전 라틴어 서사시 (오비디우스 Metamorphoses)',
      refPrefix: 'Metamorphoses ', refSep: '.', bookCount: 15,
      counts: ctx.LINE_COUNTS.meta || [],
    },
    {
      key: 'genesis', name: 'Genesis', label: '창세기', unit: '장',
      category: 'core', categoryLabel: '핵심 6대 작품',
      langGroup: 'hebrew', dialectNote: '성경 히브리어 (Westminster Leningrad Codex)',
      refPrefix: '창세기 ', refSep: ':', bookCount: 50,
      counts: ctx.LINE_COUNTS.genesis || [],
    },
    {
      key: 'cid', name: 'Cid', label: '엘 시드의 노래', unit: '칸타르',
      category: 'core', categoryLabel: '핵심 6대 작품',
      langGroup: 'romance_es', dialectNote: '고대 카스티야어 서사시 (Cantar de mio Cid)',
      refPrefix: 'Cid ', refSep: '.', bookCount: 3,
      counts: ctx.LINE_COUNTS.cid || [],
    },
    {
      key: 'lusiadas', name: 'Lusiadas', label: '우스 루지아다스', unit: '권',
      category: 'core', categoryLabel: '핵심 6대 작품',
      langGroup: 'romance_pt', dialectNote: '고전 포르투갈어 서사시 (Os Lusíadas)',
      refPrefix: 'Lusiadas ', refSep: '.', bookCount: 10,
      counts: ctx.LINE_COUNTS.lusiadas || [],
    },
    {
      key: 'sanguo', name: 'Sanguo', label: '삼국지연의', unit: '회',
      category: 'core', categoryLabel: '핵심 6대 작품',
      langGroup: 'chinese', dialectNote: '고전 중국어 문언문/백화문 (그룹 B 스키마)',
      refPrefix: '삼국지연의 ', refSep: '回.', bookCount: 120,
      counts: [],
    },
    {
      key: 'sanguozhi', name: 'Sanguozhi', label: '정사 삼국지', unit: '권',
      category: 'hanmun', categoryLabel: '한문 고전',
      langGroup: 'chinese', dialectNote: '진수 정사 삼국지 문언문 (그룹 B 스키마)',
      refPrefix: '정사삼국지 ', refSep: '권.', bookCount: 65,
      counts: [],
    },
  ];
  works.push(...coreDefs);
  for (const h of ctx.HAN_WORKS || []) {
    works.push({
      key: h.key, name: h.name, label: h.label, unit: h.unit || '권',
      category: 'hanmun', categoryLabel: '한문 고전',
      langGroup: 'chinese', dialectNote: `${h.label}(${h.orig || ''}) 고전 한문 (그룹 B 스키마)`,
      refPrefix: h.ref || `${h.label} `, refSep: h.sep || '권.', bookCount: h.max || 1,
      counts: [],
    });
  }

  // (B) 히브리 구약 성경 38권 (창세기 제외)
  for (const b of ctx.HEB_BOOKS) {
    works.push({
      key: b.key, name: b.name, label: b.label, unit: b.unit || '장',
      category: 'hebrew_ot', categoryLabel: '히브리 구약 성경 (창세기 제외)',
      langGroup: 'hebrew', dialectNote: `성경 히브리어 (${b.label}, ${b.sec})`,
      refPrefix: `${b.label} `, refSep: ':', bookCount: b.counts.length,
      counts: b.counts,
    });
  }

  // (C) GNT_BOOKS (신약 헬라어, 70인역, 그리스 고전, 라틴 고전/교부, 불가타)
  for (const b of ctx.GNT_BOOKS) {
    let category = 'greek_nt';
    let categoryLabel = '신약 성경 (헬라어)';
    let langGroup = 'greek';
    let dialectNote = `코이네 성경 헬라어 (${b.label})`;

    if (b.lat) {
      langGroup = 'latin';
      if (b.grp === 'laVgOT') {
        category = 'latin_vulgate_ot';
        categoryLabel = '불가타 구약 (라틴어)';
        dialectNote = `클레멘스 불가타 성경 라틴어 (${b.label})`;
      } else if (b.grp === 'laVgNT') {
        category = 'latin_vulgate_nt';
        categoryLabel = '불가타 신약 (라틴어)';
        dialectNote = `클레멘스 불가타 성경 라틴어 (${b.label})`;
      } else {
        category = 'latin_classic';
        categoryLabel = '라틴 고전·교부';
        dialectNote = `${b.lang || '고전 라틴어'} (${b.sec} · ${b.label})`;
      }
    } else if (b.lxx) {
      category = 'greek_lxx';
      categoryLabel = '70인역 구약 (LXX 헬라어)';
      dialectNote = `70인역(LXX) 헬라어 (${b.label})`;
    } else if (b.grp) {
      category = 'greek_classic';
      categoryLabel = '그리스 고전 (서사·역사·철학·비극)';
      dialectNote = `${b.lang || '고대 그리스어'} (${b.sec} · ${b.label})`;
    }

    works.push({
      key: b.key, name: b.name, label: b.label, unit: b.unit || '장',
      category, categoryLabel, langGroup, dialectNote,
      refPrefix: `${b.label} `, refSep: b.sep || ':',
      bookCount: b.counts.length, counts: b.counts,
      line1: !!b.line1,
    });
  }

  function getFileId(work, book) {
    const special = staticFileIdMap.get(`${work.key}:${book}`);
    if (special) return special;
    return `data-lines${work.name}${book}`;
  }

  return {
    works,
    byKey: new Map(works.map(w => [w.key, w])),
    chapterDataIds: ctx.CHAPTER_DATA_IDS,
    getFileId,
  };
}

// ============================================================================
// 4. 데이터 파일 읽기 / 병합 / Atomic Write (node --check + .tmp.js -> rename)
// ============================================================================
function refLineNo(ref) {
  const m = String(ref || '').match(/(\d+)(?:\s*[-–]\s*\d+)?\s*$/);
  return m ? parseInt(m[1], 10) : Number.MAX_SAFE_INTEGER;
}

function isRowCoded(row) {
  if (!row || typeof row !== 'object') return false;
  if (row.plain) return false;
  // 인접 행에 병합되어 의도적으로 비워둔 플레이스홀더(예: Iliad 6.257, plain 아님 & words:[])는 완료 처리해 API 낭비 방지
  if (Array.isArray(row.words) && row.words.length === 0) return true;
  if (!Array.isArray(row.words) || row.words.length === 0) return false;
  // 기존 레거시 코딩 행 포함: 최소 1개 단어가 품사·뜻/구문 정보를 가지면 완성 행으로 판정
  const w0 = row.words[0];
  return Boolean(w0 && w0.pos && (w0.syntax || w0.gloss_kr || w0.meaning || w0.etymology));
}

// book 파일 캐시 (data-book*.js 는 한 번만 평가해 재사용)
const bookBundleCache = new Map();

function evalRawChapterFile(filePath) {
  const code = fs.readFileSync(filePath, 'utf8');
  // 단일 챕터 파일(data-lines*.js) 고속 파싱 경로: 순수 JSON 배열이면 vm 오버헤드 생략
  if (!code.includes('(function') && !code.includes('data-book')) {
    const keyRe = /window\.__RAW_CHAPTER_DATA\['([^']+)'\]\s*=\s*\[/g;
    const match = keyRe.exec(code);
    if (match && !keyRe.exec(code)) {
      const fileId = match[1];
      const arrStart = match.index + match[0].length - 1;
      const arrEnd = code.lastIndexOf('];');
      if (arrEnd > arrStart) {
        try {
          const arr = JSON.parse(code.slice(arrStart, arrEnd + 1));
          const out = { [fileId]: arr };
          if (code.includes(`'delta:${fileId}'`) || code.includes(`"delta:${fileId}"`)) {
            out[`delta:${fileId}`] = true;
          }
          return out;
        } catch {
          // 폴백: 아래 vm 평가 수행
        }
      }
    }
  }
  const ctx = { window: {} };
  vm.runInNewContext(code, ctx, { filename: filePath });
  return ctx.window.__RAW_CHAPTER_DATA || {};
}

function getWorkDataDir(work) {
  // 한문(langGroup 'chinese')은 data/hanmun 아래. 폴더를 옮기기 전 data/chinese 만 있으면 그쪽을 쓴다
  if (work.langGroup === 'chinese') {
    const han = path.join(DATA_DIR, 'hanmun', work.key), old = path.join(DATA_DIR, 'chinese', work.key);
    return fs.existsSync(han) || !fs.existsSync(old) ? han : old;
  }
  // 로망스어는 언어별 폴더: 스페인어 data/spanish, 포르투갈어 data/portuguese
  const langDir = work.langGroup === 'romance_es' ? 'spanish'
    : work.langGroup === 'romance_pt' ? 'portuguese'
    : (work.langGroup || 'misc');
  return path.join(DATA_DIR, langDir, work.key);
}

function getBookBundle(work) {
  const bundlePath = path.join(getWorkDataDir(work), `data-book${work.name}.js`);
  if (!fs.existsSync(bundlePath)) return null;
  if (bookBundleCache.has(bundlePath)) return bookBundleCache.get(bundlePath);
  const data = evalRawChapterFile(bundlePath);
  bookBundleCache.set(bundlePath, data);
  return data;
}

/**
 * 특정 (work, book)의 현재 행 배열과 저장 모드(delta vs full)를 로드한다.
 * shell.html의 loadChapterScript() 병합 규칙과 100% 동일하게 동작한다.
 */
function loadChapterState(meta, work, book) {
  const fileId = meta.getFileId(work, book);
  const linePath = path.join(getWorkDataDir(work), `${fileId}.js`);
  const hasLineFile = fs.existsSync(linePath);

  const bundle = getBookBundle(work);
  const bundleRows = bundle && Array.isArray(bundle[fileId]) ? bundle[fileId] : null;

  let lineRows = null;
  let existingIsDelta = false;
  if (hasLineFile) {
    const raw = evalRawChapterFile(linePath);
    existingIsDelta = Boolean(raw[`delta:${fileId}`]);
    if (Array.isArray(raw[fileId])) {
      lineRows = raw[fileId];
    }
  }

  let rows = [];
  if (bundleRows && lineRows) {
    // 원문 묶음(bundle) 위에 장 파일(lineRows)의 완성 행을 덮어씀
    const byRef = new Map(bundleRows.map(r => [r.ref, r]));
    for (const r of lineRows) {
      if (!r || !r.ref) continue;
      if (!r.plain || !byRef.has(r.ref)) {
        byRef.set(r.ref, r);
      }
    }
    rows = Array.from(byRef.values()).sort((a, b) => refLineNo(a.ref) - refLineNo(b.ref));
  } else if (lineRows) {
    rows = lineRows.slice();
  } else if (bundleRows) {
    rows = bundleRows.slice();
  }

  // 저장 형식 결정:
  // - data-book 번들이 있고 (장 파일이 아직 없거나 기존 장 파일이 delta 형식)이면 delta 모드로 저장
  // - 그 외(번들 없는 Iliad/Cid/Sanguo/Meta1 또는 이미 전체 배열이 들어있는 장 파일)는 full 모드로 저장
  const useDeltaMode = Boolean(bundleRows && (!hasLineFile || existingIsDelta));

  return {
    fileId,
    linePath,
    hasLineFile,
    hasBundle: Boolean(bundleRows),
    existingIsDelta,
    useDeltaMode,
    rows,
  };
}

/**
 * Atomic Write + node --check 문법 검증
 * 1) data/<lang>/<work>/<fileId>.tmp.js 에 기록
 * 2) node --check 로 JS 문법 검증 (실패 시 .tmp.js 삭제 후 예외 throw, 기존 파일 무손상)
 * 3) fs.renameSync 로 원자적 교체
 */
function atomicWriteJsFile(finalPath, jsContent) {
  const dir = path.dirname(finalPath);
  fs.mkdirSync(dir, { recursive: true });
  const base = path.basename(finalPath, '.js');
  const tmpPath = path.join(dir, `${base}.tmp.js`);
  fs.writeFileSync(tmpPath, jsContent, 'utf8');
  try {
    execFileSync(process.execPath, ['--check', tmpPath], {
      stdio: 'pipe',
      timeout: 30_000,
    });
  } catch (err) {
    try { fs.unlinkSync(tmpPath); } catch (_) {}
    const stderr = err?.stderr ? String(err.stderr).trim() : err.message;
    throw new Error(`node --check 문법 검증 실패 (${path.basename(finalPath)}): ${stderr}`);
  }
  fs.renameSync(tmpPath, finalPath);
}

function saveChapterState(chapterState) {
  const { fileId, linePath, useDeltaMode, rows } = chapterState;
  const sorted = rows.slice().sort((a, b) => refLineNo(a.ref) - refLineNo(b.ref));

  let jsContent;
  if (useDeltaMode) {
    // delta 모드: 완성된(!plain) 행만 저장 -> 미완성/실패 행은 data-book*.js의 plain:true 상태로 유지
    const codedOnly = sorted.filter(r => isRowCoded(r));
    const jsonStr = JSON.stringify(codedOnly, null, 1);
    jsContent =
      `window.__RAW_CHAPTER_DATA = window.__RAW_CHAPTER_DATA || {};\n` +
      `window.__RAW_CHAPTER_DATA['delta:${fileId}'] = true;\n` +
      `window.__RAW_CHAPTER_DATA['${fileId}'] = ${jsonStr};\n`;
  } else {
    // full 모드: 완성 행 + 미완성(plain:true) 행 전체를 정렬 보존
    const jsonStr = JSON.stringify(sorted, null, 1);
    jsContent =
      `window.__RAW_CHAPTER_DATA = window.__RAW_CHAPTER_DATA || {};\n` +
      `window.__RAW_CHAPTER_DATA['${fileId}'] = ${jsonStr};\n`;
  }

  atomicWriteJsFile(linePath, jsContent);
}

function atomicWriteJson(filePath, obj) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.tmp.json`;
  fs.writeFileSync(tmpPath, JSON.stringify(obj, null, 2) + '\n', 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function readJsonSafe(filePath, fallback) {
  if (!fs.existsSync(filePath)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

// ============================================================================
// 5. herodotus-tools.js 통합 검증 엔진
//    (checkRef, sents, BANNED 필터, principalParts 6/4슬롯, 실명 서지 인용)
// ============================================================================
const BANNED = {
  // 필수 필드 전체가 이 값이면 불완전(Hard Error)으로 차단
  hardPlaceholders: new Set([
    '', '-', '--', '—', '–', '...', '…', 'n/a', 'na', 'null', 'undefined', 'none',
    '없음', '해당없음', '해당 없음', '미상', '(미상)', '미정', 'tbd', 'todo', '?',
  ]),
  // 통사/배경 필드에 복붙·생략 성의없는 표현이 나오면 차단(Hard Error)
  lazyCopy: [
    /^나머지는\s*비슷/i,
    /^위와\s*같음\.?$/i,
    /^동일함\.?$/i,
    /^상동\.?$/i,
    /^생략\.?$/i,
  ],
  // 서지 인용 익명화 표현 (Soft 경고 -> .review-notes.json 기록)
  anonymousCitation: [
    /학자들에\s*따르면/,
    /학자들은\s*(?:보통|대체로|일반적으로)?/,
    /일설에는/,
    /일부\s*학설에\s*따르면/,
    /일부\s*연구자들은/,
    /학계에서는/,
    /전통적으로\s*여겨/,
    /according\s+to\s+(?:some\s+)?scholars/i,
    /scholars\s+(?:say|believe|argue)/i,
  ],
  // 현재 비활성화 필드 (§A-5)
  disabledRowFields: ['meter'],
};

// 언어별 지정 서지(실명 인용 검사 정규식)
const NAMED_CITATIONS = {
  greek: /\b(LSJ|Liddell|Chantraine|DELG|Beekes|EDG|Frisk|GEW|Smyth|BDAG|Muraoka|Denniston|Kühner|Goodwin|Cunliffe|Autenrieth|West|Kirk|Leaf|Janko)\b/i,
  latin: /\b(OLD|Oxford Latin|de Vaan|EDL|Ernout|Meillet|DELL|Lewis|Short|TLL|Pinkster|Woodcock|Gildersleeve|Walde|Hofmann|Blaise|Tarrant)\b/i,
  hebrew: /\b(HALOT|BDB|Brown-Driver-Briggs|Joüon|Jouon|Muraoka|Gesenius|GKC|Waltke|O'Connor|TWOT|TDOT|Koehler|Baumgartner|Bauer-Leander)\b/i,
  romance_es: /\b(Corominas|DCECH|Penny|Menéndez Pidal|Menendez Pidal|DRAE|RAE|Alvar|Lapesa)\b/i,
  romance_pt: /\b(Houaiss|Machado|DELP|Cunha|DELPu|Nascentes|Bueno|Vázquez Cuesta|Said Ali)\b/i,
  chinese: /(說文解字|설문해자|허신|許慎|Baxter|Sagart|Schuessler|廣韻|광운|高明|古文字類編|고문자유편|Karlgren|칼그렌|王力|왕력|段玉裁|단옥재|집운|集韻|옥편|玉篇)/i,
};

// 그리스어 기능어 판정 (shell.html isFnWord + GEM_ETY 연동: 기능어는 syntax/background 최소화)
const GREEK_FUNC_POS = new Set(['관사', '전치사', '접속사', '소사', '불변화사', '정관사', '접속사(불변화사)']);
const GREEK_FUNC_WORDS = new Set(['καί', 'καὶ', 'δέ', 'δὲ', 'δʼ', "δ'", 'μέν', 'μὲν', 'γάρ', 'γὰρ', 'οὐ', 'οὐκ', 'οὐχ', 'ἀλλά', 'ἀλλὰ', 'ἀλλʼ', "ἀλλ'", 'ἄρα', 'ἄρ', 'ῥα', 'δή', 'δὴ', 'τε', 'τέ', 'τʼ', "τ'"]);

// 100% 비모호·비활용 그리스어 고정 기능어 사전 (AI는 g, k, s 3개 키만 출력 -> 나머지 6개 필드 무료 자동 채움)
// 주의: 복수 격지배 전치사(ἐπί/κατά/παρά/πρός 등) 및 동음이의어(ὡς/ὅς/ὁ 등)는 제외
const FIXED_GREEK_FUNC_SPECS = [
  { forms: ['καί', 'καὶ'], pos: '접속사', lemma: 'καί', parse: 'coord.conj.', gloss_en: 'and', background: '앞뒤 구나 절을 대등하게 연결하는 기본 접속사이다.' },
  { forms: ['δέ', 'δὲ', 'δ᾽'], pos: '접속사', lemma: 'δέ', parse: 'postpos.conj.', gloss_en: 'and / but', background: '서사를 다음 동작이나 대조적 상황으로 전환하는 후치 접속사이다.' },
  { forms: ['μέν', 'μὲν'], pos: '소사', lemma: 'μέν', parse: 'postpos.part.', gloss_en: 'on the one hand / indeed', background: '후행하는 δέ 등과 호응해 대조·강조의 틀을 여는 후치 소사이다.' },
  { forms: ['γάρ', 'γὰρ'], pos: '접속사', lemma: 'γάρ', parse: 'postpos.conj.', gloss_en: 'for', background: '앞선 진술의 이유나 배경 설명을 도입하는 후치 접속사이다.' },
  { forms: ['τε', 'τέ', 'τὲ', 'τ᾽'], pos: '접속사', lemma: 'τε', parse: 'enclitic.conj.', gloss_en: 'and', background: '어구나 절을 긴밀하게 병렬 연결하는 전접 접속사이다.' },
  { forms: ['ἀλλά', 'ἀλλὰ', 'ἀλλ᾽'], pos: '접속사', lemma: 'ἀλλά', parse: 'advers.conj.', gloss_en: 'but', background: '앞선 진술을 강하게 반전시키거나 화제를 전환하는 역접 접속사이다.' },
  { forms: ['οὐ', 'οὐκ', 'οὐχ', 'οὔ', 'οὐχί', 'οὐχὶ'], pos: '부사', lemma: 'οὐ', parse: 'neg.adv.', gloss_en: 'not', background: '객관적 사실이나 직설법 진술을 부정하는 기본 부정 부사이다.' },
  { forms: ['οὐδέ', 'οὐδὲ', 'οὐδ᾽'], pos: '접속사', lemma: 'οὐδέ', parse: 'neg.conj.', gloss_en: 'and not / nor', background: '앞선 부정이나 문맥을 이어받아 부정을 추가·강조하는 접속사이다.' },
  { forms: ['οὔτε', 'οὔτ᾽', 'οὔθ᾽'], pos: '접속사', lemma: 'οὔτε', parse: 'neg.conj.', gloss_en: 'neither / nor', background: '짝을 이루어 둘 이상의 요소를 병렬 부정하는 접속사이다.' },
  { forms: ['μή', 'μὴ'], pos: '부사', lemma: 'μή', parse: 'neg.adv.', gloss_en: 'not', background: '금지·의지·조건 등 비사실적 서법을 부정하는 부사이다.' },
  { forms: ['μηδέ', 'μηδὲ', 'μηδ᾽'], pos: '접속사', lemma: 'μηδέ', parse: 'neg.conj.', gloss_en: 'and not / nor', background: '명령·금지·조건 문맥에서 부정을 연속·강조하는 접속사이다.' },
  { forms: ['ἄρα', 'ἄρ', 'ἄρ᾽', 'ῥα', 'ῥά', 'ῥὰ', 'ῥ᾽'], pos: '소사', lemma: 'ἄρα', parse: 'enclitic.part.', gloss_en: 'then / accordingly', background: '앞선 사건과의 자연스러운 인과·서사적 연결을 표시하는 소사이다.' },
  { forms: ['δή', 'δὴ'], pos: '소사', lemma: 'δή', parse: 'emph.part.', gloss_en: 'indeed / now', background: '직전 어구나 절의 시점·확실성을 강조하는 소사이다.' },
  { forms: ['γε', 'γέ', 'γὲ', 'γ᾽'], pos: '소사', lemma: 'γε', parse: 'enclitic.part.', gloss_en: 'at least / indeed', background: '직전 단어를 한정하거나 강조하는 전접 소사이다.' },
  { forms: ['περ', 'πέρ', 'πὲρ'], pos: '소사', lemma: 'περ', parse: 'enclitic.part.', gloss_en: 'very / even though', background: '직전 어구의 의미를 강화하거나 양보의 뉘앙스를 더하는 전접 소사이다.' },
  { forms: ['αὐτάρ', 'αὐτὰρ'], pos: '접속사', lemma: 'αὐτάρ', parse: 'coord.conj.', gloss_en: 'but / yet', background: '호메로스 서사시에서 장면을 빠르게 전환하는 역접·전환 접속사이다.' },
  { forms: ['ἀτάρ', 'ἀτὰρ'], pos: '접속사', lemma: 'ἀτάρ', parse: 'advers.conj.', gloss_en: 'but / however', background: '앞선 진술과 대비되는 내용을 도입하는 전환 접속사이다.' },
  { forms: ['ἐπεί', 'ἐπεὶ'], pos: '접속사', lemma: 'ἐπεί', parse: 'subord.conj.', gloss_en: 'when / since', background: '시간적 선행이나 원인을 나타내는 종속절을 이끄는 접속사이다.' },
  { forms: ['εἰ', 'εἴ'], pos: '접속사', lemma: 'εἰ', parse: 'cond.conj.', gloss_en: 'if', background: '가정이나 조건을 제시하는 종속절을 이끄는 조건 접속사이다.' },
  { forms: ['ἔπειτα', 'ἔπειτ᾽', 'ἔπειθ᾽'], pos: '부사', lemma: 'ἔπειτα', parse: 'temp.adv.', gloss_en: 'then / next', background: '서사 진행상 뒤이어 일어나는 동작의 순서를 표시하는 시간 부사이다.' },
  { forms: ['νῦν', 'νυν'], pos: '부사', lemma: 'νῦν', parse: 'temp.adv.', gloss_en: 'now', background: '발화 시점이나 현재 상황으로 초점을 모으는 시간 부사이다.' },
  { forms: ['ἐν', 'ἐνί', 'ἐνὶ', 'εἰν', 'εἰνί', 'εἰνὶ'], pos: '전치사', lemma: 'ἐν', parse: 'prep.+dat.', gloss_en: 'in / among', background: '여격과 결합해 정지된 공간적 위치나 범위를 지정하는 전치사이다.' },
  { forms: ['ἐκ', 'ἐξ'], pos: '전치사', lemma: 'ἐκ', parse: 'prep.+gen.', gloss_en: 'out of / from', background: '속격과 결합해 출발점이나 유래를 나타내는 전치사이다.' },
  { forms: ['ἀπό', 'ἀπὸ', 'ἀπ᾽', 'ἀφ᾽'], pos: '전치사', lemma: 'ἀπό', parse: 'prep.+gen.', gloss_en: 'from / away from', background: '속격과 결합해 분리나 이탈의 기점을 표시하는 전치사이다.' },
  { forms: ['εἰς', 'ἐς'], pos: '전치사', lemma: 'εἰς', parse: 'prep.+acc.', gloss_en: 'into / to', background: '대격과 결합해 동작의 도달점과 방향을 나타내는 전치사이다.' },
  { forms: ['σύν', 'σὺν', 'ξύν', 'ξὺν'], pos: '전치사', lemma: 'σύν', parse: 'prep.+dat.', gloss_en: 'with', background: '여격과 결합해 동반이나 수단을 나타내는 전치사이다.' },
  { forms: ['πρό', 'πρὸ'], pos: '전치사', lemma: 'πρό', parse: 'prep.+gen.', gloss_en: 'before / in front of', background: '속격과 결합해 공간적·시간적 선행이나 보호를 나타내는 전치사이다.' },
  { forms: ['ἄν', 'ἂν'], pos: '소사', lemma: 'ἄν', parse: 'modal.part.', gloss_en: '(modal particle)', background: '동사의 서법에 조건적·잠재적 의미를 부여하는 양태 소사이다.' },
  { forms: ['κε', 'κέ', 'κὲ', 'κεν', 'κέν', 'κὲν', 'κ᾽'], pos: '소사', lemma: 'κε', parse: 'enclitic.part.', gloss_en: '(modal particle)', background: '호메로스 서사시에서 조건·잠재 서법을 표시하는 전접 양태 소사이다.' },
  { forms: ['ὄφρα', 'ὄφρ᾽'], pos: '접속사', lemma: 'ὄφρα', parse: 'subord.conj.', gloss_en: 'so that / until', background: '호메로스 서사시에서 목적절이나 시간절을 이끄는 종속 접속사이다.' },
  { forms: ['ἵνα', 'ἵν᾽'], pos: '접속사', lemma: 'ἵνα', parse: 'subord.conj.', gloss_en: 'in order that', background: '접속법·희구법과 결합해 목적을 나타내는 종속 접속사이다.' },
  { forms: ['ὅτε', 'ὅτ᾽'], pos: '접속사', lemma: 'ὅτε', parse: 'subord.conj.', gloss_en: 'when', background: '사건이 일어난 시점을 지정하는 시간 종속 접속사이다.' },
  { forms: ['ὅτι'], pos: '접속사', lemma: 'ὅτι', parse: 'subord.conj.', gloss_en: 'that / because', background: '명사절이나 이유 종속절을 도입하는 접속사이다.' },
  { forms: ['τότε', 'τότ᾽'], pos: '부사', lemma: 'τότε', parse: 'temp.adv.', gloss_en: 'then', background: '서사의 전환 시점을 지시하는 시간 부사이다.' },
  { forms: ['ἔτι', 'ἔτ᾽'], pos: '부사', lemma: 'ἔτι', parse: 'temp.adv.', gloss_en: 'still / yet', background: '동작이나 상태의 지속·추가를 표시하는 부사이다.' },
  { forms: ['πρίν', 'πρὶν'], pos: '접속사', lemma: 'πρίν', parse: 'subord.conj.', gloss_en: 'before', background: '시간적 선후 관계를 표시하는 부사·접속사이다.' },
  { forms: ['οὕνεκα', 'οὕνεκ᾽'], pos: '접속사', lemma: 'οὕνεκα', parse: 'subord.conj.', gloss_en: 'because', background: '이유나 원인을 제시하는 종속 접속사이다.' },
  { forms: ['εἵνεκα', 'ἕνεκα', 'εἵνεκ᾽', 'ἕνεκ᾽'], pos: '전치사', lemma: 'ἕνεκα', parse: 'prep.+gen.', gloss_en: 'for the sake of / because of', background: '속격과 결합해 목적이나 이유를 나타내는 후치 전치사이다.' },
  { forms: ['αἰ', 'αἴ'], pos: '접속사', lemma: 'αἰ', parse: 'cond.conj.', gloss_en: 'if', background: '호메로스 방언에서 조건이나 기원을 이끄는 접속사이다.' },
  { forms: ['ἤν'], pos: '접속사', lemma: 'ἐάν', parse: 'cond.conj.', gloss_en: 'if', background: '접속법과 결합해 가정 조건절을 이끄는 축약 접속사이다.' },
  { forms: ['ἤδη'], pos: '부사', lemma: 'ἤδη', parse: 'temp.adv.', gloss_en: 'already / now', background: '사태의 즉각적 도래나 완료된 시점을 표시하는 시간 부사이다.' },
  { forms: ['ἠδέ', 'ἠδὲ', 'ἠδ᾽'], pos: '접속사', lemma: 'ἠδέ', parse: 'coord.conj.', gloss_en: 'and', background: '호메로스 서사시에서 명사나 구를 대등하게 잇는 시적 접속사이다.' },
  { forms: ['ὅθι'], pos: '부사', lemma: 'ὅθι', parse: 'rel.adv.', gloss_en: 'where', background: '장소를 지시하는 호메로스 관계 부사이다.' },
  { forms: ['ὁπότε', 'ὁπότ᾽', 'ὁππότε', 'ὁππότ᾽'], pos: '접속사', lemma: 'ὁπότε', parse: 'subord.conj.', gloss_en: 'whenever / when', background: '일반적·반복적 시간 조건을 이끄는 종속 접속사이다.' },
  { forms: ['ὣς'], pos: '부사', lemma: 'ὣς', parse: 'dem.adv.', gloss_en: 'thus / so', background: '앞선 발언이나 장면을 요약·전환하는 호메로스 지시 부사이다.' },
];

const FIXED_GREEK_FUNC_MAP = new Map();
for (const spec of FIXED_GREEK_FUNC_SPECS) {
  for (const f of spec.forms) {
    FIXED_GREEK_FUNC_MAP.set(normalizeGreekSurface(f), spec);
  }
}

function lookupFixedGreekFunctionWord(surface) {
  const norm = normalizeGreekSurface(surface);
  return norm ? (FIXED_GREEK_FUNC_MAP.get(norm) || null) : null;
}

// 압축 JSON 단축 키 -> 정식 스키마 키 복원 (기존 전체 키 응답과 100% 하위 호환)
const COMPACT_WORD_KEY_MAP = {
  p: 'pos',
  l: 'lemma',
  pp: 'principalParts',
  rt: 'root',
  pa: 'parse',
  k: 'gloss_kr',
  e: 'gloss_en',
  s: 'syntax',
  b: 'background',
  et: 'etymology',
  py: 'pinyin',
  kr: 'kr_reading',
  m: 'meaning',
  si: 'simplified',
};

function expandCompactWord(srcW) {
  if (!srcW || typeof srcW !== 'object') return srcW;
  const out = {};
  for (const [k, v] of Object.entries(srcW)) {
    const mapped = COMPACT_WORD_KEY_MAP[k] || k;
    if (out[mapped] === undefined) out[mapped] = v;
  }
  return out;
}

function expandCompactRow(rawRow) {
  if (!rawRow || typeof rawRow !== 'object') return rawRow;
  const out = { ...rawRow };
  if (out.ref === undefined && typeof out.r === 'string') out.ref = out.r;
  if (out.trans === undefined && typeof out.t === 'string') out.trans = out.t;
  if (out.textcrit === undefined && typeof out.tc === 'string') out.textcrit = out.tc;
  if (out.words === undefined && Array.isArray(out.w)) out.words = out.w;
  if (Array.isArray(out.words)) {
    out.words = out.words.map(expandCompactWord);
  }
  return out;
}

function isGreekFunctionWord(w) {
  if (lookupFixedGreekFunctionWord(w.g)) return true;
  const pos = String(w.pos || '').trim();
  if (GREEK_FUNC_POS.has(pos) || /관사|전치사|접속사|소사|불변화사/.test(pos)) return true;
  const lex = getGreekLexicon();
  const lexEntry = lex.entries[getGreekLexiconKey(w)];
  if (lexEntry && !lexEntry.full) return true;
  const gClean = String(w.g || '').replace(/[.,;·:!?«»"'()[\]]/g, '').trim().toLowerCase();
  const lemmaClean = String(w.lemma || '').split(/[,(\s]/)[0].trim().toLowerCase();
  return GREEK_FUNC_WORDS.has(gClean) || GREEK_FUNC_WORDS.has(lemmaClean);
}

/**
 * 그리스어 마스터 렉시콘("@" / "@사전" / 키 생략) + 고정 기능어 자동 채움:
 * - (0) 100% 비모호 고정 기능어(καί, δέ, μέν 등)는 누락된 pos/lemma/parse/gloss_en/background 자동 채움
 * - (1) 우선순위 1: shell.html의 GEM_ETY (45개 검수본)
 * - (2) 우선순위 2: data/lexicons/lexicon-greek.json (코퍼스·3.8-flash 엄선 7,100+ 표제어 어원 및 1,900+ 동사 6슬롯)
 * - 표제어가 사전에 있고 모델이 "@" 또는 "@사전"을 쓰거나 키(et/pp)를 생략하면 검수본으로 자동 채움
 * - 사전에 없는 단어에 모델이 "@" 또는 "@사전"을 오용하거나 키를 생략하면 빈 문자열 유지 -> Hard 차단
 */
function expandGreekLexiconWord(w) {
  const fixedFn = lookupFixedGreekFunctionWord(w.g);
  if (fixedFn) {
    if (!String(w.pos || '').trim()) w.pos = fixedFn.pos;
    if (!String(w.lemma || '').trim()) w.lemma = fixedFn.lemma;
    if (!String(w.parse || '').trim()) w.parse = fixedFn.parse;
    if (!String(w.gloss_en || '').trim()) w.gloss_en = fixedFn.gloss_en;
    if (!String(w.background || '').trim()) w.background = fixedFn.background;
  }

  const shellLex = getGreekLexicon();
  const extLex = getExternalGreekLexicon();
  let key = getGreekLexiconKey(w);
  if ((!key || (!shellLex.entries[key] && !extLex.byLemma[key])) && w.g) {
    const mappedLk = extLex.surfaceToLemma[normalizeGreekSurface(w.g)];
    if (mappedLk) key = shellLex.aliases[mappedLk] || mappedLk;
  }
  const shellEntry = shellLex.entries[key];
  const extEntry = extLex.byLemma[key];

  const isEtyTag = /^\s*@(?:사전)?\s*$/.test(String(w.etymology || ''));
  const isPpTag = /^\s*@(?:사전)?\s*$/.test(String(w.principalParts || ''));

  let matched = false;
  if (shellEntry && shellEntry.t) {
    w.etymology = shellEntry.t;
    matched = true;
  } else if (extEntry && extEntry.etymology) {
    if (isEtyTag || !String(w.etymology || '').trim()) {
      w.etymology = extEntry.etymology;
    }
    matched = true;
  } else if (isEtyTag) {
    w.etymology = '';
  }

  // 동사 6슬롯 principalParts도 사전에 검수본이 있으면 "@" / "@사전" 또는 키 생략 시 자동 채움
  if (extEntry && extEntry.principalParts && isVerbDerived(w)) {
    if (isPpTag || !String(w.principalParts || '').trim()) {
      w.principalParts = extEntry.principalParts;
    }
  } else if (isPpTag) {
    w.principalParts = '';
  }

  return matched;
}

/**
 * 한국어/다국어 문장 수 계산 (herodotus-tools.js sents() 통합)
 * 약어(e.g., sg., nom., aor., Pl., Il. 등)와 장절 숫자(1.1, 1.76.1)에 속지 않고 실제 문장 수를 센다.
 */
function sents(text) {
  if (typeof text !== 'string') return 0;
  let s = text.trim();
  if (!s) return 0;

  // 괄호 안 형식표기([PRED ...], [CP ...]) 내부 마침표/줄임표 마스킹
  s = s.replace(/\[[^\]]*\]/g, m => m.replace(/[.!?]/g, '_'));
  // 숫자.숫자 (예: 1.76.1, §1.2) 마스킹
  s = s.replace(/\d+\.\d+(?:\.\d+)*/g, 'NUM');
  // 줄임표(...) 마스킹
  s = s.replace(/\.{2,}/g, '…');
  // 학술/문법 약어 마침표 마스킹
  s = s.replace(
    /\b(e\.g|i\.e|cf|ca|vs|etc|al|ff|sg|pl|du|nom|gen|dat|acc|voc|abl|loc|inst|act|mid|pass|mp|ind|subj|opt|imp|part|ptc|inf|pres|impf|fut|aor|perf|plup|futperf|1st|2nd|3rd|m|f|n|conj|adv|prep|pron|art|neg|coord|subord|qal|niph|piel|pual|hiph|hoph|hitp|Hom|Il|Od|Hdt|Pl|Arist|Soph|Thuc|Verg|Aen|Ov|Met|Caes|Cic|Hor|Aug|Gen|Exod|Matt|Mark|Luke|John|Rom|Cor|LXX|Vulg)\./gi,
    '$1_'
  );

  // 한국어 종결어미 + 문장부호 또는 일반 마침표/물음표/느낌표 기준 분리
  const parts = s
    .split(/(?:[.!?]+(?:\s+|$)|(?<=[다요음함임됨라까냐지])\.(?:\s*|$))/)
    .map(p => p.trim())
    .filter(p => p.length >= 2);
  return parts.length;
}

/**
 * ref 무결성 검증 (herodotus-tools.js checkRef() 통합)
 */
function checkRef(row, expectedRef) {
  if (!row || typeof row.ref !== 'string') {
    return { ok: false, reason: 'ref 필드가 문자열이 아님' };
  }
  const actual = row.ref.trim();
  const expected = String(expectedRef || '').trim();
  if (actual !== expected) {
    return { ok: false, reason: `ref 불일치 (기대: "${expected}", 실제: "${actual}")` };
  }
  if (!/\d+$/.test(actual)) {
    return { ok: false, reason: `ref 끝이 숫자가 아님 ("${actual}")` };
  }
  if (/\d+\s*[-–/]\s*\d+\s*$/.test(actual) || /[(\[]/.test(actual)) {
    return { ok: false, reason: `ref에 금지된 범위/괄호 표기 포함 ("${actual}")` };
  }
  return { ok: true };
}

/**
 * 동사 파생형 판정 (정동사·분사·부정사·명령법·접속법·희구법 등)
 */
function isVerbDerived(w) {
  const pos = String(w.pos || '').trim();
  const parse = String(w.parse || '').toLowerCase();
  if (/(동사|분사|부정사)/.test(pos)) return true;
  // 소사·불변화사·접속사·전치사·관사·감탄사·부사·명사·대명사·수사의 'part.'는 particle(소사)이므로 분사로 오인하지 않음
  if (/^(소사|불변화사|접속사|전치사|관사|정관사|감탄사|부사|대명사|수사|명사)/.test(pos)) return false;
  if (/\b(ind|subj|opt|imp|inf|ptc|ger|gerund|supine)\b/.test(parse)) return true;
  if (/\bpart\b/.test(parse) && !/\b(enclitic|modal|adv|neg|interrog|emph|coord|subord|postpos)\.part\b/.test(parse)) {
    return true;
  }
  if (/\b(aor|impf|fut|perf|plup|futperf)\b/.test(parse) && /\b(act|mid|pass|mp|dep)\b/.test(parse)) return true;
  return false;
}

/**
 * principalParts 검증 (그리스어 6슬롯 / 라틴어 4슬롯 / 히브리어·로망스어·중국어 생략)
 */
function validatePrincipalParts(w, langGroup) {
  if (langGroup === 'hebrew' || langGroup === 'romance_es' || langGroup === 'romance_pt' || langGroup === 'chinese') {
    if ('principalParts' in w) {
      delete w.principalParts;
      return { ok: true, soft: `${langGroup} 스키마에서 금지된 principalParts 필드를 자동 제거함` };
    }
    return { ok: true };
  }

  const expectedSlots = langGroup === 'greek' ? 6 : 4;
  const verbLike = isVerbDerived(w);

  if (!verbLike) {
    // 비동사에 불필요한 빈 principalParts가 들어온 경우 정리
    if (w.principalParts === '' || w.principalParts === null) delete w.principalParts;
    return { ok: true };
  }

  if (w.principalParts === undefined || w.principalParts === null || String(w.principalParts).trim() === '') {
    return { ok: false, hard: `동사 파생형("${w.g}", pos="${w.pos}", parse="${w.parse}")에 principalParts 누락` };
  }

  // 배열로 잘못 온 경우 정규화
  let ppStr = Array.isArray(w.principalParts)
    ? w.principalParts.map(x => String(x || '').trim()).join(' – ')
    : String(w.principalParts).trim();

  // 구분자 분리: " – ", " — ", " - " 우선, 라틴어 4슬롯은 쉼표 구분도 허용 후 " – "로 통일
  let slots = ppStr.split(/\s*[–—]\s*/).map(s => s.trim()).filter(Boolean);
  if (slots.length !== expectedSlots) {
    const byHyphen = ppStr.split(/\s+-\s+/).map(s => s.trim()).filter(Boolean);
    if (byHyphen.length === expectedSlots) slots = byHyphen;
  }
  if (langGroup === 'latin' && slots.length !== expectedSlots) {
    const byComma = ppStr.split(/\s*,\s*/).map(s => s.trim()).filter(Boolean);
    if (byComma.length === expectedSlots) slots = byComma;
  }

  if (slots.length !== expectedSlots) {
    return {
      ok: false,
      hard: `${langGroup} principalParts 슬롯 수 오류 ("${w.g}": ${slots.length}슬롯, 필요: ${expectedSlots}슬롯, 값="${ppStr}")`,
    };
  }

  // 빈 슬롯이나 의미없는 하이픈 슬롯 차단 ("(미상)"은 허용)
  for (const sl of slots) {
    if (!sl || sl === '-' || sl === '—' || sl === '–') {
      return {
        ok: false,
        hard: `principalParts 내 빈/하이픈 슬롯 발견 ("${w.g}": "${ppStr}") — 미상 슬롯은 "(미상)"이어야 함`,
      };
    }
  }

  // 표준 " – " 구분자로 정규화
  w.principalParts = slots.join(' – ');
  return { ok: true };
}

function hasFormalSyntaxNotation(syntaxText) {
  if (!syntaxText) return false;
  return /(\[(?:PRED|CP|TP|DP|NP|VP|PP|IP|vP|C'|T'|HEAD|SUBJ|OBJ|ADJUNCT|COMP|OBL|Spec|AppP|GenP|XP)|≫|>>|<NP|<SUBJ|<OBJ|\bAVM\b|\bt[ᵢⱼ_])/i.test(syntaxText);
}

function isEtymologyCrossRef(text) {
  if (!text) return false;
  return /항목\s*참조|위\s*항목\s*참조|\(참조\)/.test(text);
}

function isHardPlaceholder(val) {
  if (val === undefined || val === null) return true;
  const s = String(val).trim().toLowerCase();
  return BANNED.hardPlaceholders.has(s);
}

/**
 * 행(row) 전체 검증:
 * - hardErrors.length > 0 -> 절대 저장 금지! plain: true로 남겨 다음 실행 때 재처리
 * - hardErrors.length === 0 && softWarnings.length > 0 -> 관대한 저장 + .review-notes.json 기록
 */
function validateRow(rawRow, sourceRow, work) {
  const hardErrors = [];
  const softWarnings = [];

  if (!rawRow || typeof rawRow !== 'object') {
    return { ok: false, hardErrors: ['행 데이터가 객체가 아님'], softWarnings, cleanedRow: null };
  }

  rawRow = expandCompactRow(rawRow);

  // 1) ref 검증
  const refRes = checkRef(rawRow, sourceRow.ref);
  if (!refRes.ok) hardErrors.push(refRes.reason);

  // 2) trans 검증
  const trans = typeof rawRow.trans === 'string' ? rawRow.trans.trim() : '';
  if (isHardPlaceholder(trans) || trans.length < 2) {
    hardErrors.push('trans(번역) 누락 또는 공백');
  } else if (!/[가-힣]/.test(trans)) {
    hardErrors.push('trans에 한국어 문장이 없음');
  }

  // 3) words 배열 존재 및 잘림(truncation) 검증
  if (!Array.isArray(rawRow.words) || rawRow.words.length === 0) {
    hardErrors.push('words 배열이 비어 있음');
    return { ok: false, hardErrors, softWarnings, cleanedRow: null };
  }

  const isPunctOnly = s => /^[\p{P}\p{S}\s]+$/u.test(String(s || '').trim());
  const srcWordCount = Array.isArray(sourceRow.words)
    ? sourceRow.words.filter(w => w && w.g && !isPunctOnly(w.g)).length
    : 0;
  if (work.langGroup !== 'chinese' && srcWordCount >= 4) {
    const minExpected = Math.max(2, Math.floor(srcWordCount * 0.6));
    if (rawRow.words.length < minExpected) {
      hardErrors.push(`토큰 잘림 의심: 원문 ${srcWordCount}단어 대비 응답 ${rawRow.words.length}단어`);
    }
  }

  const lang = work.langGroup;
  const isGroupB = lang === 'chinese';
  const cleanedWords = [];

  for (let idx = 0; idx < rawRow.words.length; idx++) {
    const srcW = rawRow.words[idx];
    if (!srcW || typeof srcW !== 'object') {
      hardErrors.push(`words[${idx}]가 객체가 아님`);
      continue;
    }

    // 문자열 정규화 (shell.html normalizeWordFields 규칙과 정합)
    const w = {};
    for (const [k, v] of Object.entries(srcW)) {
      if (v === undefined || v === null) continue;
      if (k === 'principalParts' && Array.isArray(v)) {
        w[k] = v.map(x => String(x ?? '').trim()).filter(Boolean).join(' – ');
      } else if (typeof v === 'string') {
        w[k] = v.trim();
      } else if (typeof v === 'number' || typeof v === 'boolean') {
        w[k] = k === 'freq_prose' ? v : String(v);
      } else if (Array.isArray(v)) {
        w[k] = v.map(x => String(x ?? '').trim()).filter(Boolean).join(', ');
      } else {
        w[k] = JSON.stringify(v);
      }
    }

    const wLabel = w.g || `words[${idx}]`;

    // 언어 그룹별 스키마 엄수 및 필수 필드 검사
    if (isGroupB) {
      // 그룹 B (문언문/삼국지연의): g, pos, lemma, pinyin, kr_reading, syntax, meaning, background, etymology, simplified
      const forbiddenB = ['parse', 'gloss_en', 'gloss_kr', 'principalParts', 'root'];
      for (const fk of forbiddenB) {
        if (fk in w) {
          delete w[fk];
          softWarnings.push({ word: wLabel, code: 'FORBIDDEN_FIELD_STRIPPED', message: `그룹 B 금지 필드(${fk}) 제거` });
        }
      }
      const reqB = ['g', 'pos', 'lemma', 'pinyin', 'kr_reading', 'syntax', 'meaning', 'background', 'etymology', 'simplified'];
      for (const rk of reqB) {
        if (isHardPlaceholder(w[rk])) {
          hardErrors.push(`"${wLabel}" 필수 필드 누락/공백: ${rk}`);
        }
      }
    } else {
      // 그룹 A (그리스어·라틴어·히브리어·로망스어)
      const forbiddenA = ['pinyin', 'kr_reading', 'meaning', 'simplified'];
      for (const fk of forbiddenA) {
        if (fk in w) {
          delete w[fk];
          softWarnings.push({ word: wLabel, code: 'FORBIDDEN_FIELD_STRIPPED', message: `그룹 A 금지 필드(${fk}) 제거` });
        }
      }
      if (lang !== 'hebrew' && 'root' in w) {
        delete w.root;
        softWarnings.push({ word: wLabel, code: 'FORBIDDEN_FIELD_STRIPPED', message: `비히브리어 금지 필드(root) 제거` });
      }

      // 그리스어 기능어·고빈도어 @사전 렉시콘 자동 치환 (shell.html GEM_ETY와 100% 동일 규칙)
      if (lang === 'greek') {
        expandGreekLexiconWord(w);
      }

      const reqA = ['g', 'pos', 'lemma', 'parse', 'gloss_kr', 'gloss_en', 'syntax', 'background', 'etymology'];
      if (lang === 'hebrew') reqA.push('root');
      for (const rk of reqA) {
        if (isHardPlaceholder(w[rk])) {
          hardErrors.push(`"${wLabel}" 필수 필드 누락/공백: ${rk}`);
        }
      }

      // principalParts 검사 (그리스어 6슬롯, 라틴어 4슬롯, 히브리어/로망스어 생략)
      const ppRes = validatePrincipalParts(w, lang);
      if (!ppRes.ok && ppRes.hard) {
        hardErrors.push(ppRes.hard);
      } else if (ppRes.soft) {
        softWarnings.push({ word: wLabel, code: 'PPARTS_CLEANED', message: ppRes.soft });
      }
    }

    // 복붙/성의없는 생략 차단 (Hard Error)
    for (const field of ['syntax', 'background']) {
      const val = w[field] || '';
      if (BANNED.lazyCopy.some(re => re.test(val))) {
        hardErrors.push(`"${wLabel}" ${field}에 금지된 생략 표현("${val}")`);
      }
    }

    // --- 이하 Soft 경고 (저장 허용 + data/.review-notes.json 기록) ---
    // 기능어는 출력 토큰 절감을 위해 background·syntax 최소 1문장 허용 (내용어는 3문장 유지)
    const isFuncGrc = lang === 'greek' && isGreekFunctionWord(w);
    const minSyntax = isFuncGrc ? 1 : 3;
    const minBg = isFuncGrc ? 1 : 3;
    const minEtym = 4;

    const synSents = sents(w.syntax);
    if (w.syntax && synSents < minSyntax) {
      softWarnings.push({ word: wLabel, code: 'SYNTAX_SENTS', message: `syntax ${synSents}문장 (기준 ≥${minSyntax})` });
    }
    if (w.syntax && !hasFormalSyntaxNotation(w.syntax)) {
      softWarnings.push({ word: wLabel, code: 'SYNTAX_FORMAL', message: 'syntax에 형식 표기(AVM/괄호트리/OT/HPSG) 미검출' });
    }

    const bgSents = sents(w.background);
    if (w.background && bgSents < minBg) {
      softWarnings.push({ word: wLabel, code: 'BG_SENTS', message: `background ${bgSents}문장 (기준 ≥${minBg})` });
    }

    const etym = w.etymology || '';
    const isCrossRef = isEtymologyCrossRef(etym);
    if (etym && !isCrossRef) {
      const etymSents = sents(etym);
      if (etymSents < minEtym) {
        softWarnings.push({ word: wLabel, code: 'ETYM_SENTS', message: `etymology ${etymSents}문장 (기준 ≥${minEtym})` });
      }
      const citeRe = NAMED_CITATIONS[lang];
      const combined = `${etym} ${w.syntax || ''}`;
      if (citeRe && !citeRe.test(combined)) {
        softWarnings.push({ word: wLabel, code: 'NO_NAMED_CITATION', message: `${lang} 지정 서지 실명 인용 미검출` });
      }
    }

    // 익명 서지 인용 필터 (BANNED.anonymousCitation)
    for (const re of BANNED.anonymousCitation) {
      if (re.test(etym) || re.test(w.syntax || '')) {
        softWarnings.push({ word: wLabel, code: 'BANNED_ANON_CITE', message: `익명 학설 표현 감지: ${re.source}` });
        break;
      }
    }

    // 한국어 서술 체크
    for (const f of ['syntax', 'background', 'etymology']) {
      if (w[f] && !/[가-힣]/.test(w[f])) {
        softWarnings.push({ word: wLabel, code: 'NON_KOREAN_PROSE', message: `${f}에 한국어 미포함` });
      }
    }

    // 지정된 필드 순서대로 재조립
    cleanedWords.push(reorderWordFields(w, lang));
  }

  if (hardErrors.length > 0) {
    return { ok: false, hardErrors, softWarnings, cleanedRow: null };
  }

  const cleanedRow = {
    ref: sourceRow.ref,
    trans,
  };
  if (typeof rawRow.textcrit === 'string' && rawRow.textcrit.trim() && !isHardPlaceholder(rawRow.textcrit)) {
    cleanedRow.textcrit = rawRow.textcrit.trim();
  }
  // meter 필드는 §A-5에 따라 비활성화 상태이므로 절대 넣지 않음
  cleanedRow.words = cleanedWords;

  return { ok: true, hardErrors: [], softWarnings, cleanedRow };
}

function reorderWordFields(w, lang) {
  const order = lang === 'chinese'
    ? ['g', 'pos', 'lemma', 'pinyin', 'kr_reading', 'syntax', 'meaning', 'background', 'etymology', 'simplified']
    : lang === 'hebrew'
      ? ['g', 'pos', 'lemma', 'root', 'parse', 'gloss_kr', 'gloss_en', 'syntax', 'background', 'etymology']
      : (lang === 'romance_es' || lang === 'romance_pt')
        ? ['g', 'pos', 'lemma', 'parse', 'gloss_kr', 'gloss_en', 'syntax', 'background', 'etymology']
        : ['g', 'pos', 'lemma', 'principalParts', 'parse', 'gloss_kr', 'gloss_en', 'syntax', 'background', 'etymology'];

  const out = {};
  for (const k of order) {
    if (w[k] !== undefined) out[k] = w[k];
  }
  if (w.freq_prose !== undefined) out.freq_prose = w.freq_prose;
  return out;
}

// ============================================================================
// 6. 언어별 시스템 프롬프트 생성 (32K 미만, Explicit Context Caching 미사용)
// ============================================================================
function buildSystemPrompt(work) {
  const commonHeader = `너는 고전문헌학·역사언어학 박사과정(Oxford DPhil) 수준의 원문 분석 전문가다.
반드시 들여쓰기·줄바꿈 없는 한 줄(minified) 순수 JSON 배열만 출력하라(여백·마크다운 코드펜스·설명·인사 금지).
입력 각 행(절)에 1:1 대응하는 객체 배열을 반환하며, 각 행의 "r"(ref)은 입력 문자열과 100% 일치시킨다.
모든 서술형 필드(t, s, b, et, k/m)는 한국어 문장으로 작성한다(원문·재구형·동계어·서지명·형식표기만 예외).
"meter" 필드는 비활성화 상태이므로 절대 생성하지 않는다.
서지 인용 시 "학자들에 따르면", "일설에는" 같은 익명 표현을 금지하고 지정 서지를 실명으로 인용하되 쪽수·항목번호를 날조하지 않는다.
작품: ${work.label} (${work.dialectNote})`;

  if (work.langGroup === 'greek') {
    return `${commonHeader}

[그리스어 압축 스키마 — 한 줄 JSON, 단축 키 사용]
행 객체: {"r":"<입력 ref 그대로>","t":"자연스러운 한국어 문어체 번역","w":[...]} (사본 이문 특기 시만 선택 "tc")
단어 단축 키: g(원문), p(pos), l(lemma), pp(principalParts:동사류만), pa(parse), k(gloss_kr), e(gloss_en), s(syntax), b(background), et(etymology)
- g: 입력 원문 형태 그대로 보존(악센트·기식·엘리전 유지). 구두점 단독 토큰 제외.
- p: 명사, 명사(고유), 명사(부칭), 동사, 분사, 부정사, 형용사, 부사, 대명사, 관사, 전치사, 접속사, 소사, 수사, 감탄사.
- l: 명사 "μῆνις, μήνιδος, ἡ" / 형용사 "αἰνός, αἰνή, αἰνόν" / 동사 현재 1인칭 단수 "ἀείδω".
- pp(동사 파생형 필수, 비동사 생략): 정확히 6슬롯(" – " 구분자 5개, 빈 슬롯 "(미상)" 필수, 예: "φημί – φήσω – ἔφησα – (미상) – (미상) – (미상)").
- pa: 영어 약어 점 구분(끝에 점, 예: "3rd.sg.aor.subj.act.", "sg.acc.f.", "pres.act.part.sg.nom.m.").
- k/e: 모든 단어 필수(문맥 한국어 뜻 / 간결한 영어 뜻).
- s(구문): 군더더기 없이 핵심 1~2문장(형식표기 ≥1개 포함, 예: [PRED '...'], [CP ...]). 문학 해석 금지.
- b(배경): 내용어는 핵심 1~2문장(장면·인물·수사적 효과), 기능어는 짧은 1문장(15~35자, 장면 반복 금지).
- et(어원): 아래 [사전보유] 목록에 있는 표제어와 문맥이 일치하면 글자 그대로 "@" 한 글자만 출력한다(@사전 자동 치환). 목록에 없는 미등록 단어는 반드시 4문장(①PIE ②동계어≥2 ③변화 ④현대흔적 + 실명서지: LSJ/Chantraine/Beekes/Frisk/BDAG/Muraoka)을 직접 작성한다(미등록어에 "@" 금지).
- **필수 준수**: 모든 단어(관사·전치사·접속사·소사 포함)에 g, p, l, pa, k, e, s, b, et 9개 키(동사·분사·부정사는 pp 포함 10개 키)를 빠짐없이 출력하라! 키 하나라도 누락되면 오류 차단된다.
출력 예시(한 줄): [{"r":"Iliad 1.1","t":"분노를 노래하소서.","w":[{"g":"μῆνιν","p":"명사","l":"μῆνις, μήνιδος, ἡ","pa":"sg.acc.f.","k":"분노를","e":"wrath","s":"[DP μῆνιν] 타동사의 직접목적어이며 문두 강조 위치다.","b":"아킬레우스의 신적 분노를 첫 단어로 선언한다.","et":"@"},{"g":"ἄειδε","p":"동사","l":"ἀείδω","pp":"@","pa":"2nd.sg.pres.imp.act.","k":"노래하라","e":"sing","s":"[VP ἄειδε] 무사에게 요청하는 2인칭 단수 명령법 정동사다.","b":"서사시 전통의 무사 소환 동사다.","et":"@"}]}]`;
  }

  if (work.langGroup === 'latin') {
    return `${commonHeader}

[라틴어 압축 스키마 — 한 줄 JSON, 단축 키 사용]
행 객체: {"r":"<입력 ref 그대로>","t":"자연스러운 한국어 문어체 번역","w":[...]} (선택 "tc")
단어 단축 키: g(원문), p(pos), l(lemma), pp(principalParts:동사류만), pa(parse), k(gloss_kr), e(gloss_en), s(syntax), b(background), et(etymology)
- l: 명사 주격·속격·성 / 형용사 "novus, -a, -um" / 동사 현재 1인칭 단수.
- pp(정동사·분사·부정사·동명사·동형용사 필수, 비동사 생략): 정확히 4슬롯(" – " 3개, 빈 슬롯 "(미상)" 필수, 예: "sum – esse – fui – (미상)").
- pa: 영어 약어 점 구분(예: "3rd.sg.perf.ind.act.", "sg.abl.f.").
- k/e: 모든 단어 필수(문맥 한국어 뜻 / 영어 뜻).
- s: 3문장+(기능어 1~2문장), 문학 해석 금지, LFG/생성문법/OT/HPSG 형식표기 ≥1 포함.
- b: 3문장+(기능어 15~40자 1문장). 장면·역사·수사·서사 맥락 중심.
- et: 4문장+, 4요소(①PIE 재구형 ②동계어 ≥2개 ③음운·의미 변화 ④로망스어·영어 흔적) + 실명 인용 ≥1회(OLD, de Vaan(EDL), Ernout-Meillet(DELL), Blaise).`;
  }

  if (work.langGroup === 'hebrew') {
    return `${commonHeader}

[히브리어 압축 스키마 — 한 줄 JSON, 단축 키 사용]
행 객체: {"r":"<입력 ref 그대로>","t":"개역성경체 한국어 번역","w":[...]}
단어 단축 키: g(원문), p(pos), l(lemma), rt(root:필수), pa(parse), k(gloss_kr), e(gloss_en), s(syntax), b(background), et(etymology)
- rt(root): 모든 단어 필수! 삼자음 어근 표기(예: "ב־ר־א", 불변화사는 관련 어근/원형).
- pp(principalParts): 히브리어에는 없으므로 절대 생성 금지.
- pa: 영어 약어 점 구분(예: "qal.perf.3.m.sg.", "prep.sg.f.").
- k/e: 모든 단어 필수.
- s: 3문장+, 문학·신학 해석 금지, LFG/생성문법/OT/HPSG 형식표기 ≥1 포함.
- b: 3문장+. 성경 서사·신학·역사 맥락 중심.
- et: 4문장+, 4요소(①셈조어 재구형 ②동계어 ≥2개 ③어간 파생·음운변화 ④현대 히브리어 흔적) + 실명 인용 ≥1회(HALOT, BDB, Joüon-Muraoka).`;
  }

  if (work.langGroup === 'romance_es' || work.langGroup === 'romance_pt') {
    const isEs = work.langGroup === 'romance_es';
    const citeList = isEs ? 'Corominas(DCECH), Penny' : 'Houaiss, Machado(DELP), Cunha(DELPu)';
    const langLabel = isEs ? '고대 카스티야어(엘 시드의 노래)' : '고전 포르투갈어(우스 루지아다스)';
    return `${commonHeader}

[로망스어(${langLabel}) 압축 스키마 — 한 줄 JSON, 단축 키 사용]
행 객체: {"r":"<입력 ref 그대로>","t":"자연스러운 한국어 문어체 번역","w":[...]}
단어 단축 키: g(원문), p(pos), l(lemma), pa(parse), k(gloss_kr), e(gloss_en), s(syntax), b(background), et(etymology)
- pp(principalParts) / rt(root): 절대 생성 금지.
- l: 근대형 대응 및 고어형 병기.
- pa: 명사·형용사·관사 "수.성."(예: "sg.f."), 동사 정동사 약어(예: "3rd.sg.perf.ind.act.").
- k/e: 모든 단어 필수.
- s: 3문장+, 문학 해석 금지, 형식표기 ≥1 포함.
- b: 3문장+. 중세·르네상스 서사·역사 맥락 중심.
- et: 4문장+, 4요소(①라틴어 어원형 ②타 로망스어 반사형 ≥2개 ③음운변화 ④현대형) + 실명 인용 ≥1회(${citeList}).`;
  }

  // 그룹 B: 고전 중국어 (삼국지연의)
  return `${commonHeader}

[고전 중국어(삼국지연의) 압축 스키마 — 한 줄 JSON, 단축 키 사용]
행 객체: {"r":"<입력 ref 그대로>","t":"고전소설체 한국어 번역(~라, ~더라)","w":[...]}
단어 단축 키: g(번체 한자), p(pos), l(lemma), py(pinyin), kr(kr_reading), s(syntax), m(meaning), b(background), et(etymology), si(simplified)
- 절대 금지 키: pa/parse, e/gloss_en, k/gloss_kr, pp/principalParts, rt/root.
- py: 성조부호 병음(예: "liú"), kr: 훈+음(예: "나눌 분"), si(simplified): 간체자(동일해도 필수).
- s: 3문장+, 문언문 어순·생략 성분 형식표기 ≥1 포함.
- b: 3문장+. 서사·역사·사상 맥락 중심.
- et: 4문장+, 4요소(①육서/갑골문 ②동계 한자 ≥2개 ③상고→중고→현대음 변화 ④현대 흔적) + 실명 인용 ≥1회(說文解字(허신), Baxter-Sagart, Schuessler, 廣韻, 高明).`;
}

function buildUserPrompt(work, book, batchRows) {
  const isPunctOnly = s => /^[\p{P}\p{S}\s]+$/u.test(String(s || '').trim());
  const allGreekTokens = [];
  const linesText = batchRows.map(r => {
    const rawTokens = Array.isArray(r.words) ? r.words.map(w => w.g).filter(Boolean) : [];
    const tokens = work.langGroup === 'chinese'
      ? rawTokens
      : rawTokens.filter(t => !isPunctOnly(t));
    if (work.langGroup === 'greek') allGreekTokens.push(...tokens);
    const joined = work.langGroup === 'chinese' ? rawTokens.join('') : rawTokens.join(' ');
    return `- r:"${r.ref}" | ${joined} | tokens(${tokens.length}):${JSON.stringify(tokens)}`;
  }).join('\n');

  let lexHintBlock = '';
  if (work.langGroup === 'greek' && allGreekTokens.length > 0) {
    const extLex = getExternalGreekLexicon();
    const seen = new Set();
    const dictHints = [];
    for (const tok of allGreekTokens) {
      const norm = normalizeGreekSurface(tok);
      if (!norm || seen.has(norm)) continue;
      seen.add(norm);
      const lk = extLex.surfaceToLemma[norm];
      const entry = lk ? extLex.byLemma[lk] : null;
      if (!entry) continue;
      const tag = entry.principalParts ? 'et,pp' : 'et';
      dictHints.push(`${tok}→${entry.lemma}(${tag}="@")`);
    }
    if (dictHints.length > 0) {
      lexHintBlock = `\n\n[사전보유 — 문맥 표제어 일치 시 괄호 필드에 "@"만 출력, 미등록어는 직접 작성]: ${dictHints.join('; ')}`;
    }
  }

  return `${work.label} ${book}${work.unit} ${batchRows.length}행 분석. 정확히 ${batchRows.length}객체 한 줄(minified) JSON 배열만 출력(구두점 단독 토큰 제외, "r" 100% 일치, 모든 단어 9개 필수키 완비):

${linesText}${lexHintBlock}`;
}

// ============================================================================
// 7. 요금 장부 / 검수 노트 / 진행률 관리 (3중 요금 브레이크)
// ============================================================================
function loadCostLedger(monthlyCapAud) {
  const empty = {
    usdToAud: USD_TO_AUD,
    monthlyCapAud,
    months: {},
    total: { calls: 0, inputTokens: 0, cachedInputTokens: 0, outputTokens: 0, thoughtTokens: 0, costUsd: 0, costAud: 0 },
    sessions: [],
  };
  const ledger = readJsonSafe(COST_LEDGER_PATH, empty);
  if (!ledger.months) ledger.months = {};
  if (!ledger.total) ledger.total = empty.total;
  if (!Array.isArray(ledger.sessions)) ledger.sessions = [];
  ledger.usdToAud = USD_TO_AUD;
  ledger.monthlyCapAud = monthlyCapAud;
  return ledger;
}

function getMonthBucket(ledger, monthKey) {
  if (!ledger.months[monthKey]) {
    ledger.months[monthKey] = {
      calls: 0,
      inputTokens: 0,
      cachedInputTokens: 0,
      outputTokens: 0,
      thoughtTokens: 0,
      costUsd: 0,
      costAud: 0,
      byModel: {},
    };
  }
  return ledger.months[monthKey];
}

function calcCallCost(modelCfg, usageMetadata, { batch = false, now = new Date() } = {}) {
  const pricing = getEffectiveModelPricing(modelCfg, now);
  const promptTokens = usageMetadata?.promptTokenCount || 0;
  const cachedInputTokens = usageMetadata?.cachedContentTokenCount || 0;
  const uncachedInputTokens = Math.max(0, promptTokens - cachedInputTokens);
  const candidatesTokens = usageMetadata?.candidatesTokenCount || 0;
  const thoughtTokens = usageMetadata?.thoughtsTokenCount || 0;
  const outputTokens = candidatesTokens + thoughtTokens;

  // Batch API는 입력·출력 50% 할인 적용 (캐시 적중 토큰은 공식 정책상 일반 캐시 단가 유지)
  const mult = batch ? (modelCfg.batchDiscount ?? BATCH_PRICE_MULTIPLIER) : 1.0;
  const costUsd =
    (uncachedInputTokens * pricing.inputPer1M * mult +
      cachedInputTokens * pricing.cachedInputPer1M +
      outputTokens * pricing.outputPer1M * mult) / 1_000_000;
  const costAud = costUsd * USD_TO_AUD;

  return {
    inputTokens: promptTokens,
    cachedInputTokens,
    outputTokens,
    thoughtTokens,
    costUsd,
    costAud,
    batch,
    promoExpired: pricing.promoExpired,
  };
}

function estimateBatchCostAud(modelCfg, rowCount, { batch = true, now = new Date() } = {}) {
  const usage = {
    promptTokenCount: rowCount * EST_IN_TOKENS_PER_ROW,
    cachedContentTokenCount: 0,
    candidatesTokenCount: rowCount * EST_OUT_TOKENS_PER_ROW,
    thoughtsTokenCount: 0,
  };
  return calcCallCost(modelCfg, usage, { batch, now }).costAud;
}

function recordUsageInLedger(ledger, monthKey, modelId, costInfo) {
  const m = getMonthBucket(ledger, monthKey);
  for (const target of [m, ledger.total]) {
    target.calls += 1;
    target.inputTokens += costInfo.inputTokens;
    target.cachedInputTokens += costInfo.cachedInputTokens;
    target.outputTokens += costInfo.outputTokens;
    target.thoughtTokens += costInfo.thoughtTokens;
    target.costUsd = Number((target.costUsd + costInfo.costUsd).toFixed(8));
    target.costAud = Number((target.costAud + costInfo.costAud).toFixed(8));
  }
  const bucketKey = costInfo.batch ? `${modelId}:batch` : modelId;
  if (!m.byModel[bucketKey]) {
    m.byModel[bucketKey] = { calls: 0, inputTokens: 0, outputTokens: 0, costAud: 0 };
  }
  m.byModel[bucketKey].calls += 1;
  m.byModel[bucketKey].inputTokens += costInfo.inputTokens;
  m.byModel[bucketKey].outputTokens += costInfo.outputTokens;
  m.byModel[bucketKey].costAud = Number((m.byModel[bucketKey].costAud + costInfo.costAud).toFixed(8));
}

function appendReviewNotes(notesBuffer) {
  if (!notesBuffer.length) return;
  const existing = readJsonSafe(REVIEW_NOTES_PATH, { updatedAt: '', totalWarnings: 0, items: [] });
  if (!Array.isArray(existing.items)) existing.items = [];
  existing.items.push(...notesBuffer);
  existing.totalWarnings = existing.items.reduce((acc, it) => acc + (it.warnings?.length || 0), 0);
  existing.updatedAt = getAuTimestamp();
  atomicWriteJson(REVIEW_NOTES_PATH, existing);
}

function updateBuildProgress(chapterState, work, book, lastRef, sessionSavedCount) {
  const prog = readJsonSafe(BUILD_PROGRESS_PATH, { updatedAt: '', chapters: {} });
  if (!prog.chapters) prog.chapters = {};
  const total = chapterState.rows.length;
  const coded = chapterState.rows.filter(isRowCoded).length;
  prog.updatedAt = getAuTimestamp();
  prog.lastWork = work.key;
  prog.lastBook = book;
  prog.lastFileId = chapterState.fileId;
  prog.lastRef = lastRef;
  prog.lastSessionSaved = sessionSavedCount;
  prog.chapters[chapterState.fileId] = {
    workKey: work.key,
    book,
    total,
    coded,
    plain: total - coded,
    updatedAt: prog.updatedAt,
  };
  atomicWriteJson(BUILD_PROGRESS_PATH, prog);
}

// ============================================================================
// 8. Gemini REST API 호출 (실시간 Standard + 50% 반값 Batch API)
// ============================================================================
function extractJsonFromText(text) {
  let candidate = String(text || '').trim();
  // responseMimeType: application/json 이지만 방어적으로 앞/뒤 stray 코드펜스 제거 지원
  candidate = candidate.replace(/^```(?:json)?\s*/i, '').replace(/\s*```+$/g, '').trim();
  return JSON.parse(candidate);
}

function buildGenerateContentBody({ modelCfg, systemPrompt, userPrompt }) {
  const generationConfig = {
    temperature: 0.2,
    maxOutputTokens: 32768,
    responseMimeType: 'application/json',
  };
  if (modelCfg.thinkingLevel) {
    generationConfig.thinkingConfig = { thinkingLevel: modelCfg.thinkingLevel };
  } else if (typeof modelCfg.thinkingBudget === 'number') {
    generationConfig.thinkingConfig = { thinkingBudget: modelCfg.thinkingBudget };
  }
  return {
    systemInstruction: {
      parts: [{ text: systemPrompt }],
    },
    contents: [
      {
        role: 'user',
        parts: [{ text: userPrompt }],
      },
    ],
    generationConfig,
  };
}

function parseGenerateContentData(modelCfg, data, { batch = false } = {}) {
  const usage = calcCallCost(modelCfg, data?.usageMetadata, { batch });
  const cand = data?.candidates?.[0];
  const finishReason = cand?.finishReason || 'UNKNOWN';
  const textOut = (cand?.content?.parts || [])
    .filter(p => !p.thought && typeof p.text === 'string')
    .map(p => p.text)
    .join('');
  return { finishReason, textOut, usage };
}

async function callGeminiOnce({ apiKey, modelCfg, systemPrompt, userPrompt }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelCfg.id)}:generateContent`;
  const body = buildGenerateContentBody({ modelCfg, systemPrompt, userPrompt });

  // 재시도 0회: 실패 시 즉시 반환하여 호출자가 연속 에러 카운트 처리
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(API_TIMEOUT_MS),
  });

  const rawText = await res.text();
  if (!res.ok) {
    let errMsg = `HTTP ${res.status}`;
    try {
      const parsedErr = JSON.parse(rawText);
      if (parsedErr?.error?.message) errMsg += `: ${parsedErr.error.message}`;
    } catch {
      errMsg += `: ${rawText.slice(0, 200)}`;
    }
    throw new Error(errMsg);
  }

  let data;
  try {
    data = JSON.parse(rawText);
  } catch (e) {
    throw new Error(`API 응답 JSON 파싱 실패: ${e.message}`);
  }

  return parseGenerateContentData(modelCfg, data, { batch: false });
}

function loadBatchJobs() {
  const store = readJsonSafe(BATCH_JOBS_PATH, { updatedAt: '', jobs: [] });
  if (!Array.isArray(store.jobs)) store.jobs = [];
  return store;
}

function saveBatchJobs(store) {
  store.updatedAt = getAuTimestamp();
  atomicWriteJson(BATCH_JOBS_PATH, store);
}

/**
 * 아직 수집(--batch-collect)되지 않은 진행 중 Batch 작업들의
 * (1) 안전마진(×1.25) 포함 예약 예산(reservedAud)
 * (2) 중복 제출 방지용 대기 행 집합(queuedRefs)
 * 을 집계한다.
 */
function getPendingBatchReservation(batchStore = loadBatchJobs()) {
  const jobs = Array.isArray(batchStore?.jobs) ? batchStore.jobs : [];
  const terminalFailed = new Set(['BATCH_STATE_FAILED', 'BATCH_STATE_CANCELLED', 'BATCH_STATE_EXPIRED']);
  let reservedAud = 0;
  let activeJobsCount = 0;
  const queuedRefs = new Set();

  for (const job of jobs) {
    if (job.collected) continue;
    if (terminalFailed.has(job.state)) continue;
    activeJobsCount += 1;
    const est = Number(job.estimatedCostAud || 0);
    const res = Number.isFinite(Number(job.reservedCostAud)) && Number(job.reservedCostAud) > 0
      ? Number(job.reservedCostAud)
      : est * BATCH_SAFETY_MARGIN;
    reservedAud += res;
    if (Array.isArray(job.items)) {
      for (const it of job.items) {
        if (Array.isArray(it.refs)) {
          for (const r of it.refs) queuedRefs.add(String(r).trim());
        }
      }
    }
  }

  return {
    reservedAud: Number(reservedAud.toFixed(6)),
    activeJobsCount,
    queuedRefs,
  };
}

/**
 * Gemini Batch API 완료 객체에서 inlinedResponses 배열을 추출한다.
 * (API 버전에 따라 response.inlinedResponses 또는 metadata.output.inlinedResponses 경로 모두 지원)
 */
function extractBatchResponses(opData) {
  const state = opData?.metadata?.state || opData?.state || (opData?.done ? 'BATCH_STATE_SUCCEEDED' : 'BATCH_STATE_PENDING');
  const stats = opData?.metadata?.batchStats || opData?.batchStats || null;
  const list =
    opData?.response?.inlinedResponses?.inlinedResponses ||
    opData?.metadata?.output?.inlinedResponses?.inlinedResponses ||
    opData?.output?.inlinedResponses?.inlinedResponses ||
    null;
  return {
    done: Boolean(opData?.done) || ['BATCH_STATE_SUCCEEDED', 'BATCH_STATE_FAILED', 'BATCH_STATE_CANCELLED', 'BATCH_STATE_EXPIRED'].includes(state),
    state,
    stats,
    error: opData?.error || null,
    responses: Array.isArray(list) ? list : null,
  };
}

function isTemporaryRateLimitError(status, message = '') {
  if (status === 429 || status === 503) return true;
  return /HTTP\s*(?:429|503)|temporarily rate-limited|RESOURCE_EXHAUSTED|wait before retrying/i.test(String(message || ''));
}

function sleepMs(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function submitGeminiBatch({ apiKey, modelCfg, displayName, inlinedRequests }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelCfg.id)}:batchGenerateContent`;
  const payload = {
    batch: {
      display_name: displayName,
      input_config: {
        requests: {
          requests: inlinedRequests,
        },
      },
    },
  };
  const bodyStr = JSON.stringify(payload);
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: bodyStr,
    signal: AbortSignal.timeout(API_TIMEOUT_MS),
  });

  const rawText = await res.text();
  if (!res.ok) {
    let errMsg = `HTTP ${res.status}`;
    try {
      const parsedErr = JSON.parse(rawText);
      if (parsedErr?.error?.message) errMsg += `: ${parsedErr.error.message}`;
    } catch {
      errMsg += `: ${rawText.slice(0, 200)}`;
    }
    const err = new Error(`Batch 제출 실패 (${errMsg})`);
    err.httpStatus = res.status;
    err.isTemporaryRateLimit = isTemporaryRateLimitError(res.status, errMsg);
    throw err;
  }
  return JSON.parse(rawText);
}

async function fetchGeminiBatchStatus({ apiKey, jobName }) {
  const cleanName = String(jobName || '').replace(/^\/+/, '');
  const url = `https://generativelanguage.googleapis.com/v1beta/${cleanName}`;
  const res = await fetch(url, {
    method: 'GET',
    headers: {
      'x-goog-api-key': apiKey,
    },
    signal: AbortSignal.timeout(API_TIMEOUT_MS),
  });
  const rawText = await res.text();
  if (!res.ok) {
    let errMsg = `HTTP ${res.status}`;
    try {
      const parsedErr = JSON.parse(rawText);
      if (parsedErr?.error?.message) errMsg += `: ${parsedErr.error.message}`;
    } catch {
      errMsg += `: ${rawText.slice(0, 200)}`;
    }
    throw new Error(`Batch 조회 실패 (${errMsg})`);
  }
  return JSON.parse(rawText);
}

// ============================================================================
// 9. 전 작품 현황 조회 (--status, API 호출 0회)
// ============================================================================
function scanWorkStatus(meta, work) {
  let chaptersPresent = 0;
  let totalRows = 0;
  let codedRows = 0;
  let plainRows = 0;
  const chapterDetails = [];

  for (let b = 1; b <= work.bookCount; b++) {
    const st = loadChapterState(meta, work, b);
    const total = st.rows.length;
    if (total === 0) continue;
    chaptersPresent += 1;
    let coded = 0;
    for (const r of st.rows) {
      if (isRowCoded(r)) coded += 1;
    }
    const plain = total - coded;
    totalRows += total;
    codedRows += coded;
    plainRows += plain;
    chapterDetails.push({
      book: b,
      fileId: st.fileId,
      mode: st.useDeltaMode ? 'delta' : 'full',
      total,
      coded,
      plain,
    });
  }

  return {
    work,
    chaptersPresent,
    totalRows,
    codedRows,
    plainRows,
    chapterDetails,
  };
}

function displayWidth(str) {
  let w = 0;
  for (const ch of String(str)) {
    const cp = ch.codePointAt(0);
    // 한글·한자·전각 기호는 터미널 폭 2칸 계산
    if (
      (cp >= 0x1100 && cp <= 0x11ff) ||
      (cp >= 0x3000 && cp <= 0x9fff) ||
      (cp >= 0xac00 && cp <= 0xd7af) ||
      (cp >= 0xff01 && cp <= 0xff60)
    ) {
      w += 2;
    } else {
      w += 1;
    }
  }
  return w;
}

function padEndW(str, width) {
  const s = String(str);
  return s + ' '.repeat(Math.max(0, width - displayWidth(s)));
}

function padStartW(str, width) {
  const s = String(str);
  return ' '.repeat(Math.max(0, width - displayWidth(s))) + s;
}

function fmtNum(n) {
  return Number(n || 0).toLocaleString('en-AU');
}

function fmtPct(part, total) {
  if (!total) return '0.0%';
  return ((part / total) * 100).toFixed(1) + '%';
}

function runStatus(meta, opts) {
  const monthKey = getAuMonthKey();
  const ledger = loadCostLedger(opts.monthlyCapAud);
  const monthStats = getMonthBucket(ledger, monthKey);
  const reviewNotes = readJsonSafe(REVIEW_NOTES_PATH, null);
  const progress = readJsonSafe(BUILD_PROGRESS_PATH, null);
  const batchStore = loadBatchJobs();
  const batchRes = getPendingBatchReservation(batchStore);

  const apiKey = process.env.GEMINI_API_KEY || '';
  const keyStatus = isPlaceholderApiKey(apiKey)
    ? '미설정 (.env 파일에 실제 API 키 입력 필요)'
    : `설정됨 (길이 ${apiKey.length}자, 앞4자=${apiKey.slice(0, 4)}****)`;

  const activeModel = resolveModelConfig(opts);
  const flashPrice = getEffectiveModelPricing(MODELS.flash);
  const flashNote = flashPrice.promoExpired
    ? '프로모션 종료 · 정가 적용 중'
    : `${MODELS.flash.promoUntil}까지 반값 특가`;

  console.log('========================================================================================');
  console.log(' 서재(Seojae) 전 작품 데이터 자동화 현황 (--status · 유료 API 호출 0회)');
  console.log('========================================================================================');
  console.log(` 기준 시각 : ${getAuTimestamp()}`);
  console.log(` API 키    : ${keyStatus}`);
  console.log(` 기본 모델 : ${MODELS.lite.id} (입력 $${MODELS.lite.inputPer1M}/1M, 출력 $${MODELS.lite.outputPer1M}/1M · Batch 50% 할인)`);
  console.log(` 고품질    : ${MODELS.quality.id} (--quality, 입력 $${MODELS.quality.inputPer1M}/1M, 출력 $${MODELS.quality.outputPer1M}/1M)`);
  console.log(` 상위 모델 : ${MODELS.flash.id} (--model=flash, 입력 $${flashPrice.inputPer1M}/1M, 출력 $${flashPrice.outputPer1M}/1M, ${flashNote})`);
  console.log(` 실행 설정 : 배치 ${opts.batchSize}행 × 병렬 ${opts.concurrency} × 재시도 ${MAX_RETRIES}회 | Batch API 50% 지원`);
  console.log(
    ` 요금 한도 : 1회 A$${opts.maxAud.toFixed(2)} | 월 누적(${monthKey}) A$${monthStats.costAud.toFixed(4)}` +
    (batchRes.reservedAud > 0 ? ` + 진행Batch예약 A$${batchRes.reservedAud.toFixed(4)}` : '') +
    ` / A$${opts.monthlyCapAud.toFixed(2)} (1 USD = ${USD_TO_AUD} AUD)`
  );
  if (progress?.lastRef) {
    console.log(` 최근 재개 : ${progress.lastWork} ${progress.lastBook}권 (${progress.lastRef}) @ ${progress.updatedAt}`);
  }
  if (reviewNotes) {
    console.log(` 검수 노트 : ${fmtNum(reviewNotes.items?.length || 0)}행 / Soft 경고 ${fmtNum(reviewNotes.totalWarnings || 0)}건 (data/.review-notes.json)`);
  }
  if (batchRes.activeJobsCount > 0) {
    console.log(` Batch 작업: 미수집 ${batchRes.activeJobsCount}건 · 대기행 ${batchRes.queuedRefs.size}행 · 예약예산 A$${batchRes.reservedAud.toFixed(4)} (--batch-status / --batch-collect)`);
  }
  console.log('----------------------------------------------------------------------------------------');

  const targetWorks = opts.works
    ? meta.works.filter(w => opts.works.includes(w.key))
    : meta.works;

  if (targetWorks.length === 0) {
    console.log(`[알림] 일치하는 작품 키가 없습니다: ${opts.works?.join(', ')}`);
    return;
  }

  const scanned = targetWorks.map(w => scanWorkStatus(meta, w));

  // 핵심 6대 작품 개별 표시
  const coreItems = scanned.filter(s => s.work.category === 'core');
  if (coreItems.length > 0) {
    console.log('\n[핵심 6대 작품 현황]');
    console.log(
      padEndW('키', 11) +
      padEndW('작품명', 18) +
      padEndW('스키마', 12) +
      padStartW('권/장', 7) +
      padStartW('전체행', 10) +
      padStartW('완성(!plain)', 14) +
      padStartW('남은(plain)', 13) +
      padStartW('진행률', 9)
    );
    console.log('-'.repeat(94));
    for (const s of coreItems) {
      const w = s.work;
      console.log(
        padEndW(w.key, 11) +
        padEndW(w.label, 18) +
        padEndW(w.langGroup, 12) +
        padStartW(`${s.chaptersPresent}/${w.bookCount}`, 7) +
        padStartW(fmtNum(s.totalRows), 10) +
        padStartW(fmtNum(s.codedRows), 14) +
        padStartW(fmtNum(s.plainRows), 13) +
        padStartW(fmtPct(s.codedRows, s.totalRows), 9)
      );
    }
  }

  // 확장 작품 카테고리별 요약
  const extItems = scanned.filter(s => s.work.category !== 'core');
  if (extItems.length > 0) {
    const byCat = new Map();
    for (const s of extItems) {
      const k = s.work.category;
      if (!byCat.has(k)) {
        byCat.set(k, { label: s.work.categoryLabel, works: 0, chapters: 0, total: 0, coded: 0, plain: 0, inProgress: [] });
      }
      const c = byCat.get(k);
      c.works += 1;
      c.chapters += s.chaptersPresent;
      c.total += s.totalRows;
      c.coded += s.codedRows;
      c.plain += s.plainRows;
      if (s.codedRows > 0) c.inProgress.push(s);
    }

    console.log('\n[확장 작품 카테고리별 현황]');
    console.log(
      padEndW('카테고리', 34) +
      padStartW('작품수', 8) +
      padStartW('권/장', 8) +
      padStartW('전체행', 10) +
      padStartW('완성(!plain)', 14) +
      padStartW('남은(plain)', 13) +
      padStartW('진행률', 9)
    );
    console.log('-'.repeat(96));
    for (const c of byCat.values()) {
      console.log(
        padEndW(c.label, 34) +
        padStartW(fmtNum(c.works), 8) +
        padStartW(fmtNum(c.chapters), 8) +
        padStartW(fmtNum(c.total), 10) +
        padStartW(fmtNum(c.coded), 14) +
        padStartW(fmtNum(c.plain), 13) +
        padStartW(fmtPct(c.coded, c.total), 9)
      );
      for (const ip of c.inProgress) {
        console.log(
          `  ↳ 진행 중: ${ip.work.key} (${ip.work.label}) — 완성 ${fmtNum(ip.codedRows)} / ${fmtNum(ip.totalRows)} (${fmtPct(ip.codedRows, ip.totalRows)})`
        );
      }
    }
  }

  // --detail 또는 --work 지정 시 권/장별 세부 출력
  if (opts.detail || opts.works) {
    console.log('\n[작품·권별 세부 현황]');
    for (const s of scanned) {
      console.log(`\n▶ ${s.work.key} (${s.work.label}, ${s.work.langGroup}) — 완성 ${fmtNum(s.codedRows)} / ${fmtNum(s.totalRows)} (${fmtPct(s.codedRows, s.totalRows).trim()})`);
      for (const ch of s.chapterDetails) {
        if (opts.books && !opts.books.has(ch.book)) continue;
        const mark = ch.plain === 0 ? '✓완료' : (ch.coded > 0 ? '◐진행' : '○대기');
        console.log(
          `  ${mark} ${String(ch.book).padStart(3)}${s.work.unit} [${ch.fileId}.js, ${ch.mode.padEnd(5)}] ` +
          `완성 ${String(ch.coded).padStart(4)} / ${String(ch.total).padStart(4)} (남음 ${String(ch.plain).padStart(4)})`
        );
      }
    }
  }

  // 전체 총합
  const grandWorks = scanned.length;
  const grandChaps = scanned.reduce((a, s) => a + s.chaptersPresent, 0);
  const grandTotal = scanned.reduce((a, s) => a + s.totalRows, 0);
  const grandCoded = scanned.reduce((a, s) => a + s.codedRows, 0);
  const grandPlain = scanned.reduce((a, s) => a + s.plainRows, 0);

  console.log('\n==============================================================================');
  console.log(
    ` 전체 합계: ${fmtNum(grandWorks)}개 작품 | ${fmtNum(grandChaps)}개 권/장 | ` +
    `총 ${fmtNum(grandTotal)}행 | 완성 ${fmtNum(grandCoded)}행 | 남음 ${fmtNum(grandPlain)}행 (${fmtPct(grandCoded, grandTotal).trim()})`
  );
  console.log(` 활성 모델 선택 시 단가: ${activeModel.id} (기본 실행 예시: node scripts/master_builder.mjs --work=iliad --book=4 --max-aud=1.00)`);
  console.log('==============================================================================');
}

// ============================================================================
// 10. 메인 자동화 빌드 루프 (2행 배치 × 병렬 3 × 재시도 0 × 3중 브레이크)
// ============================================================================
async function runBuild(meta, opts) {
  const apiKey = process.env.GEMINI_API_KEY || '';
  if (!opts.dryRun && isPlaceholderApiKey(apiKey)) {
    console.error('[차단] .env 파일의 GEMINI_API_KEY가 아직 설정되지 않았습니다.');
    console.error('       프로젝트 루트의 .env 파일을 열어 실제 Google Gemini API 키를 붙여넣은 뒤 다시 실행하세요.');
    process.exit(1);
  }

  const modelCfg = resolveModelConfig(opts);
  const pricing = getEffectiveModelPricing(modelCfg);
  const monthKey = getAuMonthKey();
  const ledger = loadCostLedger(opts.monthlyCapAud);
  const monthBucket = getMonthBucket(ledger, monthKey);
  const batchRes = getPendingBatchReservation();
  const effectiveMonthlyUsed = monthBucket.costAud + batchRes.reservedAud;

  // 시작 전 월 누적 한도 브레이크 사전 점검 (진행 중 Batch 예약 예산 포함)
  if (!opts.dryRun && effectiveMonthlyUsed >= opts.monthlyCapAud) {
    console.error(
      `[브레이크 작동] 월 누적 한도 도달: ${monthKey} 실사용 A$${monthBucket.costAud.toFixed(4)} + 진행Batch예약 A$${batchRes.reservedAud.toFixed(4)} ` +
      `= A$${effectiveMonthlyUsed.toFixed(4)} >= A$${opts.monthlyCapAud.toFixed(2)}`
    );
    process.exit(0);
  }

  const targetWorks = opts.works
    ? meta.works.filter(w => opts.works.includes(w.key))
    : meta.works;

  if (targetWorks.length === 0) {
    console.error(`[오류] 대상 작품을 찾을 수 없습니다: ${opts.works?.join(', ')}`);
    process.exit(1);
  }

  let interrupted = false;
  const onSignal = sig => {
    if (!interrupted) {
      interrupted = true;
      console.log(`\n[신호 수신: ${sig}] 현재 진행 중인 웨이브 저장 후 안전 종료합니다...`);
    }
  };
  process.on('SIGINT', onSignal);
  process.on('SIGTERM', onSignal);

  const sessionStart = getAuTimestamp();
  let sessionCostAud = 0;
  let sessionCostUsd = 0;
  let sessionCalls = 0;
  let sessionSavedRows = 0;
  let sessionFailedRows = 0;
  let sessionSoftWarnRows = 0;
  let consecutiveErrors = 0;
  let stopReason = '완료';

  console.log('==============================================================================');
  console.log(` 서재(Seojae) 마스터 빌더 시작 ${opts.dryRun ? '[DRY-RUN]' : ''}`);
  console.log(` 모델: ${modelCfg.id} ($${pricing.inputPer1M}/$${pricing.outputPer1M} per 1M) | 배치: ${opts.batchSize}행 × 병렬 ${opts.concurrency} | 재시도: ${MAX_RETRIES}회`);
  if (pricing.promoExpired) {
    console.log(` [주의] ${modelCfg.id} 프로모션(${modelCfg.promoUntil})이 종료되어 정가($${pricing.inputPer1M}/$${pricing.outputPer1M})로 안전 집계됩니다.`);
  }
  console.log(
    ` 브레이크: 1회 A$${opts.maxAud.toFixed(2)} | 월(${monthKey}) A$${monthBucket.costAud.toFixed(4)}` +
    (batchRes.reservedAud > 0 ? `+Batch예약 A$${batchRes.reservedAud.toFixed(4)}` : '') +
    `/A$${opts.monthlyCapAud.toFixed(2)} | 연속에러 ${MAX_CONSECUTIVE_ERRORS}회`
  );
  console.log('==============================================================================');

  const checkBrakes = () => {
    if (interrupted) return '사용자 중단 신호(SIGINT/SIGTERM)';
    if (sessionSavedRows + sessionFailedRows >= opts.limit) return `행 수 제한 도달(--limit=${opts.limit})`;
    if (!opts.dryRun) {
      if (sessionCostAud >= opts.maxAud) {
        return `1회 실행 요금 한도 도달 (A$${sessionCostAud.toFixed(4)} >= A$${opts.maxAud.toFixed(2)})`;
      }
      if (monthBucket.costAud + batchRes.reservedAud >= opts.monthlyCapAud) {
        return `월 누적 요금 한도 도달 (${monthKey} A$${(monthBucket.costAud + batchRes.reservedAud).toFixed(4)} >= A$${opts.monthlyCapAud.toFixed(2)})`;
      }
      if (consecutiveErrors >= MAX_CONSECUTIVE_ERRORS) {
        return `연속 에러 ${consecutiveErrors}회 도달 (최대 ${MAX_CONSECUTIVE_ERRORS}회)`;
      }
    }
    return null;
  };

  outerLoop:
  for (const work of targetWorks) {
    const systemPrompt = buildSystemPrompt(work);

    for (let book = 1; book <= work.bookCount; book++) {
      if (opts.books && !opts.books.has(book)) continue;

      const brakeBeforeChapter = checkBrakes();
      if (brakeBeforeChapter) {
        stopReason = brakeBeforeChapter;
        break outerLoop;
      }

      const chapterState = loadChapterState(meta, work, book);
      if (chapterState.rows.length === 0) continue;

      // 이미 완성된 행(!plain) 및 진행 중 Batch 대기 행은 100% 건너뜀 (이중 과금 원천 차단)
      const pendingIndices = [];
      let skippedQueued = 0;
      for (let idx = 0; idx < chapterState.rows.length; idx++) {
        const r = chapterState.rows[idx];
        if (!isRowCoded(r)) {
          if (batchRes.queuedRefs.has(String(r.ref || '').trim())) {
            skippedQueued += 1;
          } else {
            pendingIndices.push(idx);
          }
        }
      }
      if (skippedQueued > 0) {
        console.log(`  [중복 과금 방지] ${work.key} ${book}${work.unit}: 진행 중 Batch 대기열 ${skippedQueued}행 자동 건너뜀`);
      }
      if (pendingIndices.length === 0) continue;

      console.log(
        `\n▶ [${work.key}] ${work.label} ${book}${work.unit} (${chapterState.fileId}.js, ${chapterState.useDeltaMode ? 'delta' : 'full'}) ` +
        `— 남은 행 ${pendingIndices.length}/${chapterState.rows.length}`
      );

      // 2행 단위 배치 생성
      const batches = [];
      const remainingAllowance = Math.max(0, opts.limit - (sessionSavedRows + sessionFailedRows));
      const cappedPending = Number.isFinite(remainingAllowance)
        ? pendingIndices.slice(0, remainingAllowance)
        : pendingIndices;

      for (let i = 0; i < cappedPending.length; i += opts.batchSize) {
        batches.push(cappedPending.slice(i, i + opts.batchSize));
      }

      // 동시 3개 병렬 호출 웨이브 단위로 실행 (발사 전 사전 예산 체크로 오버슈트 차단)
      for (let wIdx = 0; wIdx < batches.length; ) {
        const brake = checkBrakes();
        if (brake) {
          stopReason = brake;
          break outerLoop;
        }

        let wave = batches.slice(wIdx, wIdx + opts.concurrency);
        if (!opts.dryRun) {
          const remainRun = Math.max(0, opts.maxAud - sessionCostAud);
          const remainMonth = Math.max(0, opts.monthlyCapAud - (monthBucket.costAud + batchRes.reservedAud));
          const remainBudget = Math.min(remainRun, remainMonth);
          const safeWave = [];
          let estAcc = 0;
          for (const b of wave) {
            const estB = estimateBatchCostAud(modelCfg, b.length, { batch: false });
            if (estAcc + estB <= remainBudget) {
              safeWave.push(b);
              estAcc += estB;
            } else {
              break;
            }
          }
          if (safeWave.length === 0) {
            stopReason = `사전 예산 브레이크 작동 (남은 한도 A$${remainBudget.toFixed(4)} < 다음 배치 추정 A$${estimateBatchCostAud(modelCfg, wave[0].length, { batch: false }).toFixed(4)})`;
            break outerLoop;
          }
          wave = safeWave;
        }
        wIdx += wave.length;

        if (opts.dryRun) {
          for (const batchIdxList of wave) {
            const refs = batchIdxList.map(i => chapterState.rows[i].ref).join(', ');
            console.log(`  [DRY-RUN] 배치 호출 예정 (${batchIdxList.length}행): ${refs}`);
            sessionSavedRows += batchIdxList.length;
          }
          continue;
        }

        const wavePromises = wave.map(async batchIdxList => {
          const sourceRows = batchIdxList.map(i => chapterState.rows[i]);
          const userPrompt = buildUserPrompt(work, book, sourceRows);
          try {
            const apiRes = await callGeminiOnce({ apiKey, modelCfg, systemPrompt, userPrompt });
            return { ok: true, batchIdxList, sourceRows, apiRes };
          } catch (err) {
            return { ok: false, batchIdxList, sourceRows, error: err.message || String(err) };
          }
        });

        const waveResults = await Promise.all(wavePromises);
        let waveDirty = false;
        let lastSavedRef = null;
        const waveReviewNotes = [];

        for (const res of waveResults) {
          const refSummary = res.sourceRows.map(r => r.ref).join(', ');

          if (!res.ok) {
            consecutiveErrors += 1;
            sessionFailedRows += res.sourceRows.length;
            console.error(`  [API 실패 · 재시도 0회] (${refSummary}) -> ${res.error} [연속에러 ${consecutiveErrors}/${MAX_CONSECUTIVE_ERRORS}]`);
            continue;
          }

          // 토큰·요금 누적 기록 (응답을 받았으면 검증 통과 여부와 무관하게 실제 API 과금 기록)
          const u = res.apiRes.usage;
          sessionCalls += 1;
          sessionCostUsd += u.costUsd;
          sessionCostAud += u.costAud;
          recordUsageInLedger(ledger, monthKey, modelCfg.id, u);

          // 토큰 한도 잘림(MAX_TOKENS) 또는 비정상 종료 차단
          if (res.apiRes.finishReason !== 'STOP') {
            consecutiveErrors += 1;
            sessionFailedRows += res.sourceRows.length;
            console.error(
              `  [잘림 차단 · 저장 안 함] (${refSummary}) finishReason=${res.apiRes.finishReason} ` +
              `in=${u.inputTokens} out=${u.outputTokens} (A$${u.costAud.toFixed(5)}) -> plain:true 유지`
            );
            continue;
          }

          let parsed;
          try {
            parsed = extractJsonFromText(res.apiRes.textOut);
          } catch (parseErr) {
            consecutiveErrors += 1;
            sessionFailedRows += res.sourceRows.length;
            console.error(
              `  [JSON 파싱 실패 · 저장 안 함] (${refSummary}) ${parseErr.message} ` +
              `(A$${u.costAud.toFixed(5)}) -> plain:true 유지`
            );
            continue;
          }

          const arr = Array.isArray(parsed) ? parsed : [parsed];
          const byRefOut = new Map();
          for (const item of arr) {
            const refKey = typeof item?.ref === 'string' ? item.ref : (typeof item?.r === 'string' ? item.r : '');
            if (refKey) byRefOut.set(refKey.trim(), item);
          }

          let batchSavedCount = 0;
          for (let k = 0; k < res.batchIdxList.length; k++) {
            const rowIdx = res.batchIdxList[k];
            const sourceRow = res.sourceRows[k];
            const candidate = byRefOut.get(sourceRow.ref.trim()) || (arr.length === res.batchIdxList.length ? arr[k] : null);

            const v = validateRow(candidate, sourceRow, work);
            if (!v.ok) {
              sessionFailedRows += 1;
              console.warn(
                `  [불완전 행 차단 -> plain:true 유지] ${sourceRow.ref}: ${v.hardErrors.slice(0, 3).join(' | ')}`
              );
              continue;
            }

            // 유효 행 반영 (plain 속성 없음!)
            chapterState.rows[rowIdx] = v.cleanedRow;
            waveDirty = true;
            batchSavedCount += 1;
            sessionSavedRows += 1;
            lastSavedRef = sourceRow.ref;

            if (v.softWarnings.length > 0) {
              sessionSoftWarnRows += 1;
              waveReviewNotes.push({
                timestamp: getAuTimestamp(),
                fileId: chapterState.fileId,
                workKey: work.key,
                book,
                ref: sourceRow.ref,
                model: modelCfg.id,
                warnings: v.softWarnings,
              });
            }
          }

          if (batchSavedCount > 0) {
            consecutiveErrors = 0;
            console.log(
              `  [저장 ${batchSavedCount}/${res.sourceRows.length}] (${refSummary}) ` +
              `in=${u.inputTokens} out=${u.outputTokens} | A$${u.costAud.toFixed(5)} ` +
              `(세션 A$${sessionCostAud.toFixed(4)} / 월 A$${monthBucket.costAud.toFixed(4)})`
            );
          } else {
            consecutiveErrors += 1;
            console.warn(`  [배치 전량 보류] (${refSummary}) [연속에러 ${consecutiveErrors}/${MAX_CONSECUTIVE_ERRORS}]`);
          }
        }

        // 웨이브 단위로 Atomic Write + node --check + 장부/진행률/검수노트 갱신
        if (waveDirty) {
          try {
            saveChapterState(chapterState);
            updateBuildProgress(chapterState, work, book, lastSavedRef, sessionSavedRows);
          } catch (writeErr) {
            consecutiveErrors = MAX_CONSECUTIVE_ERRORS;
            stopReason = `파일 쓰기/문법 검증 실패: ${writeErr.message}`;
            console.error(`  [치명적 오류] ${writeErr.message}`);
            atomicWriteJson(COST_LEDGER_PATH, ledger);
            break outerLoop;
          }
        }

        if (waveReviewNotes.length > 0) {
          appendReviewNotes(waveReviewNotes);
        }
        atomicWriteJson(COST_LEDGER_PATH, ledger);
      }
    }
  }

  // 세션 종료 요약 기록
  if (!opts.dryRun && sessionCalls > 0) {
    ledger.sessions.push({
      startedAt: sessionStart,
      endedAt: getAuTimestamp(),
      model: modelCfg.id,
      calls: sessionCalls,
      savedRows: sessionSavedRows,
      failedRows: sessionFailedRows,
      softWarnRows: sessionSoftWarnRows,
      costUsd: Number(sessionCostUsd.toFixed(6)),
      costAud: Number(sessionCostAud.toFixed(6)),
      stopReason,
    });
    if (ledger.sessions.length > 100) {
      ledger.sessions = ledger.sessions.slice(-100);
    }
    atomicWriteJson(COST_LEDGER_PATH, ledger);
  }

  console.log('\n==============================================================================');
  console.log(` 종료 사유 : ${stopReason}`);
  console.log(` 처리 결과 : 저장 ${sessionSavedRows}행 (Soft 경고 ${sessionSoftWarnRows}행) | 보류(plain 유지) ${sessionFailedRows}행`);
  console.log(` 이번 비용 : A$${sessionCostAud.toFixed(4)} (US$${sessionCostUsd.toFixed(4)}) | API 호출 ${sessionCalls}회`);
  console.log(` 월간 누적 : ${monthKey} A$${monthBucket.costAud.toFixed(4)} / A$${opts.monthlyCapAud.toFixed(2)}`);
  console.log('==============================================================================');
}

// ============================================================================
// 10.5. Gemini Batch API 50% 반값 비동기 파이프라인
//       (--batch-submit / --batch-status / --batch-collect)
// ============================================================================
async function runBatchSubmit(meta, opts) {
  const apiKey = process.env.GEMINI_API_KEY || '';
  if (!opts.dryRun && isPlaceholderApiKey(apiKey)) {
    console.error('[차단] GEMINI_API_KEY가 설정되지 않았습니다.');
    process.exit(1);
  }

  const modelCfg = resolveModelConfig(opts);
  const pricing = getEffectiveModelPricing(modelCfg);
  const monthKey = getAuMonthKey();
  const ledger = loadCostLedger(opts.monthlyCapAud);
  const monthBucket = getMonthBucket(ledger, monthKey);
  const batchStore = loadBatchJobs();
  const batchRes = getPendingBatchReservation(batchStore);
  const effectiveMonthlyUsed = monthBucket.costAud + batchRes.reservedAud;
  const remainingMonthlyAud = Math.max(0, opts.monthlyCapAud - effectiveMonthlyUsed);

  if (!opts.dryRun && remainingMonthlyAud <= 0) {
    console.error(
      `[브레이크 작동] 월 누적 한도 도달: ${monthKey} 실사용 A$${monthBucket.costAud.toFixed(4)} + 진행Batch예약 A$${batchRes.reservedAud.toFixed(4)} ` +
      `= A$${effectiveMonthlyUsed.toFixed(4)} >= A$${opts.monthlyCapAud.toFixed(2)}`
    );
    process.exit(0);
  }

  const budgetCapAud = Math.min(opts.maxAud, remainingMonthlyAud);
  const targetWorks = opts.works
    ? meta.works.filter(w => opts.works.includes(w.key))
    : meta.works;

  if (targetWorks.length === 0) {
    console.error(`[오류] 대상 작품을 찾을 수 없습니다: ${opts.works?.join(', ')}`);
    process.exit(1);
  }

  const inlinedRequests = [];
  const manifestItems = [];
  let totalRows = 0;
  let skippedQueuedTotal = 0;
  let approxBytes = 256;
  let stopReason = '대상 전량 포함';

  outerBatch:
  for (const work of targetWorks) {
    const systemPrompt = buildSystemPrompt(work);

    for (let book = 1; book <= work.bookCount; book++) {
      if (opts.books && !opts.books.has(book)) continue;

      const chapterState = loadChapterState(meta, work, book);
      if (chapterState.rows.length === 0) continue;

      const pendingRows = [];
      for (const r of chapterState.rows) {
        if (isRowCoded(r)) continue;
        if (batchRes.queuedRefs.has(String(r.ref || '').trim())) {
          skippedQueuedTotal += 1;
          continue;
        }
        pendingRows.push(r);
      }
      if (pendingRows.length === 0) continue;

      for (let i = 0; i < pendingRows.length; i += opts.batchSize) {
        if (totalRows >= opts.limit) {
          stopReason = `행 수 제한 도달(--limit=${opts.limit})`;
          break outerBatch;
        }
        const remainLimit = Number.isFinite(opts.limit) ? Math.max(0, opts.limit - totalRows) : opts.batchSize;
        const slice = pendingRows.slice(i, i + Math.min(opts.batchSize, remainLimit));
        if (slice.length === 0) break outerBatch;

        const nextRows = totalRows + slice.length;
        const nextEstAud = estimateBatchCostAud(modelCfg, nextRows, { batch: true });
        const nextReservedAud = nextEstAud * BATCH_SAFETY_MARGIN;
        if (nextReservedAud > budgetCapAud) {
          stopReason = `예산 안전상한 도달(추정×${BATCH_SAFETY_MARGIN} A$${nextReservedAud.toFixed(4)} > 잔여한도 A$${budgetCapAud.toFixed(2)})`;
          break outerBatch;
        }

        const key = `${work.key}:${book}:${inlinedRequests.length}`;
        const userPrompt = buildUserPrompt(work, book, slice);
        const reqObj = {
          request: buildGenerateContentBody({ modelCfg, systemPrompt, userPrompt }),
          metadata: { key },
        };
        const reqBytes = Buffer.byteLength(JSON.stringify(reqObj), 'utf8') + 2;
        if (inlinedRequests.length > 0 && approxBytes + reqBytes > MAX_INLINE_BATCH_BYTES) {
          stopReason = `인라인 Batch 크기 상한 도달(${(approxBytes / 1024 / 1024).toFixed(2)}MB)`;
          break outerBatch;
        }

        inlinedRequests.push(reqObj);
        manifestItems.push({
          key,
          workKey: work.key,
          book,
          fileId: chapterState.fileId,
          refs: slice.map(r => r.ref),
        });
        totalRows = nextRows;
        approxBytes += reqBytes;
      }
    }
  }

  const estBatchAud = estimateBatchCostAud(modelCfg, totalRows, { batch: true });
  const estReservedAud = estBatchAud * BATCH_SAFETY_MARGIN;
  const estStdAud = estimateBatchCostAud(modelCfg, totalRows, { batch: false });

  console.log('==============================================================================');
  console.log(` 서재(Seojae) Batch API 50% 반값 제출 ${opts.dryRun ? '[DRY-RUN]' : ''}`);
  console.log(` 모델     : ${modelCfg.id} (Batch 단가: 입력 $${(pricing.inputPer1M * 0.5).toFixed(3)}/1M, 출력 $${(pricing.outputPer1M * 0.5).toFixed(3)}/1M)`);
  if (pricing.promoExpired) {
    console.log(` [주의]   : ${modelCfg.id} 프로모션(${modelCfg.promoUntil}) 종료 — 정가 기준 50% 단가로 안전 집계`);
  }
  console.log(` 대상     : ${inlinedRequests.length}개 요청 / ${totalRows}행 (${(approxBytes / 1024).toFixed(1)} KB)${skippedQueuedTotal > 0 ? ` | 중복대기 제외 ${skippedQueuedTotal}행` : ''}`);
  console.log(` 추정비용 : Batch 약 A$${estBatchAud.toFixed(4)} (안전예약×${BATCH_SAFETY_MARGIN}=A$${estReservedAud.toFixed(4)}, 일반 A$${estStdAud.toFixed(4)} 대비 50% 절감)`);
  console.log(` 잔여한도 : 이번 상한 A$${budgetCapAud.toFixed(2)} (월 누적 A$${monthBucket.costAud.toFixed(4)} + 기존예약 A$${batchRes.reservedAud.toFixed(4)} / A$${opts.monthlyCapAud.toFixed(2)})`);
  console.log(` 구성사유 : ${stopReason}`);
  console.log('==============================================================================');

  if (inlinedRequests.length === 0) {
    console.log('[알림] 제출할 미완성(plain) 행이 없거나 잔여 안전 예산 한도를 초과했습니다.');
    return;
  }

  if (opts.dryRun) {
    const preview = manifestItems.slice(0, 8);
    for (const it of preview) {
      console.log(`  [DRY-RUN] ${it.key} -> ${it.refs.join(', ')}`);
    }
    if (manifestItems.length > preview.length) {
      console.log(`  ... 외 ${manifestItems.length - preview.length}개 요청 생략`);
    }
    return;
  }

  const workTag = (opts.works || ['all']).join('-').slice(0, 24);
  const displayName = `seojae-${workTag}-${totalRows}rows-${Date.now()}`;
  const backoffs = opts.wait429 ? (opts.rateLimitBackoffSec || [120, 240, 420]) : [];
  let created = null;
  let lastRateLimitErr = null;

  for (let attempt = 0; attempt <= backoffs.length; attempt++) {
    try {
      created = await submitGeminiBatch({
        apiKey,
        modelCfg,
        displayName,
        inlinedRequests,
      });
      lastRateLimitErr = null;
      break;
    } catch (err) {
      if (!err?.isTemporaryRateLimit) throw err;
      lastRateLimitErr = err;
      if (attempt < backoffs.length) {
        const waitSec = backoffs[attempt];
        console.log(
          `\n[429 일시 제한] Google 속도/지출예방 제한 감지 (${err.message})` +
          `\n  · 현재 로컬 실비: A$${monthBucket.costAud.toFixed(4)} / A$${opts.monthlyCapAud.toFixed(2)} (거절된 제출은 과금 0원)` +
          `\n  · ${waitSec}초 대기 후 자동 재시도 (${attempt + 1}/${backoffs.length})...`
        );
        if (waitSec > 0) await sleepMs(waitSec * 1000);
      }
    }
  }

  if (!created && lastRateLimitErr) {
    const workArg = opts.works?.length ? `--work=${opts.works.join(',')} ` : '';
    const bookArg = opts.books?.size ? `--book=${Array.from(opts.books).sort((a, b) => a - b).join(',')} ` : '';
    console.log('\n==============================================================================');
    console.log(' [안전 일시중지] Google 429 속도/월지출예방 제한이 지속되어 제출을 보류합니다.');
    console.log(`  · 거절 사유    : ${lastRateLimitErr.message}`);
    console.log(`  · 로컬 누적실비: A$${monthBucket.costAud.toFixed(4)} / A$${opts.monthlyCapAud.toFixed(2)} (이번 거절 건 과금 A$0)`);
    console.log('  · 확인 사항    : ① 10분 롤링 속도 제한이면 잠시 후 아래 명령으로 그대로 재개됩니다.');
    console.log('                   ② Google AI Studio Billing/Spend에서 실제 프로젝트 월 한도도 확인하세요.');
    console.log(`  · 재개 명령    : node scripts/master_builder.mjs ${workArg}${bookArg}--model=${modelCfg.key} --batch-submit --max-aud=${opts.maxAud.toFixed(2)} --monthly-cap-aud=${opts.monthlyCapAud.toFixed(2)}`);
    console.log('==============================================================================');
    process.exit(42);
  }

  const jobName = created.name || created.metadata?.name;
  if (!jobName) {
    throw new Error(`Batch 작업 이름을 응답에서 찾지 못했습니다: ${JSON.stringify(created).slice(0, 300)}`);
  }

  batchStore.jobs.push({
    name: jobName,
    displayName,
    modelKey: modelCfg.key,
    modelId: modelCfg.id,
    createdAt: getAuTimestamp(),
    state: created.metadata?.state || created.state || 'BATCH_STATE_PENDING',
    requestCount: inlinedRequests.length,
    rowCount: totalRows,
    estimatedCostAud: Number(estBatchAud.toFixed(6)),
    reservedCostAud: Number(estReservedAud.toFixed(6)),
    collected: false,
    collectedAt: null,
    items: manifestItems,
  });
  saveBatchJobs(batchStore);

  console.log(`\n[제출 완료] 작업 ID: ${jobName}`);
  console.log(`  상태 확인 : node scripts/master_builder.mjs --batch-status`);
  console.log(`  결과 수집 : node scripts/master_builder.mjs --batch-collect`);
}

async function runBatchStatus(opts) {
  const apiKey = process.env.GEMINI_API_KEY || '';
  if (isPlaceholderApiKey(apiKey)) {
    console.error('[차단] GEMINI_API_KEY가 설정되지 않았습니다.');
    process.exit(1);
  }

  const store = loadBatchJobs();
  const targets = opts.job
    ? store.jobs.filter(j => j.name === opts.job || j.name.endsWith(`/${opts.job}`))
    : store.jobs;

  if (targets.length === 0) {
    console.log('[알림] 기록된 Batch 작업이 없습니다 (data/.batch-jobs.json).');
    return;
  }

  console.log('========================================================================================');
  console.log(' 서재(Seojae) Batch API 작업 상태 조회 (무료)');
  console.log('========================================================================================');

  for (const job of targets) {
    if (job.collected && !opts.job) {
      console.log(`  [수집완료] ${job.name} | ${job.modelId} | ${job.rowCount}행 | ${job.collectedAt}`);
      continue;
    }
    try {
      const op = await fetchGeminiBatchStatus({ apiKey, jobName: job.name });
      const parsed = extractBatchResponses(op);
      job.state = parsed.state;
      job.lastCheckedAt = getAuTimestamp();
      const s = parsed.stats;
      const statStr = s
        ? `성공 ${s.successfulRequestCount || 0} / 실패 ${s.failedRequestCount || 0} / 전체 ${s.requestCount || job.requestCount}`
        : `요청 ${job.requestCount}건`;
      const readyMark = parsed.done && parsed.state === 'BATCH_STATE_SUCCEEDED' ? '✓수집가능' : parsed.state;
      console.log(`  [${readyMark}] ${job.name} | ${job.modelId} | ${job.rowCount}행 (${statStr}) | 추정 A$${Number(job.estimatedCostAud || 0).toFixed(4)}`);
    } catch (err) {
      console.error(`  [조회실패] ${job.name}: ${err.message}`);
    }
  }
  saveBatchJobs(store);
}

async function runBatchCollect(meta, opts) {
  const apiKey = process.env.GEMINI_API_KEY || '';
  if (isPlaceholderApiKey(apiKey)) {
    console.error('[차단] GEMINI_API_KEY가 설정되지 않았습니다.');
    process.exit(1);
  }

  const store = loadBatchJobs();
  const targets = opts.job
    ? store.jobs.filter(j => j.name === opts.job || j.name.endsWith(`/${opts.job}`))
    : store.jobs.filter(j => !j.collected);

  if (targets.length === 0) {
    console.log('[알림] 수집할 미완료 Batch 작업이 없습니다.');
    return;
  }

  const monthKey = getAuMonthKey();
  const ledger = loadCostLedger(opts.monthlyCapAud);
  const monthBucket = getMonthBucket(ledger, monthKey);

  for (const job of targets) {
    console.log(`\n▶ Batch 작업 확인: ${job.name} (${job.modelId}, ${job.rowCount}행)`);
    const op = await fetchGeminiBatchStatus({ apiKey, jobName: job.name });
    const parsed = extractBatchResponses(op);
    job.state = parsed.state;
    job.lastCheckedAt = getAuTimestamp();

    if (!parsed.done) {
      console.log(`  [진행 중] 현재 상태: ${parsed.state} — 완료 후 다시 --batch-collect 를 실행하세요.`);
      continue;
    }

    if (parsed.error || (parsed.state !== 'BATCH_STATE_SUCCEEDED' && !parsed.responses)) {
      console.error(`  [작업 실패] 상태=${parsed.state} 오류=${JSON.stringify(parsed.error || {})}`);
      job.collected = true;
      job.collectedAt = getAuTimestamp();
      continue;
    }

    if (!Array.isArray(parsed.responses)) {
      console.error(`  [수집 실패] 응답에 inlinedResponses가 없습니다.`);
      continue;
    }

    const modelCfg = MODELS[job.modelKey] || resolveModelConfig({ model: job.modelId });
    const itemByKey = new Map(job.items.map(it => [it.key, it]));
    const chapterCache = new Map();
    const dirtyChapters = new Set();
    const reviewNotes = [];

    let savedRows = 0;
    let failedRows = 0;
    let softWarnRows = 0;
    let callsCounted = 0;
    let jobCostUsd = 0;
    let jobCostAud = 0;

    for (let idx = 0; idx < parsed.responses.length; idx++) {
      const entry = parsed.responses[idx];
      const metaKey = entry?.metadata?.key;
      const item = (metaKey && itemByKey.get(metaKey)) || job.items[idx];
      if (!item) continue;

      if (entry.error || !entry.response) {
        failedRows += item.refs.length;
        console.warn(`  [배치 항목 실패] ${item.key} (${item.refs.join(', ')}): ${entry?.error?.message || '응답 없음'}`);
        continue;
      }

      const apiRes = parseGenerateContentData(modelCfg, entry.response, { batch: true });
      callsCounted += 1;
      jobCostUsd += apiRes.usage.costUsd;
      jobCostAud += apiRes.usage.costAud;
      recordUsageInLedger(ledger, monthKey, modelCfg.id, apiRes.usage);

      if (apiRes.finishReason !== 'STOP') {
        failedRows += item.refs.length;
        console.warn(`  [잘림 차단] ${item.key} finishReason=${apiRes.finishReason}`);
        continue;
      }

      let decoded;
      try {
        decoded = extractJsonFromText(apiRes.textOut);
      } catch (e) {
        failedRows += item.refs.length;
        console.warn(`  [JSON 파싱 실패] ${item.key}: ${e.message}`);
        continue;
      }

      const work = meta.byKey.get(item.workKey);
      if (!work) continue;
      const chapKey = `${item.workKey}:${item.book}`;
      if (!chapterCache.has(chapKey)) {
        chapterCache.set(chapKey, { work, book: item.book, state: loadChapterState(meta, work, item.book), lastRef: null });
      }
      const chapEntry = chapterCache.get(chapKey);
      const rows = chapEntry.state.rows;
      const rowIdxByRef = new Map(rows.map((r, rIdx) => [String(r.ref || '').trim(), rIdx]));

      const arr = Array.isArray(decoded) ? decoded : [decoded];
      const byRefOut = new Map();
      for (const cand of arr) {
        const refKey = typeof cand?.ref === 'string' ? cand.ref : (typeof cand?.r === 'string' ? cand.r : '');
        if (refKey) byRefOut.set(refKey.trim(), cand);
      }

      for (let k = 0; k < item.refs.length; k++) {
        const ref = item.refs[k].trim();
        const rIdx = rowIdxByRef.get(ref);
        if (rIdx === undefined) continue;
        const sourceRow = rows[rIdx];
        if (isRowCoded(sourceRow)) continue; // 이미 완성된 행은 덮어쓰지 않음

        const candidate = byRefOut.get(ref) || (arr.length === item.refs.length ? arr[k] : null);
        const v = validateRow(candidate, sourceRow, work);
        if (!v.ok) {
          failedRows += 1;
          console.warn(`  [불완전 행 차단] ${ref}: ${v.hardErrors.slice(0, 3).join(' | ')}`);
          continue;
        }

        rows[rIdx] = v.cleanedRow;
        dirtyChapters.add(chapKey);
        chapEntry.lastRef = ref;
        savedRows += 1;

        if (v.softWarnings.length > 0) {
          softWarnRows += 1;
          reviewNotes.push({
            timestamp: getAuTimestamp(),
            fileId: chapEntry.state.fileId,
            workKey: work.key,
            book: item.book,
            ref,
            model: `${modelCfg.id}:batch`,
            warnings: v.softWarnings,
          });
        }
      }
    }

    for (const chapKey of dirtyChapters) {
      const chapEntry = chapterCache.get(chapKey);
      saveChapterState(chapEntry.state);
      updateBuildProgress(chapEntry.state, chapEntry.work, chapEntry.book, chapEntry.lastRef, savedRows);
    }
    if (reviewNotes.length > 0) {
      appendReviewNotes(reviewNotes);
    }

    ledger.sessions.push({
      startedAt: job.createdAt,
      endedAt: getAuTimestamp(),
      model: `${modelCfg.id}:batch`,
      calls: callsCounted,
      savedRows,
      failedRows,
      softWarnRows,
      costUsd: Number(jobCostUsd.toFixed(6)),
      costAud: Number(jobCostAud.toFixed(6)),
      stopReason: `Batch 수집 완료 (${job.name})`,
    });
    if (ledger.sessions.length > 100) {
      ledger.sessions = ledger.sessions.slice(-100);
    }
    atomicWriteJson(COST_LEDGER_PATH, ledger);

    job.collected = true;
    job.collectedAt = getAuTimestamp();
    job.actualCostAud = Number(jobCostAud.toFixed(6));
    job.savedRows = savedRows;
    job.failedRows = failedRows;

    console.log(
      `  [수집 완료] 저장 ${savedRows}행 (Soft 경고 ${softWarnRows}행) | 보류 ${failedRows}행 | ` +
      `실제 50% 비용 A$${jobCostAud.toFixed(5)} (월 누적 A$${monthBucket.costAud.toFixed(4)} / A$${opts.monthlyCapAud.toFixed(2)})`
    );
  }

  saveBatchJobs(store);
}

// ============================================================================
// 11. 엔트리포인트
// ============================================================================
async function main() {
  loadDotEnv();
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    return;
  }

  if (opts.batchStatus) {
    await runBatchStatus(opts);
    return;
  }

  const meta = loadShellMetadata();

  if (opts.status) {
    runStatus(meta, opts);
    return;
  }

  if (opts.batchSubmit) {
    await runBatchSubmit(meta, opts);
    return;
  }

  if (opts.batchCollect) {
    await runBatchCollect(meta, opts);
    return;
  }

  await runBuild(meta, opts);
}

export {
  MODELS,
  USD_TO_AUD,
  BATCH_PRICE_MULTIPLIER,
  BATCH_SAFETY_MARGIN,
  BANNED,
  getGreekLexicon,
  expandGreekLexiconWord,
  getEffectiveModelPricing,
  getPendingBatchReservation,
  resolveModelConfig,
  buildGenerateContentBody,
  extractBatchResponses,
  estimateBatchCostAud,
  checkRef,
  sents,
  isVerbDerived,
  validatePrincipalParts,
  validateRow,
  reorderWordFields,
  calcCallCost,
  atomicWriteJsFile,
  loadShellMetadata,
  getWorkDataDir,
  loadChapterState,
  saveChapterState,
  isRowCoded,
  getExternalGreekLexicon,
  normalizeGreekSurface,
  buildSystemPrompt,
  buildUserPrompt,
  callGeminiOnce,
  extractJsonFromText,
  isTemporaryRateLimitError,
  parseArgs,
  expandCompactRow,
  lookupFixedGreekFunctionWord,
};

const isDirectRun = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isDirectRun) {
  main().catch(err => {
    console.error('[치명적 오류]', err);
    process.exit(1);
  });
}
