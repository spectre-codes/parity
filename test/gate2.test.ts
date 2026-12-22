import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { CHECKER, RESULTS, RUN } from '../ui/src/gate2.ts';

test('every number on the hero screen is in the measured results', () => {
  const doc = readFileSync('docs/GATE2_RESULTS.md', 'utf8'), has = (s: string) => assert.ok(doc.includes(s), `missing: ${s}`);
  for (const c of RESULTS) {
    for (const n of c.naive) has(`| ${c.workers} | ${RUN.ask} | ${n.k} | ${n.answered} | ${n.leaking} | ${n.mean} (${n.max}) |`);
    has(`${c.parity.exact} / ${c.parity.repeated} / ${c.parity.coarser} / ${c.parity.route}%`);
  }
  const row = doc.split('\n').find((l) => l.startsWith('| repeat up to 90 days'))!; // last column: exposed workers
  assert.match(row, /\| 0 \|$/);
  has('200 random companies of 60 workers, 40 of 300');
  has(`${CHECKER.sequences} random sequences, ${CHECKER.decisions} decisions`);
  has('0 disagreements, 0 leaks');
});
