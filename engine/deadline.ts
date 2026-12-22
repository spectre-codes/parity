// Legal deadline for an Art. 7 request, per country profile. Pure: dates are UTC milliseconds.
export type Country = 'EU' | 'MT' | 'GR' | 'RO' | 'PL';
/** `basis` is shown as it is written here; `label` is a shorter form of it for the request queue. */
export interface Profile { readonly name: string; readonly days?: number; readonly months?: number; readonly basis: string; readonly label?: string; readonly draft?: true }

const DRAFT = { months: 2, draft: true, basis: 'Draft national law, not in force. Directive maximum: 2 months (Art. 7(4)).' } as const;
export const PROFILES: Readonly<Record<Country, Profile>> = {
  EU: { name: 'EU default', months: 2, basis: 'Directive maximum: 2 months (Art. 7(4)). National law may be shorter.' },
  MT: { name: 'Malta', days: 8, basis: '8 days (L.N. 173/2026, reg. 6(2)), counted as calendar days, the earlier deadline', label: '8 days (L.N. 173/2026, reg. 6(2)), calendar days' },
  GR: { name: 'Greece', months: 2, basis: '2 months (Law 5316/2026, art. 10)' },
  RO: { name: 'Romania', ...DRAFT },
  PL: { name: 'Poland', ...DRAFT },
};
export const isCountry = (x: unknown): x is Country => typeof x === 'string' && Object.hasOwn(PROFILES, x);

/** Days are calendar days. Months: same day number two months later, or that month's last day if it is shorter (31 Dec -> 28 Feb). */
export function dueAt(requestedAt: number, country: Country): number {
  const p = PROFILES[country], d = new Date(requestedAt);
  if (p.days) return requestedAt + p.days * 86_400_000;
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + p.months!);
  d.setUTCDate(Math.min(day, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()));
  return d.getTime();
}
