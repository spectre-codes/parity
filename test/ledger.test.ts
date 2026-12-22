import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { log } from './fake-sql.ts'; // first: it takes the place of @forge/sql for everything loaded below
const { change, getSetting, query, setSetting } = await import('../server/db.ts');
const { append, chain, inspect, loadLedger, loadRows, oneByteOff, storeHead, testTamperCheck, toRow, verifyLedger } = await import('../server/ledger.ts');
const { seedData } = await import('../server/seed.ts');
const { clearReps, currentReps } = await import('../server/reps.ts');

const NOW = Date.UTC(2026, 11, 20);
const OK = (n: number) => ({ ok: true, text: `Ledger verified: ${n} entries, chain intact.` });
const head = async () => (await query<{ seq: number; hash: string }>('SELECT seq, hash FROM ledger_head'))[0];
const add = async (ref: string) => {
  const last = (await loadLedger()).at(-1)!, e = chain(last, { ref, category: 'care-2', outcome: 'repeat', body: last.body, approvedAt: NOW, approvedBy: 'hr' });
  assert.equal(await append(e), true);
  return e;
};
beforeEach(() => seedData(NOW));

test('verify walks the whole chain and names the entry that was changed', async () => {
  assert.deepEqual(await verifyLedger(), OK(4));
  for (const [seq, edit] of [[1, "approved_by = 'x'"], [2, "body = REPLACE(body, 'mean', 'Mean')"], [3, 'approved_at = approved_at + 1'], [4, "outcome = 'coarser'"]] as const) {
    await seedData(NOW);
    await change(`UPDATE ledger SET ${edit} WHERE seq = ${seq}`);
    assert.deepEqual(await verifyLedger(), { ok: false, text: `Tamper detected at entry ${seq}.` });
    await assert.rejects(loadLedger(), new RegExp(`failed at entry ${seq}\\.`));
  }
  await seedData(NOW);
  await change('DELETE FROM ledger WHERE seq = 2'); // an entry missing in the middle
  assert.deepEqual(await verifyLedger(), { ok: false, text: 'Tamper detected at entry 2.' });
});

test('the head anchor follows every approval, and missing newest entries are noticed', async () => {
  assert.equal((await head())!.seq, 4);
  const five = await add('A'), six = await add('B');
  assert.deepEqual(await head(), { seq: 6, hash: six.hash });
  await storeHead(five); // a slower approval writes its anchor late
  assert.deepEqual(await head(), { seq: 6, hash: six.hash });
  assert.deepEqual(await verifyLedger(), OK(6));

  await change('DELETE FROM ledger WHERE seq > 4');
  assert.deepEqual(await verifyLedger(), { ok: false, text: 'Newest entries missing after entry 4.' });
  await change('DELETE FROM ledger');
  assert.deepEqual(await verifyLedger(), { ok: false, text: 'Newest entries missing after entry 0.' });
});

test('a newest entry replaced by another one with a correct hash is not the anchored one', async () => {
  const last = await add('A'), rows = await loadRows(), prev = inspect(rows.slice(0, 4)).entries.at(-1);
  const forged = toRow(chain(prev, { ...last, approvedBy: 'someone else' }));
  await change('DELETE FROM ledger WHERE seq = 5');
  await change('INSERT INTO ledger VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', ...forged);
  assert.deepEqual(await verifyLedger(), { ok: false, text: 'Newest entries missing after entry 4.' });
});

test('a ledger from before the anchor, and an anchor that was left behind', async () => {
  await change('DROP TABLE ledger_head');
  const first = await verifyLedger();
  assert.equal(first.text, OK(4).text);
  assert.match(first.note!, /no head anchor yet/);
  assert.deepEqual(await verifyLedger(), OK(4));
  const five = await add('A');
  await change('UPDATE ledger_head SET seq = 4, hash = ? WHERE id = 1', (await loadRows())[3]!.hash); // the second write of an approval failed
  assert.deepEqual(await verifyLedger(), OK(5));
  assert.deepEqual(await head(), { seq: 5, hash: five.hash });
});

test('the tamper test changes one byte of a copy and never writes', async () => {
  const before = await loadRows(), anchor = await head();
  log.length = 0;
  assert.deepEqual(await testTamperCheck(), { ok: true, text: 'Tamper detected at entry 3 (test copy; the real ledger was not changed).' });
  assert.ok(log.length > 0 && log.every((q) => q.startsWith('SELECT')), log.join('\n'));
  assert.deepEqual([await loadRows(), await head()], [before, anchor]);
  assert.deepEqual(await verifyLedger(), OK(4));

  const bytes = (rows: object[]) => Buffer.from(JSON.stringify(rows)), a = bytes(before), b = bytes(oneByteOff(before.map((r) => Object.freeze({ ...r }))));
  assert.equal(a.length, b.length);
  assert.equal(a.filter((x, i) => x !== b[i]).length, 1);
  await change("UPDATE ledger SET approved_by = 'x' WHERE seq = 2"); // a real problem is reported as one
  assert.deepEqual(await testTamperCheck(), { ok: false, text: 'Tamper detected at entry 2.' });
});

test('clearing the saved team removes that setting only', async () => {
  await setSetting('reps', { role: { id: '1', name: 'Council' } });
  const count = async () => (await query<{ n: number }>('SELECT (SELECT COUNT(*) FROM ledger) + (SELECT COUNT(*) FROM worker) + (SELECT COUNT(*) FROM pay) + (SELECT COUNT(*) FROM category) AS n'))[0]!.n, before = await count();
  await clearReps();
  assert.equal(await currentReps(), null); // approving to the representatives now asks who should receive it
  assert.equal(await getSetting('seeded'), NOW);
  assert.equal(await count(), before);
});
