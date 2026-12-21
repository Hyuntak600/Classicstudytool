// shell.html 의 sj-sync-js (main d0c0c385, 2026-12-21) — 암기 점수(vocabScore)를 모르는 옛 버전 앱. tests/srs.test.mjs 가 옛 앱과 섞일 때를 시험하려고 쓴다. 고치지 말 것

/* 2026-12-21 계정 동기화 1단계 (feat/backend-payment). 설계: Claude Doc "Cloudflare 백엔드·로그인·결제 설계 리뷰".
   - 꺼져 있으면 아무것도 하지 않는다(서버 요청 0). localStorage.sjSyncOn === '1' 인 기기만 동작.
     켜는 법: SJ_sync.login('google'|'facebook') 로그인(2단계), 미리보기·로컬은 SJ_sync.devLogin() 도 됨. 화면 버튼은 다음 단계.
   - 로컬이 원본. 서버 오류·한도 초과·체험 끝(402)이어도 로컬 자료는 그대로이고, 못 보낸 변경은 다음에 다시 보낸다.
   - 동기화 대상: 메모·내 번역·스캔·단어장·암기·복습·시험·학습 기록·북마크·수정본(IndexedDB userLines).
     설정·API 키(aiGem)·이동 표시(sjMig_*)는 올리지 않는다. 키 규칙은 worker/sync-keys.js 와 같다(아래 복사본).
   - 1단계 충돌 규칙: 아직 못 올린 이 기기 수정이 있는 행은 이 기기 값을 지키고(나중에 올림), 나머지는 서버 값을 받는다.
     글 충돌 사본·단어장 합집합 등 처음 합치기 규칙은 2단계에서 더한다. */
(function () {
  var TERMS_VER = '2026-12-21';   // 약관·개인정보처리방침 버전. 문서를 크게 바꾸면 날짜를 올린다
  /* SYNC-KEYS-START (scripts/sync_inline.mjs 가 worker/sync-keys.js 에서 복사) */
// localStorage·IndexedDB 자료 ↔ 서버 행(k, v) 나누기·합치기.
// 원칙: 키 이름과 JSON 필드명은 바꾸지 않는다. v 에는 원래 값을 문자열 그대로 넣는다.
// 앱(shell.html)과 Worker 가 같은 규칙을 쓰도록 의존성 없는 ES 모듈로 둔다.
//
// 행 키(k) 모양
//   memo::… memoc::… memof::… scan::… mytrans::…   → localStorage 키 그대로 (값 = 문자열 그대로)
//   그 밖은 SEP(\u001f) 로 이은 경로:
//   vocabData␟작품␟권                 → 그 권의 단어 배열 JSON (배열 순서가 화면 순서라 권 단위)
//   vocabQuizSessions␟작품␟권         → 그 권의 시험 배열 JSON
//   vocabMemorized␟작품␟권␟ref::wIdx → {g2k, k2g} (또는 예전 true)
//   vocabSrs␟작품␟권␟ref::wIdx       → {g2k:{b,m,due,t}, k2g:…}
//   vocabLog␟YYYY-MM-DD              → [학습 수, 정답 수]
//   bookmarks␟칸::ref                 → {t}
//   userLines␟데이터변수␟ref           → 행 객체 (IndexedDB classicsUserData/kv 'userLines')

const SEP = '\u001f';
const PREFIX_KEYS = ['memo::', 'memoc::', 'memof::', 'scan::', 'mytrans::'];
const BOOK_ARRAY_KEYS = ['vocabData', 'vocabQuizSessions'];
const BOOK_MAP_KEYS = ['vocabMemorized', 'vocabSrs'];
const FLAT_MAP_KEYS = ['vocabLog', 'bookmarks'];
const USER_LINES_KEY = 'userLines';
const MAX_KEY = 512;
const MAX_VALUE = 64 * 1024;

const STRUCT = new Set([...BOOK_ARRAY_KEYS, ...BOOK_MAP_KEYS, ...FLAT_MAP_KEYS, USER_LINES_KEY]);

// 동기화하는 localStorage 키인가 (설정·API 키·이동 기록 등은 제외)
function isSyncedStorageKey(key) {
  return typeof key === 'string' && (PREFIX_KEYS.some(p => key.startsWith(p)) || STRUCT.has(key));
}

// 서버가 받을 수 있는 행 키인가
function isValidRowKey(k) {
  if (typeof k !== 'string' || !k || k.length > MAX_KEY) return false;
  if (PREFIX_KEYS.some(p => k.startsWith(p))) return !k.includes(SEP);
  const parts = k.split(SEP), head = parts[0];
  if (BOOK_ARRAY_KEYS.includes(head)) return parts.length === 3 && parts.every(Boolean);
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
function splitStorage(data) {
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
            rows.push({ k: [key, work, book].join(SEP), v: JSON.stringify(val) });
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

// rows: [{k, v, deleted?}] → { localStorage키: 문자열 }. 삭제 행은 빠진다.
// 구조 키(vocabData 등)는 항목이 하나도 없으면 결과에 넣지 않는다(빈 '{}' 로 덮어쓰지 않게).
function joinStorage(rows) {
  const out = {}, objs = {};
  const put = (head, path, val) => {
    let o = objs[head] || (objs[head] = {});
    for (let i = 0; i < path.length - 1; i++) o = o[path[i]] || (o[path[i]] = {});
    o[path[path.length - 1]] = val;
  };
  for (const r of rows || []) {
    if (!r || r.deleted || r.v == null || !isValidRowKey(r.k)) continue;
    if (!r.k.includes(SEP)) { out[r.k] = r.v; continue; }
    const [head, ...path] = r.k.split(SEP);
    let val; try { val = JSON.parse(r.v); } catch (e) { continue; }
    put(head, path, val);
  }
  for (const head of Object.keys(objs)) out[head] = JSON.stringify(objs[head]);
  return out;
}
/* SYNC-KEYS-END */
  var LS = window.localStorage, rawSet = Storage.prototype.setItem, rawRemove = Storage.prototype.removeItem;
  var ST_KEY = 'sjSyncState', ON_KEY = 'sjSyncOn', DIRTY_KEY = 'sjSyncDirty';
  var CHUNK_ITEMS = 200, CHUNK_BYTES = 200 * 1024, PUSH_DELAY = 8000;
  var dirty = {}, timer = 0, busy = null, shadow = null, lastUlVer = -1, stopped = '';
  function on() { try { return LS.getItem(ON_KEY) === '1'; } catch (e) { return false; } }
  function state() { try { return JSON.parse(LS.getItem(ST_KEY) || '{}') || {}; } catch (e) { return {}; } }
  function saveState(o) { try { rawSet.call(LS, ST_KEY, JSON.stringify(o)); } catch (e) {} }
  function saveDirty() { try { rawSet.call(LS, DIRTY_KEY, JSON.stringify(Object.keys(dirty))); } catch (e) {} }
  try { (JSON.parse(LS.getItem(DIRTY_KEY) || '[]') || []).forEach(function (k) { dirty[k] = 1; }); } catch (e) {}
  function hash(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36) + '.' + s.length; }

  // 마지막으로 서버와 맞춘 행 값의 해시 (어느 행이 바뀌었는지·지워졌는지 알려고). IndexedDB sjSync/kv 'shadow'.
  function idb() { return new Promise(function (res, rej) { var q = indexedDB.open('sjSync', 1); q.onupgradeneeded = function () { q.result.createObjectStore('kv'); }; q.onsuccess = function () { res(q.result); }; q.onerror = function () { rej(q.error); }; }); }
  function idbGet(k) { return idb().then(function (d) { return new Promise(function (res, rej) { var q = d.transaction('kv').objectStore('kv').get(k); q.onsuccess = function () { d.close(); res(q.result); }; q.onerror = function () { d.close(); rej(q.error); }; }); }); }
  function idbPut(k, v) { return idb().then(function (d) { return new Promise(function (res, rej) { var t = d.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = function () { d.close(); res(); }; t.onerror = function () { d.close(); rej(t.error); }; }); }); }
  function loadShadow() { return shadow ? Promise.resolve(shadow) : idbGet('shadow').then(function (v) { shadow = v && typeof v === 'object' ? v : {}; return shadow; }, function () { shadow = {}; return shadow; }); }
  function saveShadow() { return idbPut('shadow', shadow).catch(function () {}); }

  // 바뀐 저장 키 표시: localStorage 쓰기를 감싼다(동기화 대상 키만, 원래 동작은 그대로)
  function mark(key) { if (!on() || !isSyncedStorageKey(key)) return; dirty[key] = 1; saveDirty(); schedule(); }
  Storage.prototype.setItem = function (k, v) { var r = rawSet.call(this, k, v); if (this === LS) { try { mark(String(k)); } catch (e) {} } return r; };
  Storage.prototype.removeItem = function (k) { var r = rawRemove.call(this, k); if (this === LS) { try { mark(String(k)); } catch (e) {} } return r; };
  function schedule() { clearTimeout(timer); timer = setTimeout(function () { sync(); }, PUSH_DELAY); }

  function migFlags() { var a = []; for (var i = 0; i < LS.length; i++) { var k = LS.key(i); if (k && k.indexOf('sjMig_') === 0 && k.indexOf('sjMigUndo_') !== 0) a.push(k); } return a.sort(); }
  function ulString() { try { return typeof __ulStr === 'string' ? __ulStr : null; } catch (e) { return null; } }
  function ulReady() { try { return __ulReady === true || __ulLS === true; } catch (e) { return true; } }
  function ulVer() { try { return typeof __ulVer === 'number' ? __ulVer : 0; } catch (e) { return 0; } }
  function currentValue(key) { return key === USER_LINES_KEY ? ulString() : LS.getItem(key); }
  function underKey(k, key) { return k === key || k.indexOf(key + SEP) === 0; }

  function api(method, path, body) {
    return fetch(path, { method: method, credentials: 'same-origin', headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { j.__status = r.status; return j; }); });
  }

  // 받기: since 이후 바뀐 행을 로컬에 넣는다. 아직 못 올린 이 기기 수정이 있는 행은 건너뛴다.
  function pull() {
    var st = state(), since = st.cursor || 0;
    return api('GET', '/api/sync?since=' + since).then(function (j) {
      if (j.__status !== 200) return j;
      return loadShadow().then(function () {
        var groups = {}, applied = 0;
        (j.items || []).forEach(function (it) {
          var head = it.k.indexOf(SEP) < 0 ? it.k : it.k.split(SEP)[0];
          if (dirty[head] && localRowHash(head, it.k) !== shadow[it.k]) return;   // 이 기기 값이 이긴다(나중에 올림)
          (groups[head] = groups[head] || []).push(it);
        });
        Object.keys(groups).forEach(function (head) { applied += applyRows(head, groups[head]); });
        if (shadow) saveShadow();
        st.cursor = j.more ? j.next : j.rev; saveState(st);
        if (applied) console.info('[sync] 서버에서 ' + applied + '행을 받았어요. 화면에 바로 안 보이면 새로 고침하세요.');
        return j.more ? pull() : j;
      });
    });
  }
  function localRowHash(head, k) {
    var cur = currentValue(head);
    if (head === k) return cur == null ? undefined : hash(cur);
    var d = {}; d[head] = cur; var rows = splitStorage(d).rows;
    for (var i = 0; i < rows.length; i++) if (rows[i].k === k) return hash(rows[i].v);
    return undefined;
  }
  function applyRows(head, items) {
    if (head === items[0].k && items.length === 1 && head.indexOf(SEP) < 0 && PREFIX_KEYS.some(function (p) { return head.indexOf(p) === 0; })) {
      var it = items[0];
      if (it.deleted) { rawRemove.call(LS, head); delete shadow[head]; } else { rawSet.call(LS, head, it.v); shadow[head] = hash(it.v); }
      return 1;
    }
    var d = {}; d[head] = currentValue(head) || '{}';
    var rows = splitStorage(d).rows, byK = {};
    rows.forEach(function (r) { byK[r.k] = r; });
    items.forEach(function (it) {
      if (it.deleted) { delete byK[it.k]; delete shadow[it.k]; } else { byK[it.k] = { k: it.k, v: it.v }; shadow[it.k] = hash(it.v); }
    });
    var joined = joinStorage(Object.keys(byK).map(function (k) { return byK[k]; }))[head];
    var next = joined || '{}';
    if (head === USER_LINES_KEY) { try { saveUserLines(JSON.parse(next)); lastUlVer = ulVer(); } catch (e) {} }
    else rawSet.call(LS, head, next);
    return items.length;
  }

  // 올리기: 바뀐 저장 키를 행으로 나눠, 서버와 맞춘 값(shadow)과 다른 행·없어진 행만 보낸다.
  function changedRows() {
    if (ulVer() !== lastUlVer && ulString() != null) dirty[USER_LINES_KEY] = 1;
    var keys = Object.keys(dirty).filter(function (k) { return !(k === USER_LINES_KEY && (!ulReady() || ulString() == null)); }), out = [];
    keys.forEach(function (key) {
      if (key === USER_LINES_KEY && (!ulReady() || ulString() == null)) return;   // 수정본을 아직 못 읽었으면 지운 것으로 착각하지 않게 건너뜀
      var cur = currentValue(key), seen = {};
      if (PREFIX_KEYS.some(function (p) { return key.indexOf(p) === 0; })) {
        if (cur == null) { if (shadow[key] !== undefined) out.push({ k: key, deleted: true }); }
        else if (shadow[key] !== hash(cur)) out.push({ k: key, v: cur });
        return;
      }
      var d = {}; d[key] = cur; var res = splitStorage(d);
      res.rows.forEach(function (r) { seen[r.k] = 1; if (shadow[r.k] !== hash(r.v)) out.push(r); });
      if (!res.skipped.length) Object.keys(shadow).forEach(function (k) { if (underKey(k, key) && k !== key && !seen[k]) out.push({ k: k, deleted: true }); });
    });
    return { keys: keys, rows: out };
  }
  function push() {
    if (stopped) return Promise.resolve({ stopped: stopped });
    return loadShadow().then(function () {
      var c = changedRows(), rows = c.rows, mig = migFlags(), i = 0;
      function next() {
        if (i >= rows.length) {
          c.keys.forEach(function (k) { delete dirty[k]; }); saveDirty(); lastUlVer = ulVer(); saveShadow();
          return { pushed: rows.length };
        }
        var chunk = [], bytes = 0;
        while (i < rows.length && chunk.length < CHUNK_ITEMS) {
          var n = rows[i].k.length + (rows[i].v ? rows[i].v.length : 0) + 40;
          if (chunk.length && bytes + n > CHUNK_BYTES) break;
          chunk.push(rows[i]); bytes += n; i++;
        }
        return api('POST', '/api/sync', { mig: mig, items: chunk }).then(function (j) {
          if (j.__status === 200) {
            chunk.forEach(function (r) { if (r.deleted) delete shadow[r.k]; else shadow[r.k] = hash(r.v); });
            var st = state(); if (st.cursor === j.rev - 1) { st.cursor = j.rev; saveState(st); }   // 내가 올린 것을 다시 받지 않게
            return next();
          }
          saveShadow();
          if (j.__status === 402) stopped = 'plan';          // 체험·구독이 끝남: 서버는 읽기 전용. 로컬은 그대로
          else if (j.__status === 409) stopped = 'upgrade';  // 이 기기가 아직 안 거친 ref 이동이 서버에 있음 → 새로 고침 필요
          else if (j.__status === 401) stopped = 'auth';
          console.warn('[sync] 올리기 멈춤', j.__status, j.error || '');
          return { error: j.__status };
        });
      }
      return next();
    });
  }
  var waits = 0;
  function sync() {
    if (!on()) return Promise.resolve({ off: true });
    if (busy) return busy;
    if (!ulReady() && waits++ < 20) return new Promise(function (res) { setTimeout(function () { res(sync()); }, 1000); });   // 수정본(IndexedDB)을 다 읽은 뒤에 시작
    busy = pull().then(function () { return push(); }).catch(function (e) { console.warn('[sync] 실패(다음에 다시 시도)', e); return { error: String(e) }; })
      .then(function (r) { busy = null; return r; });
    return busy;
  }

  // 처음 켤 때: 모든 동기화 대상 키를 바뀐 것으로 표시(서버와 맞춘 기록이 없으므로 전부 보내 보고, 같은 값은 건너뜀)
  function markAll() {
    for (var i = 0; i < LS.length; i++) { var k = LS.key(i); if (k && isSyncedStorageKey(k)) dirty[k] = 1; }
    dirty[USER_LINES_KEY] = 1; saveDirty();
  }
  window.SJ_sync = {
    status: function () { return { on: on(), state: state(), dirty: Object.keys(dirty), stopped: stopped }; },
    now: sync,
    // 미리보기·로컬 전용 시험 로그인(운영에서는 서버가 404)
    devLogin: function () {
      return api('POST', '/api/dev/login', {}).then(function (j) {
        if (j.__status !== 200) { console.warn('[sync] 시험 로그인 실패', j.__status); return j; }
        rawSet.call(LS, ON_KEY, '1'); saveState({ userId: j.userId, cursor: 0 }); shadow = {}; saveShadow(); stopped = ''; markAll();
        return sync();
      });
    },
    // 2단계: Google·Facebook 로그인. 돌아오면 아래 sjLogin=ok 처리에서 동기화를 켠다
    // tv = 동의한 약관 버전. 서버는 tv 없는 로그인을 받지 않는다(동의 창을 거쳐야 함)
    login: function (provider) { location.href = '/api/auth/' + encodeURIComponent(provider) + '/start?tv=' + TERMS_VER + '&return=' + encodeURIComponent(location.pathname + location.search); },
    off: function () { rawRemove.call(LS, ON_KEY); clearTimeout(timer); return api('POST', '/api/auth/logout', {}); },
    deleteAccount: function () { return api('DELETE', '/api/account', {}).then(function (j) { if (j.__status === 200) { rawRemove.call(LS, ON_KEY); clearTimeout(timer); } return j; }); }
  };
  // 로그인에서 돌아옴(?sjLogin=ok|fail): 주소에서 표시를 지우고, 성공이면 이 계정으로 동기화를 켠다.
  // 처음이면 이 기기 자료를 모두 올려 보고 서버 자료를 받는다(1단계 규칙). 다른 계정이었으면 기록을 새로 시작한다.
  (function () {
    var q; try { q = new URLSearchParams(location.search); } catch (e) { return; }
    var res = q.get('sjLogin'); if (!res) return;
    q.delete('sjLogin');
    try { history.replaceState(history.state, '', location.pathname + (q.toString() ? '?' + q.toString() : '') + location.hash); } catch (e) {}
    if (res !== 'ok') { notify('로그인하지 못했어요. 다시 시도해 주세요.'); return; }
    api('GET', '/api/me').then(function (me) {
      if (me.__status !== 200) return;
      var st = state();
      if (on() && st.userId === me.userId) return sync();
      saveState({ userId: me.userId, cursor: 0 });
      return turnOn(true);
    });
  })();
  // ---------- 내 계정 (2026-12-21) ----------
  // 운영자 방침: Pro 를 앞세우지 않는다. 배너·팝업 없이 ⋯ 메뉴의 '내 계정'에서만 로그인·동기화·요금제 상태를 보여 준다.
  // 2026-12-21 공개: 내 계정 메뉴는 모든 방문자에게 보인다(광고·팝업 없이 ⋯ 메뉴 안에만).
  function T(x) { return window.SJ_t ? SJ_t(x) : x; }
  function F(k) { return window.SJ_f ? SJ_f.apply(null, arguments) : k; }
  function notify(x) { if (window.SJ_notify) SJ_notify(T(x)); else console.info(x); }
  function localCount() { var n = 0; for (var i = 0; i < LS.length; i++) { var k = LS.key(i); if (k && isSyncedStorageKey(k) && k !== USER_LINES_KEY) n++; } var u = ulString(); if (u && u !== '{}') n++; return n; }
  // 동기화 켜기: 이 기기에 자료가 있으면 합칠지 먼저 묻는다(처음 합치기). 아니라고 하면 로그인만 된 채로 둔다.
  function turnOn(fromLogin) {
    var n = localCount();
    if (n && !confirm(F('이 기기의 학습 자료 {0}개를 계정에 합칠까요? 합치면 다른 기기에서도 이어서 볼 수 있어요.', n))) { render(); return Promise.resolve({ declined: true }); }
    shadow = {}; saveShadow(); stopped = ''; markAll();
    rawSet.call(LS, ON_KEY, '1');
    return sync().then(function (r) { render(); if (!fromLogin || n) report(r); return r; });
  }
  function report(r) {
    if (stopped === 'plan') notify('서버 자료는 지금 읽기만 할 수 있어요.');
    else if (stopped === 'upgrade') notify('앱을 새로 고친 뒤 다시 동기화해 주세요.');
    else if (r && !r.error) notify('동기화했어요.');
  }
  var dlg = null, meCache = null;
  var POLICY = [['terms.html', '이용약관'], ['privacy.html', '개인정보 처리방침'], ['refund.html', '환불 정책'], ['pricing.html', '가격']];
  function link(i) { var a = document.createElement('a'); a.href = POLICY[i][0]; a.target = '_blank'; a.rel = 'noopener'; a.textContent = T(POLICY[i][1]); return a; }
  // '{0}', '{1}' 자리에 링크를 넣은 문단
  function linked(tpl, links) {
    var p = document.createElement('p'), parts = T(tpl).split(/(\{\d\})/);
    parts.forEach(function (x) { var m = /^\{(\d)\}$/.exec(x); p.appendChild(m ? links[+m[1]] : document.createTextNode(x)); });
    return p;
  }
  // ---------- 3단계 결제 (Paddle) ----------
  // 가격·구독 버튼은 내 계정 안에서만 조용히 보인다(배너·팝업 없음, 운영자 방침). Paddle.js 는 이 창을 열 때만 불러온다.
  var billing = null, paddleReady = null;
  function loadPaddle(cfg) {
    if (paddleReady) return paddleReady;
    paddleReady = new Promise(function (ok, fail) {
      var sc = document.createElement('script'); sc.src = 'https://cdn.paddle.com/paddle/v2/paddle.js'; sc.async = true;
      sc.onload = function () {
        try {
          if (cfg.env === 'sandbox') window.Paddle.Environment.set('sandbox');
          window.Paddle.Initialize({ token: cfg.token, eventCallback: function (ev) { if (ev && ev.name === 'checkout.completed') afterCheckout(); } });
          ok(window.Paddle);
        } catch (e) { fail(e); }
      };
      sc.onerror = fail; document.head.appendChild(sc);
    });
    paddleReady.catch(function () { paddleReady = null; });
    return paddleReady;
  }
  // 결제가 끝나면 웹훅이 구독을 기록할 때까지 몇 번 다시 묻는다
  function afterCheckout() {
    notify('결제가 확인되면 Pro로 바뀌어요.');
    var n = 0; (function again() {
      api('GET', '/api/me').then(function (m) {
        if (m.plan === 'pro') { meCache = null; if (!on()) turnOn(false); notify('Pro로 바뀌었어요.'); if (dlg && dlg.open) render(true); }
        else if (++n < 10) setTimeout(again, 3000);
      });
    })();
  }
  function prices(box, cfg) {
    var row = el('div', 'sj-acct-row'); box.appendChild(row);
    var bm = btn('월 구독', function () { buy('month'); }), by = btn('연 구독', function () { buy('year'); });
    row.appendChild(bm); row.appendChild(by);
    // 나라별 가격(세금 포함 여부 포함)은 Paddle 이 알려 준 값을 그대로 쓴다
    loadPaddle(cfg).then(function (P) {
      return P.PricePreview({ items: [{ priceId: cfg.prices.month, quantity: 1 }, { priceId: cfg.prices.year, quantity: 1 }] });
    }).then(function (r) {
      var li = r && r.data && r.data.details && r.data.details.lineItems || [];
      if (li[0]) bm.textContent = F('월 구독 · {0}', li[0].formattedTotals.total);
      if (li[1]) by.textContent = F('연 구독 · {0}', li[1].formattedTotals.total);
    }).catch(function () {});
  }
  // 결제 직전 동의: 자동 갱신, 판매 대행사 Paddle, 이용약관·환불 정책
  function buy(which) {
    var box = dlg.querySelector('.sj-acct-row'); box.innerHTML = '';
    dlg.querySelector('h2').textContent = T('구독 전 확인');
    // 체험 중이면 체험용 가격(첫 결제를 남은 체험 끝으로 미룸, 운영자 결정 2026-12-21). 체험이 거의 끝났으면 바로 결제
    var me0 = meCache && meCache.me, cfg0 = billing;
    var inTrial = me0 && me0.plan === 'trial' && me0.trialEndsAt - Date.now() > 2 * 3600000 && cfg0.prices.monthTrial;
    var priceId = inTrial ? cfg0.prices[which + 'Trial'] : cfg0.prices[which];
    if (inTrial) box.appendChild(el('p', '', F('남은 체험이 끝나는 {0}에 첫 결제가 돼요. 그 전에 해지하면 결제되지 않아요.', new Date(me0.trialEndsAt).toLocaleDateString())));
    box.appendChild(el('p', '', '구독은 자동으로 갱신되고 언제든 해지할 수 있어요. 결제 후 14일 안에는 전액 환불을 요청할 수 있어요.'));
    box.appendChild(el('p', '', '주문과 결제는 판매 대행사 Paddle이 처리해요.'));
    box.appendChild(linked('계속하면 {0}과 {1}에 동의하게 돼요.', [link(0), link(2)]));
    box.appendChild(btn('동의하고 결제', function () {
      var cfg = billing;
      loadPaddle(cfg).then(function (P) {
        dlg.close();
        P.Checkout.open({ items: [{ priceId: priceId, quantity: 1 }], customData: { user_id: meCache.me.userId }, settings: { displayMode: 'overlay', theme: 'dark' } });   // 먹색 내 계정 창과 이어지게 어둡게(운영자 결정 2026-12-21)
      }, function () { notify('결제 창을 열지 못했어요. 잠시 뒤 다시 시도해 주세요.'); });
    }, true));
    box.appendChild(btn('취소', function () { render(false); }));
  }
  function manage() {
    var w = window.open('', '_blank');   // 팝업 차단을 피하려고 누른 순간에 창을 먼저 연다
    api('POST', '/api/billing/portal', {}).then(function (j) {
      if (j.url && /^https:\/\/[a-z0-9.-]*paddle\.com\//.test(j.url)) { if (w) w.location = j.url; else location.href = j.url; }
      else { if (w) w.close(); notify('구독 관리 화면을 열지 못했어요. 잠시 뒤 다시 시도해 주세요.'); }
    });
  }
  // 로그인 전 동의 창: 약관·개인정보처리방침 링크, 체험 시작 안내, 서버에 남는 것
  function consent(provider) {
    var box = dlg.querySelector('.sj-acct-row'); box.innerHTML = '';
    dlg.querySelector('h2').textContent = T('약관 동의');
    box.appendChild(linked('로그인하면 {0}과 {1}에 동의하게 돼요.', [link(0), link(1)]));
    box.appendChild(el('p', '', '로그인과 함께 14일 무료 체험이 시작돼요. 체험이 끝나도 자료는 그대로 남고 동기화만 멈춰요.'));
    box.appendChild(el('p', '', '서버에는 이메일이나 이름을 저장하지 않아요.'));
    box.appendChild(btn('동의하고 계속', function () { SJ_sync.login(provider); }, true));
    box.appendChild(btn('취소', function () { render(false); }));
  }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = T(text); return e; }
  function btn(text, fn, primary) { var b = el('button', 'sj-acct-btn' + (primary ? ' primary' : ''), text); b.type = 'button'; b.onclick = fn; return b; }
  function open() {
    if (!dlg) {
      var css = document.createElement('style');
      css.textContent = '#sjAcct{border:1px solid var(--border);border-radius:14px;padding:20px;max-width:360px;width:calc(100% - 32px);background:var(--card-bg);color:var(--text-main);box-shadow:var(--shadow-lg)}#sjAcct::backdrop{background:rgba(0,0,0,.35)}#sjAcct h2{margin:0 0 10px;font-size:1.1rem}#sjAcct p{margin:0 0 12px;color:var(--text-sub);font-size:.92rem;line-height:1.5}#sjAcct .sj-acct-row{display:flex;flex-direction:column;gap:8px;margin-top:8px}.sj-acct-btn{padding:10px 12px;border-radius:10px;border:1px solid var(--border);background:transparent;color:inherit;font:inherit;cursor:pointer}.sj-acct-btn.primary{background:var(--accent);border-color:var(--accent);color:#fff}.sj-acct-btn.danger{color:var(--bad)}#sjAcct .sj-acct-st{font-size:.85rem;color:var(--text-faint);margin:0 0 6px}#sjAcct .sj-acct-links{margin:10px 0 0;font-size:.8rem;text-align:center}#sjAcct a{color:var(--accent-dark)}';
      document.head.appendChild(css);
      dlg = document.createElement('dialog'); dlg.id = 'sjAcct'; dlg.setAttribute('aria-labelledby', 'sjAcctH');
      dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
      document.body.appendChild(dlg);
    }
    render(true);
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
  }
  function render(fetchMe) {
    if (!dlg) return;
    dlg.innerHTML = '';
    var h = el('h2', '', '내 계정'); h.id = 'sjAcctH'; dlg.appendChild(h);
    var box = el('div', 'sj-acct-row'); dlg.appendChild(box);
    function draw(me, health) {
      box.innerHTML = '';
      if (!me) {
        box.appendChild(el('p', '', '로그인하면 메모와 단어장을 다른 기기에서도 이어서 볼 수 있어요.'));
        var prov = (health && health.login) || [];
        if (prov.indexOf('google') >= 0) box.appendChild(btn('Google로 로그인', function () { consent('google'); }, true));
        if (prov.indexOf('facebook') >= 0) box.appendChild(btn('Facebook으로 로그인', function () { consent('facebook'); }, true));
      } else {
        var left = me.trialEndsAt ? Math.ceil((me.trialEndsAt - Date.now()) / 86400000) : 0;
        // 로그인 = 체험 시작(운영자 결정 2026-12-21). 체험이 끝나면 동기화만 멈추고 자료는 기기·서버에 그대로(서버는 읽기 전용)
        var pro = me.plan === 'pro';
        var plan = el('p', 'sj-acct-st'); plan.textContent = T('요금제') + ': ' + (pro ? 'Pro' : left > 0 ? F('체험 기간: {0}일 남음', left) : T('무료')); box.appendChild(plan);
        if (pro && me.sub && me.sub.status === 'trialing' && me.sub.periodEnd && !me.sub.cancelAt) box.appendChild(el('p', 'sj-acct-st', F('{0}에 첫 결제가 돼요.', new Date(me.sub.periodEnd).toLocaleDateString())));
        if (pro && me.sub && me.sub.cancelAt) box.appendChild(el('p', 'sj-acct-st', F('{0}에 구독이 끝나요.', new Date(me.sub.cancelAt).toLocaleDateString())));
        if (!me.canPush) box.appendChild(el('p', '', '서버 자료는 지금 읽기만 할 수 있어요.'));
        else {
          box.appendChild(el('p', 'sj-acct-st', on() ? '동기화 켜짐' : '동기화 꺼짐'));
          if (on()) box.appendChild(btn('지금 동기화', function () { sync().then(function (r) { report(r); render(true); }); }, true));
          else box.appendChild(btn('동기화 켜기', function () { turnOn(false); }, true));
        }
        if (pro) box.appendChild(btn('구독 관리', manage));
        else if (billing) prices(box, billing);
        box.appendChild(btn('로그아웃', function () { SJ_sync.off().then(function () { meCache = null; notify('로그아웃했어요.'); render(true); }); }));
        var del = btn('계정 삭제', function () {
          // 해지 예약된 구독은 결제가 더 일어나지 않아 지울 수 있지만, 남은 기간도 함께 사라진다는 걸 먼저 알린다
          var paidLeft = me.sub && me.sub.cancelAt && me.sub.cancelAt > Date.now();
          if (!confirm((paidLeft ? F('구독은 {0}까지 남아 있지만, 계정을 지우면 그 기간도 쓸 수 없어요.', new Date(me.sub.cancelAt).toLocaleDateString()) + '\n' : '') + T('계정과 서버의 학습 자료를 지울까요? 이 기기의 자료는 그대로 남아요.'))) return;
          SJ_sync.deleteAccount().then(function (j) {
            if (j.__status === 200) { meCache = null; saveState({}); notify('계정을 지웠어요.'); }
            else if (j.__status === 409) notify('구독을 먼저 해지해 주세요. 구독 관리에서 할 수 있어요.');
            render(true);
          });
        }); del.className += ' danger'; box.appendChild(del);
      }
      box.appendChild(btn('닫기', function () { dlg.close(); }));
      var pl = document.createElement('p'); pl.className = 'sj-acct-links';
      POLICY.forEach(function (x, i) { if (i) pl.appendChild(document.createTextNode(' · ')); pl.appendChild(link(i)); });
      box.appendChild(pl);
    }
    if (!fetchMe && meCache !== null) { draw(meCache.me, meCache.health); return; }
    box.appendChild(el('p', '', '확인 중…'));
    // 메뉴를 열었을 때만 서버에 묻는다(비로그인 방문자는 이 화면을 열기 전까지 요청 0)
    Promise.all([api('GET', '/api/me'), api('GET', '/api/health'), api('GET', '/api/billing/config')]).then(function (r) {
      billing = r[2].__status === 200 && r[2].token ? r[2] : null;
      meCache = { me: r[0].__status === 200 ? r[0] : null, health: r[1] };
      draw(meCache.me, meCache.health);
    }, function () { draw(null, null); });
  }
  function addMenu() {
    var menu = document.getElementById('navMoreMenu');
    if (!menu || document.getElementById('sjAcctBtn')) return;
    var b = document.createElement('button'); b.className = 'site-nav-link'; b.id = 'sjAcctBtn'; b.type = 'button'; b.textContent = T('내 계정');
    b.onclick = function () { open(); };
    menu.insertBefore(b, menu.firstChild);
    var foot = document.querySelector('.sj-foot-nav');
    if (foot && !foot.querySelector('a[href="terms.html"]')) [3, 0, 2].forEach(function (i) { foot.appendChild(link(i)); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addMenu); else addMenu();
  window.SJ_openAccount = open;

  if (on()) {
    setTimeout(sync, 1500);   // 수정본(IndexedDB)을 읽을 시간을 두고 시작
    document.addEventListener('visibilitychange', function () { if (document.hidden && Object.keys(dirty).length) sync(); else if (!document.hidden) sync(); });
  }
})();
