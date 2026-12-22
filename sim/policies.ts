import { Firewall, type PayVar, type Release } from '../engine/firewall.ts';
import { type World, neighbours } from './world.ts';

export type Outcome = 'exact' | 'reissued' | 'coarser' | 'route';
export interface Options {
  /** Answer from the state at the start of each N-day period; 0 = live state. */
  snapshotDays: number;
  /** If today's answer is blocked, repeat the category's last exact answer, with its as-of date, while it is at most this old; 0 = off. */
  reissueMaxDays: number;
  /** Repeat the last exact answer until this many workers differ from it; 0 = off. */
  waitForChanges: number;
}
export const BRIEF_POLICY: Options = { snapshotDays: 0, reissueMaxDays: 0, waitForChanges: 0 };
/** Chosen by Harvey on 2026-12-19. A repeated answer is labelled "as of <date>". */
export const CHOSEN_POLICY: Options = { ...BRIEF_POLICY, reissueMaxDays: 90 };

export interface Step { groups: string[][]; safe: boolean }
export interface RunResult {
  outcomes: Outcome[];
  /** Requests whose category has a sex group of 1 or 2: no policy with exact averages can answer them. */
  tooSmall: number;
  ageDays: number[]; // age of the data in exact/reissued answers
  steps: Step[];
  pool: string[][];
  exposed: number; // audit of the final pool, must be 0
}

const name = (v: PayVar) => `${v.worker}#${v.version}`;

export function groupsOf(world: World, day: number, cats: string[], id: string): Release[] {
  const f: PayVar[] = [], m: PayVar[] = [];
  for (const x of world.states[day]!.values()) if (cats.includes(x.cat)) (x.sex === 'F' ? f : m).push(x.v);
  return [{ id: `${id}/women`, group: f }, { id: `${id}/men`, group: m }].filter((r) => r.group.length > 0);
}

export function runParity(world: World, opt: Options): RunResult {
  const fw = new Firewall();
  const last = new Map<string, { day: number; answer: Release[] }>();
  const out: RunResult = { outcomes: [], tooSmall: 0, ageDays: [], steps: [], pool: [], exposed: 0 };
  const attempt = (answer: Release[]): boolean => {
    if (answer.length === 0) return false;
    const safe = fw.submit(answer).status === 'SAFE';
    const groups = answer.map((r) => r.group.map(name));
    out.steps.push({ groups, safe });
    if (safe) out.pool.push(...groups);
    return safe;
  };

  world.requests.forEach(({ day, worker }, i) => {
    const asOf = opt.snapshotDays ? Math.floor((day - 1) / opt.snapshotDays) * opt.snapshotDays : day;
    const cat = world.states[day]!.get(worker)!.cat;
    const answer = groupsOf(world, asOf, [cat], `r${i}`);
    if (groupsOf(world, day, [cat], '').some((r) => r.group.length <= 2)) out.tooSmall++;
    const prev = last.get(cat);
    const repeat = () => { out.outcomes.push('reissued'); out.ageDays.push(day - prev!.day); };

    if (opt.waitForChanges && prev) {
      const d = changedWorkers(prev.answer, answer);
      if (d > 0 && d < opt.waitForChanges) return repeat();
    }
    if (attempt(answer)) {
      last.set(cat, { day: asOf, answer });
      out.outcomes.push('exact');
      out.ageDays.push(day - asOf);
      return;
    }
    if (prev && opt.reissueMaxDays && day - prev.day <= opt.reissueMaxDays) return repeat();
    for (const n of neighbours(world, cat)) {
      if (attempt(groupsOf(world, asOf, [cat, n], `r${i}+`))) { out.outcomes.push('coarser'); return; }
    }
    out.outcomes.push('route');
  });
  out.exposed = fw.audit().length;
  return out;
}

function changedWorkers(a: Release[], b: Release[]): number {
  const A = new Set(a.flatMap((r) => r.group.map(name))), B = new Set(b.flatMap((r) => r.group.map(name)));
  const diff = new Set<string>();
  for (const x of A) if (!B.has(x)) diff.add(x.split('#')[0]!);
  for (const x of B) if (!A.has(x)) diff.add(x.split('#')[0]!);
  return diff.size;
}

export interface NaiveResult {
  answered: number; // both sexes released
  outsider: Set<string>; // workers whose pay anyone can compute
  colleague: Set<string>; // workers whose pay anyone, or at least one colleague, can compute
  releases: { day: number; cat: string; release: Release }[];
  pool: string[][];
}

/** Release each sex's mean if that group has at least k people. No memory of earlier answers. */
export function runNaive(world: World, k: number): NaiveResult {
  const fw = new Firewall();
  const out: NaiveResult = { answered: 0, outsider: new Set(), colleague: new Set(), releases: [], pool: [] };
  world.requests.forEach(({ day, worker }, i) => {
    const cat = world.states[day]!.get(worker)!.cat;
    const all = groupsOf(world, day, [cat], `r${i}`), ok = all.filter((r) => r.group.length >= k);
    if (ok.length === all.length) out.answered++;
    fw.forceAdd(ok);
    for (const release of ok) { out.releases.push({ day, cat, release }); out.pool.push(release.group.map(name)); }
  });
  for (const e of fw.audit()) {
    if (e.kind === 'direct') out.outsider.add(e.exposed.worker);
    out.colleague.add(e.exposed.worker);
  }
  return out;
}
