// Resolvers for the PARITY page and panel. Everything except `status` is for HR (project administrators).
// Logs carry names of steps and errors only: no people, no pay.
import Resolver from '@forge/resolver';
import { change, dropTables, insertAll, isSeeded, query } from './db.ts';
import { seedData } from './seed.ts';
import { OPEN } from './company.ts';
import { type Country, dueAt, isCountry, PROFILES } from '../engine/deadline.ts';
import { indicators } from '../engine/indicators.ts';
import { approve, countRecords, ledgerView, loadMembers, queue, review, send, workerView } from './answers.ts';
import { testTamperCheck, verifyLedger } from './ledger.ts';
import { clearReps, repsFor, roles, routedAnswers, saveRole, saveTeam, teamsFor } from './reps.ts';
import { needsConsent, Plain, say } from './plain.ts';
import { recipientsOf, sampleRecipients } from './recipients.ts';
import { addGuard, pinPanel, removeGuard } from './workflow.ts';
import { KEY, createRequest, deleteIssue, ensureProject, ensureRequestType, hasServiceManagement, isHr, listIssues, setDueDate, setProperty } from './jira.ts';

const DAY = 86_400_000;
type Payload = Record<string, any>;

// --- Demo setup, run step by step by the page ---------------------------------------------------
export const setup: Record<string, (p: Payload, user: string) => Promise<unknown>> = {
  check: async () => ({ available: await hasServiceManagement() }),
  project: (_, user) => ensureProject(user),
  requestType: () => ensureRequestType(),
  clean: () => removeDemoIssues(),
  data: () => seedData(Date.now()),
  requests: () => seedRequests(),
  guard: () => addGuard(),
  panel: () => pinPanel(),
  // Taking the demo down: free the workflow first, then delete the data.
  unguard: () => removeGuard(),
  drop: async () => { await dropTables(); return { dropped: true }; },
};

/** Delete only the issues this app created for the demo. Requests raised on the portal stay. */
async function removeDemoIssues(): Promise<{ deleted: number }> {
  if (!(await isSeeded())) return { deleted: 0 };
  const rows = await query<{ issue_key: string }>('SELECT issue_key FROM request WHERE demo = 1');
  for (const r of rows) await deleteIssue(r.issue_key);
  await change('DELETE FROM request WHERE demo = 1');
  return { deleted: rows.length };
}

export async function openRequest(workerId: string, country: Country, requestedAt: number, issueKey?: string): Promise<{ key: string; dated: boolean }> {
  const [w] = await query<{ category_id: string }>('SELECT category_id FROM worker WHERE id = ? AND left_at IS NULL', workerId);
  if (!w) throw new Plain('This worker is not in the company.');
  const key = issueKey ?? (await createRequest()), due = dueAt(requestedAt, country);
  await insertAll('request', [[key, workerId, w.category_id, country, requestedAt, due, null, issueKey ? 0 : 1]]);
  await setProperty(key, 'parity.deadline', { requestedAt: new Date(requestedAt).toISOString(), dueAt: new Date(due).toISOString(), country, basis: PROFILES[country].basis });
  // Only on requests PARITY created. The app works without it, so a refusal does not stop the demo.
  const dated = !issueKey && await setDueDate(key, due).then(() => true, (e) => { console.error(`PARITY due date: ${e.message}`); return false; });
  return { key, dated };
}
async function seedRequests(): Promise<{ requests: number; dated: number }> {
  const now = Date.now();
  let dated = 0;
  for (const o of OPEN) {
    const people = await query<{ id: string }>('SELECT id FROM worker WHERE category_id = ? AND left_at IS NULL ORDER BY id', o.category);
    if ((await openRequest(people[o.asker]!.id, o.country, now - o.daysAgo * DAY)).dated) dated++;
  }
  return { requests: OPEN.length, dated };
}

// --- Resolvers -----------------------------------------------------------------------------------
const r = new Resolver();
const define = (name: string, hrOnly: boolean, f: (p: Payload, user: string, issueKey: string, cloudId: string) => Promise<unknown>) =>
  r.define(name, async ({ payload, context }) => {
    try {
      if (hrOnly && !(await isHr())) return { error: `Only administrators of the ${KEY} project can do this.` };
      return { ok: await f(payload ?? {}, String(context['accountId']), String((context as any).extension?.issue?.key), String((context as any).cloudId)) };
    } catch (e: any) {
      if (needsConsent(e)) throw e; // Forge shows its consent prompt
      console.error(`PARITY ${name}${payload?.['step'] ? ` ${payload['step']}` : ''} failed: ${e?.message}`);
      return { error: say(e) };
    }
  });

define('status', false, async () => ({ hr: await isHr(), seeded: await isSeeded() }));
define('setup', true, async (p, user) => {
  const step = setup[p['step']];
  if (!step) throw new Error('Unknown setup step.');
  return step(p, user);
});
define('workers', true, () => query('SELECT w.id, w.name, w.category_id AS category, c.name AS categoryName FROM worker w JOIN category c ON c.id = w.category_id WHERE w.left_at IS NULL ORDER BY c.family, c.level, w.name'));
define('ask', true, async (p) => {
  if (!isCountry(p['country'])) throw new Plain('Unknown country profile.');
  return openRequest(String(p['worker']), p['country'], Date.now());
});
define('link', true, async (p) => {
  if (!isCountry(p['country'])) throw new Plain('Unknown country profile.');
  const issue = (await listIssues()).find((i) => i.key === p['key'] && !i.done);
  if (!issue) throw new Plain('This is not an open request in the PARITY project.');
  return openRequest(String(p['worker']), p['country'], issue.created, issue.key);
});
define('queue', true, queue);
define('worker', true, (p) => workerView(String(p['worker'])));
define('review', true, (p) => review(String(p['key'])));
define('approve', true, async (p, user) => {
  if (p['outcome'] !== 'route') return approve(String(p['key']), p['outcome'], user);
  if (p['sample'] === true) return approve(String(p['key']), 'route', user, sampleRecipients());
  const reps = await repsFor(user, String(p['key']));
  if (!reps?.people.length) return { choose: true, problem: reps?.problem }; // the screen asks who should receive it
  return approve(String(p['key']), 'route', user, recipientsOf(reps));
});
define('send', true, (p) => send(String(p['key'])));
define('ledger', true, ledgerView);
define('verifyLedger', true, verifyLedger);
define('testTamperCheck', true, testTamperCheck);
define('indicators', true, async () => ({ ...indicators(await loadMembers()), records: await countRecords() }));
define('reps', true, (p, user) => repsFor(user, p['key'] && String(p['key'])));
define('repChoices', true, async (_, user, __, cloudId) => ({ ...(await teamsFor(user, cloudId)), roles: await roles() }));
define('saveTeam', true, (p, user, _, cloudId) => saveTeam(p, user, cloudId));
define('saveRole', true, (p) => saveRole(String(p['id'])));
define('clearReps', true, async () => ({ cleared: await clearReps() }));
// Open to everyone, because representatives are not HR: routedAnswers() checks the stored recipients itself.
define('routed', false, async (_, user) => ((await isSeeded()) ? routedAnswers(user) : { answers: [] }));
// The issue panel knows its own issue.
define('panel', true, (_, __, key) => review(key));
export const resolver = r.getDefinitions();
export { onIssueUpdated, validate } from './answers.ts';
