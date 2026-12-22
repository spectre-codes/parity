import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Body, Entry } from '../engine/answers.ts';
import { chain, type Row, toRow, verify } from '../server/ledger.ts';
import { chooseRecipients, mayRead, type RecipientRow, recipientsOf } from '../server/recipients.ts';

const people = ['ana', 'ben', 'hr'].map((id) => ({ id, name: id }));
const asRow = (e: Entry): Row => { const [seq, ref, category_id, outcome, body, approved_at, approved_by, prev_hash, hash] = toRow(e) as any[]; return { seq, ref, category_id, outcome, body, approved_at, approved_by, prev_hash, hash }; };
const body = (audience?: Body['audience']): Body => ({ scope: ['c'], groups: { women: [['w1', 1]] }, figures: { women: { n: 1, mean: 1 } }, asOf: 0, ...(audience ? { audience } : {}) });
const draft = (ref: string, b: Body) => ({ ref, category: 'c', outcome: 'route' as const, body: b, approvedAt: 0, approvedBy: 'hr' });
const to = recipientsOf({ source: 'graph', team: 'team/1', name: 'Council', people });
const rows: RecipientRow[] = to.accounts.map((account_id) => ({ ref: 'NEW', list_hash: to.audience.recipients, account_id }));

test('the person who asked is removed, the approver is only warned', () => {
  assert.deepEqual(chooseRecipients(people, 'hr', 'ben'), { people: [people[0], people[2]], youAreIn: true, askerRemoved: true });
  assert.deepEqual(chooseRecipients(people, 'hr', 'hr'), { people, youAreIn: true, askerRemoved: false }); // testing alone
  assert.deepEqual(chooseRecipients(people, 'other', 'app'), { people, youAreIn: false, askerRemoved: false });
});

test('old entries with account IDs and new entries without them verify in one chain', () => {
  const old = chain(undefined, draft('OLD', body({ source: 'graph', name: 'Council', people: ['ana'] }))), now = chain(old, draft('NEW', body(to.audience)));
  assert.deepEqual(verify([old, now].map(asRow)), [old, now]);
  for (const id of to.accounts) assert.ok(!JSON.stringify(now.body).includes(`"${id}"`), `${id} is in the ledger body`);
  const edited = asRow(now);
  assert.throws(() => verify([asRow(old), { ...edited, body: edited.body.replace('"count":3', '"count":4') }]), /entry 2/);
});

test('only people on the list stored at approval can read a routed answer', () => {
  const old = { ref: 'OLD', body: body({ source: 'graph', name: 'Council', people: ['ana'] }) }, now = { ref: 'NEW', body: body(to.audience) };
  assert.deepEqual(['ana', 'ben', 'late'].map((id) => mayRead(old, rows, id)), [true, false, false]);
  assert.deepEqual(['ana', 'ben', 'late'].map((id) => mayRead(now, rows, id)), [true, true, false]);
  assert.equal(mayRead({ ...now, ref: 'OTHER' }, rows, 'ana'), false);
  // A row added to the table by hand no longer matches the hash in the ledger, so the list opens for nobody.
  const padded = [...rows, { ...rows[0]!, account_id: 'late' }];
  assert.deepEqual(['ana', 'late'].map((id) => mayRead(now, padded, id)), [false, false]);
});
