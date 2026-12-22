// How long one firewall decision takes as the company and the pool of earlier answers grow. Measures only.
//   node bench/scale.ts              all sizes, then the Python checker; writes bench/results.json
//   node bench/scale.ts case <workers> <answers> [workers per category]
//   node bench/scale.ts check <workers> <decisions> <answers already in the pool>
import { spawn, spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { cpus, totalmem } from 'node:os';
import { getHeapStatistics } from 'node:v8';
import { type Body, type Decision, type Entry, type Member, REPEAT_MAX_DAYS, SEXES, bodyOf, decide, makeBody, neighbours } from '../engine/answers.ts';
import { chain } from '../server/ledger.ts';
import { rng } from '../sim/world.ts';
import { Company, WORKERS_PER_CATEGORY } from './company.ts';

const DAY = 86_400_000, START = Date.UTC(2026, 0, 1), YEAR = 360, SEED = 1, TIMED = 5;
const FORGE_LIMIT_MS = 25_000; // https://developer.atlassian.com/platform/forge/limits-invocation/
const groupKey = (b: Body) => SEXES.map((s) => (b.groups[s] ?? []).map(([w, v]) => `${w}#${v}`).join()).join('|');

/** A company with a ledger. Every verdict comes from decide(), called with the arguments of evaluate() in server/answers.ts. */
class Bench {
  readonly company: Company;
  readonly entries: Entry[] = [];
  readonly proposals = { exact: 0, coarser: 0, repeat: 0, route: 0, same: 0 };
  private readonly R: () => number;
  private readonly published = new Set<string>();
  private members: Member[];

  constructor(size: number, perCategory: number) { this.company = new Company(size, SEED, perCategory); this.R = rng(SEED * 31 + size); this.members = this.company.members(); }
  get now(): number { return START + this.company.day * DAY; }
  nextDay(): void { this.company.step(); this.members = this.company.members(); }
  /** As in the app, the category comes from the worker who asks. */
  category(): string { return this.members[Math.floor(this.R() * this.members.length)]!.category; }
  decide(category: string): Decision { return decide(this.entries, this.members, this.company.cats, category, this.now); }
  /** The averages the app would work out for this category today. */
  today(category: string): Body { return makeBody(this.members, [category], this.now); }
  /** True if exactly these averages were already published. The app would allow it, but it is not a new answer. */
  isOld(b: Body): boolean { return this.published.has(groupKey(b)); }

  /** HR approves the recommended answer, as approve() does. Only exact and coarser answers join the pool, so only they are kept. */
  approve(category: string, d: Decision): boolean {
    const outcome = d.recommended, body = bodyOf(d, outcome), joins = outcome === 'exact' || outcome === 'coarser';
    if (joins && this.isOld(body)) { this.proposals.same++; return false; }
    this.proposals[outcome]++;
    if (!joins) return false;
    this.entries.push(chain(this.entries.at(-1), { ref: `B-${this.entries.length + 1}`, category, outcome, body, approvedAt: this.now, approvedBy: 'bench' }));
    this.published.add(groupKey(body));
    return true;
  }

  /** A proposal that added nothing adds nothing again until someone in the category or its neighbours changes, because the
   *  pool only grows, or until the repeated answer is too old. Asking again would only slow the build down. */
  private readonly settled = new Map<string, { day: number; until: number }>();
  private isSettled(c: string): boolean {
    const s = this.settled.get(c), { company } = this;
    return !process.env['ASK_AGAIN'] && s !== undefined && company.day <= s.until && [c, ...neighbours(company.cats, c).map((n) => n.id)].every((x) => (company.changed.get(x) ?? 0) <= s.day);
  }
  private settle(c: string, d: Decision): void {
    this.settled.set(c, { day: this.company.day, until: d.recommended === 'repeat' ? Math.floor((d.repeat!.body.asOf - START) / DAY) + REPEAT_MAX_DAYS : Infinity });
  }

  /** One year of random requests, spread evenly, until the pool has `target` answers. On a day that falls short, every
   *  category is tried once. Whatever is missing after the year is what the engine did not approve. */
  build(target: number, progress: (s: string) => void = () => undefined): void {
    for (let day = 1; day <= YEAR; day++) {
      this.nextDay();
      const want = Math.ceil((target * day) / YEAR), tried = new Set<string>(), open = new Set(this.members.map((m) => m.category)).size;
      while (this.entries.length < want && tried.size < open) {
        const c = this.category();
        if (tried.has(c)) continue;
        tried.add(c);
        if (this.isSettled(c)) continue;
        const d = this.decide(c);
        if (!this.approve(c, d)) this.settle(c, d);
      }
      if (day % 30 === 0) progress(`day ${day}, pool ${this.entries.length}`);
    }
  }
}

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;
const round = (x: number) => Math.round(x * 100) / 100;

// --- One (size, P): build the pool, then time five new decisions ---------------------------------------
function runCase(size: number, target: number, perCategory: number): object {
  const t0 = performance.now(), b = new Bench(size, perCategory);
  b.build(target, (s) => console.error(`${size}/${target}: ${s}, ${Math.round((performance.now() - t0) / 1000)} s`));
  const buildMs = performance.now() - t0, runs: { ms: number; heapMB: number; heapBeforeMB: number; status: string; recommended: string }[] = [];
  const asked = new Set<string>(), gc = (globalThis as any).gc as () => void;
  for (let tries = 0; runs.length < TIMED && tries < 10_000; tries++) {
    if (tries % 100 === 0) b.nextDay(); // a small company may have nothing new to ask today
    const category = b.category();
    if (asked.has(category) || b.isOld(b.today(category))) continue;
    asked.add(category);
    gc(); // so the heap shown belongs to this decision, not to building the pool
    const before = process.memoryUsage().heapUsed, t = performance.now();
    const d = b.decide(category);
    const ms = performance.now() - t, heap = process.memoryUsage().heapUsed;
    runs.push({ ms: round(ms), heapMB: round(heap / 2 ** 20), heapBeforeMB: round(before / 2 ** 20), status: d.exact.status, recommended: d.recommended });
  }
  const sizes = b.entries.flatMap((e) => SEXES.map((s) => e.body.figures[s]?.n ?? 0)).filter((n) => n > 0);
  return {
    size, target, perCategory, categories: b.company.cats.length, pool: b.entries.length, averages: sizes.length, groupMedian: sizes.length ? median(sizes) : 0, groupMax: Math.max(0, ...sizes),
    payRecords: new Set(b.entries.flatMap((e) => SEXES.flatMap((s) => (e.body.groups[s] ?? []).map(([w, v]) => `${w}#${v}`)))).size,
    proposals: b.proposals, lastHash: b.entries.at(-1)?.hash ?? null, buildMs: Math.round(buildMs), medianMs: median(runs.map((r) => r.ms)), maxMs: Math.max(...runs.map((r) => r.ms)), heapMB: Math.max(...runs.map((r) => r.heapMB)),
    maxRssMB: Math.round(process.resourceUsage().maxRSS / 1024), safe: runs.filter((r) => r.status === 'SAFE').length, blocked: runs.filter((r) => r.status === 'BLOCKED').length, runs,
  };
}

// --- The same verdicts from sim/checker.py ----------------------------------------------------------------
type Step = { groups: string[][]; safe: boolean };
const stepOf = (b: Body, safe: boolean): Step => ({ groups: SEXES.flatMap((s) => (b.groups[s] ? [b.groups[s].map(([w, v]) => `${w}#${v}`)] : [])), safe });

async function runCheck(size: number, decisions: number, pooled: number): Promise<object> {
  const b = new Bench(size, WORKERS_PER_CATEGORY), jobs: Step[][] = [], workers = Math.max(1, cpus().length - 4);
  b.build(pooled);
  const start = b.entries.length, per = Math.ceil(decisions / workers), n = { safe: 0, blocked: 0 };
  for (let i = 0; i < decisions; i++) {
    b.nextDay();
    // The checker redoes the whole pool at every step, so the decisions are shared out: each share starts with the pool so far.
    if (i % per === 0) jobs.push([{ groups: b.entries.flatMap((e) => stepOf(e.body, true).groups), safe: true }]);
    const category = b.category(), d = b.decide(category), steps = jobs.at(-1)!;
    n[d.exact.status === 'SAFE' ? 'safe' : 'blocked']++;
    // Blocked candidates first: they do not change the pool. A safe one is listed only if it joined the pool.
    for (const c of [d.exact, ...d.coarser]) if (c.status === 'BLOCKED') steps.push(stepOf(c.body, false));
    if (d.recommended === 'exact' || d.recommended === 'coarser') { steps.push(stepOf(bodyOf(d, d.recommended), true)); b.approve(category, d); }
  }
  console.error(`check ${size}: pool ${start} -> ${b.entries.length}, ${jobs.length} checker processes`);
  const t0 = performance.now();
  const results = await Promise.all(jobs.map((steps) => new Promise<any>((done) => {
    const p = spawn('python3', ['-I', 'sim/checker.py'], { stdio: ['pipe', 'pipe', 'inherit'] });
    let out = '';
    p.stdout.on('data', (x) => { out += x; });
    p.on('close', (code) => { try { done({ code, ...JSON.parse(out) }); } catch { done({ code, failed: true }); } });
    p.stdin.end(JSON.stringify({ mode: 'steps', steps }));
  })));
  const sum = (k: string) => results.reduce((s, r) => s + (r[k] ?? 0), 0);
  return {
    size, decisions, ...n, poolBefore: start, poolAfter: b.entries.length, verdictsCompared: sum('steps') - jobs.length, poolsRechecked: jobs.length,
    disagreements: sum('disagree'), leaks: sum('leaks'), failedProcesses: results.filter((r) => r.failed).length, checkerSeconds: Math.round((performance.now() - t0) / 1000),
  };
}

// --- All of it ---------------------------------------------------------------------------------------------
/** The result depends on how big the categories are, so one size is repeated with 100 workers per category. */
const LARGE_GROUPS = { size: 10_000, perCategory: 100, limitMs: 3_600_000 };
/** [workers, decisions, answers already in the pool] */
const CHECKS = [[1_000, 200, 50], [10_000, 50, 50]] as const, CHECK_MS = 3_600_000;
const SIZES = [100, 150, 250, 500, 1_000, 5_000, 10_000], STRETCH = [50_000, 100_000], POOLS = [50, 500], STRETCH_MS = 300_000;

/** Each case has its own process, so one cannot warm up or fill the memory of another. */
function child(args: (string | number)[], timeout?: number): { result?: any; failed?: string; seconds: number } {
  const t0 = performance.now();
  const r = spawnSync(process.execPath, ['--expose-gc', 'bench/scale.ts', ...args.map(String)], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...(timeout ? { timeout, killSignal: 'SIGKILL' as const } : {}), maxBuffer: 2 ** 28 });
  const seconds = Math.round((performance.now() - t0) / 1000), last = r.stderr.trim().split('\n').filter((l) => /day \d+/.test(l)).at(-1) ?? 'no progress reported';
  if (r.status === 0) return { result: JSON.parse(r.stdout), seconds };
  const why = (r.error as any)?.code === 'ETIMEDOUT' ? 'over the time limit' : /heap out of memory/.test(r.stderr) ? 'out of memory' : `exit ${r.status ?? r.signal}: ${r.stderr.trim().slice(-300)}`;
  return { failed: `${why}; got to: ${last}`, seconds };
}

async function main(): Promise<void> {
  const [mode, a, b, c] = process.argv.slice(2);
  if (mode === 'case') { console.log(JSON.stringify(runCase(Number(a), Number(b), Number(c ?? WORKERS_PER_CATEGORY)))); return; }
  if (mode === 'check') { console.log(JSON.stringify(await runCheck(Number(a), Number(b), Number(c)))); return; }
  const out: any = { date: new Date().toISOString(), cpu: cpus()[0]!.model, cores: cpus().length, memoryGB: round(totalmem() / 2 ** 30), node: process.version, heapLimitMB: Math.round(getHeapStatistics().heap_size_limit / 2 ** 20), forgeLimitMs: FORGE_LIMIT_MS, workersPerCategory: WORKERS_PER_CATEGORY, cases: [], checks: [] };
  const save = () => writeFileSync('bench/results.json', `${JSON.stringify(out, null, 1)}\n`);
  const add = (size: number, target: number, r: ReturnType<typeof child>, perCategory = WORKERS_PER_CATEGORY) => {
    out.cases.push(r.result ?? { size, target, perCategory, failed: r.failed, seconds: r.seconds }); save();
    const x = out.cases.at(-1);
    console.log(x.failed ? `${size} | ${target} | FAILED ${x.failed}` : `${size} | ${target} (${x.pool}) | ${x.medianMs} | ${x.maxMs} | ${x.heapMB} | ${x.safe}/${x.blocked} | x${Math.round(FORGE_LIMIT_MS / x.maxMs)} | build ${Math.round(x.buildMs / 1000)} s`);
  };
  for (const size of SIZES) for (const p of POOLS) add(size, p, child(['case', size, p]));
  stretch: for (const size of STRETCH) {
    let left = STRETCH_MS; // for the whole size: both pools and their runs
    for (const p of POOLS) {
      const r = child(['case', size, p], left);
      add(size, p, r);
      left -= r.seconds * 1000;
      if (r.failed || left <= 0) { console.log(`stopped at ${size} workers`); break stretch; }
    }
  }
  for (const [size, decisions, pooled] of CHECKS) {
    const r = child(['check', size, decisions, pooled], CHECK_MS);
    out.checks.push(r.result ?? { size, decisions, failed: r.failed, seconds: r.seconds }); save();
    console.log(`checker ${JSON.stringify(out.checks.at(-1))}`);
  }
  console.log(`${LARGE_GROUPS.perCategory} workers per category:`);
  for (const p of POOLS) add(LARGE_GROUPS.size, p, child(['case', LARGE_GROUPS.size, p, LARGE_GROUPS.perCategory], LARGE_GROUPS.limitMs), LARGE_GROUPS.perCategory);
}
await main();
