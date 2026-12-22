// Art. 9(1) indicators (a), (c) and (f). HR only: these figures are outside the firewall's public pool.
// Pay level = gross annual full-time-equivalent pay, basic plus variable. Gross hourly pay is that
// amount divided by 2,080, so every percentage here is the same for annual and hourly pay.
import type { Sex } from './answers.ts';

export interface Indicators {
  count: Record<Sex, number>;
  mean: Record<Sex, number>; // cents
  median: Record<Sex, number>; // cents
  gap: number | null; // (a) share of men's average; positive = women are paid less
  medianGap: number | null; // (c)
  quartiles: { women: number; men: number }[]; // (f) shares, lowest-paid quarter first
}
const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
const median = (xs: number[]) => { const s = xs.toSorted((a, b) => a - b), h = s.length >> 1; return s.length % 2 ? s[h]! : (s[h - 1]! + s[h]!) / 2; };

export function indicators(staff: readonly { sex: 'F' | 'M'; cents: number }[]): Indicators {
  const of = (sex: 'F' | 'M') => staff.filter((x) => x.sex === sex).map((x) => x.cents), f = of('F'), m = of('M');
  const both = f.length > 0 && m.length > 0, gap = (g: (xs: number[]) => number) => (both ? (g(m) - g(f)) / g(m) : null);
  const stat = (g: (xs: number[]) => number) => ({ women: f.length ? g(f) : 0, men: m.length ? g(m) : 0 });
  return { count: { women: f.length, men: m.length }, mean: stat(mean), median: stat(median), gap: gap(mean), medianGap: gap(median), quartiles: quartiles(staff) };
}

/** Four exactly equal groups, ranked by pay. People with the same pay who straddle a boundary (and a
 *  headcount that does not divide by four) are split across it in proportion to their women and men,
 *  so the result never depends on how ties happen to be sorted. */
function quartiles(staff: readonly { sex: 'F' | 'M'; cents: number }[]): { women: number; men: number }[] {
  const size = staff.length / 4, women = [0, 0, 0, 0];
  if (size === 0) return [];
  let from = 0;
  for (const [, tied] of [...Map.groupBy(staff, (x) => x.cents)].sort((a, b) => a[0] - b[0])) {
    const to = from + tied.length, share = tied.filter((x) => x.sex === 'F').length / tied.length;
    for (let q = 0; q < 4; q++) women[q]! += Math.max(0, Math.min(to, (q + 1) * size) - Math.max(from, q * size)) * share;
    from = to;
  }
  return women.map((w) => ({ women: w / size, men: 1 - w / size }));
}
