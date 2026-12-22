// Who receives the exact averages when an answer goes to the workers' representatives (Art. 12(3)).
import { createHash } from 'node:crypto';
import type { Audience, Body, Entry } from '../engine/answers.ts';
import { createTable, insertAll, query, tableExists } from './db.ts';
import { userNames } from './jira.ts';

/** For a site where no team is set up yet. Fictional people without accounts, so nobody can sign in as them. */
const SAMPLE = { name: 'Sample representatives', people: ['Agata R.', 'Jonas L.', 'Mila V.'] };

const listHash = (ids: readonly string[]) => createHash('sha256').update(JSON.stringify([...new Set(ids)].sort())).digest('hex');
const audience = (route: Audience['route'], team: string, name: string, ids: readonly string[]): Audience =>
  ({ route, team, name, count: new Set(ids).size, recipients: listHash(ids) });

/** The audience goes into the ledger; the account IDs go into the recipient table only. */
export interface Recipients { audience: Audience; accounts: readonly string[] }
export const sampleRecipients = (): Recipients => ({ audience: audience('sample', 'sample', SAMPLE.name, SAMPLE.people), accounts: [] });
export const recipientsOf = (reps: { source: 'graph' | 'jira'; team: string; name: string; people: readonly { id: string }[] }): Recipients => {
  const accounts = [...new Set(reps.people.map((p) => p.id))];
  return { audience: audience(reps.source, reps.team, reps.name, accounts), accounts };
};

/** Who may read an answer is fixed at approval. Two rules decide who is on the list:
 *  the person who asked is left out, unless they are also the HR approver (someone testing alone). */
export function chooseRecipients<P extends { id: string }>(people: readonly P[], approver: string, asker: string | undefined): { people: P[]; youAreIn: boolean; askerRemoved: boolean } {
  const drop = asker !== undefined && asker !== approver && people.some((p) => p.id === asker);
  return { people: drop ? people.filter((p) => p.id !== asker) : [...people], youAreIn: people.some((p) => p.id === approver), askerRemoved: drop };
}

// --- The recipient table: one row per account, tied to the ledger entry by the hash of the whole list -----
/** Written before the ledger entry. Rows without a matching entry open nothing, so a stop in between is harmless. */
export async function saveRecipients(ref: string, r: Recipients): Promise<void> {
  if (r.accounts.length === 0) return;
  await createTable('recipient'); // sites set up before this table existed
  await insertAll('recipient', r.accounts.map((id) => [ref, r.audience.recipients, id]), true);
}
export interface RecipientRow { ref: string; list_hash: string; account_id: string }
export const loadRecipients = async (): Promise<RecipientRow[]> => ((await tableExists('recipient')) ? query<RecipientRow>('SELECT ref, list_hash, account_id FROM recipient') : []);

/** The account IDs stored at approval. A list that no longer matches the ledger counts as empty, so it opens for nobody. */
export function accountsOf(e: Pick<Entry, 'ref' | 'body'>, rows: readonly RecipientRow[]): readonly string[] {
  const a = e.body.audience;
  if (!a) return [];
  if ('people' in a) return a.people;
  const list = rows.filter((r) => r.ref === e.ref && r.list_hash === a.recipients).map((r) => r.account_id);
  return listHash(list) === a.recipients ? list : [];
}
export const mayRead = (e: Pick<Entry, 'ref' | 'body'>, rows: readonly RecipientRow[], accountId: string): boolean => accountsOf(e, rows).includes(accountId);

/** The audience as the ledger knows it. It holds names for the sample people only; namedAudience() adds the others for HR. */
export function audienceView(a: Body['audience']): { source: Audience['route']; name: string; count: number; people?: string[] } | undefined {
  if (!a) return undefined;
  if ('people' in a) return { source: a.source, name: a.name, count: a.people.length };
  return { source: a.route, name: a.name, count: a.count, ...(a.route === 'sample' ? { people: SAMPLE.people } : {}) };
}
/** For HR: who received it, by name. Names come from Jira each time and are never stored. If Jira gives none, the count stays alone. */
export async function namedAudience(e: Entry): Promise<ReturnType<typeof audienceView>> {
  const a = audienceView(e.body.audience);
  if (!a || a.people) return a;
  const accounts = accountsOf(e, await loadRecipients());
  const people = accounts.length ? await userNames(accounts).catch((err) => { console.error(`PARITY recipient names: ${err.message}`); return []; }) : [];
  return people.length ? { ...a, people } : a;
}
