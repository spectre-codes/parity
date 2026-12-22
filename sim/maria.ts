// The demo scenario, shared with the seeder. Maria's category has 6 women; she leaves, 5 remain,
// nobody's pay changes. A minimum group size of 5 lets both answers out.
import type { Release } from '../engine/firewall.ts';

export const WOMEN: readonly [string, number][] = [
  ['maria', 47350], ['anna', 44200], ['elena', 45900], ['ioana', 43150], ['sofia', 48600], ['katarina', 46250],
];
export const cents = (x: number) => Math.round(x * 100) / 100;
const mean = (xs: readonly [string, number][]) => cents(xs.reduce((s, x) => s + x[1], 0) / xs.length);
const stayed = WOMEN.filter(([w]) => w !== 'maria');
const release = (id: string, xs: readonly [string, number][]): Release => ({ id, group: xs.map(([worker]) => ({ worker, version: 1 })) });

export const QUERY_A = { release: release('A', WOMEN), mean: mean(WOMEN) };
export const QUERY_B = { release: release('B', stayed), mean: mean(stayed) };
export const RECOVERED = cents(6 * QUERY_A.mean - 5 * QUERY_B.mean);
