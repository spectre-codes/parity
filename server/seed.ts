// Demo data in Forge SQL. Deterministic except for dates, which count back from the moment of seeding.
import { type Entry, type Member, makeBody } from '../engine/answers.ts';
import { HISTORY, demoCompany } from './company.ts';
import { chain, startHead, toRow } from './ledger.ts';
import { createTables, dropTables, getSetting, insertAll, isSeeded, setSetting } from './db.ts';

const DAY = 86_400_000;

export function demoData(now: number) {
  const { categories, workers } = demoCompany();
  const at = (daysAgo: number): Member[] => workers.filter((w) => (w.leftDaysAgo ?? -1) < daysAgo)
    .map((w) => ({ worker: w.id, version: 1, sex: w.sex, category: w.category, cents: (w.base + w.variable) * 100 }));
  const ledger: Entry[] = [];
  for (const h of HISTORY) {
    const t = now - h.daysAgo * DAY;
    ledger.push(chain(ledger.at(-1), { ref: `EARLIER-${ledger.length + 1}`, category: h.category, outcome: 'exact', body: makeBody(at(h.daysAgo), [h.category], t), approvedAt: t, approvedBy: 'demo data' }));
  }
  return { categories, workers, ledger, members: workers.filter((w) => w.leftDaysAgo === undefined).map((w) => at(0).find((m) => m.worker === w.id)!) };
}

export async function seedData(now: number): Promise<{ workers: number; categories: number; earlierAnswers: number }> {
  const { categories, workers, ledger } = demoData(now);
  const reps = (await isSeeded()) ? await getSetting('reps') : undefined; // a reset keeps the chosen team
  await dropTables();
  await createTables();
  await insertAll('category', categories.map((c) => [c.id, c.name, c.family, c.level]));
  await insertAll('worker', workers.map((w) => [w.id, w.name, w.sex, w.category, w.leftDaysAgo === undefined ? null : now - w.leftDaysAgo * DAY]));
  await insertAll('pay', workers.map((w) => [w.id, 1, w.base * 100, w.variable * 100, now - 365 * DAY]));
  await insertAll('ledger', ledger.map(toRow));
  await startHead(ledger.at(-1)!);
  if (reps) await setSetting('reps', reps);
  await setSetting('seeded', now);
  return { workers: workers.length, categories: categories.length, earlierAnswers: ledger.length };
}
