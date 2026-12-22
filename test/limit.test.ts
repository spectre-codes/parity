// Forge SQL allows 25 table changes a minute. Going over it must tell people to wait, and waiting must be enough.
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { fail } from './fake-sql.ts'; // first: it takes the place of @forge/sql for everything loaded below
// The real error classes of the two Forge libraries, so the test sees what the app would see.
import { checkResponseError } from '@forge/sql/out/utils/error-handling.js';
import { ProxyRequestError } from '@forge/api/out/api/errors.js';
const { dropTables, isSeeded } = await import('../server/db.ts');
const { verifyLedger } = await import('../server/ledger.ts');
const { seedData } = await import('../server/seed.ts');
const { say } = await import('../server/plain.ts');

const NOW = Date.UTC(2026, 11, 20);
const WAIT = 'Too many setup changes in one minute. Wait one minute, then press the button again.';
const GENERIC = 'PARITY could not finish this. Reload the page and try again.';
const reply = (status: number, body: string) => () => checkResponseError(new Response(body, { status }) as any);
/** What the person reads when this setup step fails. */
const shown = async (step: () => Promise<unknown>) => {
  const e = console.error; console.error = () => undefined;
  try { await step(); } catch (err) { return say(err); } finally { console.error = e; }
  return 'no error';
};
afterEach(() => { fail.tableChange = undefined; });

test('a refused table change says to wait, whichever way Forge refuses it', async () => {
  const refusals = {
    'Forge SQL, with a code': reply(429, '{"code":"RATE_LIMIT_EXCEEDED","message":"Rate limit exceeded"}'),
    'Forge SQL, plain text': reply(429, 'Too Many Requests'),
    'Forge SQL, code without status 429': reply(400, '{"code":"RATE_LIMIT_EXCEEDED","message":"DDL"}'),
    'Forge proxy': async () => { throw new ProxyRequestError(429, 'RATE_LIMITED'); },
  };
  for (const [name, refuse] of Object.entries(refusals)) {
    fail.tableChange = undefined;
    await seedData(NOW);
    fail.tableChange = refuse;
    assert.equal(await shown(() => seedData(NOW)), WAIT, `load, ${name}`);
    assert.equal(await shown(dropTables), WAIT, `remove, ${name}`);
  }
});

test('any other failure of a table change keeps the general sentence', async () => {
  for (const other of [reply(500, 'oops'), reply(400, '{"code":"SQL_EXECUTION_ERROR","message":"Unknown SQL execution error"}')]) {
    fail.tableChange = other;
    assert.equal(await shown(() => seedData(NOW)), GENERIC);
  }
});

test('two resets in one minute: the second says to wait, and after the minute the same button works', async () => {
  let used = 0;
  await dropTables();
  fail.tableChange = async () => { if (++used > 25) await reply(429, 'Too Many Requests')(); };
  assert.equal(await shown(() => seedData(NOW)), 'no error'); // a first load and one reset fit in a minute
  assert.equal(await shown(() => seedData(NOW)), 'no error');
  used = 0; // a new minute
  assert.equal(await shown(() => seedData(NOW)), 'no error');
  assert.equal(await shown(() => seedData(NOW + 1)), WAIT);
  used = 0; // the next minute
  assert.equal(await shown(() => seedData(NOW + 2)), 'no error');
  assert.equal(await isSeeded(), true);
  assert.deepEqual(await verifyLedger(), { ok: true, text: 'Ledger verified: 4 entries, chain intact.' });
});
