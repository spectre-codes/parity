import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decide, type Explanation, recovered } from '../engine/answers.ts';
import { OPEN } from '../server/company.ts';
import { demoData } from '../server/seed.ts';
import { oneLine } from '../ui/src/proof.ts';

const NOW = Date.UTC(2026, 11, 20), d = demoData(NOW);
/** The same fields the server sends to the HR review. */
const why = (w: Explanation) => {
  const pay = (worker: string) => { const p = d.workers.find((x) => x.id === worker)!; return (p.base + p.variable) * 100; };
  return { ...w, exposed: d.workers.find((x) => x.id === w.exposed.worker)!.name, recovered: recovered(w, (v) => pay(v.worker)), actual: pay(w.exposed.worker) };
};
const blocked = (category: string) => why(decide(d.ledger, d.members, d.categories, category, NOW).exact.why!);

test('the HR review shows Maria\'s case in one line, word for word', () => {
  assert.deepEqual(oneLine(blocked('care-2')), {
    equation: '6 × €45,908.33 − 5 × €45,620.00 = €47,349.98',
    proof: 'Proof: 6 × first average − 5 × this average = Maria\'s pay.',
    note: 'The block decision uses only who is in each group. Actual pay is shown to HR from payroll as proof; the 2-cent difference is rounding of the averages.',
  });
});

test('other blocked requests use their own counts, name and rounding', () => {
  const lines = OPEN.filter((o) => o.category !== 'care-2').map((o) => decide(d.ledger, d.members, d.categories, o.category, NOW).exact.why).filter((w) => w).map((w) => oneLine(why(w!)));
  const [left, pair] = lines;
  assert.equal(left!.equation, '7 × €31,682.86 − 6 × €31,560.50 = €32,417.02');
  assert.match(left!.proof!, /^Proof: 7 × first average − 6 × this average = \w+'s pay\.$/);
  assert.equal(lines.length, 2);
  assert.deepEqual(pair, { note: 'The block decision uses only who is in each group.' }); // a colleague's own pay is part of this proof
});

test('someone who joined, and a difference of zero', () => {
  const w = { kind: 'direct', exposed: 'Nina B.', own: [], recovered: 300, actual: 300, terms: [{ seq: null, coef: 1, n: 4, mean: 150 }, { seq: 2, coef: -1, n: 3, mean: 100 }] };
  assert.deepEqual(oneLine(w), { equation: '4 × €1.50 − 3 × €1.00 = €3.00', proof: 'Proof: 4 × this average − 3 × first average = Nina\'s pay.', note: 'The block decision uses only who is in each group. Actual pay is shown to HR from payroll as proof.' });
  assert.equal(oneLine({ ...w, terms: [...w.terms, w.terms[0]!] }).equation, undefined);
});
