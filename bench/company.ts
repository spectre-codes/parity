// Synthetic companies of any size, day by day. The rules, rates and random generator are those of sim/world.ts.
// simulate() there is fixed to 24 categories and keeps a copy of the whole company for every day, so the
// minimum is copied here with two changes: the number of categories grows with the company, and only today is kept.
import type { Category, Member } from '../engine/answers.ts';
import { RATES, rng } from '../sim/world.ts';

/** One category per 12.5 workers: the ratio of the 300-worker company in sim/world.ts (24 categories). */
export const WORKERS_PER_CATEGORY = 12.5;
const FAMILIES: [name: string, weight: number, women: number][] = [
  ['Engineering', 0.3, 0.25], ['Operations', 0.22, 0.4], ['Sales', 0.18, 0.45],
  ['Support', 0.14, 0.65], ['Finance', 0.09, 0.55], ['HR', 0.07, 0.72],
];
const LEVELS = [0.35, 0.35, 0.2, 0.1];

interface Cat extends Category { size: number; women: number }
function categoriesFor(size: number, perCategory: number): Cat[] {
  const n = Math.max(1, Math.round(size / perCategory / LEVELS.length));
  const fams = Array.from({ length: n }, (_, i) => { const [f, w, women] = FAMILIES[i % FAMILIES.length]!, family = `${f}${i < FAMILIES.length ? '' : ` ${Math.floor(i / FAMILIES.length) + 1}`}`; return { family, w, women }; });
  const total = fams.reduce((s, f) => s + f.w, 0);
  const cats = fams.flatMap((f, i) => LEVELS.map((l, k) => ({ id: `c${i + 1}-${k + 1}`, name: `${f.family} L${k + 1}`, family: f.family, level: k + 1, women: f.women, raw: (size * f.w * l) / total })));
  const out = cats.map(({ raw, ...c }) => ({ ...c, raw, size: Math.floor(raw) }));
  let left = size - out.reduce((s, c) => s + c.size, 0);
  for (const c of [...out].sort((a, b) => (b.raw % 1) - (a.raw % 1))) if (left-- > 0) c.size++;
  return out.map(({ raw, ...c }) => c);
}

export class Company {
  day = 0;
  readonly cats: Category[];
  private readonly full: Map<string, Cat>;
  private readonly state = new Map<string, Member>();
  private readonly R: () => number;
  private readonly P: () => number;
  private vacancies: { day: number; cat: string }[] = [];
  private next = 1;
  /** The last day on which someone joined, left or got another pay version, per category. */
  readonly changed = new Map<string, number>();

  constructor(size: number, seed: number, perCategory = WORKERS_PER_CATEGORY) {
    this.R = rng(seed * 7919 + size); this.P = rng(seed * 104729 + 13);
    const cats = categoriesFor(size, perCategory);
    this.full = new Map(cats.map((c) => [c.id, c]));
    this.cats = cats.map(({ id, name, family, level }) => ({ id, name, family, level }));
    for (const c of cats) for (let i = 0; i < c.size; i++) this.hire(c);
  }
  /** What loadMembers() in server/answers.ts gives decide(): current workers with their current pay version. */
  members(): Member[] { return [...this.state.values()]; }

  private hire(c: Cat): void {
    const worker = `w${this.next++}`, base = 30000 * 1.28 ** (c.level - 1) * (c.family.startsWith('Engineering') ? 1.25 : 1);
    this.state.set(worker, { worker, version: 1, sex: this.R() < c.women ? 'F' : 'M', category: c.id, cents: Math.round(base * (0.85 + 0.3 * this.P())) * 100 });
    this.changed.set(c.id, this.day);
  }
  private raised = (m: Member, pct: number): Member => ({ ...m, version: m.version + 1, cents: Math.round((m.cents * (1 + pct)) / 100) * 100 });

  /** One day, as in simulate(). The general raise comes back every 360 days. */
  step(): void {
    const { R, P } = this, day = ++this.day, raiseDay = day % RATES.days === RATES.raiseDay;
    for (const v of this.vacancies) if (v.day === day) this.hire(this.full.get(v.cat)!);
    this.vacancies = this.vacancies.filter((v) => v.day > day);
    const pLeave = RATES.leavePerYear / RATES.days, pMove = RATES.movePerYear / RATES.days;
    for (const [w, m] of [...this.state]) {
      if (R() < pLeave) {
        this.state.delete(w);
        this.changed.set(m.category, day);
        const [lo, hi] = RATES.refillLagDays;
        this.vacancies.push({ day: day + lo + Math.floor(R() * (hi - lo + 1)), cat: m.category });
        continue;
      }
      if (R() < pMove) {
        const family = m.category.split('-')[0], level = this.full.get(m.category)!.level, up = `${family}-${level + 1}`, down = `${family}-${level - 1}`;
        const to = [R() < 0.8 ? up : down, up, down].find((k) => this.full.has(k))!;
        const changed = R() < RATES.moveWithPayChange, bump = 0.04 + 0.08 * P();
        this.state.set(w, { ...(changed ? this.raised(m, bump) : m), category: to });
        this.changed.set(m.category, day).set(to, day);
      }
      if (raiseDay) {
        const yes = R() < RATES.raiseShare, pct = 0.01 + 0.04 * P();
        if (yes) { const cur = this.state.get(w)!; this.state.set(w, this.raised(cur, pct)); this.changed.set(cur.category, day); }
      }
    }
  }
}
