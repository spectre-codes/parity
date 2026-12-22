// The demo company. Deterministic and fictional: every name and amount is synthetic.
// Two people have left without anyone's pay changing: Maria (6 women became 5) and one operations
// coordinator. History is dated relative to the moment of seeding.
import { WOMEN } from '../sim/maria.ts';
import { rng } from '../sim/world.ts';
import type { Country } from '../engine/deadline.ts';

export interface Category { id: string; name: string; family: string; level: number }
export interface Worker { id: string; name: string; sex: 'F' | 'M'; category: string; base: number; variable: number; leftDaysAgo?: number }

export const COMPANY = 'Aurelia Homecare (fictional)';
const PLAN: [family: string, pay: number, levels: [name: string, women: number, men: number][]][] = [
  ['Care', 34000, [['Care Assistant', 12, 8], ['Senior Care Assistant', 6, 6], ['Care Team Lead', 4, 4]]],
  ['Operations', 33000, [['Operations Coordinator', 7, 9], ['Operations Planner', 5, 7], ['Operations Manager', 3, 4]]],
  ['IT', 42000, [['Support Technician', 4, 8], ['Systems Engineer', 2, 6], ['Lead Engineer', 1, 3]]],
  ['Administration', 31000, [['Office Clerk', 8, 3], ['Office Specialist', 5, 4]]],
];
const F = ['Alma', 'Beatriz', 'Carla', 'Daria', 'Edita', 'Frida', 'Greta', 'Hanna', 'Ines', 'Jana', 'Klara', 'Lucia', 'Marta', 'Nora', 'Olga', 'Petra', 'Rita', 'Silvia', 'Tereza', 'Vera'];
const M = ['Adam', 'Bruno', 'Carlos', 'David', 'Emil', 'Felix', 'Georg', 'Hugo', 'Ivan', 'Jakob', 'Karol', 'Luca', 'Marek', 'Nils', 'Oskar', 'Pavel', 'Rafael', 'Stefan', 'Tomas', 'Viktor'];
const LAST = 'BDFGHKLNPRSTVWZ';
/** Two of the three Fridas would stand next to each other in the request queue, and two proofs would name a Carla. */
const RENAMED: Record<string, string> = { 'Frida K.': 'Paula K.', 'Frida S.': 'Renata S.', 'Carla V.': 'Monika V.' };
/** Men in Maria's category, fixed so that their average (49,033.33) is clearly above the women's. */
const MEN_WITH_MARIA = [47800, 48350, 50200, 49600, 48900, 49350];
export const MARIA_CATEGORY = 'care-2', REPEAT_CATEGORY = 'operations-1';

export function demoCompany(): { categories: Category[]; workers: Worker[] } {
  const R = rng(20230970), categories: Category[] = [], workers: Worker[] = [];
  const count = { F: 0, M: 0 };
  const add = (category: string, sex: 'F' | 'M', total: number, name?: string) => {
    const n = count[sex]++, first = sex === 'F' ? F : M, variable = Math.round(total * (0.02 + 0.08 * R()));
    const full = `${name ?? first[n % first.length]} ${LAST[Math.floor(n / first.length) * 5 + (n % 5)]}.`;
    workers.push({ id: `w${String(workers.length + 1).padStart(3, '0')}`, name: RENAMED[full] ?? full, sex, category, base: total - variable, variable });
  };
  for (const [family, start, levels] of PLAN) levels.forEach(([name, women, men], i) => {
    const id = `${family.toLowerCase()}-${i + 1}`, mid = start * 1.28 ** i;
    categories.push({ id, name, family, level: i + 1 });
    if (id === MARIA_CATEGORY) for (const [w, pay] of WOMEN) add(id, 'F', pay, w[0]!.toUpperCase() + w.slice(1));
    else for (let k = 0; k < women; k++) add(id, 'F', Math.round(mid * (0.86 + 0.24 * R())));
    for (let k = 0; k < men; k++) {
      const drawn = Math.round(mid * (0.9 + 0.26 * R())); // always drawn, so nobody else's pay moves
      add(id, 'M', id === MARIA_CATEGORY ? MEN_WITH_MARIA[k]! : drawn);
    }
  });
  workers.find((w) => w.category === MARIA_CATEGORY)!.leftDaysAgo = 100;
  workers.find((w) => w.category === REPEAT_CATEGORY)!.leftDaysAgo = 10;
  return { categories, workers };
}

/** Exact answers given before today. Maria's category and both neighbours are already public. */
export const HISTORY: readonly { category: string; daysAgo: number }[] = [
  { category: 'care-3', daysAgo: 130 }, { category: 'care-2', daysAgo: 118 }, { category: 'care-1', daysAgo: 105 }, { category: 'operations-1', daysAgo: 20 },
];
/** Open requests. `asker` picks the nth worker still in the category. One for each possible outcome. */
export const OPEN: readonly { category: string; asker: number; daysAgo: number; country: Country }[] = [
  { category: 'care-2', asker: 4, daysAgo: 12, country: 'EU' }, // blocked, route to the representatives
  { category: 'operations-1', asker: 2, daysAgo: 40, country: 'EU' }, // blocked, earlier answer repeated
  { category: 'it-2', asker: 0, daysAgo: 55, country: 'GR' }, // too few women, broader group
  { category: 'administration-1', asker: 1, daysAgo: 3, country: 'MT' }, // safe
];
