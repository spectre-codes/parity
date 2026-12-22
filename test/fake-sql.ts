// Stands in for @forge/sql in tests: an in-memory SQLite database that accepts the few MySQL forms PARITY uses.
// It shows that the statements do what they should. It does not show how Forge SQL behaves under load.
import { registerHooks } from 'node:module';
import { DatabaseSync } from 'node:sqlite';

const db = new DatabaseSync(':memory:');
/** Every statement sent, so that a test can prove that nothing was written. */
export const log: string[] = [];
/** Statements that match `on` fail, as they would if the connection dropped. `tableChange` runs before each table change and may refuse it. */
export const fail: { on?: RegExp | undefined; tableChange?: (() => Promise<void>) | undefined } = {};
const toSqlite = (q: string) => q
  .replace('INSERT IGNORE INTO', 'INSERT OR IGNORE INTO')
  .replace(/ON DUPLICATE KEY UPDATE (.*)$/, (_, set) => `ON CONFLICT DO UPDATE SET ${set.replace(/VALUES\((\w+)\)/g, 'excluded.$1')}`)
  .replace('information_schema.tables WHERE table_schema = DATABASE() AND table_name = ?', "sqlite_master WHERE type = 'table' AND name = ?");
async function run(q: string, params: any[]) {
  log.push(q);
  if (fail.on?.test(q)) throw new Error('connection lost');
  const s = db.prepare(toSqlite(q));
  if (/^\s*SELECT/i.test(q)) return { rows: s.all(...params).map((r) => ({ ...r })) };
  try { return { rows: { affectedRows: Number(s.run(...params).changes) } }; } catch (e: any) {
    throw /UNIQUE/.test(e.message) ? Object.assign(new Error('Duplicate entry'), { code: 'ER_DUP_ENTRY' }) : e;
  }
}
export default {
  prepare(q: string) { let p: any[] = []; const s = { bindParams: (...x: any[]) => { p = x; return s; }, execute: () => run(q, p) }; return s; },
  executeDDL: async (q: string) => { await fail.tableChange?.(); log.push(q); db.exec(q); },
};
registerHooks({ resolve: (name, context, next) => (name === '@forge/sql' ? { url: import.meta.url, shortCircuit: true } : next(name, context)) });
