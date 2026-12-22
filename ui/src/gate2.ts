// Measured on 2026-12-19, copied from docs/GATE2_RESULTS.md. test/gate2.test.ts checks that they match.
export const RUN = { date: '19 Dec 2026', months: 12, ask: '5%', policyDays: 90 };
export interface Company { workers: number; companies: number; naive: { k: number; answered: string; leaking: string; mean: string; max: number }[]; parity: { exact: string; repeated: string; coarser: string; route: string } }
export const RESULTS: readonly Company[] = [
  { workers: 300, companies: 40, naive: [
    { k: 3, answered: '84.9%', leaking: '100%', mean: '34.65', max: 50 }, { k: 5, answered: '62.2%', leaking: '100%', mean: '31.07', max: 44 }, { k: 10, answered: '9.9%', leaking: '100%', mean: '17.27', max: 30 },
  ], parity: { exact: '43.4', repeated: '24.1', coarser: '14.1', route: '18.5' } },
  { workers: 60, companies: 200, naive: [
    { k: 3, answered: '36.8%', leaking: '85%', mean: '2.04', max: 6 }, { k: 5, answered: '8%', leaking: '57%', mean: '0.86', max: 4 }, { k: 10, answered: '0.1%', leaking: '0%', mean: '0.00', max: 0 },
  ], parity: { exact: '27.7', repeated: '3.5', coarser: '37.5', route: '31.2' } },
];
export const CHECKER = { sequences: '2,000', decisions: '39,426' };
