// The guard: every transition into a Done status runs the engine validator, so no answer leaves unchecked.
// Uninstalling the app makes its validators fail, which would lock the transitions: removeGuard() comes first.
import { getAppContext, route } from '@forge/api';
import { randomUUID } from 'node:crypto';
import { KEY, findRequestType, jira } from './jira.ts';
import { Plain } from './plain.ts';

const SEND = 'Send answer';
const moduleId = (key: string) => {
  const c = getAppContext();
  return `ari:cloud:ecosystem::extension/${c.appAri.appId}/${c.environmentAri.environmentId}/static/${key}`;
};
const ours = (v: any) => String(v.parameters?.key ?? '').startsWith(moduleId('parity-'));
const guard = () => ({ ruleKey: 'forge:expression-validator', parameters: { key: moduleId('parity-engine-validator'), config: '{}', id: randomUUID(), disabled: 'false', tag: '' } });

async function edit(change: (w: any, done: Set<string>) => void): Promise<string[]> {
  const { projectId, type } = await findRequestType();
  const found = await jira('POST', route`/rest/api/3/workflows?useTransitionLinksFormat=true`, { projectAndIssueTypes: [{ projectId, issueTypeId: type.issueTypeId }] });
  const w = found.workflows[0];
  // The site may be shared: never touch a workflow that another project uses.
  const usage = await jira('GET', route`/rest/api/3/workflow/${w.id}/projectUsages`);
  if (usage.projects.values.some((p: any) => String(p.id) !== projectId)) throw new Plain(`The workflow "${w.name}" is shared with another project, so PARITY did not change it.`);
  const done = new Set<string>(found.statuses.filter((s: any) => s.statusCategory === 'DONE').map((s: any) => s.statusReference));
  change(w, done);
  const payload = {
    statuses: found.statuses.filter((s: any) => w.statuses.some((x: any) => x.statusReference === s.statusReference))
      .map((s: any) => ({ id: s.id, name: s.name, statusCategory: s.statusCategory, statusReference: s.statusReference, description: s.description ?? '' })),
    workflows: [{ id: w.id, description: w.description, version: w.version, statuses: w.statuses, transitions: w.transitions,
      startPointLayout: w.startPointLayout, loopedTransitionContainerLayout: w.loopedTransitionContainerLayout }],
  };
  const check = await jira('POST', route`/rest/api/3/workflows/update/validation`, { payload, validationOptions: { levels: ['ERROR'] } });
  if (check.errors?.length) throw Object.assign(new Error(`workflow change rejected: ${JSON.stringify(check.errors).slice(0, 400)}`), { status: 400 });
  const saved = await jira('POST', route`/rest/api/3/workflows/update`, payload);
  return saved.workflows[0].transitions.filter((t: any) => (t.validators ?? []).some(ours)).map((t: any) => t.name);
}

export const addGuard = async () => ({ guarded: await edit((w, done) => {
  w.transitions = w.transitions.filter((t: any) => !String(t.name).startsWith(SEND));
  const used = new Set(w.transitions.map((t: any) => Number(t.id)));
  let id = 900;
  while (used.has(id)) id++;
  const to = w.statuses.find((s: any) => done.has(s.statusReference)).statusReference;
  w.transitions.push({ id: String(id), name: SEND, description: 'Checked by PARITY', type: 'DIRECTED', toStatusReference: to, actions: [], triggers: [], properties: {}, validators: [],
    links: w.statuses.filter((s: any) => !done.has(s.statusReference)).map((s: any) => ({ fromStatusReference: s.statusReference })) });
  for (const t of w.transitions) if (done.has(t.toStatusReference)) t.validators = [...(t.validators ?? []).filter((v: any) => !ours(v)), guard()];
}) });

export const removeGuard = async () => ({ guarded: await edit((w) => {
  w.transitions = w.transitions.filter((t: any) => t.name !== SEND);
  for (const t of w.transitions) t.validators = (t.validators ?? []).filter((v: any) => !ours(v));
}) });

export async function pinPanel(): Promise<object> {
  const { projectId } = await findRequestType();
  await jira('POST', route`/rest/api/3/forge/panel/action/bulk/async`, { moduleId: moduleId('parity-panel'), projectList: [{ projectIdOrKey: projectId, action: 'PIN' }] });
  return { project: KEY };
}

/** Move the issue to Done as the app. The validator still runs, and its own message is passed on. */
export async function sendTransition(key: string): Promise<void> {
  const { transitions } = await jira('GET', route`/rest/api/3/issue/${key}/transitions`);
  const t = transitions.find((x: any) => x.name === SEND) ?? transitions.find((x: any) => x.to?.statusCategory?.key === 'done');
  if (!t) throw new Plain('This request has no transition into Done from its current status.');
  try { await jira('POST', route`/rest/api/3/issue/${key}/transitions`, { transition: { id: t.id } }); } catch (e: any) {
    const own = [...(e.data?.errorMessages ?? []), ...Object.values(e.data?.errors ?? {})].find((m) => String(m).startsWith('PARITY'));
    throw own ? new Plain(String(own)) : e;
  }
}
