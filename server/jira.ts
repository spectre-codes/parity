// Jira and Jira Service Management: the project, the request type, the workflow guard and the issues.
import api, { route } from '@forge/api';
import type { Route } from '@forge/api';
import { Plain } from './plain.ts';

export const KEY = 'PARITY';
export const REQUEST_TYPE = 'Pay information request (Art. 7)';
const TEMPLATE = 'com.atlassian.servicedesk:company-managed-blank-service-project';

export async function jira(method: string, path: Route, body?: unknown): Promise<any> {
  const res = await api.asApp().requestJira(path, {
    method, headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-ExperimentalApi': 'opt-in' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await res.text();
  let data: any = text;
  try { data = JSON.parse(text); } catch { /* not JSON */ }
  if (!res.ok) throw Object.assign(new Error(`${method} ${res.status} ${text.slice(0, 500)}`), { status: res.status, data });
  return data;
}
const orMissing = <T>(p: Promise<T>) => p.catch((e) => { if (e.status === 404) return undefined; throw e; });

/** HR = administrators of the PARITY project (or of Jira, before the project exists). Checked as the signed-in user. */
export async function isHr(): Promise<boolean> {
  const ask = async (path: Route, name: string) => {
    const res = await api.asUser().requestJira(path);
    return res.ok && (await res.json()).permissions?.[name]?.havePermission === true;
  };
  return (await ask(route`/rest/api/3/mypermissions?projectKey=${KEY}&permissions=ADMINISTER_PROJECTS`, 'ADMINISTER_PROJECTS'))
    || (await ask(route`/rest/api/3/mypermissions?permissions=ADMINISTER`, 'ADMINISTER'));
}

// --- Project and request type -------------------------------------------------------------------
/** Says no only if the licence list and the project types both say so. If neither can be read, setup goes on. */
export async function hasServiceManagement(): Promise<boolean> {
  const licence = await jira('GET', route`/rest/api/3/instance/license`).catch((e) => console.error(`PARITY licence check: ${e.message}`));
  const apps: { id: string; plan: string }[] = licence?.applications ?? [];
  if (apps.length === 0 || apps.some((a) => a.id === 'jira-servicedesk' && a.plan !== 'UNLICENSED')) return true;
  return jira('GET', route`/rest/api/3/project/type/service_desk/accessible`).then(() => true, (e) => e.status !== 404);
}
export async function ensureProject(lead: string): Promise<{ created: boolean }> {
  if (await orMissing(jira('GET', route`/rest/api/3/project/${KEY}`))) return { created: false };
  await jira('POST', route`/rest/api/3/project`, {
    key: KEY, name: 'PARITY Pay Transparency', projectTypeKey: 'service_desk', projectTemplateKey: TEMPLATE,
    leadAccountId: lead, assigneeType: 'UNASSIGNED', description: 'PARITY demo project. Synthetic data only.',
  });
  return { created: true };
}
export async function findRequestType(): Promise<{ deskId: string; projectId: string; type?: any }> {
  const desk = await jira('GET', route`/rest/servicedeskapi/servicedesk/${KEY}`);
  const all = await jira('GET', route`/rest/servicedeskapi/servicedesk/${desk.id}/requesttype?limit=100`);
  return { deskId: desk.id, projectId: String(desk.projectId), type: all.values.find((r: any) => r.name === REQUEST_TYPE) };
}
/** The API cannot put a request type in a portal group: an administrator does that once. `onPortal` tells whether it is done. */
export async function ensureRequestType(): Promise<{ onPortal: boolean; projectId: string }> {
  let { deskId, projectId, type } = await findRequestType();
  if (!type) {
    const project = await jira('GET', route`/rest/api/3/project/${KEY}`);
    const base = project.issueTypes.find((t: any) => t.name === 'General request') ?? project.issueTypes.find((t: any) => !t.subtask);
    type = await jira('POST', route`/rest/servicedeskapi/servicedesk/${deskId}/requesttype`, {
      issueTypeId: base.id, name: REQUEST_TYPE, helpText: 'Directive (EU) 2023/970, Art. 7',
      description: 'Ask for your pay level and the average pay levels by sex for your category of workers.',
    });
  }
  return { onPortal: (type.groupIds ?? []).length > 0, projectId };
}

// --- Issues ---------------------------------------------------------------------------------------
/** The issue never names the worker and never holds an amount: that link lives in Forge SQL only. */
export async function createRequest(): Promise<string> {
  const { deskId, type } = await findRequestType();
  if (!type) throw new Plain('The request type is missing. Load the demo first.');
  return (await jira('POST', route`/rest/servicedeskapi/request`, { serviceDeskId: deskId, requestTypeId: type.id, requestFieldValues: { summary: REQUEST_TYPE } })).issueKey;
}
export const deleteIssue = (key: string) => orMissing(jira('DELETE', route`/rest/api/3/issue/${key}`));
/** Jira's own "Due date" field, as a UTC day like every due date PARITY shows. The service desk's timers are separate and stay as they are. */
export const setDueDate = (key: string, due: number) => jira('PUT', route`/rest/api/3/issue/${key}?notifyUsers=false`, { fields: { duedate: new Date(due).toISOString().slice(0, 10) } });
export const setProperty = (key: string, name: string, value: unknown) => jira('PUT', route`/rest/api/3/issue/${key}/properties/${name}`, value);

export interface IssueState { key: string; status: string; done: boolean; created: number }
export async function listIssues(): Promise<IssueState[]> {
  const { type } = await findRequestType();
  if (!type) return [];
  const r = await jira('POST', route`/rest/api/3/search/jql`, {
    jql: `project = ${KEY} AND issuetype = ${type.issueTypeId} ORDER BY created DESC`, maxResults: 100, fields: ['status', 'created'],
  });
  return r.issues.map((i: any) => ({ key: i.key, status: i.fields.status.name, done: i.fields.status.statusCategory.key === 'done', created: Date.parse(i.fields.created) }));
}
export const isDone = async (key: string): Promise<boolean> =>
  (await jira('GET', route`/rest/api/3/issue/${key}?fields=status`)).fields.status.statusCategory.key === 'done';
export const reporterOf = async (key: string): Promise<string | undefined> =>
  (await jira('GET', route`/rest/api/3/issue/${key}?fields=reporter`)).fields.reporter?.accountId;
/** Display names, sorted. Fifty accounts a page keeps the address short. */
export async function userNames(accounts: readonly string[]): Promise<string[]> {
  const names: string[] = [];
  for (let i = 0; i < accounts.length; i += 50) {
    const part = accounts.slice(i, i + 50), found = await jira('GET', route`/rest/api/3/user/bulk?${new URLSearchParams([['maxResults', '50'], ...part.map((id) => ['accountId', id])])}`);
    names.push(...part.map((id) => String(found.values.find((u: any) => u.accountId === id)?.displayName || 'Unnamed member')));
  }
  return names.sort((a, b) => a.localeCompare(b));
}
/** The written answer to the requester. Averages only: no names and no individual pay. */
export const reply = (key: string, body: string) => jira('POST', route`/rest/servicedeskapi/request/${key}/comment`, { body, public: true });
