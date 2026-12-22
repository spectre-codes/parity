// PARITY Disclosure Firewall.
//
// SIMULATABLE AUDITING: the verdict depends only on who is in each group and on which pay version
// each person has. It never sees a salary amount, so a BLOCKED verdict cannot leak one. Do not add
// pay amounts to any input of this module.
//
// Model: one variable per (worker, pay version). Publishing a group's mean publishes its sum (the
// size is public), i.e. a 0/1 vector. All published vectors are pooled. A candidate is BLOCKED if,
// together with the pool, it lets anyone (direct), or any one worker who knows all versions of
// their own pay (single-worker), compute somebody else's pay exactly.
import { type Frac, ONE, div, isZero, mul, neg, str, sub } from './fraction.ts';

export interface PayVar { readonly worker: string; readonly version: number }
export interface Release { readonly id: string; readonly group: readonly PayVar[] }

export interface Exposure {
  readonly kind: 'direct' | 'single-worker';
  readonly exposed: PayVar;
  /** The worker who could compute it; undefined when anyone could. */
  readonly attacker?: string;
}
/** exposed pay = sum(coef * release sum) + sum(coef * attacker's own pay) */
export interface Proof {
  readonly exposure: Exposure;
  readonly releases: readonly { id: string; coef: Frac }[];
  readonly ownPay: readonly { pay: PayVar; coef: Frac }[];
}
export type Verdict =
  | { readonly status: 'SAFE' }
  | { readonly status: 'BLOCKED'; readonly exposures: readonly Exposure[]; readonly proof: Proof };

type Vec<K> = Map<K, Frac>;
interface Row { readonly vec: Vec<number>; readonly combo: Vec<string> }
type Rows = Map<number, Row>; // reduced row-echelon form, keyed by pivot column

function subScaled<K>(target: Vec<K>, c: Frac, v: Vec<K>): void {
  for (const [k, x] of v) {
    const cur = target.get(k);
    const next = cur ? sub(cur, mul(c, x)) : neg(mul(c, x));
    if (isZero(next)) target.delete(k); else target.set(k, next);
  }
}
function scaled<K>(v: Vec<K>, by: Frac): Vec<K> {
  const out: Vec<K> = new Map();
  for (const [k, x] of v) out.set(k, div(x, by));
  return out;
}

export class Firewall {
  private readonly index = new Map<string, number>();
  private readonly vars: PayVar[] = [];
  private rows: Rows = new Map();

  /** Decide on an answer. All its releases (e.g. women's and men's mean) are judged together. */
  check(answer: readonly Release[]): Verdict {
    return this.judge(this.extend(answer));
  }

  /** check() and, only if SAFE, add the releases to the public pool for good. */
  submit(answer: readonly Release[]): Verdict {
    const rows = this.extend(answer);
    const verdict = this.judge(rows);
    if (verdict.status === 'SAFE') this.rows = rows;
    return verdict;
  }

  /** Add without checking. Only for measuring what a weaker policy leaks. */
  forceAdd(answer: readonly Release[]): void {
    this.rows = this.extend(answer);
  }

  /** Everything the current pool exposes (always empty if only submit() was used). */
  audit(): Exposure[] {
    return this.exposures(this.rows);
  }

  prove(exposure: Exposure): Proof {
    return this.proof(this.rows, exposure);
  }

  private col(v: PayVar): number {
    const key = `${v.worker}#${v.version}`;
    let i = this.index.get(key);
    if (i === undefined) { i = this.vars.length; this.index.set(key, i); this.vars.push(v); }
    return i;
  }

  private judge(rows: Rows): Verdict {
    if (rows === this.rows) return { status: 'SAFE' }; // no new information
    const exposures = this.exposures(rows);
    if (exposures.length === 0) return { status: 'SAFE' };
    return { status: 'BLOCKED', exposures, proof: this.proof(rows, exposures[0]!) };
  }

  private extend(answer: readonly Release[]): Rows {
    let rows = this.rows;
    for (const r of answer) {
      if (r.group.length === 0) continue;
      const vec: Vec<number> = new Map();
      for (const v of r.group) vec.set(this.col(v), ONE);
      if (vec.size !== r.group.length) throw new Error(`duplicate member in release ${r.id}`);
      const combo: Vec<string> = new Map([[r.id, ONE]]);
      reduce(rows, vec, combo);
      if (vec.size === 0) continue; // already implied by the pool
      const pivot = Math.min(...vec.keys());
      const p = vec.get(pivot)!;
      const row: Row = { vec: scaled(vec, p), combo: scaled(combo, p) };
      const next: Rows = new Map();
      for (const [k, old] of rows) {
        const c = old.vec.get(pivot);
        if (!c) { next.set(k, old); continue; }
        const nv = new Map(old.vec), nc = new Map(old.combo);
        subScaled(nv, c, row.vec);
        subScaled(nc, c, row.combo);
        next.set(k, { vec: nv, combo: nc });
      }
      next.set(pivot, row);
      rows = next;
    }
    return rows;
  }

  private exposures(rows: Rows): Exposure[] {
    // Residual of each unit vector modulo span(rows), over the non-pivot columns.
    const residual = new Map<number, Vec<number>>();
    for (const [pivot, row] of rows) {
      const r: Vec<number> = new Map();
      for (const [k, x] of row.vec) {
        if (k === pivot) continue;
        r.set(k, neg(x));
        if (!residual.has(k)) residual.set(k, new Map([[k, ONE]]));
      }
      residual.set(pivot, r);
    }

    const direct: Exposure[] = [];
    const live: number[] = [];
    for (const [v, r] of residual) {
      if (r.size === 0) direct.push({ kind: 'direct', exposed: this.vars[v]! });
      else live.push(v);
    }

    const byWorker = new Map<string, number[]>();
    const byLine = new Map<string, number[]>(); // residuals that are scalar multiples of each other
    for (const v of live) {
      push(byWorker, this.vars[v]!.worker, v);
      push(byLine, lineKey(residual.get(v)!), v);
    }
    const single: Exposure[] = [];
    for (const [attacker, own] of byWorker) {
      const hits = own.length === 1
        ? byLine.get(lineKey(residual.get(own[0]!)!))!.filter((v) => v !== own[0])
        : inSpan(own.map((u) => residual.get(u)!), live, residual).filter((v) => this.vars[v]!.worker !== attacker);
      for (const v of hits) single.push({ kind: 'single-worker', exposed: this.vars[v]!, attacker });
    }
    return [...direct, ...single];
  }

  private proof(rows: Rows, exposure: Exposure): Proof {
    const target: Vec<number> = new Map([[this.col(exposure.exposed), ONE]]);
    const combo: Vec<string> = new Map();
    reduce(rows, target, combo);
    const ownPay: { pay: PayVar; coef: Frac }[] = [];
    if (exposure.attacker !== undefined) {
      // Cancel what is left with the attacker's own pay versions.
      const basis: { pivot: number; vec: Vec<number>; combo: Vec<string>; own: Vec<number> }[] = [];
      for (let u = 0; u < this.vars.length; u++) {
        if (this.vars[u]!.worker !== exposure.attacker) continue;
        const vec: Vec<number> = new Map([[u, ONE]]), c: Vec<string> = new Map(), own: Vec<number> = new Map([[u, ONE]]);
        reduce(rows, vec, c);
        for (const b of basis) {
          const x = vec.get(b.pivot);
          if (x) { subScaled(vec, x, b.vec); subScaled(c, x, b.combo); subScaled(own, x, b.own); }
        }
        if (vec.size === 0) continue;
        const pivot = vec.keys().next().value!, p = vec.get(pivot)!;
        basis.push({ pivot, vec: scaled(vec, p), combo: scaled(c, p), own: scaled(own, p) });
      }
      const used: Vec<number> = new Map();
      for (const b of basis) {
        const x = target.get(b.pivot);
        if (x) { subScaled(target, x, b.vec); subScaled(combo, x, b.combo); subScaled(used, x, b.own); }
      }
      for (const [u, c] of used) ownPay.push({ pay: this.vars[u]!, coef: neg(c) });
    }
    if (target.size !== 0) throw new Error('not an exposure of this pool');
    return { exposure, releases: [...combo].map(([id, c]) => ({ id, coef: neg(c) })), ownPay };
  }
}

/** Subtract pool rows until no pivot column is left. One pass is enough because rows are reduced. */
function reduce(rows: Rows, vec: Vec<number>, combo: Vec<string>): void {
  for (const [k, c] of [...vec]) {
    const row = rows.get(k);
    if (row) { subScaled(vec, c, row.vec); subScaled(combo, c, row.combo); }
  }
}

function push<K, V>(m: Map<K, V[]>, k: K, v: V): void {
  const a = m.get(k);
  if (a) a.push(v); else m.set(k, [v]);
}

function lineKey(r: Vec<number>): string {
  const cols = [...r.keys()].sort((a, b) => a - b);
  const lead = r.get(cols[0]!)!;
  return cols.map((k) => `${k}:${str(div(r.get(k)!, lead))}`).join(' ');
}

/** Which of `candidates` have a residual in the span of `gens`. */
function inSpan(gens: Vec<number>[], candidates: number[], residual: Map<number, Vec<number>>): number[] {
  const basis: { pivot: number; vec: Vec<number> }[] = [];
  const cancel = (v: Vec<number>) => {
    for (const b of basis) { const x = v.get(b.pivot); if (x) subScaled(v, x, b.vec); }
    return v;
  };
  for (const g of gens) {
    const v = cancel(new Map(g));
    if (v.size === 0) continue;
    const pivot = v.keys().next().value!;
    basis.push({ pivot, vec: scaled(v, v.get(pivot)!) });
  }
  return candidates.filter((c) => {
    const r = residual.get(c)!;
    return basis.some((b) => r.has(b.pivot)) && cancel(new Map(r)).size === 0;
  });
}
