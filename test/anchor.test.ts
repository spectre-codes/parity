// Nothing but a changed entry may stop the next approval. Each test runs one path and then approves a real request.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { fail, log } from './fake-sql.ts'; // first: it takes the place of @forge/sql for everything loaded below
const { change, dropTables, insertAll, isSeeded, query } = await import('../server/db.ts');
const { loadAnchor, loadRows, storeHead, verifyLedger } = await import('../server/ledger.ts');
const { approve, checkIssue, ledgerView, review } = await import('../server/answers.ts');
const { seedData } = await import('../server/seed.ts');

const NOW = Date.UTC(2026, 11, 20);
const OK = (n: number) => ({ ok: true, text: `Ledger verified: ${n} entries, chain intact.` });
const gapAfter = (n: number) => ({ ok: false, text: `Newest entries missing after entry ${n}.` });
/** A new request in a category whose exact averages are safe. */
const ask = async (key: string) => {
  const [w] = await query<{ id: string }>("SELECT id FROM worker WHERE category_id = 'administration-1' AND left_at IS NULL ORDER BY id");
  await insertAll('request', [[key, w!.id, 'administration-1', 'MT', NOW, NOW, null, 1]]);
};
const approveNew = async (key: string) => { await ask(key); return (await approve(key, 'exact', 'hr')).seq; };
const tableChanges = () => log.filter((q) => /^(CREATE|DROP)/.test(q)).length;
/** The server logs failures it survives. They are expected here. */
const quiet = async <T>(f: () => Promise<T>) => { const e = console.error; console.error = () => undefined; try { return await f(); } finally { console.error = e; } };
beforeEach(() => seedData(NOW));

test('path 1, reset the demo: ledger and anchor start again together, the first approval works', async () => {
  assert.deepEqual([await approveNew('A'), await approveNew('B')], [5, 6]);
  await seedData(NOW + 1);
  assert.deepEqual((await loadAnchor()).head, { seq: 4, hash: (await loadRows())[3]!.hash });
  assert.equal(await approveNew('C'), 5);
  assert.deepEqual(await verifyLedger(), OK(5));
});

test('path 2, remove the demo and load it again: the first approval works, within 25 table changes', async () => {
  await approveNew('A');
  log.length = 0;
  await dropTables();
  assert.equal(await isSeeded(), false);
  await seedData(NOW + 1);
  assert.ok(tableChanges() <= 25, `${tableChanges()} table changes`);
  assert.equal(await approveNew('B'), 5);
  assert.deepEqual(await verifyLedger(), OK(5));
});

test('path 3, two approvals at once: one is decided again, the anchor names the newest stored entry', async () => {
  await ask('A'); await ask('B');
  log.length = 0;
  const both = await Promise.all([approve('A', 'exact', 'hr'), approve('B', 'exact', 'hr')]);
  assert.equal(log.filter((q) => q.startsWith('INSERT INTO ledger ')).length, 3); // both took place 5, one tried again
  assert.deepEqual(both.map((x) => x.seq).sort(), [5, 6]);
  assert.deepEqual((await loadAnchor()).head, { seq: 6, hash: (await loadRows())[5]!.hash });
  assert.equal(await approveNew('C'), 7);
  assert.deepEqual(await verifyLedger(), OK(7));
});

test('path 3, the anchor write fails after the entry is stored: the approval stands and the next one catches up', async () => {
  log.length = 0;
  fail.on = /^(UPDATE|INSERT).*ledger_head/;
  try { assert.equal(await quiet(() => approveNew('A')), 5); } finally { fail.on = undefined; }
  const order = log.filter((q) => /^(INSERT INTO ledger |UPDATE ledger_head)/.test(q)).map((q) => q.split(' ')[0]);
  assert.deepEqual(order, ['INSERT', 'UPDATE']); // the entry first, then the anchor
  assert.equal((await loadAnchor()).head!.seq, 4); // one entry behind
  assert.equal(await approveNew('B'), 6);
  assert.equal((await loadAnchor()).head!.seq, 6);
  assert.deepEqual(await verifyLedger(), OK(6));
});

test('path 3, the entry itself is not stored: the anchor does not move', async () => {
  const before = await loadAnchor();
  fail.on = /^INSERT INTO ledger /;
  try { await assert.rejects(approveNew('A')); } finally { fail.on = undefined; }
  assert.deepEqual(await loadAnchor(), before);
  assert.equal((await approve('A', 'exact', 'hr')).seq, 5);
});

test('path 4, a site set up before the anchor existed: the first approval works and sets it', async () => {
  await change('DROP TABLE ledger_head');
  assert.equal(await approveNew('A'), 5);
  assert.deepEqual((await loadAnchor()).head, { seq: 5, hash: (await loadRows())[4]!.hash });
  assert.deepEqual(await verifyLedger(), OK(5));
});

test('path 5, an approval that is still running during a reset leaves its anchor: a warning, and approving works', async () => {
  await approveNew('A');
  const late = (await loadAnchor()).head!;
  await seedData(NOW + 1);
  await storeHead(late); // the old approval writes its anchor into the new ledger
  assert.deepEqual(await verifyLedger(), gapAfter(4));
  assert.equal(await approveNew('B'), 5);
});

test('missing newest entries: shown everywhere, hidden by nothing, and approving works', async () => {
  await approveNew('A'); await approveNew('B');
  await change('DELETE FROM ledger WHERE seq > 4');
  const { text } = gapAfter(4);
  await ask('C');
  assert.equal((await review('C') as any).ledgerProblem, text);
  assert.equal((await ledgerView() as any).problem, text);
  assert.equal((await approve('C', 'exact', 'hr')).seq, 5);
  assert.equal(await checkIssue('C'), undefined); // the workflow check lets the answer out too
  for (const key of ['D', 'E', 'F']) await approveNew(key); // more entries than were lost
  assert.deepEqual(await verifyLedger(), gapAfter(4));
  assert.equal((await review('F') as any).ledgerProblem, text);
  assert.deepEqual(await loadAnchor(), { head: { seq: 8, hash: (await loadRows())[7]!.hash }, gap: 4 }); // and the new entries are anchored again
  await seedData(NOW + 1);
  assert.deepEqual(await verifyLedger(), OK(4));
});

test('a changed entry still stops approvals', async () => {
  await change("UPDATE ledger SET approved_by = 'x' WHERE seq = 2");
  await assert.rejects(approveNew('A'), /failed at entry 2\. No answer can be sent/);
});
