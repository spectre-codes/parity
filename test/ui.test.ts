// The page components themselves, clicked through as a person would.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement as h, useState } from 'react';
import './fake-sql.ts'; // first: it takes the place of @forge/sql for everything loaded below
import { render, server } from './fake-ui.ts'; // and this makes the .tsx files loadable
import { indicators } from '../engine/indicators.ts';
import { OPEN } from '../server/company.ts';
const { Nav, TABS } = await import('../ui/src/nav.tsx');
const { Review, SendAnswer } = await import('../ui/src/review.tsx');
const { RequestsTab } = await import('../ui/src/requests.tsx');
const { LedgerTab } = await import('../ui/src/ledger.tsx');
const { RepsTab } = await import('../ui/src/reps.tsx');
const { Setup } = await import('../ui/src/setup.tsx');
const { OpenTab } = await import('../ui/src/lib.tsx');
const { firstShown, WorkerTab } = await import('../ui/src/worker.tsx');
const { headcount } = await import('../ui/src/indicators.tsx');
const { countRecords, loadMembers, review } = await import('../server/answers.ts');
const { insertAll } = await import('../server/db.ts');
const { demoData, seedData } = await import('../server/seed.ts');

const NOW = Date.UTC(2026, 11, 20), HINT = 'Load the demo in Setup first.';
const { workers } = demoData(NOW), people = workers.filter((w) => !w.leftDaysAgo).map((w) => ({ id: w.id, name: w.name, category: w.category, categoryName: w.category }));

test('before the demo is loaded, five tabs are off and say why; Attack demo and Setup work', async () => {
  const opened: string[] = [], page = await render(h(Nav, { page: 'Attack demo', seeded: false, open: (t) => opened.push(t) }));
  for (const t of TABS) await page.click(t);
  assert.deepEqual(opened, ['Attack demo', 'Setup']);
  for (const t of TABS.filter((t) => !opened.includes(t))) {
    const { props } = page.button(t);
    assert.equal(props['aria-disabled'], 'true', t);
    assert.ok(!props.disabled, `${t} must stay reachable by keyboard, or nobody can read the hint there`);
    assert.ok(props['aria-describedby'], t);
  }
  assert.equal(page.text().split(HINT).length - 1, 5);
});

test('after the demo is loaded, every tab opens', async () => {
  const opened: string[] = [], page = await render(h(Nav, { page: 'Setup', seeded: true, open: (t) => opened.push(t) }));
  for (const t of TABS) { await page.click(t); assert.equal(page.button(t).props['aria-disabled'], undefined, t); }
  assert.deepEqual(opened, [...TABS]);
  assert.ok(!page.text().includes(HINT));
});

test('while an answer is being sent, no button of the question works; a failure brings them back with the message', async () => {
  let fail!: (e: Error) => void, sent = 0;
  const page = await render(h(SendAnswer, { send: () => { sent++; return new Promise<void>((_, no) => { fail = no; }); } })), all = ['Send answer', 'Send', 'Cancel'];
  await page.click('Send answer');
  assert.deepEqual(page.off(...all), [false, false, false]);
  await page.press('Send');
  assert.deepEqual(page.off(...all), [true, true, true]);
  const log = console.error; console.error = () => undefined;
  try { await page.act(() => fail(new Error('connection lost'))); } finally { console.error = log; }
  assert.deepEqual(page.off(...all), [false, false, false]);
  assert.match(page.text(), /PARITY did not answer\. Reload the page and try again\./);
  assert.ok(!page.text().includes('connection lost'));
  assert.equal(sent, 1);
});

test('"Act as a worker" opens on Katarina F., who filed the first request, and still lets anyone pick', async () => {
  const katarina = people.filter((p) => p.name === 'Katarina F.'), { category, asker } = OPEN[0]!;
  assert.equal(katarina.length, 1);
  assert.equal(people.filter((p) => p.category === category)[asker]!.id, katarina[0]!.id);
  server['workers'] = () => ({ ok: people });
  server['worker'] = ({ worker }) => ({ ok: { name: `View of ${people.find((p) => p.id === worker)!.name}`, category: '', ownPay: 1, requests: [] } });
  const page = await render(h(WorkerTab));
  assert.match(page.text(), /View of Katarina F\./);
  const other = people.find((p) => p.id !== katarina[0]!.id)!;
  await page.act(() => page.select('who').props.onChange({ target: { value: other.id } }));
  assert.ok(page.text().includes(`View of ${other.name}`));
  assert.equal(firstShown(people.filter((p) => p.name !== 'Katarina F.')), people[0]!.id);
  assert.equal(firstShown([]), '');
});

test('Indicators names both headcounts, from the stored data', async () => {
  await seedData(NOW);
  assert.equal(headcount({ ...indicators(await loadMembers()), records: await countRecords() }), '117 workers now employed (119 in the records; 2 have left): 55 women and 62 men.');
  assert.equal(headcount({ count: { women: 1, men: 1 }, records: 3 }), '2 workers now employed (3 in the records; 1 has left): 1 woman and 1 man.');
  assert.equal(headcount({ count: { women: 1, men: 0 }, records: 1 }), '1 worker now employed (1 in the records; 0 have left): 1 woman and 0 men.');
});

test('the proof names one person as one, and calls only a subtraction a subtraction', async () => {
  await seedData(NOW);
  server['review'] = async ({ key }) => ({ ok: await review(key) });
  server['reps'] = () => ({ ok: null });
  const shown = async (category: string) => {
    await insertAll('request', [[category, people.find((p) => p.category === category)!.id, category, 'EU', NOW, NOW, null, 1]]);
    return (await render(h(Review, { issue: category, changed: async () => undefined, opened: { current: null } }))).text();
  };
  const AVERAGE = "Here the average itself is that person's pay.", SUBTRACTION = 'This subtraction is the indirect way.';
  const lead = await shown('it-3'), maria = await shown('care-2');
  assert.match(lead, /1 woman × €/);
  assert.doesNotMatch(lead, /\b1 (women|men)\b/);
  assert.ok(lead.includes(AVERAGE) && !lead.includes(SUBTRACTION), lead);
  assert.match(maria, /6 women × €45,908\.33/);
  assert.ok(maria.includes(SUBTRACTION) && !maria.includes(AVERAGE), maria);
});

/** The Setup page with a server that answers every step, and the list of steps it was asked to run. */
async function setupPage(seeded: boolean) {
  const steps: string[] = [], opened: string[] = [];
  server['setup'] = ({ step }) => { steps.push(step); return { ok: { available: true, onPortal: true, guarded: [], requests: 0, dated: 0 } }; };
  const Page = () => { const [on, set] = useState(seeded); return h(OpenTab.Provider, { value: (t: string) => opened.push(t) }, h(Setup, { seeded: on, onDone: () => set(steps.at(-1) !== 'drop') })); };
  return { page: await render(h(Page)), steps, opened };
}
const RESET = 'This deletes the demo requests, every approved answer and the ledger, then loads the demo again.';

test('after the demo is loaded, the one blue button opens the requests', async () => {
  const { page, steps, opened } = await setupPage(false);
  assert.deepEqual(page.blue(), ['Load the demo']);
  await page.click('Load the demo');
  assert.deepEqual(steps, ['check', 'project', 'requestType', 'guard', 'panel', 'clean', 'data', 'requests']);
  assert.deepEqual(page.blue(), ['Open the requests']);
  await page.click('Open the requests');
  assert.deepEqual(opened, ['Requests']);
});

test('reset and removal ask first, and Cancel runs nothing', async () => {
  const { page, steps } = await setupPage(true);
  await page.click('Reset the demo');
  assert.ok(page.text().includes(RESET));
  assert.deepEqual(page.blue(), ['Open the requests']);
  await page.click('Cancel');
  assert.ok(!page.text().includes(RESET));
  await page.click('Remove the demo');
  await page.click('Cancel');
  assert.deepEqual(steps, []);
  await page.click('Reset the demo');
  await page.click('Reset the demo');
  assert.equal(steps.length, 8);
  assert.ok(!page.text().includes(RESET));
  await page.click('Remove the demo');
  await page.click('Remove demo data and validator');
  assert.deepEqual(steps.slice(8), ['unguard', 'clean', 'drop']);
});

test('opening a request takes the person to its card once, unless they have moved on', async () => {
  const went: string[] = [], opener = {}, elsewhere = {}, doc = { activeElement: opener as object };
  const card = { focus: () => { went.push('focus'); doc.activeElement = card; }, scrollIntoView: (o: { behavior: string }) => went.push(o.behavior) };
  let reduced = false;
  Object.assign(globalThis, { document: doc, matchMedia: () => ({ matches: reduced }) });
  const row = (key: string) => ({ key, worker: 'A', category: 'Care 2', country: 'EU', requestedAt: NOW, dueAt: NOW, deliveredAt: null, status: 'Open', done: false, outcome: 'exact' });
  const data = { key: 'P-1', category: 'Care 2', country: 'EU', requestedAt: NOW, dueAt: NOW, ledgerProblem: null, deliveredAt: null, approved: null, earlier: [],
    decision: { exact: { scope: ['Care 2'], status: 'SAFE', figures: {}, why: null }, coarser: [], allowed: ['exact'], recommended: 'exact', repeat: null } };
  let answer!: () => void;
  server['queue'] = () => ({ ok: [row('P-1'), row('P-2')] });
  server['review'] = () => new Promise((yes) => { answer = () => yes({ ok: data }); });
  server['approve'] = () => ({ ok: {} });
  const page = await render(h(RequestsTab), card);
  try {
    await page.click('P-1');
    assert.deepEqual(went, []); // not before the card has loaded
    await page.act(() => answer());
    assert.deepEqual(went, ['focus', 'smooth']);
    await page.press('Approve exact averages');
    await page.act(() => answer()); // the card and the list reload
    assert.deepEqual(went, ['focus', 'smooth']);
    doc.activeElement = opener;
    await page.click('P-2');
    doc.activeElement = elsewhere;
    await page.act(() => answer());
    assert.deepEqual(went, ['focus', 'smooth']);
    doc.activeElement = opener; reduced = true;
    await page.click('P-1');
    await page.act(() => answer());
    assert.deepEqual(went.slice(2), ['focus', 'auto']);
  } finally { delete (globalThis as any).document; delete (globalThis as any).matchMedia; }
});

test('a fallback role is saved only after one is chosen, and the page says so', async () => {
  const saved: string[] = [], SAVE = 'Save fallback role';
  server['reps'] = () => ({ ok: null });
  server['routed'] = () => ({ ok: { answers: [] } });
  server['repChoices'] = () => ({ ok: { teams: [], roles: [{ id: '1', name: 'Administrators' }, { id: '2', name: 'Service Desk Team' }] } });
  server['saveRole'] = ({ id }) => { saved.push(id); return { ok: null }; };
  const page = await render(h(RepsTab)), choose = (value: string) => page.act(() => page.select('role').props.onChange({ target: { value } }));
  assert.match(page.text(), /Choose a role/);
  assert.ok(!page.text().includes('No fallback'));
  assert.deepEqual(page.off(SAVE), [true]);
  await choose('2');
  assert.deepEqual(page.off(SAVE), [false]);
  assert.ok(!page.text().includes('Saved.'));
  await page.click(SAVE);
  assert.deepEqual(saved, ['2']);
  assert.ok(page.text().includes('Saved.'));
  await choose('1');
  assert.ok(!page.text().includes('Saved.'));
  await choose('');
  assert.deepEqual(page.off(SAVE), [true]);
});

test('Requests shows Checking… while firewall verdicts load, then Blocked or Not prepared', async () => {
  const mk = (key: string) => ({ key, worker: 'A', category: 'Care 2', country: 'EU', requestedAt: NOW, dueAt: NOW, deliveredAt: null, status: 'To Do', done: false, outcome: null });
  const resolvers: Record<string, (v: any) => void> = {};
  server['queue'] = () => ({ ok: [mk('P-10'), mk('P-11')] });
  server['review'] = ({ key }) => new Promise((yes) => { resolvers[key] = yes; });
  const page = await render(h(RequestsTab));
  assert.equal(page.text().split('Checking…').length - 1, 2);
  assert.ok(!page.text().includes('Not prepared'));
  await page.act(() => {
    resolvers['P-10']!({ ok: { decision: { exact: { status: 'BLOCKED' } } } });
    resolvers['P-11']!({ ok: { decision: { exact: { status: 'SAFE' } } } });
  });
  assert.ok(!page.text().includes('Checking…'));
  assert.ok(page.text().includes('Blocked by the firewall'));
  assert.ok(page.text().includes('1 blocked by the firewall'));
});

test('Ledger tamper self-test renders with danger alert styling', async () => {
  server['ledger'] = () => ({ ok: { problem: null, entries: [{ seq: 1, ref: 'EARLIER-1', category: 'Care', outcome: 'exact', approvedAt: NOW, hash: 'a'.repeat(64) }] } });
  server['testTamperCheck'] = () => ({ ok: { ok: true, text: 'Tamper detected at entry 1 (test copy; the real ledger was not changed).' } });
  const page = await render(h(LedgerTab));
  await page.click('Test tamper check');
  const alert = page.role('status');
  assert.equal(alert.props.className, 'verdict bad');
  assert.match(page.text(), /Tamper detected at entry 1/);
});
