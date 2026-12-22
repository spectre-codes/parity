// Turns "category X, today" into the answers HR may approve. The verdict comes from the firewall, which
// sees memberships only; amounts are used here for the averages and to spell out the proof for HR.
import { Firewall, type PayVar, type Proof, type Release } from './firewall.ts';

export type Outcome = 'exact' | 'repeat' | 'coarser' | 'route';
export type Sex = 'women' | 'men';
export const SEXES: readonly Sex[] = ['women', 'men'];
/** Harvey, 2026-12-19: a blocked answer repeats the last safe one while it is at most this old. */
export const REPEAT_MAX_DAYS = 90;
const DAY = 86_400_000;

export interface Category { id: string; name: string; family: string; level: number }
/** A current worker with their current pay version. Gross annual full-time-equivalent pay, in cents. */
export interface Member { worker: string; version: number; sex: 'F' | 'M'; category: string; cents: number }
export interface Body {
  scope: string[]; // category ids
  groups: Partial<Record<Sex, [worker: string, version: number][]>>;
  figures: Partial<Record<Sex, { n: number; mean: number }>>; // mean in cents, rounded
  asOf: number;
  source?: number; // seq of the repeated answer
  audience?: Audience | OldAudience; // Art. 12(3) route
}
/** Who received the exact averages. `recipients` is the SHA-256 of the sorted list; the list itself is not in the ledger. */
export interface Audience { route: 'graph' | 'jira' | 'sample'; team: string; name: string; count: number; recipients: string }
/** Shape of entries approved before 20 December 2026. They stay as they are, or the chain would break. */
export interface OldAudience { source: 'graph' | 'jira'; name: string; people: string[] }
export const SAMPLE_LABEL = 'Sample data (synthetic people)';
export interface Entry { seq: number; ref: string; category: string; outcome: Outcome; body: Body; approvedAt: number; approvedBy: string; prevHash: string; hash: string }

export function makeBody(members: readonly Member[], scope: string[], asOf: number): Body {
  const body: Body = { scope, groups: {}, figures: {}, asOf };
  for (const sex of SEXES) {
    const g = members.filter((m) => scope.includes(m.category) && (m.sex === 'F') === (sex === 'women'));
    if (g.length === 0) continue;
    body.groups[sex] = g.map((m) => [m.worker, m.version]);
    body.figures[sex] = { n: g.length, mean: Math.round(g.reduce((s, m) => s + m.cents, 0) / g.length) };
  }
  return body;
}
const releases = (body: Body, id: string): Release[] =>
  SEXES.filter((s) => body.groups[s]).map((s) => ({ id: `${id}/${s}`, group: body.groups[s]!.map(([worker, version]) => ({ worker, version })) }));

/** Only what was published to workers. Repeats add nothing; answers to the representatives stay out. */
export const isPublic = (e: Entry) => e.outcome === 'exact' || e.outcome === 'coarser';
export function poolOf(entries: readonly Entry[]): Firewall {
  const fw = new Firewall();
  for (const e of entries) if (isPublic(e)) fw.forceAdd(releases(e.body, String(e.seq)));
  return fw;
}

/** The subtraction, written out: recovered = sum(coef * n * mean) + sum(coef * own pay). HR only. */
export interface Explanation {
  exposed: PayVar; kind: 'direct' | 'single-worker'; attacker?: string; alsoExposed: number;
  terms: { seq: number | null; sex: Sex; coef: number; n: number; mean: number }[]; // seq null = this answer
  own: { pay: PayVar; coef: number }[];
}
export interface Candidate { body: Body; status: 'SAFE' | 'BLOCKED'; why?: Explanation }
export interface Decision { exact: Candidate; repeat?: Entry; coarser: Candidate[]; allowed: Outcome[]; recommended: Outcome }

const num = (f: { n: bigint; d: bigint }) => Number(f.n) / Number(f.d);
function explain(p: Proof, entries: readonly Entry[], candidate: Body, alsoExposed: number): Explanation {
  return {
    exposed: p.exposure.exposed, kind: p.exposure.kind, alsoExposed, ...(p.exposure.attacker ? { attacker: p.exposure.attacker } : {}),
    terms: p.releases.map(({ id, coef }) => {
      const [seq, sex] = id.split('/') as [string, Sex], own = seq === 'new';
      const f = (own ? candidate : entries.find((e) => String(e.seq) === seq)!.body).figures[sex]!;
      return { seq: own ? null : Number(seq), sex, coef: num(coef), n: f.n, mean: f.mean };
    }).sort((a, b) => b.coef - a.coef),
    own: p.ownPay.map((o) => ({ pay: o.pay, coef: num(o.coef) })),
  };
}
export const recovered = (w: Explanation, payOf: (v: PayVar) => number) =>
  Math.round(w.terms.reduce((s, t) => s + t.coef * t.n * t.mean, 0) + w.own.reduce((s, o) => s + o.coef * payOf(o.pay), 0));

/** Same family, next level up, then next level down. */
export const neighbours = (cats: readonly Category[], id: string): Category[] => {
  const c = cats.find((x) => x.id === id)!;
  return [1, -1].flatMap((d) => cats.filter((x) => x.family === c.family && x.level === c.level + d));
};

export function decide(entries: readonly Entry[], members: readonly Member[], cats: readonly Category[], category: string, now: number): Decision {
  const fw = poolOf(entries);
  const judge = (scope: string[]): Candidate => {
    const body = makeBody(members, scope, now), v = fw.check(releases(body, 'new'));
    if (v.status === 'SAFE') return { body, status: 'SAFE' };
    return { body, status: 'BLOCKED', why: explain(v.proof, entries, body, new Set(v.exposures.map((e) => e.exposed.worker)).size - 1) };
  };
  const exact = judge([category]);
  if (exact.status === 'SAFE') return { exact, coarser: [], allowed: ['exact'], recommended: 'exact' };
  const repeat = entries.filter((e) => e.outcome === 'exact' && e.category === category && now - e.body.asOf <= REPEAT_MAX_DAYS * DAY).at(-1);
  const coarser = neighbours(cats, category).map((n) => judge([category, n.id]));
  const allowed: Outcome[] = [...(repeat ? ['repeat' as const] : []), ...(coarser.some((c) => c.status === 'SAFE') ? ['coarser' as const] : []), 'route'];
  return { exact, ...(repeat ? { repeat } : {}), coarser, allowed, recommended: allowed[0]! };
}

export function bodyOf(d: Decision, outcome: Outcome): Body {
  if (!d.allowed.includes(outcome)) throw new Error('PARITY does not allow this answer for this request.');
  if (outcome === 'repeat') return { ...d.repeat!.body, source: d.repeat!.seq };
  if (outcome === 'coarser') return d.coarser.find((c) => c.status === 'SAFE')!.body;
  return d.exact.body;
}

// --- Wording of the written answer ------------------------------------------------------------------
/** Fixed conversion of gross annual full-time-equivalent pay to gross hourly pay: 52 weeks of 40 hours. */
export const HOURS = 2080;
export const HOURLY_NOTE = 'Hourly = annual ÷ 2,080 full-time hours (assumption; contracts differ).';
const eur = (cents: number) => `EUR ${(cents / 100).toLocaleString('en-IE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const date = (ms: number) => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

export function letter(e: Pick<Entry, 'outcome' | 'body'>, scope: readonly string[], own: string): string {
  const head = 'Your pay information request, Art. 7 of Directive (EU) 2023/970';
  const yours = 'Your own pay level is not written in this ticket. HR gives it to you separately.';
  if (e.outcome === 'route') return [head, `Category: ${own}`,
    'We cannot put the exact averages for your category in this answer. On their own or combined with averages given out earlier, they would reveal the pay of one colleague.',
    'Where national law provides (Art. 12(3)), they have been made available to the workers\' representatives.',
    ...(e.body.audience && 'route' in e.body.audience && e.body.audience.route === 'sample' ? [SAMPLE_LABEL] : []), yours].join('\n\n');
  const lines = SEXES.map((s) => (e.body.figures[s]
    ? `Average pay level, ${s}: ${eur(e.body.figures[s]!.mean)} a year (${eur(e.body.figures[s]!.mean / HOURS)} an hour)`
    : `There are no ${s} in this category.`));
  const note = e.outcome === 'repeat' ? `Figures as of ${date(e.body.asOf)}.`
    : e.outcome === 'coarser' ? `Figures as of ${date(e.body.asOf)}. They cover a broader group, approved by HR: exact averages for "${own}" alone would reveal one person's pay.`
      : `Figures as of ${date(e.body.asOf)}.`;
  return [head, `Category: ${scope.join(' and ')}`, lines.join('\n'), note, `Figures are gross, full-time equivalent. ${HOURLY_NOTE}`, yours].join('\n\n');
}
