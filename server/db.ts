// Forge SQL. The only place where a person's pay is stored: never in issue fields, never sent to Rovo.
import sql from '@forge/sql';
import { Plain } from './plain.ts';

const TABLES = {
  category: 'id VARCHAR(32) PRIMARY KEY, name VARCHAR(80) NOT NULL, family VARCHAR(40) NOT NULL, level INT NOT NULL',
  worker: 'id VARCHAR(16) PRIMARY KEY, name VARCHAR(80) NOT NULL, sex CHAR(1) NOT NULL, category_id VARCHAR(32) NOT NULL, left_at BIGINT',
  // Gross annual full-time-equivalent pay in cents. A pay change adds a version; old versions stay.
  pay: 'worker_id VARCHAR(16) NOT NULL, version INT NOT NULL, base_cents BIGINT NOT NULL, variable_cents BIGINT NOT NULL, from_at BIGINT NOT NULL, PRIMARY KEY (worker_id, version)',
  request: 'issue_key VARCHAR(32) PRIMARY KEY, worker_id VARCHAR(16) NOT NULL, category_id VARCHAR(32) NOT NULL, country CHAR(2) NOT NULL, requested_at BIGINT NOT NULL, due_at BIGINT NOT NULL, delivered_at BIGINT, demo TINYINT NOT NULL',
  // Append-only, one row per approved answer. seq is the lock: two approvals cannot take the same one.
  ledger: 'seq INT PRIMARY KEY, ref VARCHAR(32) NOT NULL UNIQUE, category_id VARCHAR(32) NOT NULL, outcome VARCHAR(16) NOT NULL, body MEDIUMTEXT NOT NULL, approved_at BIGINT NOT NULL, approved_by VARCHAR(128) NOT NULL, prev_hash CHAR(64) NOT NULL, hash CHAR(64) NOT NULL',
  // Row 1 is the newest ledger entry: if the newest rows of the ledger are deleted, this still names them.
  // Row 2 exists only after that was noticed: the last entry before the gap, and the hash that is missing.
  ledger_head: 'id TINYINT PRIMARY KEY, seq INT NOT NULL, hash CHAR(64) NOT NULL',
  // Who may read an answer given to the representatives. Kept out of the ledger, which holds only the hash of the list.
  recipient: 'ref VARCHAR(32) NOT NULL, list_hash CHAR(64) NOT NULL, account_id VARCHAR(128) NOT NULL, PRIMARY KEY (ref, list_hash, account_id)',
  setting: 'k VARCHAR(32) PRIMARY KEY, v TEXT NOT NULL',
} as const;
export type Table = keyof typeof TABLES;

export async function query<T>(text: string, ...params: (string | number | null)[]): Promise<T[]> {
  return (await sql.prepare<T>(text).bindParams(...params).execute()).rows as T[];
}
export async function change(text: string, ...params: (string | number | null)[]): Promise<number> {
  const r: any = await sql.prepare(text).bindParams(...params).execute();
  return Number(r.rows?.affectedRows ?? r.metadata?.affectedRows ?? 0);
}
/** Every table change goes through here. Forge SQL allows 25 a minute, and then only waiting helps, so people are told to wait.
 *  Its documentation does not show the refusal. It can come from Forge SQL or from the Forge proxy, with the status in different places. */
async function changeTables(text: string): Promise<void> {
  try { await sql.executeDDL(text); } catch (e: any) {
    const status = Number(e?.responseDetails?.status ?? e?.status), code = e?.code ?? e?.errorCode;
    if (status !== 429 && !/rate.?limit|too.?many.?requests/i.test(`${code} ${e?.message}`)) throw e;
    console.error(`PARITY table change refused: ${status} ${code} ${e?.message}`);
    throw new Plain('Too many setup changes in one minute. Wait one minute, then press the button again.');
  }
}
export async function createTables(): Promise<void> {
  for (const [name, columns] of Object.entries(TABLES)) await changeTables(`CREATE TABLE IF NOT EXISTS ${name} (${columns})`);
}
/** Checks first: Forge SQL allows only 25 table changes a minute. */
export async function createTable(name: Table): Promise<void> {
  if (!(await tableExists(name))) await changeTables(`CREATE TABLE IF NOT EXISTS ${name} (${TABLES[name]})`);
}
export async function tableExists(name: string): Promise<boolean> {
  const rows = await query<{ n: number }>('SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = ?', name);
  return Number(rows[0]?.n) > 0;
}
/** Drops only what is there: removing the demo and loading it again must stay within those 25 changes. */
export async function dropTables(): Promise<void> {
  for (const name of [...Object.keys(TABLES), 'spike_release']) if (await tableExists(name)) await changeTables(`DROP TABLE IF EXISTS ${name}`);
}
export async function insertAll(table: Table, rows: (string | number | null)[][], skipExisting = false): Promise<void> {
  for (let i = 0; i < rows.length; i += 50) {
    const part = rows.slice(i, i + 50);
    await change(`INSERT ${skipExisting ? 'IGNORE ' : ''}INTO ${table} VALUES ${part.map((r) => `(${r.map(() => '?').join(',')})`).join(',')}`, ...part.flat());
  }
}
/** False before the demo data is loaded. */
export async function isSeeded(): Promise<boolean> {
  return (await tableExists('setting')) && (await getSetting('seeded')) !== undefined;
}
export async function getSetting<T>(k: string): Promise<T | undefined> {
  const rows = await query<{ v: string }>('SELECT v FROM setting WHERE k = ?', k);
  return rows[0] ? JSON.parse(rows[0].v) : undefined;
}
export const setSetting = (k: string, v: unknown) =>
  change('INSERT INTO setting (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)', k, JSON.stringify(v));
