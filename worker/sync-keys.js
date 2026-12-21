// localStorage·IndexedDB 자료 ↔ 서버 행(k, v) 나누기·합치기.
// 원칙: 키 이름과 JSON 필드명은 바꾸지 않는다. v 에는 원래 값을 문자열 그대로 넣는다.
// 앱(shell.html)과 Worker 가 같은 규칙을 쓰도록 의존성 없는 ES 모듈로 둔다.
//
// 행 키(k) 모양
//   memo::… memoc::… memof::… scan::… mytrans::…   → localStorage 키 그대로 (값 = 문자열 그대로)
//   그 밖은 SEP(\u001f) 로 이은 경로:
//   vocabData␟작품␟권␟단어키          → 단어 하나 {i: 배열 순서, d: 단어} (2026-12-21: 권 하나가 64KB 를 넘어 올리기가 멈추던 것 고침)
//   vocabQuizSessions␟작품␟권␟시험키  → 시험 하나 {i, d}
//   (예전 형식 vocabData␟작품␟권 = 권 배열 통째도 읽는다. 새로 올릴 때 예전 행은 지워진다)
//   vocabMemorized␟작품␟권␟ref::wIdx → {g2k, k2g} (또는 예전 true)
//   vocabSrs␟작품␟권␟ref::wIdx       → {g2k:{b,m,due,t}, k2g:…}
//   vocabScore␟작품␟권␟ref::wIdx     → 암기 점수 [p, s, 분, k, m, 기기, 시도, 맞힘, …] (IndexedDB classicsUserData/kv 'vocabScore', srs/model.js).
//                                       받을 때 덮어쓰지 않고 합친다(SJ_score.mergeRows). 지우는 행은 보내지 않는다
//   vocabLog␟YYYY-MM-DD              → [학습 수, 정답 수]
//   bookmarks␟칸::ref                 → {t}
//   userLines␟데이터변수␟ref           → 행 객체 (IndexedDB classicsUserData/kv 'userLines')

export const SEP = '\u001f';
export const PREFIX_KEYS = ['memo::', 'memoc::', 'memof::', 'scan::', 'mytrans::'];
export const BOOK_ARRAY_KEYS = ['vocabData', 'vocabQuizSessions'];
export const BOOK_MAP_KEYS = ['vocabMemorized', 'vocabSrs', 'vocabScore'];
export const FLAT_MAP_KEYS = ['vocabLog', 'bookmarks'];
export const USER_LINES_KEY = 'userLines';
export const MAX_KEY = 512;
export const MAX_VALUE = 64 * 1024;

const STRUCT = new Set([...BOOK_ARRAY_KEYS, ...BOOK_MAP_KEYS, ...FLAT_MAP_KEYS, USER_LINES_KEY]);

// 동기화하는 localStorage 키인가 (설정·API 키·이동 기록 등은 제외)
export function isSyncedStorageKey(key) {
  return typeof key === 'string' && (PREFIX_KEYS.some(p => key.startsWith(p)) || STRUCT.has(key));
}

// 서버가 받을 수 있는 행 키인가
export function isValidRowKey(k) {
  if (typeof k !== 'string' || !k || k.length > MAX_KEY) return false;
  if (PREFIX_KEYS.some(p => k.startsWith(p))) return !k.includes(SEP);
  const parts = k.split(SEP), head = parts[0];
  if (BOOK_ARRAY_KEYS.includes(head)) return (parts.length === 3 || parts.length === 4) && parts.every(Boolean);
  if (BOOK_MAP_KEYS.includes(head) || head === USER_LINES_KEY) return parts.length === (head === USER_LINES_KEY ? 3 : 4) && parts.every(Boolean);
  if (FLAT_MAP_KEYS.includes(head)) return parts.length === 2 && parts.every(Boolean);
  return false;
}

function parseObj(s) {
  if (s == null || s === '') return null;
  try { const o = JSON.parse(s); return o && typeof o === 'object' ? o : null; } catch (e) { return null; }
}
const clean = s => typeof s === 'string' && !s.includes(SEP);

// data: { localStorage키: 문자열 } (백업 파일의 data 와 같은 모양). userLines 는 문자열(JSON) 그대로.
// 돌려주는 값: { rows: [{k, v}], skipped: [키] } — 규칙에 안 맞아 못 나눈 키는 버리지 않고 skipped 로 알린다.
export function splitStorage(data) {
  const rows = [], skipped = [];
  for (const key of Object.keys(data || {})) {
    if (!isSyncedStorageKey(key)) continue;
    const raw = data[key];
    if (PREFIX_KEYS.some(p => key.startsWith(p))) {
      if (typeof raw === 'string' && clean(key)) rows.push({ k: key, v: raw }); else skipped.push(key);
      continue;
    }
    const o = typeof raw === 'string' ? parseObj(raw) : (raw && typeof raw === 'object' ? raw : null);
    if (!o || Array.isArray(o)) { if (raw != null && raw !== '' && raw !== '{}') skipped.push(key); continue; }
    let ok = true;
    if (BOOK_ARRAY_KEYS.includes(key) || BOOK_MAP_KEYS.includes(key)) {
      for (const work of Object.keys(o)) {
        const books = o[work];
        if (!books || typeof books !== 'object' || Array.isArray(books) || !clean(work)) { ok = false; continue; }
        for (const book of Object.keys(books)) {
          const val = books[book];
          if (!clean(book)) { ok = false; continue; }
          if (BOOK_ARRAY_KEYS.includes(key)) {
            if (!Array.isArray(val)) { ok = false; continue; }
            const used = new Set();
            val.forEach((item, i) => {
              let ik = itemKey(key, item, i), n = 1;
              while (used.has(ik)) ik = itemKey(key, item, i) + '~' + (n++);
              used.add(ik);
              rows.push({ k: [key, work, book, ik].join(SEP), v: JSON.stringify({ i, d: item }) });
            });
          } else {
            if (!val || typeof val !== 'object' || Array.isArray(val)) { ok = false; continue; }
            for (const item of Object.keys(val)) {
              if (!clean(item)) { ok = false; continue; }
              rows.push({ k: [key, work, book, item].join(SEP), v: JSON.stringify(val[item]) });
            }
          }
        }
      }
    } else if (FLAT_MAP_KEYS.includes(key)) {
      for (const item of Object.keys(o)) {
        if (!clean(item)) { ok = false; continue; }
        rows.push({ k: [key, item].join(SEP), v: JSON.stringify(o[item]) });
      }
    } else if (key === USER_LINES_KEY) {
      for (const dv of Object.keys(o)) {
        const lines = o[dv];
        if (!lines || typeof lines !== 'object' || Array.isArray(lines) || !clean(dv)) { ok = false; continue; }
        for (const ref of Object.keys(lines)) {
          if (!clean(ref)) { ok = false; continue; }
          rows.push({ k: [key, dv, ref].join(SEP), v: JSON.stringify(lines[ref]) });
        }
      }
    }
    if (!ok) skipped.push(key);
  }
  return { rows, skipped };
}

// 권 배열 안 항목 하나의 키: 단어는 ref::wIdx, 시험은 날짜. 없으면 배열 순서
export function itemKey(key, item, i) {
  let k = '';
  if (item && typeof item === 'object') {
    if (key === 'vocabData' && item.ref != null) k = String(item.ref) + '::' + (item.wIdx == null ? '' : item.wIdx);
    else if (key === 'vocabQuizSessions' && (item.id != null || item.date != null)) k = 'q' + String(item.id != null ? item.id : item.date);
  }
  k = k.replace(/[\u0000-\u001f]/g, '');
  return k && k.length <= 200 ? k : '#' + i;
}

// rows: [{k, v, deleted?}] → { localStorage키: 문자열 }. 삭제 행은 빠진다.
// 구조 키(vocabData 등)는 항목이 하나도 없으면 결과에 넣지 않는다(빈 '{}' 로 덮어쓰지 않게).
export function joinStorage(rows) {
  const out = {}, objs = {};
  const put = (head, path, val) => {
    let o = objs[head] || (objs[head] = {});
    for (let i = 0; i < path.length - 1; i++) o = o[path[i]] || (o[path[i]] = {});
    o[path[path.length - 1]] = val;
  };
  const arr = {};   // 권 배열: head␟작품␟권 → { items: [{i, d, k}], old: [] }
  for (const r of rows || []) {
    if (!r || r.deleted || r.v == null || !isValidRowKey(r.k)) continue;
    if (!r.k.includes(SEP)) { out[r.k] = r.v; continue; }
    const [head, ...path] = r.k.split(SEP);
    let val; try { val = JSON.parse(r.v); } catch (e) { continue; }
    if (BOOK_ARRAY_KEYS.includes(head)) {
      const g = arr[[head, path[0], path[1]].join(SEP)] || (arr[[head, path[0], path[1]].join(SEP)] = { head, work: path[0], book: path[1], items: [], old: [] });
      if (path.length === 3) { if (val && typeof val === 'object' && 'd' in val) g.items.push({ i: +val.i || 0, d: val.d, k: path[2] }); }
      else if (Array.isArray(val)) g.old = val;
      continue;
    }
    put(head, path, val);
  }
  for (const g of Object.values(arr)) {
    g.items.sort((a, b) => a.i - b.i);
    const list = g.items.map(x => x.d), have = new Set(g.items.map(x => x.k));
    g.old.forEach((item, i) => { if (!have.has(itemKey(g.head, item, i))) list.push(item); });   // 예전 형식 행에만 있는 것은 뒤에 붙인다
    put(g.head, [g.work, g.book], list);
  }
  for (const head of Object.keys(objs)) out[head] = JSON.stringify(objs[head]);
  return out;
}
