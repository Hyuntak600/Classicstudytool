// 시험용: node:sqlite 로 D1 바인딩(prepare/bind/first/all/run/batch)을 흉내 낸다. 실제 D1 과 같은 SQLite 방언.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';

export function makeD1(migrationsDir) {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  for (const f of fs.readdirSync(migrationsDir).filter(f => f.endsWith('.sql')).sort()) db.exec(fs.readFileSync(`${migrationsDir}/${f}`, 'utf8'));
  const stats = { read: 0, written: 0, queries: 0 };
  class Stmt {
    constructor(sql, args = []) { this.sql = sql; this.args = args; }
    bind(...args) { return new Stmt(this.sql, args); }
    _run() {
      const st = db.prepare(this.sql);
      if (/^\s*(SELECT|WITH)/i.test(this.sql) || /RETURNING/i.test(this.sql)) { const rows = st.all(...this.args); stats.read += rows.length; return { results: rows, success: true }; }
      const r = st.run(...this.args); stats.written += Number(r.changes); return { results: [], success: true, meta: { changes: Number(r.changes) } };
    }
    async first() { stats.queries++; const r = this._run().results; return r[0] || null; }
    async all() { stats.queries++; return this._run(); }
    async run() { stats.queries++; return this._run(); }
  }
  return {
    stats, raw: db,
    prepare: sql => new Stmt(sql),
    async batch(stmts) {
      stats.queries++;
      db.exec('BEGIN');
      try { const out = stmts.map(s => s._run()); db.exec('COMMIT'); return out; } catch (e) { db.exec('ROLLBACK'); throw e; }
    }
  };
}
