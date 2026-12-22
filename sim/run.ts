// Gate 2 simulation. Usage: node sim/run.ts <60|300> <seeds> [requestsPerMonth] [policy]
// Prints a JSON summary; writes pools for the Python checker to sim/out/.
import { mkdirSync, writeFileSync } from 'node:fs';
import { Firewall } from '../engine/firewall.ts';
import { QUERY_A, QUERY_B, RECOVERED, WOMEN } from './maria.ts';
import { BRIEF_POLICY, CHOSEN_POLICY, type Options, type Outcome, runNaive, runParity } from './policies.ts';
import { RATES, simulate } from './world.ts';

const size = Number(process.argv[2] ?? 60) as 60 | 300, seeds = Number(process.argv[3] ?? 200);
const rates = { ...RATES, requestsPerMonth: Number(process.argv[4] ?? RATES.requestsPerMonth) };
const pct = (a: number, b: number) => Math.round((1000 * a) / b) / 10;
const quantile = (xs: number[], q: number) => [...xs].sort((a, b) => a - b)[Math.floor(q * (xs.length - 1))]!;

const POLICIES: Record<string, Options> = {
  'as in brief': BRIEF_POLICY,
  'monthly snapshot': { ...BRIEF_POLICY, snapshotDays: 30 },
  'quarterly snapshot': { ...BRIEF_POLICY, snapshotDays: 90 },
  'wait for 3 changes': { ...BRIEF_POLICY, waitForChanges: 3 },
  'reissue last': { ...BRIEF_POLICY, reissueMaxDays: Infinity },
  'monthly + reissue': { ...BRIEF_POLICY, snapshotDays: 30, reissueMaxDays: Infinity },
  'chosen': CHOSEN_POLICY,
};
const only = process.argv[5];

const audits: string[] = [];
const naive = [3, 5, 10].map((k) => ({ k, answered: 0, outsider: [] as number[], colleague: [] as number[] }));
const parity = Object.entries(POLICIES).filter(([name]) => !only || name === only).map(([policy, opt]) => ({
  policy, opt, n: { exact: 0, reissued: 0, coarser: 0, route: 0 } as Record<Outcome, number>, age: [] as number[], exposed: 0,
}));
let requests = 0, tooSmall = 0;
for (let seed = 1; seed <= seeds; seed++) {
  const world = simulate(size, seed, seed, rates);
  requests += world.requests.length;
  if (!only) for (const row of naive) {
    const r = runNaive(world, row.k);
    row.answered += r.answered;
    row.outsider.push(r.outsider.size);
    row.colleague.push(r.colleague.size);
    audits.push(JSON.stringify({ mode: 'audit', pool: r.pool, outsider: r.outsider.size, colleague: r.colleague.size }));
  }
  for (const row of parity) {
    const r = runParity(world, row.opt);
    for (const o of r.outcomes) row.n[o]++;
    row.age.push(...r.ageDays);
    row.exposed += r.exposed;
    if (row.opt === BRIEF_POLICY) tooSmall += r.tooSmall;
    audits.push(JSON.stringify({ mode: 'audit', pool: r.pool, outsider: 0, colleague: 0 }));
  }
}

const fw = new Firewall();
const summary = {
  size, seeds, rates, requests, tooSmallPct: pct(tooSmall, requests),
  naive: naive.map((r) => ({
    k: r.k, answeredPct: pct(r.answered, requests),
    runsWithLeakPct: pct(r.outsider.filter((x) => x > 0).length, seeds),
    exposedToAnyone: { mean: r.outsider.reduce((a, b) => a + b, 0) / seeds, max: Math.max(...r.outsider) },
    exposedToAColleague: { mean: r.colleague.reduce((a, b) => a + b, 0) / seeds, runsPct: pct(r.colleague.filter((x) => x > 0).length, seeds) },
  })),
  parity: parity.map((r) => ({
    policy: r.policy, leaks: r.exposed,
    exact: pct(r.n.exact, requests), reissued: pct(r.n.reissued, requests), coarser: pct(r.n.coarser, requests), route: pct(r.n.route, requests),
    answered: pct(requests - r.n.route, requests), ageDaysP50: quantile(r.age, 0.5), ageDaysP95: quantile(r.age, 0.95),
  })),
  maria: {
    a: QUERY_A.mean, b: QUERY_B.mean, recovered: RECOVERED, actual: WOMEN[0]![1],
    verdicts: [fw.submit([QUERY_A.release]).status, fw.submit([QUERY_B.release]).status],
  },
};
mkdirSync('sim/out', { recursive: true });
const tag = `${size}-${rates.requestsPerMonth}${only ? `-${only}` : ''}`;
writeFileSync(`sim/out/audits-${tag}.jsonl`, audits.join('\n'));
writeFileSync(`sim/out/summary-${tag}.json`, JSON.stringify(summary, null, 2));
console.log(JSON.stringify(summary));
