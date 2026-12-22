// Append-only record of approved answers, chained with SHA-256 so a changed or missing row is noticed.
import { createHash } from 'node:crypto';
import type { Body, Entry, Outcome } from '../engine/answers.ts';
import { change, createTable, query, tableExists } from './db.ts';
import { Plain } from './plain.ts';

export type Draft = Pick<Entry, 'ref' | 'category' | 'outcome' | 'body' | 'approvedAt' | 'approvedBy'>;
export interface Row { seq: number; ref: string; category_id: string; outcome: Outcome; body: string; approved_at: number; approved_by: string; prev_hash: string; hash: string }

const START = '0'.repeat(64);
const digest = (e: Omit<Entry, 'hash' | 'body'>, body: string) =>
  createHash('sha256').update(JSON.stringify([e.seq, e.ref, e.category, e.outcome, body, e.approvedAt, e.approvedBy, e.prevHash])).digest('hex');

export function chain(prev: Entry | undefined, d: Draft): Entry {
  const e = { ...d, seq: (prev?.seq ?? 0) + 1, prevHash: prev?.hash ?? START };
  return { ...e, hash: digest(e, JSON.stringify(d.body)) };
}
export const toRow = (e: Entry) => [e.seq, e.ref, e.category, e.outcome, JSON.stringify(e.body), e.approvedAt, e.approvedBy, e.prevHash, e.hash];

// --- Checking the chain ---------------------------------------------------------------------------
/** The newest entry, stored apart from the ledger. */
export interface Head { seq: number; hash: string }
/** `gap` is the last entry before a gap that was noticed earlier. */
export interface Anchor { head?: Head; gap?: number }
/** `lost` is an anchor whose entry is not in the ledger now. */
export interface Checked { entries: Entry[]; tamperedAt?: number; missingAfter?: number; lost?: Head }

/** Walks the whole chain, then looks for the anchored entry in it. The hash covers the stored text of each body,
 *  so entries written in an older shape still verify. Entries after the anchor are fine: it is written second. */
export function inspect(rows: readonly Row[], { head, gap }: Anchor = {}): Checked {
  const entries: Entry[] = [];
  for (const [i, r] of rows.entries()) {
    const e = { seq: Number(r.seq), ref: r.ref, category: r.category_id, outcome: r.outcome, approvedAt: Number(r.approved_at), approvedBy: r.approved_by, prevHash: r.prev_hash };
    if (e.seq !== i + 1 || e.prevHash !== (entries.at(-1)?.hash ?? START) || digest(e, r.body) !== r.hash) return { entries, tamperedAt: i + 1 };
    entries.push({ ...e, hash: r.hash, body: JSON.parse(r.body) as Body });
  }
  const lost = head && entries[head.seq - 1]?.hash !== head.hash ? head : undefined;
  const after = [...(lost ? [Math.min(lost.seq - 1, entries.length)] : []), ...(gap === undefined ? [] : [gap])];
  return { entries, ...(after.length ? { missingAfter: Math.min(...after) } : {}), ...(lost ? { lost } : {}) };
}
/** Throws if an entry was changed or the chain is broken: nothing can be checked or sent against a pool that was edited.
 *  A missing anchored entry does not throw. An approval that is still running while the demo is reset can cause that too,
 *  so people are warned and can go on. */
function unbroken(c: Checked): Checked {
  if (c.tamperedAt !== undefined) throw new Plain(`PARITY ledger check failed at entry ${c.tamperedAt}. No answer can be sent until this is fixed.`);
  return c;
}
export const verify = (rows: readonly Row[]): Entry[] => unbroken(inspect(rows)).entries;
export const loadRows = () => query<Row>('SELECT * FROM ledger ORDER BY seq');
export async function loadAnchor(): Promise<Anchor> {
  if (!(await tableExists('ledger_head'))) return {}; // sites set up before this table existed
  const rows = await query<Head & { id: number }>('SELECT id, seq, hash FROM ledger_head'), [head, gap] = [1, 2].map((id) => rows.find((r) => Number(r.id) === id));
  return { ...(head ? { head: { seq: Number(head.seq), hash: head.hash } } : {}), ...(gap ? { gap: Number(gap.seq) } : {}) };
}
/** The anchor is read first. An approval stored in between then only adds rows after it. */
export async function load(): Promise<[Row[], Anchor]> { const anchor = await loadAnchor(); return [await loadRows(), anchor]; }
export const loadChecked = async (): Promise<Checked> => unbroken(inspect(...(await load())));
export const loadLedger = async (): Promise<Entry[]> => (await loadChecked()).entries;

/** For a new ledger: replaces whatever an approval that was still running may have left here. */
export async function startHead(h: Head): Promise<void> {
  await change('INSERT INTO ledger_head (id, seq, hash) VALUES (1, ?, ?) ON DUPLICATE KEY UPDATE seq = VALUES(seq), hash = VALUES(hash)', h.seq, h.hash);
}
/** Before a new entry covers the gap: keep the place where it was first noticed, and let the anchor start again at the new entry. */
export async function keepGap({ lost, missingAfter }: Checked): Promise<void> {
  if (!lost) return;
  await change('INSERT IGNORE INTO ledger_head VALUES (2, ?, ?)', missingAfter!, lost.hash);
  await change('DELETE FROM ledger_head WHERE id = 1 AND hash = ?', lost.hash);
}
/** Only ever moves forward, so two approvals that overlap cannot put it back. */
export async function storeHead(h: Head): Promise<void> {
  await createTable('ledger_head');
  if ((await change('UPDATE ledger_head SET seq = ?, hash = ? WHERE id = 1 AND seq < ?', h.seq, h.hash, h.seq)) === 0) await change('INSERT IGNORE INTO ledger_head VALUES (1, ?, ?)', h.seq, h.hash);
}

// --- What the Ledger view shows ---------------------------------------------------------------------
export interface Report { ok: boolean; text: string; note?: string }
export function report(c: Checked): Report {
  if (c.tamperedAt !== undefined) return { ok: false, text: `Tamper detected at entry ${c.tamperedAt}.` };
  if (c.missingAfter !== undefined) return { ok: false, text: `Newest entries missing after entry ${c.missingAfter}.` };
  return { ok: true, text: `Ledger verified: ${c.entries.length} entries, chain intact.` };
}
export async function verifyLedger(): Promise<Report> {
  const [rows, anchor] = await load(), c = inspect(rows, anchor), r = report(c), last = c.entries.at(-1);
  if (!r.ok || !last || anchor.head?.seq === last.seq) return r;
  await storeHead(last);
  return anchor.head ? r : { ...r, note: 'There was no head anchor yet. It is set now, so the next check can also find missing newest entries.' };
}
/** A copy in memory with one byte of one entry changed: the last digit in the body of the middle entry. */
export function oneByteOff(rows: readonly Row[]): Row[] {
  const copy = rows.map((r) => ({ ...r })), one = copy[Math.floor(copy.length / 2)];
  if (one) one.body = one.body.replace(/\d(?=\D*$)/, (d) => String((Number(d) + 1) % 10));
  return copy;
}
/** Runs the same check on that copy. It only reads the ledger. */
export async function testTamperCheck(): Promise<Report> {
  const [rows, anchor] = await load(), real = report(inspect(rows, anchor));
  if (!real.ok || rows.length === 0) return real; // a real problem is never hidden behind the test
  const at = inspect(oneByteOff(rows), anchor).tamperedAt;
  if (at === undefined) throw new Error('the changed copy passed the check');
  return { ok: true, text: `Tamper detected at entry ${at} (test copy; the real ledger was not changed).` };
}

// --- Adding an entry ----------------------------------------------------------------------------------
/** Decide, then store. If another approval was stored in between, it is now in the pool: decide again against it. */
export async function commit(decideNow: () => Promise<Entry>, store: (e: Entry) => Promise<boolean>): Promise<Entry> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const entry = await decideNow();
    if (await store(entry)) return entry;
  }
  throw new Plain('Other answers were approved at the same time. Try again.');
}
/** Returns false if another approval took this position first; the caller must decide again. */
export async function append(e: Entry): Promise<boolean> {
  try {
    await change('INSERT INTO ledger VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', ...toRow(e));
  } catch (err: any) {
    if (/duplicate/i.test(`${err?.code} ${err?.message} ${err?.context?.debug?.message ?? ''} ${JSON.stringify(err?.context ?? {})}`)) return false;
    throw err;
  }
  // The entry first, then the anchor: so the anchor never names an entry that was not stored. Forge SQL has no transactions. If this second write fails, the entry stands and the next approval or check moves the anchor.
  await storeHead(e).catch((err) => console.error(`PARITY ledger anchor: ${err?.message}`));
  return true;
}
