// 단어장 암기 점수 모델 — 화면·저장소와 상관없는 순수 계산만 둔다(브라우저·node 양쪽에서 같은 코드).
// shell.html 에는 scripts/srs_inline.mjs 가 이 파일과 config.js 를 그대로 복사한다(빌드 단계가 없어서).
//
// 단어 하나의 상태 st = { p, s, t, k, m, a }
//   p  최고점(0~100): 마지막 복습 직후의 점수
//   s  안정도(일): 점수가 p 의 90% 로 떨어지는 데 걸리는 날 수. 복습을 거듭할수록 커진다
//   t  마지막 복습 시각(ms). 아직 복습 안 했으면 단어를 담은 시각
//   k  연속 정답 수
//   m  외움(1) 여부. 맞혀서 p 가 masteredAt 이상이 되면 1, 틀리면 0
//   a  기기별 { 기기ID: [시도 수, 맞힌 수] } — 두 기기 기록을 중복 없이 합치려고 기기마다 따로 센다
//
// 지금 점수 = p × decayBase^(지난 날 / s)   (지수형 망각 곡선)
import { SRS_CONFIG } from './config.js';

export const SRS_EPOCH = Date.UTC(2020, 0, 1);
export const SRS_DAY = 86400000;
export const SRS_BANDS = ['learn', 'again', 'firm', 'mastered'];   // 새로 익히기 · 다시 보기 · 굳히기 · 외움
export const SRS_TYPES = ['choose', 'self', 'meaning', 'write', 'cloze', 'parse', 'pparts'];
export const SRS_MIG_DEV = 'm0';   // 예전 자료에서 옮긴 시도 수. 모든 기기에서 같은 이름이라 합쳐도 두 번 세지 않는다

function srsClamp(x, lo, hi) { return x < lo ? lo : x > hi ? hi : x; }
function srsR1(x) { return Math.round(x * 10) / 10; }
function srsR2(x) { return Math.round(x * 100) / 100; }

export function srsNew(t, cfg = SRS_CONFIG) {
  return { p: cfg.startScore, s: cfg.startStability, t: t || 0, k: 0, m: 0, a: {} };
}

export function srsTotals(st) {
  let n = 0, c = 0;
  if (st && st.a) for (const d of Object.keys(st.a)) { const v = st.a[d]; n += v[0] || 0; c += v[1] || 0; }
  return { n, c };
}

// 지금 점수(0~100, 소수). 상태가 없으면 새 단어 점수
export function srsScore(st, now, cfg = SRS_CONFIG) {
  if (!st) return cfg.startScore;
  const days = Math.max(0, (now - (st.t || now)) / SRS_DAY);
  return st.p * Math.pow(cfg.decayBase, days / Math.max(cfg.minStability, st.s));
}

export function srsBand(score, mastered, cfg = SRS_CONFIG) {
  if (mastered || score >= cfg.masteredAt) return 3;
  const b = cfg.bands;
  return score < b[0] ? 0 : score < b[1] ? 1 : 2;
}

// 복습할 차례인가: 한 번이라도 복습했고, 마지막 복습에서 minGapHours 가 지났고, 점수가 선 아래
export function srsIsDue(st, now, cfg = SRS_CONFIG) {
  if (!st || (!srsTotals(st).n && !st.m)) return false;   // 한 번도 복습 안 한 새 단어는 '새 단어'로 따로 낸다
  if (now - st.t < cfg.minGapHours * 3600000) return false;
  if (st.m && cfg.masteredDueRatio) return srsScore(st, now, cfg) < st.p * cfg.masteredDueRatio;   // 외운 단어: 최고점의 95% 아래로 내려오면 시험 복습
  return srsScore(st, now, cfg) < (st.m ? cfg.masteredReviewLine : cfg.reviewLine);
}

// 복습 한 번. grade: 1 맞음 · 0.5 거의 맞음 · 0 틀림. type: SRS_TYPES 중 하나. dev: 이 기기 ID
// 돌려주는 값 { st: 새 상태, prev: 복습 직전 점수 }
// src: 'practice'(연습하기: 맞히면 점수 +practiceGain) · 'exam'(시험보기: 맞히면 examScore 까지) · 없으면 예전 계산
export function srsReview(st0, grade, type, now, dev, cfg = SRS_CONFIG, src = '') {
  const st = st0 ? { ...st0, a: { ...st0.a } } : srsNew(now, cfg);
  const prev = srsScore(st0 || null, now, cfg);
  const w = cfg.typeWeight[type] != null ? cfg.typeWeight[type] : 1;
  const days = Math.max(0, (now - (st.t || now)) / SRS_DAY);
  const sp = srsClamp(days / Math.max(cfg.minStability, st.s), cfg.spacingMin, cfg.spacingMax);
  const cram = st0 && st0.t && now - st0.t < cfg.minGapHours * 3600000 && srsTotals(st0).n > 0;
  const gsp = cram ? cfg.crammingGain : Math.max(cfg.gainSpacingFloor, Math.min(1, sp));
  const cnt = st.a[dev] || [0, 0];
  st.a[dev] = [cnt[0] + 1, cnt[1] + (grade >= 1 ? 1 : 0)];
  if (grade >= 1) {
    const wasM = !!st.m;
    st.k = (st.k || 0) + 1;
    const bonus = wasM ? cfg.streakBonus * Math.min(st.k, cfg.streakCap) : 0;
    const high = st.p >= cfg.examScore;   // 이미 90 이상(시험으로 오른 점수)
    if (src === 'exam') {
      if (!high) { st.p = cfg.examScore; st.s = Math.max(st.s * (1 + cfg.growth * w * sp + bonus), cfg.examMinStability); }
      else { st.p = st.p + (100 - st.p) * cfg.examStep; if (st.p >= cfg.perfectAt) st.p = 100; st.s = st.s * cfg.examGrowth; }
    } else if (src === 'practice') {
      // 연습만으로는 89 까지. 90 이상인 단어는 점수를 건드리지 않는다(시험보기로만)
      if (!high) st.p = Math.min(cfg.practiceCap, st.p + cfg.practiceGain * (cram ? cfg.crammingGain : 1));
      st.s = st.s * (1 + cfg.growth * w * sp + bonus);
    } else {
      st.p = Math.min(100, st.p + (100 - st.p) * Math.min(1, cfg.gain * w * gsp));
      st.s = st.s * (1 + cfg.growth * w * sp + bonus);
    }
  } else if (grade > 0) {
    st.p = Math.min(100, st.p + (100 - st.p) * Math.min(1, cfg.partialGain * w * gsp));
    st.s = st.s * (1 + cfg.partialGrowth * w * sp);
  } else {
    st.k = 0;
    if (src === 'exam' && (st.m || st.p >= cfg.examScore)) {   // 90 이상에서 시험을 틀림: 점수는 조금, 안정도는 크게 줄어 떨어지는 속도가 빨라진다
      st.p = st.p * cfg.examWrongHigh.scoreMul; st.s = Math.max(cfg.minStability, st.s * cfg.examWrongHigh.stabilityMul); st.m = st.p >= cfg.masteredAt ? 1 : 0;
    } else if (st.m) { st.p = Math.min(st.p * cfg.wrongScoreMul, cfg.masteredLapseScore); st.s = Math.min(st.s * cfg.masteredLapseStabilityMul, cfg.masteredLapseMaxStability); st.m = 0; }
    else { st.p = st.p * cfg.wrongScoreMul; st.s = Math.min(st.s * cfg.wrongStabilityMul, cfg.wrongMaxStability); }
  }
  if (grade > 0 && st.p >= cfg.masteredAt && src !== 'practice') st.m = 1;   // 연습만으로는 외움이 되지 않는다
  st.p = srsR1(st.p);
  st.s = srsR2(srsClamp(st.s, cfg.minStability, cfg.maxStability));
  st.t = now;
  return { st, prev };
}

// 복습할 차례까지 남은 날(올림). 새 단어는 null
export function srsDaysUntilDue(st, now, cfg = SRS_CONFIG) {
  if (!st || (!srsTotals(st).n && !st.m)) return null;
  const line = st.m && cfg.masteredDueRatio ? st.p * cfg.masteredDueRatio : st.m ? cfg.masteredReviewLine : cfg.reviewLine, el = (now - st.t) / SRS_DAY, gap = cfg.minGapHours / 24 - el;
  const d = st.p > line ? Math.max(cfg.minStability, st.s) * Math.log(line / st.p) / Math.log(cfg.decayBase) - el : 0;
  return Math.max(0, Math.ceil(Math.max(d, gap)));
}

// 단어 하나의 화면용 숫자
export function srsStats(st, now, cfg = SRS_CONFIG) {
  const score = srsScore(st, now, cfg), { n, c } = srsTotals(st), m = !!(st && st.m);
  return {
    score: Math.round(score), band: SRS_BANDS[srsBand(score, m, cfg)], mastered: m || score >= cfg.masteredAt,
    due: srsIsDue(st, now, cfg), fresh: !n && !m, attempts: n, correct: c, accuracy: n ? c / n : null,
    streak: (st && st.k) || 0, stability: st ? st.s : cfg.startStability, last: st ? st.t : 0
  };
}

// 여러 단어 요약: 평균 점수, 점수대별 개수(learn·again·firm·mastered), 복습할 수. states 의 null 은 새 단어
export function srsSummarize(states, now, cfg = SRS_CONFIG) {
  const bands = [0, 0, 0, 0];
  let sum = 0, due = 0;
  for (const st of states) {
    const sc = srsScore(st, now, cfg);
    sum += sc; bands[srsBand(sc, !!(st && st.m), cfg)]++;
    if (srsIsDue(st, now, cfg)) due++;
  }
  const n = states.length;
  return { n, avg: n ? Math.round(sum / n) : 0, bands: { learn: bands[0], again: bands[1], firm: bands[2], mastered: bands[3] }, due };
}

// 오늘 복습 순서: 복습할 차례인 것만, 점수 낮은 것 → 정답률 낮은 것 먼저. entries = [{ st, … }]
export function srsReviewOrder(entries, now, cfg = SRS_CONFIG) {
  return entries.filter(e => srsIsDue(e.st, now, cfg)).map(e => {
    const { n, c } = srsTotals(e.st);
    return { e, sc: srsScore(e.st, now, cfg), acc: n ? c / n : 1 };
  }).sort((x, y) => x.sc - y.sc || x.acc - y.acc).map(x => x.e);
}

// 자주 틀린 단어: 시도 minAttempts 번 이상, 정답률 maxAccuracy 미만. 정답률 낮은 것 → 시도 많은 것 먼저
export function srsOftenMissed(entries, cfg = SRS_CONFIG) {
  const o = cfg.oftenMissed;
  return entries.map(e => ({ e, t: srsTotals(e.st) })).filter(x => x.t.n >= o.minAttempts && x.t.c / x.t.n < o.maxAccuracy)
    .sort((x, y) => x.t.c / x.t.n - y.t.c / y.t.n || y.t.n - x.t.n).map(x => Object.assign(x.e, { miss: x.t.n - x.t.c, attempts: x.t.n }));
}

// 두 기기 기록 합치기: 시도·맞힌 수는 기기별 큰 값(같은 기기 기록은 늘기만 하므로 중복 없음),
// 점수·안정도·마지막 복습·연속 정답·외움은 마지막 복습이 더 최근인 쪽
export function srsMerge(a, b) {
  if (!a) return b ? { ...b, a: { ...b.a } } : null;
  if (!b) return { ...a, a: { ...a.a } };
  const ta = srsTotals(a).n, tb = srsTotals(b).n;
  const win = b.t !== a.t ? (b.t > a.t ? b : a) : tb !== ta ? (tb > ta ? b : a) : b.p !== a.p ? (b.p > a.p ? b : a) : (b.s > a.s ? b : a);
  const out = { ...win, a: {} };
  for (const d of new Set([...Object.keys(a.a || {}), ...Object.keys(b.a || {})])) {
    const x = (a.a && a.a[d]) || [0, 0], y = (b.a && b.a[d]) || [0, 0];
    out.a[d] = [Math.max(x[0], y[0]), Math.max(x[1], y[1])];
  }
  return out;
}

// 저장 형식(짧게, 숫자만): [p, s, 분, k, m, 기기1, 시도1, 맞힘1, 기기2, …]  — 분 = 2020-01-01 UTC 부터 지난 분
export function srsEncode(st) {
  const r = [srsR1(st.p), srsR2(st.s), Math.round((st.t - SRS_EPOCH) / 60000), st.k | 0, st.m ? 1 : 0];
  for (const d of Object.keys(st.a || {}).sort()) r.push(d, st.a[d][0] | 0, st.a[d][1] | 0);
  return r;
}
export function srsDecode(r) {
  if (!Array.isArray(r) || r.length < 5 || (r.length - 5) % 3) return null;
  for (let i = 0; i < 5; i++) if (typeof r[i] !== 'number' || !isFinite(r[i])) return null;
  const st = { p: srsClamp(r[0], 0, 100), s: Math.max(0, r[1]), t: SRS_EPOCH + r[2] * 60000, k: r[3] | 0, m: r[4] ? 1 : 0, a: {} };
  for (let i = 5; i < r.length; i += 3) {
    if (typeof r[i] !== 'string' || typeof r[i + 1] !== 'number' || typeof r[i + 2] !== 'number') return null;
    st.a[r[i]] = [Math.max(0, r[i + 1] | 0), Math.max(0, r[i + 2] | 0)];
  }
  return st;
}

// 예전 자료 → 새 상태. srs = vocabSrs 의 {g2k, k2g}, mem = '외움' 표시, quiz = 시험 기록의 {n, c}, savedAt = 담은 시각
// 옮길 것이 없으면 null (새 단어 그대로)
export function srsFromLegacy(o, cfg = SRS_CONFIG) {
  const dirs = [o.srs && o.srs.g2k, o.srs && o.srs.k2g].filter(e => e && typeof e === 'object');
  const quiz = o.quiz && o.quiz.n ? o.quiz : null;
  if (!dirs.length && !o.mem && !quiz) return null;
  let box = 0, iv = 0, t = 0, n = 0, c = 0;
  for (const e of dirs) {
    const ok = Math.max(0, +(e.n != null ? e.n : e.b) || 0), miss = Math.max(0, +e.m || 0);
    box = Math.max(box, +e.b || 0); iv = Math.max(iv, +e.iv || 0); t = Math.max(t, +e.t || 0);
    n += ok + miss; c += ok;
  }
  if (quiz) { n = Math.max(n, quiz.n | 0); c = Math.max(c, quiz.c | 0); }
  c = Math.min(c, n);
  const L = cfg.legacyBoxScore;
  const st = { p: L[srsClamp(Math.round(box), 0, L.length - 1)], s: Math.max(cfg.startStability, iv), t: t || o.savedAt || o.now, k: 0, m: 0, a: n ? { [SRS_MIG_DEV]: [n, c] } : {} };
  const g = o.srs && o.srs.g2k;
  if (g && g.n) st.k = g.n | 0;
  if (o.mem) { st.p = Math.max(st.p, cfg.legacyMasteredScore); st.s = Math.max(st.s, cfg.legacyMasteredStability); st.m = 1; }
  st.s = srsR2(srsClamp(st.s, cfg.minStability, cfg.maxStability));
  return st;
}

// 복습 결과 기록(조정용): [분, 단어 키, 결과(0 틀림·1 거의·2 맞음), 직전 점수, 유형 번호]
// 오래된 것(maxDays)과 넘치는 것(maxEntries)을 앞에서부터 지운다
export function srsLogAdd(log, key, grade, prev, type, now, cfg = SRS_CONFIG) {
  const out = Array.isArray(log) ? log.slice() : [];
  out.push([Math.round((now - SRS_EPOCH) / 60000), key, grade >= 1 ? 2 : grade > 0 ? 1 : 0, Math.round(prev), Math.max(0, SRS_TYPES.indexOf(type))]);
  return srsLogPrune(out, now, cfg);
}
export function srsLogPrune(log, now, cfg = SRS_CONFIG) {
  const min = Math.round((now - cfg.log.maxDays * SRS_DAY - SRS_EPOCH) / 60000);
  let i = 0;
  while (i < log.length && !(Array.isArray(log[i]) && log[i][0] >= min)) i++;
  const keep = log.slice(i);
  return keep.length > cfg.log.maxEntries ? keep.slice(keep.length - cfg.log.maxEntries) : keep;
}
