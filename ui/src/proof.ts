// The proof of a blocked answer in one line. Built from the engine's proof, never from fixed numbers.
const eur = new Intl.NumberFormat('en-IE', { style: 'currency', currency: 'EUR' });
export const euro = (cents: number) => eur.format(cents / 100);

/** "1 woman", "2 women". */
export const people = (n: number, sex: string) => `${n} ${n !== 1 ? sex : sex === 'women' ? 'woman' : 'man'}`;

interface Why { kind: string; exposed: string; terms: { seq: number | null; coef: number; n: number; mean: number }[]; own: unknown[]; recovered: number; actual: number }

export const MEMBERSHIP = 'The block decision uses only who is in each group.';
/** `off` = cents between the recovered and the actual pay. */
export const boundary = (off: number) => `${MEMBERSHIP} Actual pay is shown to HR from payroll as proof${off ? `; the ${off}-cent difference is rounding of the averages` : ''}.`;

/** Two people of one sex and no earlier answer: each one knows their own pay, so the average gives them the other's. Nobody else is exposed. */
export function smallGroup(why: { kind: string; alsoExposed: number; terms: { seq: number | null; sex: string; n: number }[]; own: unknown[] }): { n: number; sex: string } | undefined {
  const [t] = why.terms;
  return why.kind === 'single-worker' && why.terms.length === 1 && why.own.length === 1 && t!.seq === null && t!.n === 2 && why.alsoExposed === 1 ? t : undefined;
}

/** One earlier average minus this one, or the other way round. Any other proof is shown as the full sum only. */
export function oneLine(why: Why, name = why.exposed.split(' ')[0]): { equation?: string; proof?: string; note: string } {
  const [plus, minus] = why.terms, isNew = why.terms.filter((t) => t.seq === null).length;
  if (why.kind !== 'direct' || why.own.length || why.terms.length !== 2 || plus!.coef !== 1 || minus!.coef !== -1 || isNew !== 1) return { note: MEMBERSHIP };
  const label = (t: { seq: number | null }) => (t.seq === null ? 'this average' : 'first average');
  return {
    equation: `${plus!.n} × ${euro(plus!.mean)} − ${minus!.n} × ${euro(minus!.mean)} = ${euro(why.recovered)}`,
    proof: `Proof: ${plus!.n} × ${label(plus!)} − ${minus!.n} × ${label(minus!)} = ${name}'s pay.`,
    note: boundary(Math.abs(why.actual - why.recovered)),
  };
}
