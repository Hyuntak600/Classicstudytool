// 처음 안내에서 고른 공부 언어 저장: 로그인 필요, 정해진 값만, 0009 가 없는 DB 에서도 오류 없이 넘어간다
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import worker from '../worker/index.js';
import { makeD1 } from './d1-shim.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ORIGIN = 'https://first-login-tour-classicstudytool.hyuntaks.workers.dev';
const env = () => ({ APP_ENV: 'preview', DB: makeD1(path.join(ROOT, 'migrations')), ASSETS: { fetch: async () => new Response('') }, SUBJECT_KEY: 'k'.repeat(40) });
const post = (e, body, cookie) => worker.fetch(new Request(`${ORIGIN}/api/me/study-lang`, { method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body) }), e);
async function login(e) {
  const r = await worker.fetch(new Request(`${ORIGIN}/api/dev/login`, { method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json' }, body: '{}' }), e);
  return r.headers.getSetCookie()[0].split(';')[0];
}

test('고른 공부 언어를 계정에 남긴다', async () => {
  const e = env();
  assert.equal((await post(e, { lang: 'he' })).status, 401);
  const c = await login(e);
  assert.equal((await post(e, { lang: 'xx' }, c)).status, 400);
  const r = await post(e, { lang: 'he' }, c);
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { saved: true });
  assert.equal(e.DB.raw.prepare('SELECT study_lang FROM users').get().study_lang, 'he');
});

test('me 는 고른 적 없으면 null, 고르거나 닫으면 그 값을 준다(저장 공간도 함께)', async () => {
  const e = env(), c = await login(e);
  const me = async () => (await worker.fetch(new Request(`${ORIGIN}/api/me`, { headers: { cookie: c } }), e)).json();
  const a = await me();
  assert.equal(a.studyLang, null);
  assert.equal(a.store.maxBytes, 50 * 1024 * 1024);
  assert.equal((await post(e, { lang: 'none' }, c)).status, 200);
  assert.equal((await me()).studyLang, 'none');
});

test('study_lang 칸이 아직 없어도 로그인과 앱은 그대로다', async () => {
  const e = env();
  e.DB.raw.exec('ALTER TABLE users DROP COLUMN study_lang');
  const c = await login(e);
  const r = await post(e, { lang: 'grc' }, c);
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { saved: false });
  assert.equal((await worker.fetch(new Request(`${ORIGIN}/api/me`, { headers: { cookie: c } }), e)).status, 200);
});
