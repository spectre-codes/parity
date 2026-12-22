import assert from 'node:assert/strict';
import { test } from 'node:test';
import { indicators } from '../engine/indicators.ts';

const s = (sex: 'F' | 'M', ...pay: number[]) => pay.map((cents) => ({ sex, cents }));
const near = (a: number | null, b: number) => assert.ok(Math.abs(a! - b) < 1e-12, `${a} is not ${b}`);

test('(a), (c) and (f), worked by hand', () => {
  const r = indicators([...s('F', 10, 20, 30, 60), ...s('M', 20, 40, 50, 90)]);
  near(r.gap, (50 - 30) / 50);
  near(r.medianGap, (45 - 25) / 45);
  // Ranked: F10 F20=M20 F30 | M40 M50 F60 M90. Pairs: 10,20 | 20,30 | 40,50 | 60,90. The tie at 20 is shared.
  assert.deepEqual(r.quartiles.map((q) => q.women), [0.75, 0.75, 0, 0.5]);
});

test('ties do not depend on order, and bands stay equal when the headcount does not divide by four', () => {
  const staff = [...s('F', 10, 10, 10), ...s('M', 10, 10, 10, 10)];
  for (const list of [staff, staff.toReversed()]) indicators(list).quartiles.forEach((q) => near(q.women, 3 / 7));
  assert.equal(indicators(s('F', 10)).gap, null);
});
