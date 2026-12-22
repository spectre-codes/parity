import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { Firewall, type PayVar, type Release } from '../engine/firewall.ts';
import { BRIEF_POLICY, runParity } from '../sim/policies.ts';
import { rng, simulate } from '../sim/world.ts';

const p = (s: string): PayVar => { const [worker, version] = s.split('#'); return { worker: worker!, version: Number(version ?? 1) }; };
const rel = (id: string, ...who: string[]): Release => ({ id, group: who.map(p) });

test('named cases', () => {
  assert.equal(new Firewall().submit([rel('A', 'x')]).status, 'BLOCKED'); // group of 1
  const two = new Firewall().submit([rel('A', 'me', 'other')]); // either one knows the other
  assert.equal(two.status, 'BLOCKED');
  assert.equal(two.status === 'BLOCKED' && two.proof.exposure.kind, 'single-worker');

  // Join/leave with unchanged pay: A - B = the leaver. The proof must say exactly that.
  const fw = new Firewall();
  assert.equal(fw.submit([rel('A', 'a', 'b', 'c', 'd', 'e', 'maria')]).status, 'SAFE');
  const left = fw.submit([rel('B', 'a', 'b', 'c', 'd', 'e')]);
  assert.ok(left.status === 'BLOCKED');
  assert.deepEqual(left.proof.exposure, { kind: 'direct', exposed: p('maria') });
  assert.deepEqual(left.proof.releases.map((r) => [r.id, Number(r.coef.n)]).sort(), [['A', 1], ['B', -1]]);

  // Everyone else got a raise in between: new variables, no leak.
  assert.equal(fw.submit([rel('C', 'a#2', 'b#2', 'c#2', 'd#2', 'e#2')]).status, 'SAFE');
  // A blocked answer sent only to the representatives never joined the pool.
  assert.equal(fw.audit().length, 0);
  assert.equal(fw.submit([rel('A again', 'a', 'b', 'c', 'd', 'e', 'maria')]).status, 'SAFE');
  // One worker using two of their own pay versions: (a1+b+c) and (a2+b) give c from a's pay.
  const multi = new Firewall();
  assert.equal(multi.submit([rel('A', 'a', 'b', 'c', 'd')]).status, 'SAFE');
  const m = multi.submit([rel('B', 'a#2', 'b', 'c')]);
  assert.ok(m.status === 'BLOCKED' && m.proof.exposure.attacker === 'a' && m.proof.ownPay.length === 2);
});

test('team of 7 then 5, unchanged pay', () => {
  const fw = new Firewall(), five = ['a', 'b', 'c', 'd', 'e'];
  assert.equal(fw.submit([rel('seven', ...five, 'x', 'y')]).status, 'SAFE');
  // The difference is x + y: each of the two knows their own pay, so each learns the other's.
  const v = fw.submit([rel('five', ...five)]);
  assert.ok(v.status === 'BLOCKED');
  assert.deepEqual(v.exposures.map((e) => [e.kind, e.attacker, e.exposed.worker]).sort(), [['single-worker', 'x', 'y'], ['single-worker', 'y', 'x']]);
});

test('4-query chain Q1+Q2-Q3-Q4 = 2*w0', () => {
  const [A, B, C, D] = ['a', 'b', 'c', 'd'].map((g) => [1, 2, 3].map((i) => g + i)) as [string[], string[], string[], string[]], fw = new Firewall();
  assert.equal(fw.submit([rel('Q1', 'w0', ...A, ...B)]).status, 'SAFE');
  assert.equal(fw.submit([rel('Q2', 'w0', ...C, ...D)]).status, 'SAFE');
  assert.equal(fw.submit([rel('Q3', ...A, ...C)]).status, 'SAFE');
  const v = fw.submit([rel('Q4', ...B, ...D)]);
  assert.ok(v.status === 'BLOCKED');
  assert.deepEqual(v.proof.exposure, { kind: 'direct', exposed: p('w0') });
  assert.deepEqual(v.proof.releases.map((r) => [r.id, `${r.coef.n}/${r.coef.d}`]).sort(), [['Q1', '1/2'], ['Q2', '1/2'], ['Q3', '-1/2'], ['Q4', '-1/2']]);
});

test('verdicts do not change when salaries do', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const one = simulate(60, seed, 1), two = simulate(60, seed, 2);
    assert.notDeepEqual([...one.pay.values()], [...two.pay.values()]);
    assert.deepEqual(runParity(one, BRIEF_POLICY).steps, runParity(two, BRIEF_POLICY).steps);
  }
});

test('attack search: independent Python checker agrees on every step', () => {
  const lines: string[] = [];
  for (let seed = 1; seed <= 2000; seed++) {
    const R = rng(seed), pick = (n: number) => Math.floor(R() * n);
    const version = Array.from({ length: 5 + pick(8) }, () => 1);
    const fw = new Firewall(), steps: { groups: string[][]; safe: boolean }[] = [];
    let groups: number[][] = [[]];
    for (let s = 0; s < 20; s++) {
      if (R() < 0.3) version[pick(version.length)]!++;
      const base = new Set(R() < 0.5 ? groups[pick(groups.length)] : version.keys().filter(() => R() < 0.6));
      for (let i = 0; i <= pick(2); i++) { const w = pick(version.length); if (!base.delete(w)) base.add(w); }
      const all = [...base], cut = R() < 0.3 ? pick(all.length + 1) : all.length; // sometimes two groups at once
      const answer = [all.slice(0, cut), all.slice(cut)].filter((g) => g.length > 0);
      if (answer.length === 0) continue;
      const vars = answer.map((g) => g.map((w) => `w${w}#${version[w]}`));
      const safe = fw.submit(vars.map((g, i) => rel(`s${s}.${i}`, ...g))).status === 'SAFE';
      steps.push({ groups: vars, safe });
      if (safe) groups = [...groups, ...answer];
    }
    lines.push(JSON.stringify({ mode: 'steps', steps }));
  }
  const r = spawnSync('python3', ['-I', 'sim/checker.py'], { input: lines.join('\n'), encoding: 'utf8' });
  console.log(r.stdout.trim(), r.stderr.trim().slice(0, 300));
  assert.equal(r.status, 0);
});
