// The life of one answer: evaluate -> approve (joins the public pool) -> validator -> Done -> delivered.
import { type Category, type Decision, type Entry, type Explanation, type Member, type Outcome, bodyOf, decide, letter, poolOf, recovered } from '../engine/answers.ts';
import type { PayVar } from '../engine/firewall.ts';
import { change, isSeeded, query } from './db.ts';
import { isDone, listIssues, reply } from './jira.ts';
import { append, type Checked, chain, commit, inspect, keepGap, load, loadChecked, loadLedger, report } from './ledger.ts';
import { Plain } from './plain.ts';
import { namedAudience, type Recipients, saveRecipients } from './recipients.ts';
import { sendTransition } from './workflow.ts';

export interface RequestRow { issue_key: string; worker_id: string; category_id: string; country: string; requested_at: number; due_at: number; delivered_at: number | null }

export async function loadMembers(): Promise<Member[]> {
  const rows = await query<any>(`SELECT w.id, w.sex, w.category_id, p.version, p.base_cents + p.variable_cents AS cents FROM worker w
    JOIN pay p ON p.worker_id = w.id JOIN (SELECT worker_id, MAX(version) AS v FROM pay GROUP BY worker_id) l ON l.worker_id = p.worker_id AND l.v = p.version
    WHERE w.left_at IS NULL ORDER BY w.id`);
  return rows.map((r) => ({ worker: r.id, version: Number(r.version), sex: r.sex, category: r.category_id, cents: Number(r.cents) }));
}
/** Everyone in the records, including the people who have left. */
export const countRecords = async () => Number((await query<{ n: number }>('SELECT COUNT(*) AS n FROM worker'))[0]!.n);
export const loadCategories = () => query<Category>('SELECT id, name, family, level FROM category ORDER BY family, level');
export async function getRequest(key: string): Promise<RequestRow> {
  const [row] = await query<RequestRow>('SELECT * FROM request WHERE issue_key = ?', key);
  if (!row) throw new Plain('This request is not linked to a worker yet.');
  return row;
}
async function evaluate(key: string): Promise<{ request: RequestRow; ledger: Checked; entries: Entry[]; cats: Category[]; decision: Decision }> {
  const [request, ledger, members, cats] = [await getRequest(key), await loadChecked(), await loadMembers(), await loadCategories()], { entries } = ledger;
  return { request, ledger, entries, cats, decision: decide(entries, members, cats, request.category_id, Date.now()) };
}

// --- What HR sees ---------------------------------------------------------------------------------
async function spellOut(why: Explanation): Promise<object> {
  const names = new Map((await query<{ id: string; name: string }>('SELECT id, name FROM worker')).map((w) => [w.id, w.name]));
  const pays = new Map((await query<any>('SELECT worker_id, version, base_cents + variable_cents AS cents FROM pay')).map((p) => [`${p.worker_id}#${p.version}`, Number(p.cents)]));
  const payOf = (v: PayVar) => pays.get(`${v.worker}#${v.version}`)!;
  return {
    kind: why.kind, exposed: names.get(why.exposed.worker), alsoExposed: why.alsoExposed, terms: why.terms,
    ...(why.attacker ? { attacker: names.get(why.attacker) } : {}),
    own: why.own.map((o) => ({ coef: o.coef, cents: payOf(o.pay) })), recovered: recovered(why, payOf), actual: payOf(why.exposed),
  };
}
export async function review(key: string): Promise<object> {
  const { request, ledger, entries, cats, decision: d } = await evaluate(key), checked = report(ledger);
  const name = (id: string) => cats.find((c) => c.id === id)!.name, done = entries.find((e) => e.ref === key);
  const view = async (c: Decision['exact']) => ({ scope: c.body.scope.map(name), status: c.status, figures: c.body.figures, why: c.why ? await spellOut(c.why) : null });
  return {
    key, ledgerProblem: checked.ok ? null : checked.text, category: name(request.category_id), country: request.country, requestedAt: Number(request.requested_at), dueAt: Number(request.due_at), deliveredAt: request.delivered_at && Number(request.delivered_at),
    approved: done ? { seq: done.seq, outcome: done.outcome, scope: done.body.scope.map(name), figures: done.body.figures, asOf: done.body.asOf, approvedAt: done.approvedAt, hash: done.hash, audience: await namedAudience(done) } : null,
    decision: done ? null : {
      exact: await view(d.exact), coarser: await Promise.all(d.coarser.map(view)), allowed: d.allowed, recommended: d.recommended,
      repeat: d.repeat ? { seq: d.repeat.seq, asOf: d.repeat.body.asOf, figures: d.repeat.body.figures } : null,
    },
    earlier: entries.map((e) => ({ seq: e.seq, at: e.approvedAt, category: name(e.category), outcome: e.outcome })),
  };
}

// --- Approve: from here on the answer counts as public (it joins the pool before it is sent) ------
export async function approve(key: string, outcome: Outcome, user: string, to?: Recipients): Promise<{ seq: number }> {
  if (to) await saveRecipients(key, to);
  const entry = await commit(async () => {
    const { request, ledger, entries, decision } = await evaluate(key);
    if (entries.some((e) => e.ref === key)) throw new Plain('An answer to this request is already approved.');
    if (!decision.allowed.includes(outcome)) throw new Plain('This answer is not safe for this request. Reload the page to see what you can send.');
    await keepGap(ledger).catch((e) => console.error(`PARITY ledger gap: ${e?.message}`));
    return chain(entries.at(-1), { ref: key, category: request.category_id, outcome, body: { ...bodyOf(decision, outcome), ...(outcome === 'route' && to ? { audience: to.audience } : {}) }, approvedAt: Date.now(), approvedBy: user });
  }, append);
  return { seq: entry.seq };
}

// --- Validator on every transition into Done. Asks the engine; never trusts an issue property. ----
export async function checkIssue(key: string): Promise<string | undefined> {
  const entries = await loadLedger(), mine = entries.find((e) => e.ref === key);
  if (!mine) return 'PARITY: approve an answer for this request first (open it in the PARITY page or panel).';
  if (poolOf(entries).audit().length > 0) return 'PARITY blocked this: published answers would reveal one person\'s pay.';
  return undefined;
}
export async function validate(args: { issue: { key: string } }): Promise<{ result: boolean; errorMessage: string }> {
  const t0 = Date.now();
  let problem: string | undefined;
  try { problem = await checkIssue(args.issue.key); } catch (e) {
    console.error(`PARITY validator failed closed: ${(e as Error).message}`);
    problem = 'PARITY could not check this answer, so it was not sent. Try again.';
  }
  console.log(`PARITY validator ${args.issue.key} ${problem ? 'stopped' : 'passed'} ${Date.now() - t0} ms`);
  return { result: !problem, errorMessage: problem ?? '' };
}

// --- Send and deliver -----------------------------------------------------------------------------
/** Runs after any move into Done, from PARITY or from Jira itself. The claim makes it happen once. */
export async function deliver(key: string): Promise<boolean> {
  const entry = (await loadLedger()).find((e) => e.ref === key);
  if (!entry || (await change('UPDATE request SET delivered_at = ? WHERE issue_key = ? AND delivered_at IS NULL', Date.now(), key)) !== 1) return false;
  try {
    const cats = await loadCategories(), name = (id: string) => cats.find((c) => c.id === id)!.name;
    await reply(key, letter(entry, entry.body.scope.map(name), name(entry.category)));
    return true;
  } catch (e) {
    await change('UPDATE request SET delivered_at = NULL WHERE issue_key = ?', key);
    throw e;
  }
}
export async function send(key: string): Promise<object> {
  await getRequest(key);
  if (!(await isDone(key))) await sendTransition(key);
  await deliver(key);
  return { sent: key };
}
export async function onIssueUpdated(event: any): Promise<void> {
  const moved = event.changelog?.items?.some((i: any) => i.field === 'status');
  if (moved && event.issue?.fields?.status?.statusCategory?.key === 'done' && (await isSeeded()) && (await deliver(event.issue.key))) console.log(`PARITY delivered ${event.issue.key}`);
}

// --- Lists ------------------------------------------------------------------------------------------
export async function queue(): Promise<object[]> {
  const [rows, issues, entries] = [await query<any>('SELECT r.*, w.name, c.name AS category FROM request r JOIN worker w ON w.id = r.worker_id JOIN category c ON c.id = r.category_id'), await listIssues(), await loadLedger()];
  const linked = new Set(rows.map((r) => r.issue_key));
  return [
    ...rows.map((r) => {
      const issue = issues.find((i) => i.key === r.issue_key), e = entries.find((x) => x.ref === r.issue_key);
      return { key: r.issue_key, worker: r.name, category: r.category, country: r.country, requestedAt: Number(r.requested_at), dueAt: Number(r.due_at), deliveredAt: r.delivered_at && Number(r.delivered_at), status: issue?.status ?? 'To Do', done: issue?.done ?? false, outcome: e?.outcome ?? null };
    }).sort((a, b) => Number(a.done) - Number(b.done) || a.dueAt - b.dueAt),
    ...issues.filter((i) => !linked.has(i.key) && !i.done).map((i) => ({ key: i.key, worker: null, requestedAt: i.created, status: i.status, done: false })),
  ];
}
/** The ledger as it is stored, unchecked, so that a broken one can still be looked at. */
export async function ledgerView(): Promise<object> {
  const [[rows, anchor], cats] = [await load(), await loadCategories()], checked = report(inspect(rows, anchor));
  return { problem: checked.ok ? null : checked.text, entries: rows.map((r) => ({ seq: Number(r.seq), ref: r.ref, category: cats.find((c) => c.id === r.category_id)?.name ?? r.category_id, outcome: r.outcome, approvedAt: Number(r.approved_at), hash: r.hash })) };
}
/** What the worker themself may see: own pay and delivered answers, never a proof or a name. */
export async function workerView(id: string): Promise<object> {
  const [w] = await query<any>('SELECT w.name, c.name AS category FROM worker w JOIN category c ON c.id = w.category_id WHERE w.id = ? AND w.left_at IS NULL', id);
  if (!w) throw new Plain('This worker is not in the company.');
  const own = (await loadMembers()).find((m) => m.worker === id)!, entries = await loadLedger(), cats = await loadCategories();
  const name = (c: string) => cats.find((x) => x.id === c)!.name;
  const requests = await query<any>('SELECT * FROM request WHERE worker_id = ? ORDER BY requested_at DESC', id);
  return { name: w.name, category: w.category, ownPay: own.cents, requests: requests.map((r) => {
    const e = r.delivered_at ? entries.find((x) => x.ref === r.issue_key) : undefined;
    return { key: r.issue_key, country: r.country, requestedAt: Number(r.requested_at), dueAt: Number(r.due_at), deliveredAt: r.delivered_at && Number(r.delivered_at),
      answer: e ? { outcome: e.outcome, letter: letter(e, e.body.scope.map(name), name(e.category)) } : null };
  }) };
}
