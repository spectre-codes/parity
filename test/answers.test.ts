import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bodyOf, type Category, decide, type Entry, type Member, type Outcome, poolOf, recovered } from '../engine/answers.ts';
import { dueAt } from '../engine/deadline.ts';
import { OPEN } from '../server/company.ts';
import { chain, commit } from '../server/ledger.ts';
import { demoData } from '../server/seed.ts';

const NOW = Date.UTC(2026, 11, 19), d = demoData(NOW);
const run = (category: string, now = NOW, ledger = d.ledger) => decide(ledger, d.members, d.categories, category, now);

test('the demo company shows all four outcomes', () => {
  assert.deepEqual(OPEN.map((o) => run(o.category).recommended), ['route', 'repeat', 'coarser', 'exact']);
  assert.equal(poolOf(d.ledger).audit().length, 0);
});

test('Maria: 6 women became 5, and the proof recovers her pay to the cent', () => {
  const maria = d.workers.find((w) => w.name.startsWith('Maria'))!, x = run('care-2');
  const why = x.exact.why!;
  assert.deepEqual([why.kind, why.exposed.worker, why.alsoExposed], ['direct', maria.id, 0]);
  assert.deepEqual(why.terms.map((t) => [t.seq, t.coef, t.n]), [[2, 1, 6], [null, -1, 5]]);
  assert.equal(recovered(why, () => 0), 4734998); // actual 47,350.00; averages are rounded to cents
  assert.ok(x.coarser.length === 2 && x.coarser.every((c) => c.status === 'BLOCKED'));
  assert.throws(() => bodyOf(x, 'exact'));
});

test('a repeat stops after 90 days, and a routed answer stays out of the pool', () => {
  const day = 86_400_000, asOf = d.ledger[3]!.body.asOf;
  assert.equal(run('operations-1', asOf + 90 * day).recommended, 'repeat');
  assert.notEqual(run('operations-1', asOf + 91 * day).recommended, 'repeat');
  const x = run('care-2');
  const routed = chain(d.ledger.at(-1), { ref: 'T', category: 'care-2', outcome: 'route', body: bodyOf(x, 'route'), approvedAt: NOW, approvedBy: 't' });
  assert.equal(poolOf([...d.ledger, routed]).audit().length, 0);
});

// The ledger here is an array with the same rule as the Forge SQL table: a position can be taken once.
test('two overlapping approvals', async () => {
  const cats: Category[] = [{ id: 'low', name: 'low', family: 'f', level: 1 }, { id: 'high', name: 'high', family: 'f', level: 2 }];
  const members: Member[] = [['a', 'low'], ['b', 'low'], ['c', 'low'], ['d', 'high']].map(([worker, category]) => ({ worker: worker!, category: category!, version: 1, sex: 'F', cents: 1 }));
  const ledger: Entry[] = [], tried: string[] = [];
  let waiting = 2, open!: () => void;
  const bothDecided = new Promise<void>((r) => { open = r; });
  const approval = (ref: string, category: string, outcome: Outcome) => commit(async () => {
    const pool = [...ledger], d = decide(pool, members, cats, category, NOW);
    tried.push(`${ref} on ${pool.length}: ${d.allowed.includes(outcome) ? 'SAFE' : 'BLOCKED'}`);
    return chain(pool.at(-1), { ref, category, outcome, body: bodyOf(d, outcome), approvedAt: NOW, approvedBy: 't' });
  }, async (e) => {
    if (--waiting === 0) open();
    await bothDecided; // neither is stored before both have decided on the empty pool
    if (ledger.some((x) => x.seq === e.seq || x.ref === e.ref)) return false;
    ledger.push(e);
    return true;
  });
  // low = a+b+c and low+high = a+b+c+d. Each is safe alone; together they give d's pay.
  const [first, second] = await Promise.allSettled([approval('first', 'low', 'exact'), approval('second', 'high', 'coarser')]);
  assert.equal(first.status, 'fulfilled');
  assert.equal(second.status, 'rejected');
  assert.deepEqual(tried, ['first on 0: SAFE', 'second on 0: SAFE', 'second on 1: BLOCKED']);
  assert.deepEqual(ledger.map((e) => e.ref), ['first']);
  assert.equal(poolOf(ledger).audit().length, 0);
});

test('deadlines', () => {
  const due = (s: string, c: 'EU' | 'MT') => new Date(dueAt(Date.parse(s), c)).toISOString().slice(0, 10);
  assert.equal(due('2026-12-31', 'EU'), '2027-02-28');
  assert.equal(due('2026-10-19', 'EU'), '2026-12-19');
  assert.equal(due('2026-12-19', 'MT'), '2026-12-27'); // calendar days
});
