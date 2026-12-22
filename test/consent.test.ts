// The first time someone opens PARITY, Forge asks them to allow it. That only works if Forge's own error leaves the resolver.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import './fake-sql.ts'; // first: it takes the place of @forge/sql for everything loaded below
import { NeedsAuthenticationError } from '@forge/api';
// Node hands server/ the whole CommonJS module as the default import; the bundler hands it `default`, as these two lines do.
const real = Object.fromEntries(['@forge/api', '@forge/resolver'].map((m) => [m, import.meta.resolve(m)]));
registerHooks({ resolve: (name, context, next) => (real[name] && context.parentURL?.includes('/server/') ? { url: `data:text/javascript,${encodeURIComponent(`import m from ${JSON.stringify(real[name])}; export * from ${JSON.stringify(real[name])}; export default m.default;`)}`, shortCircuit: true } : next(name, context)) });
const { needsConsent, say } = await import('../server/plain.ts');
const { setSetting, createTable } = await import('../server/db.ts');
const { currentReps, teamsFor } = await import('../server/reps.ts');
const { resolver } = await import('../server/index.ts');

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const desk = (path: string) => json(path.includes('/requesttype') ? { values: [] } : { id: '1', projectId: '10' });
/** Stands in for Forge's network: calls as the app work, calls as the user get `asUser`. The error itself is made by @forge/api. */
const network = (asUser: () => Response) => { (globalThis as any).__forge_fetch__ = async ({ provider }: { provider: string }, path: string) => (provider === 'user' ? asUser() : desk(String(path))); };
(globalThis as any).__forge_runtime__ = {};
const noConsent = () => new Response('', { status: 401, headers: { 'forge-proxy-error': 'NEEDS_AUTHENTICATION_ERR' } });
const quiet = async <T>(f: () => Promise<T>) => { const e = console.error; console.error = () => undefined; try { return await f(); } finally { console.error = e; } };

test('only Forge\'s own error counts as missing consent', () => {
  assert.equal(needsConsent(new NeedsAuthenticationError('Authentication Required', 'atlassian-token-service-key')), true);
  const refused = Object.assign(new Error('GET 401 Unauthorized'), { status: 401 });
  assert.equal(needsConsent(refused), false);
  assert.match(say(refused), /^Jira did not allow this\./);
  assert.equal(needsConsent(undefined), false);
});

test('missing consent leaves every place that used to hide it', async () => {
  await createTable('setting');
  await setSetting('reps', { team: { ari: 'ari:cloud:identity::team/t1', name: 'Works Council' } });
  network(noConsent);
  await assert.rejects(teamsFor('me', 'cloud'), needsConsent);
  await assert.rejects(currentReps(), needsConsent);
  await assert.rejects(quiet(() => (resolver as any)({ call: { functionKey: 'status' }, context: {} }, {})), needsConsent);
});

test('a normal 401 is still a problem to read, not a consent prompt', async () => {
  network(() => json({ message: 'Unauthorized' }, 401));
  assert.deepEqual(await quiet(() => teamsFor('me', 'cloud')), { teams: [], problem: 'Teamwork Graph did not answer.' });
});
