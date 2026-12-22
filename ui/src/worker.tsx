import { useState } from 'react';
import { type Country, PROFILES, dueAt } from '../../engine/deadline.ts';
import { HOURLY_NOTE, HOURS } from '../../engine/answers.ts';
import { Clock } from './clock.tsx';
import { Action, Badge, call, dueDay, euro, Legal, Problem, Skeleton, useCall } from './lib.tsx';

export interface Person { id: string; name: string; category: string; categoryName: string }
export function PersonSelect({ people, value, onChange, id }: { people: Person[]; value: string; onChange: (id: string) => void; id: string }) {
  const groups = Map.groupBy(people, (p) => p.categoryName);
  return (
    <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">Choose a worker</option>
      {[...groups].map(([name, list]) => <optgroup key={name} label={name}>{list.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</optgroup>)}
    </select>
  );
}
export const CountrySelect = ({ value, onChange, id }: { value: Country; onChange: (c: Country) => void; id: string }) => (
  <select id={id} value={value} onChange={(e) => onChange(e.target.value as Country)}>
    {Object.entries(PROFILES).map(([c, p]) => <option key={c} value={c}>{p.name}{p.draft ? ' (Draft)' : ''}</option>)}
  </select>
);

interface View { name: string; category: string; ownPay: number; requests: { key: string; country: Country; requestedAt: number; dueAt: number; deliveredAt: number | null; answer: { outcome: string; letter: string } | null }[] }

/** The page opens on the worker who asked first in the demo, so it is never empty. */
export const firstShown = (people: Person[]) => (people.find((p) => p.name === 'Katarina F.') ?? people[0])?.id ?? '';

export function WorkerTab() {
  const people = useCall<Person[]>('workers'), [picked, setPicked] = useState<string>(), who = picked ?? firstShown(people.data ?? []);
  return (
    <section>
      <h1 className="title">Act as a worker <Badge tone="info">Demo mode</Badge></h1>
      <p className="lead">Everyone in this company is synthetic. Pick one to see what that worker sees, and to ask the question Art. 7 gives every worker the right to ask.</p>
      <Problem text={people.error} />
      <div className="field"><label htmlFor="who">Worker</label><PersonSelect id="who" people={people.data ?? []} value={who} onChange={setPicked} /></div>
      {!people.data && !people.error && <Loading />}
      {who && <Mine key={who} id={who} />}
      <Legal />
    </section>
  );
}

const Loading = () => <div className="split"><div className="card"><Skeleton lines={5} /></div><div className="card"><Skeleton lines={3} /></div></div>;

function Mine({ id }: { id: string }) {
  const v = useCall<View>('worker', { worker: id }), [country, setCountry] = useState<Country>('EU'), w = v.data;
  if (!w) return v.error ? <Problem text={v.error} /> : <Loading />;
  return (
    <div className="split">
      <div className="card">
        <h2>{w.name}</h2><p className="lead">{w.category}</p>
        <dl className="facts"><dt>Your own pay level</dt><dd>{euro(w.ownPay)} a year<small>{euro(w.ownPay / HOURS)} an hour</small></dd></dl>
        <p className="lead small">{HOURLY_NOTE}</p>
        <p className="lead small">Read from Forge SQL. It is never written in a Jira issue or a comment.</p>
        <div className="field"><label htmlFor="country">Country rules</label><CountrySelect id="country" value={country} onChange={setCountry} /></div>
        <p className="lead small">Answer due by {dueDay(dueAt(Date.now(), country))}.<br />{PROFILES[country].basis}</p>
        <Action kind="primary" run={async () => { await call('ask', { worker: id, country }); await v.reload(); }}>Ask for my pay information</Action>
      </div>
      <div className="card">
        <h2>Your requests</h2><Problem text={v.error} />
        {w.requests.length === 0 && <p className="lead">None yet.</p>}
        {w.requests.map((r) => (
          <article key={r.key} className="request">
            <div className="row"><strong>{r.key}</strong><Clock requestedAt={r.requestedAt} dueAt={r.dueAt} country={r.country} deliveredAt={r.deliveredAt} /></div>
            {r.answer ? <div className="letter">{r.answer.letter.split('\n\n').slice(1).map((p) => <p key={p}>{p}</p>)}</div> : <p className="lead">HR is preparing your answer.</p>}
          </article>
        ))}
      </div>
    </div>
  );
}
