// Synthetic company and a 12-month timeline (12 x 30 days). Every rate here is an ASSUMPTION, fixed
// before the first run. Pay amounts use their own random stream so they can change while
// memberships stay identical.
import type { PayVar } from '../engine/firewall.ts';

export const RATES = {
  days: 360,
  leavePerYear: 0.15,
  refillLagDays: [15, 60] as const,
  movePerYear: 0.05, // to an adjacent level, 80% upwards
  moveWithPayChange: 0.5,
  raiseDay: 181, // month 7
  raiseShare: 0.85,
  requestsPerMonth: 0.05, // share of workers asking each month
};
export type Rates = typeof RATES;

export interface Category { family: string; level: number; size: number; women: number }
export interface Member { v: PayVar; sex: 'F' | 'M'; cat: string }
export interface World {
  categories: Map<string, Category>;
  requests: { day: number; worker: string }[];
  /** Company state at the end of each day; index 0 is the start. */
  states: Map<string, Member>[];
  pay: Map<string, number>; // `${worker}#${version}` -> gross annual FTE pay, whole euros
}

export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const key = (f: string, l: number) => `${f} L${l}`;

export function company(size: 60 | 300): Category[] {
  if (size === 60) {
    const rows: [string, number, number[]][] = [
      ['Engineering', 0.25, [5, 8, 4]],
      ['Operations', 0.4, [10, 6, 2]],
      ['Sales', 0.45, [6, 5, 2]],
      ['Support', 0.65, [7, 3, 2]],
    ];
    return rows.flatMap(([family, women, sizes]) => sizes.map((s, i) => ({ family, level: i + 1, size: s, women })));
  }
  const fams: [string, number, number][] = [
    ['Engineering', 0.3, 0.25], ['Operations', 0.22, 0.4], ['Sales', 0.18, 0.45],
    ['Support', 0.14, 0.65], ['Finance', 0.09, 0.55], ['HR', 0.07, 0.72],
  ];
  const levels = [0.35, 0.35, 0.2, 0.1];
  const cats = fams.flatMap(([family, w, women]) => levels.map((l, i) => ({ family, level: i + 1, raw: size * w * l, women })));
  const out = cats.map((c) => ({ ...c, size: Math.floor(c.raw) }));
  let left = size - out.reduce((s, c) => s + c.size, 0);
  for (const c of [...out].sort((a, b) => (b.raw % 1) - (a.raw % 1))) if (left-- > 0) c.size++;
  return out.map(({ family, level, size: s, women }) => ({ family, level, size: s, women }));
}

export function simulate(size: 60 | 300, seed: number, paySeed = seed, rates: Rates = RATES): World {
  const R = rng(seed * 7919 + size), P = rng(paySeed * 104729 + 13);
  const categories = new Map(company(size).map((c) => [key(c.family, c.level), c]));
  const state = new Map<string, Member>(), pay = new Map<string, number>();
  let next = 1;
  const base = (c: Category) => 30000 * 1.28 ** (c.level - 1) * (c.family === 'Engineering' ? 1.25 : 1);
  const setPay = (v: PayVar, amount: number) => pay.set(`${v.worker}#${v.version}`, Math.round(amount));
  const payOf = (v: PayVar) => pay.get(`${v.worker}#${v.version}`)!;
  const hire = (cat: string) => {
    const c = categories.get(cat)!;
    const v = { worker: `w${next++}`, version: 1 };
    state.set(v.worker, { v, sex: R() < c.women ? 'F' : 'M', cat });
    setPay(v, base(c) * (0.85 + 0.3 * P()));
  };
  for (const [cat, c] of categories) for (let i = 0; i < c.size; i++) hire(cat);

  const states = [new Map(state)], requests: World['requests'] = [], vacancies: { day: number; cat: string }[] = [];
  const pLeave = rates.leavePerYear / rates.days, pMove = rates.movePerYear / rates.days, pAsk = rates.requestsPerMonth / 30;
  for (let day = 1; day <= rates.days; day++) {
    for (const vac of vacancies.filter((x) => x.day === day)) hire(vac.cat);
    for (const [w, m] of [...state]) {
      if (R() < pLeave) {
        state.delete(w);
        const [lo, hi] = rates.refillLagDays;
        vacancies.push({ day: day + lo + Math.floor(R() * (hi - lo + 1)), cat: m.cat });
        continue;
      }
      if (R() < pMove) {
        const c = categories.get(m.cat)!, up = key(c.family, c.level + 1), down = key(c.family, c.level - 1);
        const to = [R() < 0.8 ? up : down, up, down].find((k) => categories.has(k))!;
        const changed = R() < rates.moveWithPayChange, bump = 0.04 + 0.08 * P();
        const v = changed ? { worker: w, version: m.v.version + 1 } : m.v;
        if (changed) setPay(v, payOf(m.v) * (1 + bump));
        state.set(w, { ...m, v, cat: to });
      }
      if (day === rates.raiseDay) {
        const raised = R() < rates.raiseShare, pct = 0.01 + 0.04 * P();
        if (raised) {
          const cur = state.get(w)!, v = { worker: w, version: cur.v.version + 1 };
          setPay(v, payOf(cur.v) * (1 + pct));
          state.set(w, { ...cur, v });
        }
      }
    }
    states.push(new Map(state));
    for (const w of state.keys()) if (R() < pAsk) requests.push({ day, worker: w });
  }
  return { categories, requests, states, pay };
}

/** Same family, next level up, then next level down. */
export function neighbours(world: World, cat: string): string[] {
  const c = world.categories.get(cat)!;
  return [key(c.family, c.level + 1), key(c.family, c.level - 1)].filter((k) => world.categories.has(k));
}
