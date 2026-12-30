// 1단계 동기화: 키 나누기·합치기 왕복, Worker API (node:sqlite 로 D1 흉내)
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { splitStorage, joinStorage, isValidRowKey, isSyncedStorageKey, packMemoRows, resolveRow, MAX_VALUE, SEP } from '../worker/sync-keys.js';
import worker from '../worker/index.js';
import { makeD1 } from './d1-shim.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

// 실제 백업 파일과 같은 모양의 표본 (값은 문자열)
const SAMPLE = {
  'memoc::linesContainerIliad6::Iliad 6.120::3': '이 단어 용례',
  'memo::Iliad 1.1::0': '권 구분 없는 옛 메모',
  'mytrans::linesContainerIliad::Iliad 1.1': '분노를 노래하라',
  'scan::linesContainerIliad::Iliad 1.1': '— ∪ ∪ | — —',
  vocabData: JSON.stringify({ iliad: { 1: [{ ref: 'Iliad 1.1', wIdx: 0, g: 'μῆνιν', lemma: 'μῆνις', gloss_kr: '분노' }, { ref: 'Iliad 1.2', wIdx: 3, g: 'οὐλομένην' }] }, meta: { 14: [{ ref: 'Metamorphoses 14.1', wIdx: 1, g: 'iamque' }] } }),
  vocabSrs: JSON.stringify({ iliad: { 1: { 'Iliad 1.1::0': { g2k: { b: 2, m: 0, due: 1800000000000, t: 1790000000000 } } } } }),
  vocabMemorized: JSON.stringify({ iliad: { 1: { 'Iliad 1.1::0': { g2k: true, k2g: false }, 'Iliad 1.2::3': true } } }),
  vocabLog: JSON.stringify({ '2026-12-20': [12, 10] }),
  vocabQuizSessions: JSON.stringify({ iliad: { 1: [{ id: 'q1', date: '2026-12-20', total: 2, correct: 1, direction: 'g2k', results: [] }] } }),
  bookmarks: JSON.stringify({ 'linesContainerIliad::Iliad 1.1': { t: 1790000000000 } }),
  userLines: JSON.stringify({ linesIliad: { 'Iliad 1.1': { ref: 'Iliad 1.1', trans: '내 수정' } } }),
  // 동기화하지 않는 것
  aiGem: JSON.stringify({ key: 'secret', model: 'x' }),
  theme: 'dark',
  sjMig_m14ref1: '1'
};

test('나누고 합치면 원래 값과 같다 (동기화 대상만)', () => {
  const { rows, skipped } = splitStorage(SAMPLE);
  assert.deepEqual(skipped, []);
  assert.ok(rows.every(r => isValidRowKey(r.k)), '모든 행 키가 유효');
  assert.ok(!rows.some(r => r.k.startsWith('aiGem') || r.k === 'theme' || r.k.startsWith('sjMig')), '설정·API 키·이동 표시는 빠짐');
  const back = joinStorage(rows);
  for (const k of Object.keys(SAMPLE)) {
    if (!isSyncedStorageKey(k)) { assert.ok(!(k in back), k); continue; }
    assert.deepEqual(JSON.parse(JSON.stringify(tryParse(back[k]))), tryParse(SAMPLE[k]), k);
  }
});

test('단어장 배열 순서와 필드명이 그대로다', () => {
  const back = JSON.parse(joinStorage(splitStorage(SAMPLE).rows).vocabData);
  assert.deepEqual(back.iliad['1'].map(x => x.g), ['μῆνιν', 'οὐλομένην']);
  assert.deepEqual(Object.keys(back.iliad['1'][0]), ['ref', 'wIdx', 'g', 'lemma', 'gloss_kr']);
});

test('구분 문자가 든 키는 버리지 않고 skipped 로 알린다', () => {
  const { skipped } = splitStorage({ ['memo::a' + SEP + 'b']: 'x', vocabLog: '{"bad' + SEP + '":[1,1]}' });
  assert.deepEqual(skipped.sort(), ['memo::a' + SEP + 'b', 'vocabLog'].sort());
});

test('삭제 행은 합칠 때 빠진다', () => {
  const back = joinStorage([{ k: 'memo::x::0', v: 'a' }, { k: 'memo::y::0', v: null, deleted: true }]);
  assert.deepEqual(back, { 'memo::x::0': 'a' });
});

// ---------- Worker API ----------
function env(appEnv = 'preview') {
  return { APP_ENV: appEnv, DB: makeD1(path.join(ROOT, 'migrations')), ASSETS: { fetch: async () => new Response('asset') } };
}
const ORIGIN = 'https://feat-backend-payment-classicstudytool.hyuntaks.workers.dev';
function req(method, p, { body, cookie, origin = ORIGIN } = {}) {
  const headers = {};
  if (cookie) headers.cookie = cookie;
  if (method !== 'GET') { headers.origin = origin; headers['content-type'] = 'application/json'; }
  return new Request(ORIGIN + p, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
}
async function login(e) {
  const r = await worker.fetch(req('POST', '/api/dev/login', { body: {} }), e);
  assert.equal(r.status, 200);
  await e.DB.prepare('UPDATE users SET nick_key = id WHERE nick_key IS NULL').run();   // 닉네임을 정한 계정으로(정하기 전에는 동기화 403)
  return r.headers.get('set-cookie').split(';')[0];
}

test('정적 주소는 ASSETS 로 넘긴다', async () => {
  const r = await worker.fetch(new Request(ORIGIN + '/iliad/1/'), env());
  assert.equal(await r.text(), 'asset');
});

test('운영에서는 시험용 로그인이 없다', async () => {
  const r = await worker.fetch(req('POST', '/api/dev/login', { body: {} }), env('production'));
  assert.equal(r.status, 404);
});

test('다른 사이트에서 온 쓰기는 막는다', async () => {
  const e = env(), cookie = await login(e);
  const r = await worker.fetch(req('POST', '/api/sync', { body: { items: [] }, cookie, origin: 'https://evil.example' }), e);
  assert.equal(r.status, 403);
});

test('올리고 받으면 같은 값, 바뀐 것만 받는다', async () => {
  const e = env(), cookie = await login(e);
  const { rows } = splitStorage(SAMPLE);
  const r1 = await worker.fetch(req('POST', '/api/sync', { body: { mig: ['sjMig_m14ref1'], items: rows }, cookie }), e);
  assert.equal(r1.status, 200);
  const { rev } = await r1.json();
  assert.equal(rev, 1);

  const p1 = await (await worker.fetch(req('GET', '/api/sync?since=0', { cookie }), e)).json();
  assert.equal(p1.items.length, rows.length);
  assert.deepEqual(joinStorage(p1.items), joinStorage(rows));

  // 바뀐 것 없음: users 1행만 읽는다
  const before = e.DB.stats.read;
  const p2 = await (await worker.fetch(req('GET', '/api/sync?since=1', { cookie }), e)).json();
  assert.deepEqual(p2.items, []);
  assert.equal(e.DB.stats.read - before, 1, '세션+사용자 조회 1행');

  // 하나 고치고 하나 지우면 그 둘만 온다
  await worker.fetch(req('POST', '/api/sync', { body: { mig: ['sjMig_m14ref1'], items: [{ k: 'memo::Iliad 1.1::0', v: '고침' }, { k: 'scan::linesContainerIliad::Iliad 1.1', deleted: true }] }, cookie }), e);
  const p3 = await (await worker.fetch(req('GET', '/api/sync?since=1', { cookie }), e)).json();
  assert.equal(p3.items.length, 2);
  assert.equal(p3.rev, 2);
  assert.ok(p3.items.find(i => i.k.startsWith('scan::')).deleted);
});

test('서버가 거친 ref 이동을 안 거친 기기는 409', async () => {
  const e = env(), cookie = await login(e);
  await worker.fetch(req('POST', '/api/sync', { body: { mig: ['sjMig_m14ref1', 'sjMig_ilref1'], items: [{ k: 'memo::a::0', v: 'x' }] }, cookie }), e);
  const r = await worker.fetch(req('POST', '/api/sync', { body: { mig: ['sjMig_m14ref1'], items: [{ k: 'memo::b::0', v: 'y' }] }, cookie }), e);
  assert.equal(r.status, 409);
  assert.deepEqual((await r.json()).missing, ['sjMig_ilref1']);
});

test('동기화 대상이 아닌 키와 너무 많은 행은 거절', async () => {
  const e = env(), cookie = await login(e);
  const r1 = await worker.fetch(req('POST', '/api/sync', { body: { items: [{ k: 'aiGem', v: '{}' }] }, cookie }), e);
  assert.equal(r1.status, 400);
  const many = Array.from({ length: 201 }, (_, i) => ({ k: `memo::r${i}::0`, v: 'x' }));
  const r2 = await worker.fetch(req('POST', '/api/sync', { body: { items: many }, cookie }), e);
  assert.equal(r2.status, 400);
});

test('체험이 끝나면 올리기는 402, 받기는 된다 (Archive Freeze)', async () => {
  const e = env(), cookie = await login(e);
  await worker.fetch(req('POST', '/api/sync', { body: { items: [{ k: 'memo::a::0', v: 'x' }] }, cookie }), e);
  e.DB.raw.exec('UPDATE users SET trial_ends_at = 1');
  const r = await worker.fetch(req('POST', '/api/sync', { body: { items: [{ k: 'memo::b::0', v: 'y' }] }, cookie }), e);
  assert.equal(r.status, 402);
  const p = await (await worker.fetch(req('GET', '/api/sync?since=0', { cookie }), e)).json();
  assert.equal(p.items.length, 1);
});

test('많이 받을 때 한 번의 올리기 묶음이 잘리지 않는다', async () => {
  const e = env(), cookie = await login(e);
  for (let b = 0; b < 3; b++) {
    const items = Array.from({ length: 200 }, (_, i) => ({ k: `memo::b${b}r${i}::0`, v: 'x' }));
    assert.equal((await worker.fetch(req('POST', '/api/sync', { body: { items }, cookie }), e)).status, 200);
  }
  let since = 0, got = 0, rounds = 0;
  for (;;) {
    const p = await (await worker.fetch(req('GET', `/api/sync?since=${since}`, { cookie }), e)).json();
    got += p.items.length; since = p.next; rounds++;
    assert.ok(p.items.length % 200 === 0, '묶음 단위');
    if (!p.more) break;
  }
  assert.equal(got, 600);
  assert.equal(rounds, 2);
});

test('로그인 안 하면 401, 로그아웃하면 세션이 없어진다', async () => {
  const e = env();
  assert.equal((await worker.fetch(req('GET', '/api/me'), e)).status, 401);
  const cookie = await login(e);
  assert.equal((await worker.fetch(req('GET', '/api/me', { cookie }), e)).status, 200);
  await worker.fetch(req('POST', '/api/auth/logout', { body: {}, cookie }), e);
  assert.equal((await worker.fetch(req('GET', '/api/me', { cookie }), e)).status, 401);
});

function tryParse(s) { try { return JSON.parse(s); } catch (e) { return s; } }

test('재방문율: last_active_at 은 하루에 한 번만 고친다', async () => {
  const e = env(), cookie = await login(e);
  const before = e.DB.stats.written;
  for (let i = 0; i < 3; i++) await worker.fetch(req('GET', '/api/me', { cookie }), e);
  assert.equal(e.DB.stats.written - before, 1, '같은 날 세 번 와도 쓰기 1번');
  const t1 = e.DB.raw.prepare('SELECT last_active_at FROM users').get().last_active_at;
  assert.ok(t1 > Date.now() - 60000);
  e.DB.raw.exec('UPDATE users SET last_active_at = 1000');   // 예전 날짜
  await worker.fetch(req('GET', '/api/me', { cookie }), e);
  assert.ok(e.DB.raw.prepare('SELECT last_active_at FROM users').get().last_active_at > 1000, '다음 날에는 다시 고침');
});

test('단어장: 권 배열을 단어 하나씩 나눠 올리고 다시 합친다(64KB 넘는 권도)', async () => {
  const { splitStorage, joinStorage, MAX_VALUE, isValidRowKey } = await import('../worker/sync-keys.js');
  const words = Array.from({ length: 900 }, (_, w) => ({ ref: 'Il.6.' + w, wIdx: w % 7, lemma: 'λόγος'.repeat(8), gloss: 'word meaning '.repeat(6) }));
  const data = { Iliad: { '6': words } };
  assert.ok(JSON.stringify(words).length > MAX_VALUE, '시험용 권이 64KB 를 넘어야 함');
  const { rows, skipped } = splitStorage({ vocabData: JSON.stringify(data) });
  assert.equal(skipped.length, 0);
  assert.equal(rows.length, 900);
  assert.ok(rows.every(r => r.v.length < MAX_VALUE && isValidRowKey(r.k)));
  const back = joinStorage(rows.slice().reverse());
  assert.deepEqual(JSON.parse(back.vocabData), data, '순서까지 그대로');
});

test('단어장: 예전 권 통째 행도 읽고, 새 행과 겹치면 새 행을 쓴다', async () => {
  const { joinStorage } = await import('../worker/sync-keys.js');
  const SEP = '\u001f';
  const old = { k: ['vocabData', 'Gen', '1'].join(SEP), v: JSON.stringify([{ ref: 'a', wIdx: 0, g: 'old' }, { ref: 'b', wIdx: 1, g: 'only-old' }]) };
  const nw = { k: ['vocabData', 'Gen', '1', 'a::0'].join(SEP), v: JSON.stringify({ i: 0, d: { ref: 'a', wIdx: 0, g: 'new' } }) };
  const out = JSON.parse(joinStorage([old, nw]).vocabData);
  assert.deepEqual(out.Gen['1'].map(x => x.g), ['new', 'only-old']);
});

test('겹칠 때 규칙: 메모는 나중 쪽, 덮인 쪽은 남긴다', async () => {
  const { resolveRow } = await import('../worker/sync-keys.js');
  assert.deepEqual(resolveRow('memoc::c::Il.1.1::0', '이 기기', '다른 기기', 100, 200), { use: 'server', keep: '이 기기' });
  assert.deepEqual(resolveRow('mytrans::c::Il.1.1', '이 기기', '다른 기기', 300, 200), { use: 'local', keep: '다른 기기' });
  assert.deepEqual(resolveRow('scan::x', 'a', 'b', 300, 200), { use: 'local' }, '스캔은 남기지 않음');
});

test('겹칠 때 규칙: 외움은 합치고, 복습 칸은 최근 복습, 공부한 날은 큰 쪽', async () => {
  const { resolveRow, SEP } = await import('../worker/sync-keys.js');
  const m = resolveRow(['vocabMemorized', 'Il', '1', 'r::0'].join(SEP), '{"g2k":true,"k2g":false}', '{"g2k":false,"k2g":true}', 0, 0);
  assert.equal(m.use, 'merged'); assert.deepEqual(JSON.parse(m.v), { g2k: true, k2g: true });
  const s = resolveRow(['vocabSrs', 'Il', '1', 'r::0'].join(SEP), '{"g2k":{"b":3,"t":50},"k2g":{"b":1,"t":90}}', '{"g2k":{"b":4,"t":80},"k2g":{"b":2,"t":10}}', 999, 0);
  assert.deepEqual(JSON.parse(s.v), { g2k: { b: 4, t: 80 }, k2g: { b: 1, t: 90 } });
  const l = resolveRow(['vocabLog', '2026-12-21'].join(SEP), '[10,5]', '[6,6]', 0, 0);
  assert.deepEqual(JSON.parse(l.v), [10, 6]);
  assert.equal(l.use, 'merged');
  assert.deepEqual(resolveRow(['vocabLog', 'd'].join(SEP), '[10,7]', '[3,2]', 0, 0), { use: 'local' }, '한쪽이 모두 크면 그쪽');
  assert.deepEqual(resolveRow(['vocabData', 'Il', '1', 'r::0'].join(SEP), '{"i":0}', '{"i":1}', 5, 9), { use: 'server' });
  assert.deepEqual(resolveRow('memo::r::0', null, 'x', 9, 5), { use: 'local' }, '이 기기에서 나중에 지움');
});

test('읽던 위치: 행으로 나눠 올리고, 겹치면 더 읽은 쪽', async () => {
  const { splitStorage, joinStorage, resolveRow, SEP } = await import('../worker/sync-keys.js');
  const rp = { 'view-iliad24': { idx: 141, max: 200, t: 5 }, 'view-mark1': { idx: 3, max: 3, t: 9 } };
  const { rows } = splitStorage({ readPos: JSON.stringify(rp) });
  assert.equal(rows.length, 2);
  assert.deepEqual(JSON.parse(joinStorage(rows).readPos), rp);
  const r = resolveRow(['readPos', 'view-iliad24'].join(SEP), '{"idx":141,"max":200,"t":5}', '{"idx":300,"max":300,"t":2}', 9, 1);
  assert.equal(JSON.parse(r.v).idx, 300, '다른 기기가 더 읽었으면 그쪽 위치');
  const r2 = resolveRow(['readPos', 'view-iliad24'].join(SEP), '{"idx":150,"max":150,"t":5}', '{"idx":120,"max":400,"t":8}', 0, 0);
  assert.equal(r2.use, 'merged'); assert.deepEqual(JSON.parse(r2.v), { idx: 150, max: 400, t: 8 });
});

test('올리기에 since 를 주면: 다른 기기가 고친 키는 held 로 돌려주고 안 쓰며, 그 사이 바뀐 행을 같이 준다', async () => {
  const e = env(), cookie = await login(e), mig = ['sjMig_m14ref1'];
  const post = body => worker.fetch(req('POST', '/api/sync', { body: { mig, ...body }, cookie }), e).then(r => r.json());
  const r1 = await post({ items: [{ k: 'memo::Iliad 1.1::0', v: 'A1' }, { k: 'memo::Iliad 1.2::0', v: 'B1' }] });
  assert.equal(r1.rev, 1);
  // 다른 기기가 1.1 을 고침(rev 2)
  const r2 = await post({ items: [{ k: 'memo::Iliad 1.1::0', v: '다른 기기' }] });
  assert.equal(r2.rev, 2);
  // 이 기기는 rev 1 까지만 받은 채 1.1·1.3 을 올림
  const r3 = await post({ since: 1, items: [{ k: 'memo::Iliad 1.1::0', v: '이 기기' }, { k: 'memo::Iliad 1.3::0', v: 'C1' }] });
  assert.deepEqual(r3.held, ['memo::Iliad 1.1::0']);
  assert.equal(r3.rev, 3);
  assert.deepEqual(r3.items.map(i => [i.k, i.v]), [['memo::Iliad 1.1::0', '다른 기기']], '내가 방금 쓴 rev 3 은 빼고 rev 2 만');
  assert.equal(r3.more, false); assert.equal(r3.next, 3);
  const all = await (await worker.fetch(req('GET', '/api/sync?since=0', { cookie }), e)).json();
  const byK = Object.fromEntries(all.items.map(i => [i.k, i.v]));
  assert.equal(byK['memo::Iliad 1.1::0'], '다른 기기', 'held 는 쓰지 않음');
  assert.equal(byK['memo::Iliad 1.3::0'], 'C1');
  // 전부 held 면 쓰지 않고 rev 그대로
  const r4 = await post({ since: 1, items: [{ k: 'memo::Iliad 1.1::0', v: '또' }] });
  assert.equal(r4.rev, 3); assert.deepEqual(r4.held, ['memo::Iliad 1.1::0']);
  assert.ok(r4.items.length >= 2);
  // since 없으면 예전처럼 rev 만
  const r5 = await post({ items: [{ k: 'memo::Iliad 1.4::0', v: 'D' }] });
  assert.deepEqual(Object.keys(r5), ['rev']);
  // 빈 올리기 + since = 받기
  const r6 = await post({ since: 3, items: [] });
  assert.deepEqual(r6.items.map(i => i.k), ['memo::Iliad 1.4::0']);
});

test('2단계 메모 묶기: 같은 권 메모를 1행으로 묶고 joinStorage 로 원상 복구하며, 50KB 초과 시 자동 청크 분할', () => {
  const rows = packMemoRows({
    'memoc::linesIliad::Iliad 1.1::0': { v: '분노', t: 100 },
    'memoc::linesIliad::Iliad 1.2::3': { v: '노래하라', t: 200 },
    'memoc::linesIliad::Iliad 1.3::1': { v: null, t: 300 },
    'memoc::linesIliad6::Iliad 6.1::0': { v: '6권 메모', t: 150 },
  });
  assert.equal(rows.length, 2, '두 권 → 2행');
  assert.ok(rows.every(r => isValidRowKey(r.k)));
  const joined = joinStorage(rows);
  assert.equal(joined['memoc::linesIliad::Iliad 1.1::0'], '분노');
  assert.equal(joined['memoc::linesIliad::Iliad 1.2::3'], '노래하라');
  assert.equal(joined['memoc::linesIliad::Iliad 1.3::1'], undefined, '삭제 표시(v:null)는 복원에서 제외');
  assert.equal(joined['memoc::linesIliad6::Iliad 6.1::0'], '6권 메모');

  // 50KB 초과 시 자동 청크 분할
  const big = {};
  for (let i = 0; i < 120; i++) big['memoc::linesIliad::Iliad 1.' + i + '::0'] = { v: '가'.repeat(500), t: i };
  const chunked = packMemoRows(big);
  assert.ok(chunked.length >= 2, '50KB 초과 시 2개 이상 청크로 분할');
  assert.ok(chunked.every(r => isValidRowKey(r.k) && r.v.length <= MAX_VALUE));
  assert.equal(Object.keys(joinStorage(chunked)).length, 120);
});

test('2단계 메모 묶기: resolveRow 가 메모별 타임스탬프(t) 기준으로 병합하고 덮인 메모는 keepMap 에 남긴다', () => {
  const k = ['memoPack', 'linesIliad', '0'].join(SEP);
  const localV = JSON.stringify({
    'memoc::linesIliad::Iliad 1.1::0': { v: '로컬 새 메모', t: 300 },
    'memoc::linesIliad::Iliad 1.2::0': { v: '로컬 옛 메모', t: 100 },
    'memoc::linesIliad::Iliad 1.3::0': { v: '로컬 전용', t: 150 },
  });
  const serverV = JSON.stringify({
    'memoc::linesIliad::Iliad 1.1::0': { v: '서버 옛 메모', t: 200 },
    'memoc::linesIliad::Iliad 1.2::0': { v: '서버 새 메모', t: 250 },
    'memoc::linesIliad::Iliad 1.4::0': { v: '서버 전용', t: 180 },
  });
  const res = resolveRow(k, localV, serverV, 300, 250);
  assert.equal(res.use, 'merged');
  const m = JSON.parse(res.v);
  assert.equal(m['memoc::linesIliad::Iliad 1.1::0'].v, '로컬 새 메모');
  assert.equal(m['memoc::linesIliad::Iliad 1.2::0'].v, '서버 새 메모');
  assert.equal(m['memoc::linesIliad::Iliad 1.3::0'].v, '로컬 전용');
  assert.equal(m['memoc::linesIliad::Iliad 1.4::0'].v, '서버 전용');
  assert.equal(res.keepMap['memoc::linesIliad::Iliad 1.1::0'], '서버 옛 메모');
  assert.equal(res.keepMap['memoc::linesIliad::Iliad 1.2::0'], '로컬 옛 메모');
});

test('닉네임을 정하기 전에는 동기화를 받지 않는다(올리기·받기 403)', async () => {
  const e = env(), cookie = await login(e);
  await e.DB.prepare('UPDATE users SET nick_key = NULL').run();
  const p = await worker.fetch(req('POST', '/api/sync', { body: { items: [{ k: 'memo::a::0', v: 'x' }] }, cookie }), e);
  assert.equal(p.status, 403);
  assert.equal((await p.json()).error, 'nickname');
  assert.equal((await worker.fetch(req('GET', '/api/sync?since=0', { cookie }), e)).status, 403);
});
