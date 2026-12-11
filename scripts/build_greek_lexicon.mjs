#!/usr/bin/env node
/**
 * 서재(Seojae) 그리스어 마스터 렉시콘 구축기 (유료 API 호출 0회)
 * ----------------------------------------------------------------------------
 * - 우선순위 1: shell.html의 검수된 GEM_ETY (45어 + 20별칭)
 * - 우선순위 2: 이미 완성된(!plain) 그리스어 데이터(일리아드·헤로도토스 등)에서
 *   엄격한 품질 기준(실명 서지 포함, ≥3문장, 익명인용/참조 제외, 6슬롯 통과)을
 *   충족하는 어원(etymology)과 동사 6슬롯(principalParts)만 엄선해 추출
 * - 동음이의어 보호: 어형(surface) -> 표제어(lemma) 매핑은 코퍼스 내 지배적 일치율 ≥85%인
 *   경우에만 자동 힌트 후보로 등록(동음이의어는 AI가 문맥상 직접 판단)
 * - 출력: data/lexicons/lexicon-greek.json (master_builder.mjs가 자동 로드해 동적 @사전 치환에 사용)
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BANNED,
  getGreekLexicon,
  loadShellMetadata,
  loadChapterState,
  isRowCoded,
  isVerbDerived,
  validatePrincipalParts,
  sents,
} from './master_builder.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const LEXICON_OUT_PATH = path.join(ROOT_DIR, 'data', 'lexicons', 'lexicon-greek.json');

const GREEK_CITE_RE = /\b(LSJ|Liddell|Chantraine|DELG|Beekes|EDG|Frisk|GEW|Smyth|BDAG|Muraoka|Denniston|Kühner|Goodwin|Cunliffe|Autenrieth|West|Kirk|Leaf|Janko)\b/i;

function normalizeGreekSurface(raw) {
  return String(raw || '')
    .replace(/[.,;·:!?«»"'()[\]—–-]/g, '')
    .replace(/[‘’`′ʼ]/g, '᾽') // 아포스트로피·엘리전 기호 통일
    .trim()
    .normalize('NFC')
    .toLowerCase();
}

function normalizeGreekLemma(raw) {
  return String(raw || '')
    .split(/[,/]/)[0]
    .replace(/\(.*$/, '')
    .trim()
    .normalize('NFC');
}

function isVettedEtymology(etym) {
  const s = String(etym || '').trim();
  if (s.length < 80) return false;
  if (/@사전|항목\s*참조|위\s*항목/.test(s)) return false;
  if (BANNED.anonymousCitation.some(re => re.test(s))) return false;
  if (!/[가-힣]/.test(s)) return false;
  if (sents(s) < 3) return false;
  if (!GREEK_CITE_RE.test(s)) return false;
  return true;
}

function scoreEtymology(etym) {
  const s = String(etym || '');
  let score = Math.min(s.length, 450);
  if (sents(s) >= 4) score += 100;
  if (/Beekes|EDG|Chantraine|DELG/i.test(s)) score += 60;
  if (/PIE|\*[a-zA-Zʰ₁₂₃]/i.test(s)) score += 40;
  return score;
}

function main() {
  const meta = loadShellMetadata();
  const shellLex = getGreekLexicon();

  // 기존 lexicon-greek.json에 고품질 수동/3.8-flash 보강 항목(source === 'llm38' | 'manual')이 있으면 보존
  const existingFile = fs.existsSync(LEXICON_OUT_PATH)
    ? JSON.parse(fs.readFileSync(LEXICON_OUT_PATH, 'utf8'))
    : null;

  const byLemma = {};
  const surfaceCounts = new Map(); // normSurface -> Map<lemmaKey, count>

  // (1) shell.html GEM_ETY (최우선: 검수본)
  for (const [key, entry] of Object.entries(shellLex.entries)) {
    const lk = normalizeGreekLemma(key);
    byLemma[lk] = {
      lemma: lk,
      etymology: entry.t,
      full: Boolean(entry.full),
      source: 'shell',
      score: 10_000,
    };
  }

  // (2) 기존 파일의 llm38 / manual 보강 항목 보존 (우선순위 2)
  if (existingFile?.byLemma) {
    for (const [lk, entry] of Object.entries(existingFile.byLemma)) {
      if ((entry.source === 'llm38' || entry.source === 'manual') && !byLemma[lk]) {
        byLemma[lk] = { ...entry, score: 5_000 };
      }
    }
  }

  // (3) 이미 완성된(!plain) 모든 그리스어 작품 코퍼스에서 고품질 어원·6슬롯 수집
  const greekWorks = meta.works.filter(w => w.langGroup === 'greek');
  let scannedRows = 0;
  let scannedWords = 0;

  for (const work of greekWorks) {
    for (let b = 1; b <= work.bookCount; b++) {
      const st = loadChapterState(meta, work, b);
      for (const r of st.rows) {
        if (!isRowCoded(r)) continue;
        scannedRows += 1;
        for (const w of (r.words || [])) {
          scannedWords += 1;
          const rawLk = normalizeGreekLemma(w.lemma);
          if (!rawLk) continue;
          const lk = shellLex.aliases[rawLk] || rawLk;

          // surface -> lemma 빈도 집계
          const surf = normalizeGreekSurface(w.g);
          if (surf) {
            if (!surfaceCounts.has(surf)) surfaceCounts.set(surf, new Map());
            const m = surfaceCounts.get(surf);
            m.set(lk, (m.get(lk) || 0) + 1);
          }

          // 어원 후보 평가
          const etymOk = isVettedEtymology(w.etymology);
          const etymScore = etymOk ? scoreEtymology(w.etymology) : 0;

          // 6슬롯 principalParts 후보 평가
          let validPP = null;
          if (isVerbDerived(w) && w.principalParts) {
            const probe = { ...w };
            const res = validatePrincipalParts(probe, 'greek');
            if (res.ok && probe.principalParts) validPP = probe.principalParts;
          }

          if (!byLemma[lk]) {
            if (etymOk) {
              byLemma[lk] = {
                lemma: lk,
                etymology: String(w.etymology).trim(),
                ...(validPP ? { principalParts: validPP } : {}),
                source: 'corpus',
                score: etymScore,
              };
            }
          } else {
            // 기존 항목이 corpus 출처면 더 높은 점수 어원으로 개선
            if (byLemma[lk].source === 'corpus' && etymOk && etymScore > (byLemma[lk].score || 0)) {
              byLemma[lk].etymology = String(w.etymology).trim();
              byLemma[lk].score = etymScore;
            }
            // principalParts는 아직 없을 때만 보충 (미상 슬롯 적은 쪽 선호)
            if (validPP) {
              const curPP = byLemma[lk].principalParts;
              const curUnk = curPP ? (curPP.match(/\(미상\)/g) || []).length : 99;
              const newUnk = (validPP.match(/\(미상\)/g) || []).length;
              if (!curPP || newUnk < curUnk) {
                byLemma[lk].principalParts = validPP;
              }
            }
          }
        }
      }
    }
  }

  // (4) 명확한 어형(surface) -> lemma 매핑 구축 (지배적 일치율 ≥ 85%만 자동 힌트 허용)
  const surfaceToLemma = {};
  for (const [k, target] of Object.entries(shellLex.aliases)) {
    const sk = normalizeGreekSurface(k);
    if (sk && byLemma[target]) surfaceToLemma[sk] = target;
  }
  for (const lk of Object.keys(byLemma)) {
    const sk = normalizeGreekSurface(lk);
    if (sk && !surfaceToLemma[sk]) surfaceToLemma[sk] = lk;
  }
  // 일반 호메로스/고전 그리스어 엘리전 기능어 보강
  const elisionShortcuts = {
    'δ᾽': 'δέ', 'τ᾽': 'τε', 'γ᾽': 'γε', 'οὐδ᾽': 'οὐδέ', 'μηδ᾽': 'μή',
    'ἀλλ᾽': 'ἀλλά', 'ἐπ᾽': 'ἐπί', 'κατ᾽': 'κατά', 'παρ᾽': 'παρά',
    'ῥ᾽': 'ἄρα', 'ἄρ᾽': 'ἄρα', 'κ᾽': 'κε', 'μ᾽': 'ἐγώ', 'σ᾽': 'σύ',
    'ἡ': 'ὁ', 'τό': 'ὁ', 'τὸ': 'ὁ', 'οἱ': 'ὁ', 'αἱ': 'ὁ', 'τοῦ': 'ὁ',
    'τῆς': 'ὁ', 'τῷ': 'ὁ', 'τῇ': 'ὁ', 'τόν': 'ὁ', 'τὸν': 'ὁ', 'τήν': 'ὁ', 'τὴν': 'ὁ',
    'τῶν': 'ὁ', 'τοῖς': 'ὁ', 'τοῖσι': 'ὁ', 'ταῖς': 'ὁ', 'τούς': 'ὁ', 'τοὺς': 'ὁ', 'τάς': 'ὁ', 'τὰς': 'ὁ', 'τά': 'ὁ', 'τὰ': 'ὁ',
  };
  for (const [s, lk] of Object.entries(elisionShortcuts)) {
    const sk = normalizeGreekSurface(s);
    if (sk && byLemma[lk]) surfaceToLemma[sk] = lk;
  }

  for (const [surf, countsMap] of surfaceCounts.entries()) {
    if (surfaceToLemma[surf]) continue;
    let total = 0;
    let bestLk = null;
    let bestCnt = 0;
    for (const [lk, cnt] of countsMap.entries()) {
      total += cnt;
      if (cnt > bestCnt) {
        bestCnt = cnt;
        bestLk = lk;
      }
    }
    if (bestLk && byLemma[bestLk] && bestCnt / total >= 0.85) {
      surfaceToLemma[surf] = bestLk;
    }
  }

  // 내부 score 필드 정리 후 저장
  const cleanByLemma = {};
  let ppCount = 0;
  for (const lk of Object.keys(byLemma).sort()) {
    const e = byLemma[lk];
    const obj = {
      lemma: e.lemma,
      etymology: e.etymology,
      source: e.source,
    };
    if (e.full) obj.full = true;
    if (e.principalParts) {
      obj.principalParts = e.principalParts;
      ppCount += 1;
    }
    cleanByLemma[lk] = obj;
  }

  const out = {
    meta: {
      generatedAt: new Date().toISOString(),
      scannedCodedRows: scannedRows,
      scannedCodedWords: scannedWords,
      lemmaCount: Object.keys(cleanByLemma).length,
      verbPrincipalPartsCount: ppCount,
      surfaceMapCount: Object.keys(surfaceToLemma).length,
    },
    byLemma: cleanByLemma,
    surfaceToLemma,
  };

  fs.mkdirSync(path.dirname(LEXICON_OUT_PATH), { recursive: true });
  const tmpPath = `${LEXICON_OUT_PATH}.tmp.json`;
  fs.writeFileSync(tmpPath, JSON.stringify(out), 'utf8');
  fs.renameSync(tmpPath, LEXICON_OUT_PATH);

  const sizeMb = (fs.statSync(LEXICON_OUT_PATH).size / 1024 / 1024).toFixed(2);
  console.log('==============================================================================');
  console.log(' 서재(Seojae) 그리스어 마스터 렉시콘 생성 완료 (유료 API 호출 0회)');
  console.log('==============================================================================');
  console.log(` 출력 파일    : data/lexicons/lexicon-greek.json (${sizeMb} MB)`);
  console.log(` 스캔 코퍼스  : 완성 ${scannedRows.toLocaleString()}행 / ${scannedWords.toLocaleString()}단어`);
  console.log(` 엄선 표제어  : ${out.meta.lemmaCount.toLocaleString()}개 (검수 기준 통과 어원만 수록)`);
  console.log(` 동사 6슬롯   : ${ppCount.toLocaleString()}개 표제어`);
  console.log(` 어형 매핑    : ${out.meta.surfaceMapCount.toLocaleString()}개 (일치율 ≥85% 비모호 어형만)`);
  console.log('==============================================================================');
}

main();
