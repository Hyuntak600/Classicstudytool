#!/usr/bin/env node
/**
 * 적용 전 사전 점검 (모델 토큰 0). direct_fill.mjs --apply 전에 실행해 보류를 미리 잡는다.
 *   node scripts/fill_precheck.mjs <chunk.json> [--lexicon=<lexicon-greek.json>]
 *
 * 검사 항목 (direct_fill 초압축 규칙과 동일)
 *   1. 행: r, t, w 필수
 *   2. 고정 기능어(FIXED_FN 목록): g, k, s 만 있으면 통과 (p 키 없음)
 *   3. 고정 기능어 목록에 없는데 p 키가 없으면 → 전체 필드 필요 (보류 원인)
 *   4. 일반 단어(p 있음): p, l, pa, e, k, s, b, et 필수
 *   5. et 또는 pp 가 "@" 인데 원형(l)이 렉시콘에 없으면 → 직접 작성 필요
 *   6. 동사/분사/부정사(p 에 해당 단어 포함)는 pp 필수, 6슬롯("–" 구분)이어야 함
 *   7. et 가 "@" 가 아니면 완성 행 기준 (200자 이상, 4문장 이상, 실명 사전 인용; 고유명사는 80자 이상)
 * 통과하면 exit 0, 문제가 있으면 행·단어별로 고칠 방법과 함께 출력하고 exit 1.
 */
import fs from 'node:fs';
import path from 'node:path';
import { lookupFixedGreekFunctionWord } from './master_builder.mjs';

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--'));
const lexArg = args.find((a) => a.startsWith('--lexicon='));
if (!file) { console.error('사용법: node scripts/fill_precheck.mjs <chunk.json> [--lexicon=<파일>]'); process.exit(2); }

// 고정 기능어 목록은 master_builder 와 같은 원천(FIXED_GREEK_FUNC_SPECS)을 쓴다. 두 목록이 달라 생기던 보류를 막는다.
const isFixedFn = (w) => !!lookupFixedGreekFunctionWord(w);
const norm = (s) => String(s ?? '').replace(/[,.·;:!?]+$/u, '');

// 렉시콘 (표제어 목록). 기본 위치: data/lexicons/lexicon-greek.json
let lemmaSet = null;
const lexPath = lexArg ? lexArg.slice(10) : path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', 'data', 'lexicons', 'lexicon-greek.json');
try {
  const L = JSON.parse(fs.readFileSync(lexPath, 'utf8'));
  lemmaSet = new Set(Object.keys(L.byLemma || {}));
} catch { lemmaSet = null; }

let rows;
try { rows = JSON.parse(fs.readFileSync(file, 'utf8')); }
catch (e) { console.error('JSON 파싱 실패:', e.message); process.exit(1); }
if (!Array.isArray(rows)) { console.error('최상위는 행 배열이어야 합니다.'); process.exit(1); }

const isFilled = (v) => v !== undefined && v !== null && String(v).trim() !== '';
const VERB_RE = /동사|분사|부정사/;
const issues = [];
const add = (label, msg, fix) => issues.push({ label, msg, fix });

for (const row of rows) {
  if (!row || !row.r) { add(`[행 오류]`, 'r 누락', 'r 은 "작품명 권.행" 형식'); continue; }
  const R = `[${row.r}]`;
  if (!isFilled(row.t)) add(R, 't(번역) 누락', '한국어 번역 한 문장');
  if (!Array.isArray(row.w) || row.w.length === 0) { add(R, 'w(단어) 누락', '행의 단어 전부'); continue; }

  row.w.forEach((w, i) => {
    const L = `${R} #${i + 1} "${w.g ?? '?'}"`;
    if (!isFilled(w.g)) { add(L, 'g 누락', '표면형 입력'); return; }
    const lemma = norm(w.l);
    const inLex = lemmaSet && lemmaSet.has(lemma);

    if (w.p === undefined) {
      if (!isFixedFn(w.g)) {
        add(L, '고정 기능어 목록에 없는데 3키(g,k,s)만 있음', 'p,l,pa,e,b,et 를 포함한 전체 필드로 작성');
      }
      for (const k of ['k', 's']) if (!isFilled(w[k])) add(L, `${k} 누락 (고정 기능어)`, `${k} 입력`);
      return;
    }

    for (const k of ['p', 'l', 'pa', 'e', 'k', 's', 'b', 'et']) {
      if (!isFilled(w[k])) add(L, `${k} 누락`, k === 'et' ? '어원 4요소 본문 작성 (렉시콘에 없을 때)' : `${k} 입력`);
    }

    // 렉시콘 미등록 표제어인데 @ 를 쓴 경우
    if (lemmaSet && w.et === '@' && !inLex) add(L, `et "@" 인데 렉시콘에 "${lemma}" 없음`, 'et 에 어원 본문을 직접 작성');
    if (lemmaSet && w.pp === '@' && !inLex) add(L, `pp "@" 인데 렉시콘에 "${lemma}" 없음`, 'pp 6슬롯을 직접 작성');

    // 동사류 pp
    if (VERB_RE.test(String(w.p))) {
      if (!isFilled(w.pp)) add(L, '동사형인데 pp 누락', 'pp 6슬롯 ("–" 구분, 모르면 (미상))');
      else if (w.pp !== '@' && w.pp.split('–').length !== 6) add(L, `pp 가 6슬롯이 아님 (${w.pp.split('–').length}칸)`, '"–" 로 6칸 맞추기');
    }

    // 어원 기준: 완성된 일리아드·오뒷세이아 행의 실측 (중앙값 약 320자, 평균 4~5문장, 실명 사전 인용)
    if (w.et && w.et !== '@') {
      const isProper = /고유명사/.test(String(w.p));
      const minLen = isProper ? 80 : 200;
      const sentences = (String(w.et).match(/다\.|다\s|\.\s/g) || []).length;
      const cites = /Beekes|Chantraine|Frisk|LSJ|Ernout|Walde|EDG|DELG|Meillet|de Vaan|Blaise|OLD|BDB|HALOT/.test(w.et);
      if (norm(w.et).length < minLen) add(L, `et 가 짧음 (${norm(w.et).length}자, 기준 ${minLen}자 이상)`, 'PIE 어근·동계어·음운 변화·현대 흔적을 더해 보강');
      if (!isProper && sentences < 4) add(L, `et 문장 수 부족 (${sentences}문장, 기준 4문장 이상)`, '4요소를 각각 한 문장 이상으로');
      if (!cites) add(L, 'et 에 실명 사전 인용 없음', 'Beekes·Frisk·Chantraine·LSJ 등 실명 사전을 명시 (쪽수·항목번호 금지)');
    }
  });
}

if (!lemmaSet) console.log(`[참고] 렉시콘을 읽지 못해 "@" 검사를 건너뜀: ${lexPath}`);
if (issues.length === 0) {
  console.log(`사전 점검 통과: ${rows.length}행 (보류 예상 0)`);
  process.exit(0);
}
for (const x of issues) console.log(`${x.label}: ${x.msg}  → ${x.fix}`);
console.log(`\n사전 점검 실패: 문제 ${issues.length}건. 위 항목을 고친 뒤 다시 실행하세요.`);
process.exit(1);
