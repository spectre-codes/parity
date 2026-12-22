// Workers' representatives = members of one Atlassian team, read from Teamwork Graph as the signed-in user
// (apps cannot read teams themselves). If the graph cannot answer, a Jira project role stands in.
import api, { route } from '@forge/api';
import { change, getSetting, setSetting } from './db.ts';
import { KEY, findRequestType, jira, reporterOf } from './jira.ts';
import { loadCategories } from './answers.ts';
import { loadLedger } from './ledger.ts';
import { needsConsent, Plain, say } from './plain.ts';
import { audienceView, chooseRecipients, loadRecipients, mayRead } from './recipients.ts';

export interface Team { ari: string; name: string }
export interface Reps { source: 'graph' | 'jira'; team: string; name: string; people: { id: string; name: string }[]; problem?: string }
interface Saved { team?: Team; role?: { id: string; name: string } }

const USER_TEAMS = 'query parity_userTeams($userId: ID!, $after: String) { atlassianUserInTeams(userId: $userId, first: 25, after: $after) { edges { node { __typename ... on AtlassianTeam { id displayName } } } pageInfo { hasNextPage endCursor } } }';
const SPACE_TEAMS = 'query parity_spaceTeams($spaceAri: ID!, $after: String) { atlassianTeamsBySpace(spaceAri: $spaceAri, first: 25, after: $after) { edges { node { __typename ... on AtlassianTeam { id displayName } } } pageInfo { hasNextPage endCursor } } }';
const TEAM_MEMBERS = 'query parity_teamMembers($teamAri: ID!, $after: String) { atlassianTeamMembers(teamAri: $teamAri, first: 25, after: $after) { edges { node { __typename ... on AtlassianUser { id accountId name } } } pageInfo { hasNextPage endCursor } } }';

/** Reads every page (the API refuses more than 25 a page). Edges and nodes can be null in a reply, and errors can arrive with HTTP 200. */
async function graph(q: string, variables: Record<string, string>, field: string): Promise<any[]> {
  const nodes: any[] = [];
  for (let after: string | undefined; ;) {
    let res: any, body: any, errText = '';
    for (let attempt = 0; attempt < 2; attempt++) {
      res = await api.asUser().requestTeamworkGraph(q, after ? { ...variables, after } : variables);
      body = await res.json().catch(() => undefined);
      errText = body?.errors?.map((e: any) => e.message).join('; ') ?? '';
      if (res.ok && body && !body.errors?.length) break;
      if (attempt === 0 && (res.status >= 500 || /temporarily unavailable|retry after/i.test(errText))) {
        await new Promise((r) => setTimeout(r, 400));
        continue;
      }
      throw Object.assign(new Error(`Teamwork Graph: HTTP ${res.status} ${errText}`.slice(0, 300)), { from: 'graph' });
    }
    const page = body.data?.[field], next = page?.pageInfo?.hasNextPage ? page.pageInfo.endCursor : undefined;
    nodes.push(...(page?.edges ?? []).map((e: any) => e?.node).filter((n: any) => n?.id));
    if (!next || next === after) return nodes;
    after = next;
  }
}

export async function teamsFor(accountId: string, cloudId: string): Promise<{ teams: Team[]; problem?: string }> {
  const { projectId } = await findRequestType();
  const found = await Promise.allSettled([
    graph(USER_TEAMS, { userId: `ari:cloud:identity::user/${accountId}` }, 'atlassianUserInTeams'),
    graph(SPACE_TEAMS, { spaceAri: `ari:cloud:jira:${cloudId}:project/${projectId}` }, 'atlassianTeamsBySpace'),
  ]);
  const teams = new Map<string, Team>(), problems: string[] = [];
  for (const f of found) {
    if (f.status === 'rejected') { if (needsConsent(f.reason)) throw f.reason; console.error(`PARITY teams: ${f.reason?.message}`); problems.push(say(f.reason)); }
    else for (const t of f.value) if (t.displayName) teams.set(t.id, { ari: t.id, name: t.displayName });
  }
  return { teams: [...teams.values()].sort((a, b) => a.name.localeCompare(b.name)), ...(problems.length ? { problem: problems[0]! } : {}) };
}
const members = async (ari: string) => (await graph(TEAM_MEMBERS, { teamAri: ari }, 'atlassianTeamMembers')).map((n) => ({ id: String(n.accountId), name: String(n.name ?? 'Unnamed member') }));

export async function roles(): Promise<{ id: string; name: string }[]> {
  const all = await jira('GET', route`/rest/api/3/project/${KEY}/role`);
  return Object.entries(all).map(([name, url]) => ({ id: String(url).split('/').pop()!, name })).filter((r) => !r.name.startsWith('atlassian-')).sort((a, b) => a.name.localeCompare(b.name));
}
/** The people in a role, including the members of every group in it. A person listed twice counts once. */
async function roleMembers(id: string): Promise<{ id: string; name: string }[]> {
  const r = await jira('GET', route`/rest/api/3/project/${KEY}/role/${id}`), people = new Map<string, string>();
  for (const a of r.actors) {
    if (a.actorUser?.accountId) people.set(a.actorUser.accountId, a.displayName);
    else if (a.actorGroup?.groupId) for (const u of await groupMembers(a.actorGroup.groupId)) people.set(u.accountId, u.displayName);
  }
  return [...people].map(([id, name]) => ({ id, name }));
}
async function groupMembers(groupId: string): Promise<{ accountId: string; displayName: string }[]> {
  const people: any[] = [];
  for (;;) {
    const page = await jira('GET', route`/rest/api/3/group/member?groupId=${groupId}&startAt=${people.length}&maxResults=50`);
    people.push(...page.values);
    if (page.isLast || page.values.length === 0) return people.filter((u) => u.accountType !== 'app');
  }
}

export async function currentReps(): Promise<Reps | null> {
  const saved = (await getSetting<Saved>('reps')) ?? {};
  let problem: string | undefined;
  if (saved.team) {
    try {
      const people = await members(saved.team.ari);
      if (people.length) return { source: 'graph', team: saved.team.ari, name: saved.team.name, people };
      problem = 'Teamwork Graph shows no members in this team.';
    } catch (e: any) {
      if (needsConsent(e)) throw e;
      console.error(`PARITY reps: ${e.message}`);
      problem = say(e);
    }
  }
  if (saved.role) return { source: 'jira', team: `role/${saved.role.id}`, name: saved.role.name, people: await roleMembers(saved.role.id), ...(problem ? { problem } : {}) };
  return problem ? { source: 'graph', team: saved.team!.ari, name: saved.team!.name, people: [], problem } : null;
}
/** The chosen representatives as they apply to the signed-in HR user and, if given, to one request. */
export async function repsFor(user: string, key?: string): Promise<(Reps & { youAreIn: boolean; askerRemoved: boolean }) | null> {
  const reps = await currentReps();
  return reps && { ...reps, ...chooseRecipients(reps.people, user, key && reps.people.length ? await reporterOf(key) : undefined) };
}

/** A team picked from the list or pasted as a link. Saved only if its members can be read. */
export async function saveTeam(input: { ari?: string; name?: string; link?: string }, user: string, cloudId: string): Promise<Team> {
  const id = input.link?.match(/team\/([0-9a-f-]{36})/i)?.[1];
  if (input.link && !id) throw new Plain('That link has no team ID. It should contain /team/ followed by a long ID.');
  const ari = id ? `ari:cloud:identity::team/${id}` : String(input.ari);
  if (!/^ari:cloud:identity::team\/[0-9a-z-]+$/i.test(ari)) throw new Plain('Choose a team from the list.');
  if ((await members(ari)).length === 0) throw new Plain('Teamwork Graph shows no members in that team, so it cannot act as representatives.');
  // A link has no name in it. Teamwork Graph names only teams this user is in and teams linked to the space.
  const name = input.name || (await teamsFor(user, cloudId).catch((e) => { if (needsConsent(e)) throw e; return undefined; }))?.teams.find((t) => t.ari.toLowerCase() === ari.toLowerCase())?.name;
  const team = { ari, name: (name || 'Team (name not available)').slice(0, 120) };
  await setSetting('reps', { ...(await getSetting<Saved>('reps')), team });
  return team;
}
export async function saveRole(id: string): Promise<void> {
  const role = (await roles()).find((r) => r.id === id), saved = (await getSetting<Saved>('reps')) ?? {};
  await setSetting('reps', { ...(saved.team ? { team: saved.team } : {}), ...(role ? { role } : {}) });
}
/** Forgets the chosen team and the fallback role. Answers already approved keep their recipients. */
export const clearReps = () => change("DELETE FROM setting WHERE k = 'reps'");

// --- What representatives may read (Art. 12(3)) --------------------------------------------------
/** Only the people stored when the answer was approved. Joining or leaving the team later changes nothing. */
export async function routedAnswers(accountId: string): Promise<{ answers: object[] }> {
  const [ledger, rows, cats] = [await loadLedger(), await loadRecipients(), await loadCategories()];
  const name = (id: string) => cats.find((c) => c.id === id)!.name;
  return { answers: ledger.filter((e) => e.outcome === 'route' && mayRead(e, rows, accountId))
    .map((e) => ({ seq: e.seq, ref: e.ref, category: name(e.category), figures: e.body.figures, asOf: e.body.asOf, to: audienceView(e.body.audience) })) };
}
