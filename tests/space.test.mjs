// 기기 공간 / 계정 공간 전환(shell.html 의 sj-space-boot). 앱 코드가 저장소를 읽기 전에 맨 먼저 돌아 공간을 바꾼다. docs/sync-rules.md §0
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHELL = fs.readFileSync(path.join(ROOT, 'shell.html'), 'utf8');
const a = SHELL.indexOf('<script id="sj-space-boot">'), b = SHELL.indexOf('</script>', a);
const BOOT = SHELL.slice(a + '<script id="sj-space-boot">'.length, b);

class Storage {
  constructor(init = {}) { Object.defineProperty(this, '_m', { value: new Map(Object.entries(init)) }); Object.defineProperty(this, 'failOn', { value: [], writable: true }); }
  getItem(k) { return this._m.has(String(k)) ? this._m.get(String(k)) : null; }
  setItem(k, v) { if (this.failOn.some(p => String(k).startsWith(p))) throw new Error('QuotaExceededError'); this._m.set(String(k), String(v)); }
  removeItem(k) { this._m.delete(String(k)); }
  key(i) { return [...this._m.keys()][i] ?? null; }
  get length() { return this._m.size; }
  keys() { return [...this._m.keys()]; }
}
function boot(ls) {
  const deleted = [];
  const ctx = { localStorage: ls, indexedDB: { deleteDatabase(n) { deleted.push(n); return {}; } }, JSON, Date, Math, Object, Array, String };
  ctx.window = ctx; vm.createContext(ctx); vm.runInContext(BOOT, ctx);
  return { ctx, deleted };
}
const DEV = { 'memoc::c::r::0': '기기 메모', vocabData: '{"x":1}', readState: '{"ch":1}' };

test('기기 공간 처음 시작: 있는 자료를 그대로 두고 DB 이름은 예전 이름', () => {
  const ls = new Storage({ ...DEV });
  const { ctx } = boot(ls);
  assert.equal(ctx.__SJ_SPACE, 'device');
  assert.equal(ctx.__SJ_DB('classicsUserData'), 'classicsUserData');
  assert.equal(ls.getItem('memoc::c::r::0'), '기기 메모');
  assert.equal(ctx.__SJ_DB('classicsArt'), 'classicsArt', '다른 DB 는 건드리지 않음');
});

test('로그인(켜짐): 기기 자료를 따로 보관·확인하고 원래 자리를 비운 뒤 계정 DB 이름을 쓴다', () => {
  const ls = new Storage({ ...DEV });
  boot(ls);   // 기기 공간으로 시작
  ls.setItem('sjSyncOn', '1'); ls.setItem('sjSpaceNext', JSON.stringify({ userId: 'u1', cursor: 0 }));
  const { ctx } = boot(ls);
  assert.equal(ctx.__SJ_SPACE, 'acct');
  assert.match(ctx.__SJ_DB('classicsUserData'), /^classicsUserData@a/);
  assert.notEqual(ctx.__SJ_DB('classicsUserData'), 'classicsUserData', '기기 DB 는 건드리지 않음');
  assert.equal(ls.getItem('memoc::c::r::0'), null, '원래 자리는 비워서 계정 자료만 보인다');
  assert.equal(ls.getItem('vocabData'), null);
  assert.equal(ls.getItem('sjSpaceDev::memoc::c::r::0'), '기기 메모', '기기 자료는 따로 보관');
  assert.equal(ls.getItem('sjSpaceDev::vocabData'), '{"x":1}');
  assert.deepEqual(JSON.parse(ls.getItem('sjSyncState')), { userId: 'u1', cursor: 0 });
  assert.equal(ls.getItem('sjSpaceFresh'), '1');
  assert.equal(ls.getItem('sjSpaceNext'), null);
});

test('로그아웃(꺼짐): 계정 임시 사본을 지우고 기기 자료를 되돌리며, 계정 DB 는 지울 목록에 넣는다', () => {
  const ls = new Storage({ ...DEV });
  boot(ls); ls.setItem('sjSyncOn', '1'); ls.setItem('sjSpaceNext', JSON.stringify({ userId: 'u1', cursor: 0 }));
  const acct = boot(ls).ctx.__SJ_DB('classicsUserData');
  ls.setItem('memoc::acct::r::0', '계정 메모'); ls.setItem('sjLastSync', '1');   // 계정 공간에서 쓴 것
  ls.removeItem('sjSyncOn');
  const { ctx, deleted } = boot(ls);
  assert.equal(ctx.__SJ_SPACE, 'device');
  assert.equal(ctx.__SJ_DB('classicsUserData'), 'classicsUserData');
  assert.equal(ls.getItem('memoc::acct::r::0'), null, '계정 자료는 이 기기에서 사라진다');
  assert.equal(ls.getItem('sjLastSync'), null);
  assert.equal(ls.getItem('memoc::c::r::0'), '기기 메모', '기기 자료가 돌아온다');
  assert.equal(ls.getItem('vocabData'), '{"x":1}');
  assert.equal(ls.keys().filter(k => k.startsWith('sjSpaceDev::')).length, 0, '보관분은 되돌린 뒤 지운다');
  assert.ok(deleted.includes(acct), '계정 전용 DB 를 지운다');
});

test('보관하다 저장 공간이 모자라면 아무것도 바꾸지 않고 기기 공간에 둔다', () => {
  const ls = new Storage({ ...DEV });
  boot(ls); ls.setItem('sjSyncOn', '1'); ls.setItem('sjSpaceNext', JSON.stringify({ userId: 'u1', cursor: 0 }));
  ls.failOn = ['sjSpaceDev::vocabData'];
  const { ctx } = boot(ls);
  assert.equal(ctx.__SJ_SPACE, 'device');
  assert.equal(ls.getItem('sjSyncOn'), null, '켜짐 신호를 거둔다');
  assert.equal(ls.getItem('sjSpaceErr'), 'stash');
  assert.equal(ls.getItem('memoc::c::r::0'), '기기 메모');
  assert.equal(ls.getItem('vocabData'), '{"x":1}');
  assert.equal(ls.keys().filter(k => k.startsWith('sjSpaceDev::')).length, 0, '만들던 보관분은 지운다');
});

test('이미 동기화 중이던 사용자: 지금 자료가 계정 공간이 되고 지워지는 것이 없다', () => {
  const ls = new Storage({ ...DEV, sjSyncOn: '1', sjSyncState: JSON.stringify({ userId: 'u1', cursor: 5 }) });
  const { ctx } = boot(ls);
  assert.equal(ctx.__SJ_SPACE, 'acct');
  assert.equal(ctx.__SJ_DB('classicsUserData'), 'classicsUserData', '예전 DB 이름을 그대로 이어 쓴다');
  assert.equal(ls.getItem('memoc::c::r::0'), '기기 메모');
  assert.deepEqual(JSON.parse(ls.getItem('sjSyncState')), { userId: 'u1', cursor: 5 });
});

test('다른 계정으로 로그인(sjSpaceReset): 이전 계정의 임시 사본을 비우고 새 DB 로 시작한다', () => {
  const ls = new Storage({ ...DEV });
  boot(ls); ls.setItem('sjSyncOn', '1'); ls.setItem('sjSpaceNext', JSON.stringify({ userId: 'u1', cursor: 0 }));
  const first = boot(ls).ctx.__SJ_DB('classicsUserData');
  ls.setItem('memoc::u1::r::0', '1번 계정 메모');
  ls.setItem('sjSpaceReset', '1'); ls.setItem('sjSpaceNext', JSON.stringify({ userId: 'u2', cursor: 0 }));
  const { ctx, deleted } = boot(ls);
  assert.equal(ls.getItem('memoc::u1::r::0'), null, '다른 계정 자료가 섞이지 않는다');
  assert.notEqual(ctx.__SJ_DB('classicsUserData'), first);
  assert.ok(deleted.includes(first));
  assert.deepEqual(JSON.parse(ls.getItem('sjSyncState')), { userId: 'u2', cursor: 0 });
  assert.equal(ls.getItem('sjSpaceDev::memoc::c::r::0'), '기기 메모', '기기 보관분은 그대로');
});
