import { useContext, useState } from 'react';
import { SAMPLE_LABEL } from '../../engine/answers.ts';
import { Action, Badge, call, day, euro, Legal, OpenTab, Problem, Skeleton, useCall } from './lib.tsx';

export interface Reps { source: 'graph' | 'jira'; name: string; people: { id: string; name: string }[]; youAreIn: boolean; askerRemoved: boolean; problem?: string }
export const SourceBadge = ({ source }: { source: string }) => (
  source === 'graph' ? <Badge tone="info">Teamwork Graph</Badge> : <Badge>{source === 'sample' ? SAMPLE_LABEL : 'Jira fallback'}</Badge>);

export function RepsLine({ reps, loading }: { reps: Reps | null | undefined; loading?: boolean }) {
  if (loading && !reps) return <small>Reading the representatives from Teamwork Graph…</small>;
  if (!reps) return <small>No representatives chosen yet.</small>;
  return (
    <span className="people"><strong>{reps.name}</strong> {reps.people.length > 0 && <SourceBadge source={reps.source} />}
      {reps.people.map((p) => <span key={p.id} className="person">{p.name}</span>)}
      {reps.problem && <small>{reps.problem}{reps.source === 'jira' ? ' A Jira project role is used instead.' : ''}</small>}
      {reps.youAreIn && <span className="caution">You are in this team, so you will also receive the exact answer.</span>}
      {reps.askerRemoved && <span className="caution">The person who asked was removed from the recipients.</span>}
    </span>
  );
}

export function CurrentReps({ issue }: { issue: string }) {
  const r = useCall<Reps | null>('reps', { key: issue });
  const openTab = useContext(OpenTab), loading = !('data' in r);
  if (r.error) return <Problem text={r.error} />;
  return <><RepsLine reps={r.data} loading={loading} />{!loading && !r.data && <button type="button" className="button default" onClick={() => openTab('Representatives')}>Pick their team</button>}</>;
}

/** The sample representatives are part of approving one answer, so they cannot be chosen from this tab. */
const NobodyChosen = () => (
  <><p><strong>No representatives chosen yet.</strong></p>
    <p className="lead">Without them, the exact averages in a blocked answer can go to no one: Art. 12(3) lets national law give them to the workers' representatives instead of the worker.</p>
    <p className="lead">No team to choose? When you approve an answer for the representatives in Requests, you can use sample representatives (synthetic).</p></>
);

interface Choices { teams: { ari: string; name: string }[]; roles: { id: string; name: string }[]; problem?: string }
export function RepsTab() {
  const now = useCall<Reps | null>('reps'), list = useCall<Choices>('repChoices');
  const [team, setTeam] = useState(''), [link, setLink] = useState(''), [role, setRole] = useState(''), [saved, setSaved] = useState(false);
  const c = list.data;
  return (
    <section>
      <h1 className="title">Workers' representatives</h1>
      <p className="lead">When the firewall blocks an answer, the exact averages can go to these people only (Art. 12(3), where national law provides).</p>
      <div className="card"><h2>Chosen now</h2>{now.data ? <RepsLine reps={now.data} /> : now.error ? null : 'data' in now ? <NobodyChosen /> : <Skeleton label="Reading the representatives from Teamwork Graph…" />}<Problem text={now.error} />
        {now.data && <div className="buttons"><Action run={async () => { await call('clearReps'); setSaved(false); await now.reload(); }}>Clear saved team</Action></div>}</div>
      <div className="card"><h2>Choose their team</h2>
        <Problem text={list.error} />
        {!c && !list.error && <Skeleton label="Reading your teams from Teamwork Graph…" />}
        {c && (c.teams.length > 0 ? (
          <div className="field"><label htmlFor="team">Atlassian team</label>
            <select id="team" value={team} onChange={(e) => setTeam(e.target.value)}><option value="">Choose a team</option>{c.teams.map((t) => <option key={t.ari} value={t.ari}>{t.name}</option>)}</select>
            <Action kind="primary" disabled={!team} run={async () => { await call('saveTeam', c.teams.find((t) => t.ari === team)); await now.reload(); }}>Use this team</Action>
          </div>
        ) : <p className="lead">{c.problem ?? 'Teamwork Graph lists no teams for you.'} Paste a team link instead.</p>)}
        <details open={c?.teams.length === 0 || undefined}><summary>Team not in the list, or Teamwork Graph unavailable?</summary>
          <div className="field"><label htmlFor="team-link">Link to the team's page</label><input id="team-link" size={50} value={link} onChange={(e) => setLink(e.target.value)} />
            <Action disabled={!link} run={async () => { await call('saveTeam', { link }); setLink(''); await now.reload(); }}>Use the team from this link</Action></div>
          <div className="field"><label htmlFor="role">Project role to use if Teamwork Graph does not answer</label>
            <select id="role" value={role} onChange={(e) => { setRole(e.target.value); setSaved(false); }}><option value="">Choose a role</option>{c?.roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select>
            <Action disabled={!role} run={async () => { setSaved(false); await call('saveRole', { id: role }); setSaved(true); await now.reload(); }}>Save fallback role</Action></div>
          <small role="status">{saved && 'Saved.'}</small>
        </details>
      </div>
      <RoutedAnswers key={now.data?.name} />
    </section>
  );
}

type Answers = { answers: { seq: number; ref: string; category: string; asOf: number; figures: Record<string, { mean: number } | undefined>; to: { source: string; name: string } }[] };
/** The representatives' own view. The server returns only answers whose stored recipients include the reader. `alone`: nothing else on the page has a main heading. */
export function RoutedAnswers({ alone }: { alone?: boolean }) {
  const q = useCall<Answers>('routed'), d = q.data;
  return (
    <section>
      {alone ? <h1 className="title">Answers for the representatives</h1> : <h2 className="title">Answers for the representatives</h2>}
      <Problem text={q.error} />
      <p className="lead">Only the people chosen when an answer was approved can read it here.</p>
      {!d && !q.error && <Skeleton rows lines={2} />}
      {d?.answers.length === 0 && <p className="lead">No answer has been given to you.</p>}
      {d && d.answers.length > 0 && (
        <table className="queue"><thead><tr><th>Request</th><th>Category</th><th className="num">Women, average</th><th className="num">Men, average</th><th>As of</th><th>Given to</th></tr></thead>
          <tbody>{d.answers.map((a) => <tr key={a.seq}><td>{a.ref}</td><td>{a.category}</td><td className="num">{a.figures['women'] ? euro(a.figures['women'].mean) : 'none'}</td><td className="num">{a.figures['men'] ? euro(a.figures['men'].mean) : 'none'}</td><td>{day(a.asOf)}</td><td>{a.to.name} <SourceBadge source={a.to.source} /></td></tr>)}</tbody>
        </table>
      )}
      <Legal />
    </section>
  );
}
