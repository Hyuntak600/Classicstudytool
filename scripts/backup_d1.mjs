// 운영 D1(unstolen-prod)을 SQL 파일로 내려받아 이 PC 의 저장소 밖 폴더에 둔다. 주 1회 운영자가 직접 돌린다.
//   node scripts/backup_d1.mjs                     → ~/unstolen-backups/unstolen-prod-YYYY-MM-DD.sql
//   node scripts/backup_d1.mjs --dir=D:/backups    → 폴더 지정
// - 최근 8개만 남기고 오래된 것은 지운다(개인정보 처리방침의 "최대 8주"와 같다).
// - 파일에는 계정 자료가 들어 있으므로 이 저장소(git) 안에는 절대 쓰지 않는다. 내용은 화면에 찍지 않는다.
// - 되돌릴 때: wrangler d1 execute <DB> --remote --file=<백업.sql> (새 DB 에서 먼저 시험할 것). docs/backend.md 참고.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DB = 'unstolen-prod', KEEP = 8, MIN_BYTES = 2000;
const arg = (process.argv.find(a => a.startsWith('--dir=')) || '').slice(6);
const dir = path.resolve(arg || path.join(os.homedir(), 'unstolen-backups'));
const rel = path.relative(ROOT, dir);
if (!rel.startsWith('..') && !path.isAbsolute(rel)) { console.error('저장소 안에는 백업을 쓰지 않아요. --dir 로 저장소 밖 폴더를 지정하세요.'); process.exit(1); }
fs.mkdirSync(dir, { recursive: true });

const day = new Date().toISOString().slice(0, 10);
const out = path.join(dir, `${DB}-${day}.sql`), tmp = out + '.part';
const r = spawnSync(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['wrangler', 'd1', 'export', DB, '--remote', '--output', tmp], { cwd: ROOT, env: { ...process.env, WRANGLER_HIDE_BANNER: 'true' }, encoding: 'utf8', shell: process.platform === 'win32' });
if (r.status !== 0 || !fs.existsSync(tmp)) { try { fs.rmSync(tmp, { force: true }); } catch (e) {} console.error('내려받지 못했어요(wrangler 로그인·권한을 확인하세요).'); process.exit(1); }
const size = fs.statSync(tmp).size;
if (size < MIN_BYTES) { fs.rmSync(tmp, { force: true }); console.error(`파일이 너무 작아요(${size}바이트). 백업으로 치지 않고 지웠어요.`); process.exit(1); }
fs.renameSync(tmp, out);

const all = fs.readdirSync(dir).filter(f => new RegExp('^' + DB + '-\\d{4}-\\d{2}-\\d{2}\\.sql$').test(f)).sort();
const old = all.slice(0, Math.max(0, all.length - KEEP));
old.forEach(f => fs.rmSync(path.join(dir, f), { force: true }));
console.log(`백업 완료: ${out} (${(size / 1024).toFixed(0)} KB). 보관 ${all.length - old.length}개, 지운 것 ${old.length}개.`);
