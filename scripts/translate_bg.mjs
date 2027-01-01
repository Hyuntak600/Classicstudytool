#!/usr/bin/env node
/**
 * 헤로도토스 배경 설명 중 영어가 없는 것을 Gemini Batch API(50% 할인)로 옮긴다. submit, sample은 유료일 수 있다.
 *   node scripts/translate_bg.mjs estimate          남은 수와 예상 요금 (호출 없음)
 *   node scripts/translate_bg.mjs sample            30개만 바로 번역해 화면에 출력 (저장 안 함)
 *   node scripts/translate_bg.mjs submit [--limit=N]
 *   node scripts/translate_bg.mjs status
 *   node scripts/translate_bg.mjs collect           끝난 결과를 data/notes_en/herodotus-bg.js 에 합친다
 * 키: GEMINI_API_KEY (환경변수 또는 저장소의 .env)
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { extractBatchResponses } from './master_builder.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'data', 'notes_en', 'herodotus-bg.js');
const JOB = path.join(ROOT, 'data', '.batch-bg.json');
const MODEL = 'gemini-3.1-flash-lite';
const API = 'https://generativelanguage.googleapis.com/v1beta';
const CHUNK = 50;
const PRICE_IN = 0.125, PRICE_OUT = 0.75, AUD = 1.55; // 배치 단가 USD/100만 토큰 (2026-12-31 확인)
const SYSTEM = `You translate short Korean notes from a reading aid to Herodotus into plain modern English.
Each input line is: number<TAB>Greek word<TAB>Korean note.
Output exactly one line per input line: number<TAB>English translation.
Say only what the Korean note says, in one or two short sentences. Use the usual English forms of names. Keep any Greek as it is. No Korean, no other text.`;

function run(file) {
  const c = { window: {} };
  vm.createContext(c);
  vm.runInContext(fs.readFileSync(file, 'utf8'), c);
  return c.window;
}
const done = () => ({ ...run(OUT).SJ_HDT_BG });

function pending() {
  const have = done();
  const out = new Map();
  for (let b = 1; b <= 9; b++) {
    const name = `data-linesHerodotus${b}`;
    const rows = run(path.join(ROOT, 'data', 'greek', 'herodotus', `${name}.js`)).__RAW_CHAPTER_DATA[name];
    for (const r of rows) for (const w of r.words || []) {
      const ko = w.background;
      if (ko && !have[ko] && !out.has(ko)) out.set(ko, w.g);
    }
  }
  return [...out].map(([ko, g]) => ({ ko, g }));
}

const flat = s => String(s).replace(/\s+/g, ' ').trim();
const request = items => ({
  systemInstruction: { parts: [{ text: SYSTEM }] },
  contents: [{ role: 'user', parts: [{ text: items.map((x, i) => `${i + 1}\t${flat(x.g)}\t${flat(x.ko)}`).join('\n') }] }],
  generationConfig: { temperature: 0.2, maxOutputTokens: 8192, thinkingConfig: { thinkingLevel: 'minimal' } },
});

/** 번호가 1..n 그대로일 때만 받는다. 어긋난 묶음은 버리고 다음 submit 때 다시 보낸다. */
function parse(response, n) {
  const text = (response?.candidates?.[0]?.content?.parts || []).filter(p => !p.thought).map(p => p.text || '').join('');
  const lines = text.split('\n').map(l => l.match(/^\s*(\d+)[\t.|]\s*(.+?)\s*$/)).filter(Boolean);
  if (lines.length !== n || lines.some((m, i) => Number(m[1]) !== i + 1)) return null;
  return lines.map(m => (/[가-힣]/.test(m[2]) ? null : m[2]));
}

function apiKey() {
  let key = process.env.GEMINI_API_KEY;
  const env = path.join(ROOT, '.env');
  if (!key && fs.existsSync(env)) key = fs.readFileSync(env, 'utf8').match(/^GEMINI_API_KEY=["']?([^"'\r\n]+)/m)?.[1];
  if (!key) throw new Error('GEMINI_API_KEY가 없습니다. 저장소의 .env에 넣으세요.');
  return key.trim();
}

async function call(url, body) {
  const res = await fetch(url, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey() },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(300_000),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${text.slice(0, 300)}`);
  return JSON.parse(text);
}

function estimate(list) {
  const chars = list.reduce((s, x) => s + x.ko.length, 0);
  const greek = list.reduce((s, x) => s + x.g.length, 0);
  const inTok = chars * 0.7 + greek * 0.6 + list.length * 3 + Math.ceil(list.length / CHUNK) * 120;
  const outTok = chars * 0.9 + list.length * 4;
  const usd = (inTok * PRICE_IN + outTok * PRICE_OUT) / 1e6;
  console.log(`남은 설명 ${list.length.toLocaleString()}개 (${chars.toLocaleString()}자)`);
  console.log(`예상 토큰: 입력 ${Math.round(inTok / 1000)}k, 출력 ${Math.round(outTok / 1000)}k`);
  console.log(`예상 요금(배치): 약 A$${(usd * AUD).toFixed(2)}`);
}

/** 작업 기록: 비어 있거나 {finished:true}면 새로 보낼 수 있다. */
function loadJob() {
  if (!fs.existsSync(JOB)) return null;
  const job = JSON.parse(fs.readFileSync(JOB, 'utf8'));
  return job.finished ? null : job;
}
const finishJob = () => fs.writeFileSync(JOB, JSON.stringify({ finished: true }));

async function main() {
  const [cmd, ...args] = process.argv.slice(2);
  const limit = Number(args.find(a => a.startsWith('--limit='))?.slice(8)) || Infinity;
  if (cmd === 'estimate') return estimate(pending());
  if (cmd === 'sample') {
    const list = pending();
    const step = Math.max(1, Math.floor(list.length / 30));
    const items = list.filter((_, i) => i % step === 0).slice(0, 30);
    const res = await call(`${API}/models/${MODEL}:generateContent`, request(items));
    const en = parse(res, items.length);
    if (!en) return console.log('번호가 어긋났습니다:', JSON.stringify(res).slice(0, 500));
    return items.forEach((x, i) => console.log(`${x.g} | ${x.ko}\n    ${en[i]}`));
  }
  if (cmd === 'submit') {
    if (loadJob()) throw new Error('거두지 않은 작업이 있습니다. status, collect 먼저 하세요.');
    const list = pending().slice(0, limit);
    if (!list.length) return console.log('남은 것이 없습니다.');
    estimate(list);
    const chunks = [];
    for (let i = 0; i < list.length; i += CHUNK) chunks.push(list.slice(i, i + CHUNK));
    const created = await call(`${API}/models/${MODEL}:batchGenerateContent`, {
      batch: {
        display_name: 'herodotus-bg-en',
        input_config: { requests: { requests: chunks.map((c, i) => ({ request: request(c), metadata: { key: `c${i}` } })) } },
      },
    });
    const name = created.name || created.metadata?.name;
    fs.writeFileSync(JOB, JSON.stringify({ name, chunks: chunks.map(c => c.map(x => x.ko)) }));
    return console.log(`제출: ${name} (요청 ${chunks.length}개). 나중에 status, 그다음 collect.`);
  }
  if (cmd === 'status' || cmd === 'collect') {
    const job = loadJob();
    if (!job) return console.log('제출한 작업이 없습니다.');
    const op = extractBatchResponses(await call(`${API}/${job.name}`));
    console.log(`상태: ${op.state}`);
    if (cmd === 'status' || !op.done) return;
    if (!op.responses) {
      finishJob();
      return console.log('결과가 없습니다. 다시 submit 하세요.', op.error?.message || '');
    }
    const out = done();
    let added = 0, missed = 0;
    op.responses.forEach((entry, idx) => {
      const i = entry.metadata?.key ? Number(entry.metadata.key.slice(1)) : idx;
      const kos = job.chunks[i];
      if (!kos) return;
      const en = entry.response ? parse(entry.response, kos.length) : null;
      kos.forEach((ko, k) => {
        if (en?.[k]) { out[ko] = en[k]; added += 1; } else missed += 1;
      });
    });
    fs.writeFileSync(`${OUT}.tmp`, `// 헤로도토스 배경(한국어 설명별) 영어판 (AI 번역)\nwindow.SJ_HDT_BG=${JSON.stringify(out)};\n`);
    fs.renameSync(`${OUT}.tmp`, OUT);
    finishJob();
    return console.log(`추가 ${added.toLocaleString()}개, 빠진 것 ${missed.toLocaleString()}개 (submit을 다시 하면 빠진 것만 보냅니다)`);
  }
  console.log('사용법: node scripts/translate_bg.mjs estimate|sample|submit|status|collect');
}

main().catch(e => { console.error(e.message); process.exit(1); });
