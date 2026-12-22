import { type RefObject, useEffect, useRef, useState } from 'react';
import { type Country, PROFILES } from '../../engine/deadline.ts';
import { Clock, daysLeft, urgency } from './clock.tsx';
import { Action, Badge, call, day, dueDay, Legal, Problem, Skeleton, type Tone, useArrival, useCall } from './lib.tsx';
import { Review } from './review.tsx';
import { CountrySelect, type Person, PersonSelect } from './worker.tsx';

interface Row { key: string; worker: string | null; category: string; country: Country; requestedAt: number; dueAt: number; deliveredAt: number | null; status: string; done: boolean; outcome: string | null }
export const OUTCOME: Record<string, [label: string, tone: Tone]> = {
  exact: ['Exact averages', 'good'], repeat: ['Earlier answer repeated', 'info'], coarser: ['Broader group', 'info'], route: ['To the representatives', 'warn'],
};

/** Open, linked to a worker, and nothing approved yet. */
const waiting = (r: Row) => !!r.worker && !r.outcome && !r.done && !r.deliveredAt;
type Verdicts = Record<string, 'SAFE' | 'BLOCKED' | null | undefined>;
/** What the firewall says about each waiting request: the same read-only call as the review card, in small batches.
 *  Asked again whenever the queue reloads, because every approved answer can change the others. */
function useVerdicts(rows: Row[] | undefined): Verdicts {
  const [verdicts, set] = useState<Verdicts>({});
  useEffect(() => {
    let current = true;
    set({});
    void (async () => {
      const pending = (rows ?? []).filter(waiting);
      for (let i = 0; i < pending.length; i += 4) {
        const batch = await Promise.all(pending.slice(i, i + 4).map(async ({ key }) => [
          key,
          await call<{ decision: { exact: { status: 'SAFE' | 'BLOCKED' } } | null }>('review', { key }).then((d) => d.decision?.exact.status ?? null, () => null),
        ] as const));
        if (!current) return;
        set((old) => ({ ...old, ...Object.fromEntries(batch) }));
      }
    })();
    return () => { current = false; };
  }, [rows]);
  return verdicts;
}

/** What is still open, from the rows on this page. The blocked ones are counted only when every waiting request has been checked, so the number is never too low. They are part of the not prepared ones. */
export function Summary({ rows, verdicts }: { rows: Row[]; verdicts: Verdicts }) {
  const asked = rows.filter(waiting).map((r) => verdicts[r.key]), blocked = asked.every(Boolean) ? asked.filter((v) => v === 'BLOCKED').length : 0;
  const open = rows.filter((r) => !r.done && !r.deliveredAt), ready = open.filter((r) => r.outcome).length, timed = open.filter((r) => r.worker);
  const late = timed.filter((r) => daysLeft(r.dueAt) < 0).length, [next] = timed.filter((r) => daysLeft(r.dueAt) >= 0).sort((a, b) => a.dueAt - b.dueAt);
  return (
    <p className="summary">
      <span><strong>{open.length}</strong> open {open.length === 1 ? 'request' : 'requests'}</span>
      {open.length > ready && <span><strong>{open.length - ready}</strong> not prepared{blocked > 0 && <> <span className="bad">(<strong>{blocked}</strong> blocked by the firewall)</span></>}</span>}
      {ready > 0 && <span><strong>{ready}</strong> approved, not sent</span>}
      {late > 0 && <span className="bad"><strong>{late}</strong> past the deadline</span>}
      {next && <span className={urgency(daysLeft(next.dueAt))}>next deadline <strong>{dueDay(next.dueAt)}</strong> ({PROFILES[next.country].name})</span>}
    </p>
  );
}

export function RequestsTab() {
  const q = useCall<Row[]>('queue'), [open, setOpen] = useState<string>(), opened = useRef<Element | null>(null);
  const toggle = (key: string) => { opened.current = key === open ? null : document.activeElement; setOpen(key === open ? undefined : key); };
  const rows = q.data ?? [], chosen = rows.find((r) => r.key === open), verdicts = useVerdicts(q.data);
  return (
    <section>
      <h1 className="title">Pay information requests</h1>
      <p className="lead">Every request starts a legal deadline. Every answer prepared in PARITY goes through the Disclosure Firewall before it can be sent.</p>
      <Problem text={q.error} />
      {!q.data && !q.error && <Skeleton rows lines={4} />}
      {q.data && rows.length === 0 && <p className="lead">No requests yet. Use "Act as a worker" to make one.</p>}
      {rows.length > 0 && <Summary rows={rows} verdicts={verdicts} />}
      {rows.length > 0 && (
        <table className="queue"><thead><tr><th>Request</th><th>Worker and category</th><th>Deadline</th><th className="answer">Answer</th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.key} className={r.key === open ? 'open' : ''}>
              <td><button className="link" aria-expanded={r.key === open} onClick={() => toggle(r.key)}>{r.key}</button><small>{r.status}</small></td>
              <td>{r.worker ? <>{r.worker}<small>{r.category}</small></> : <><Badge tone="warn">Not linked to a worker</Badge><small>Raised {day(r.requestedAt)}</small></>}</td>
              <td>{r.worker ? <Clock requestedAt={r.requestedAt} dueAt={r.dueAt} country={r.country} deliveredAt={r.deliveredAt} legal /> : 'Starts from the day it was raised'}</td>
              <td>{r.outcome ? <Badge tone={OUTCOME[r.outcome]![1]}>{OUTCOME[r.outcome]![0]}</Badge>
                : !waiting(r) ? <Badge>Not prepared</Badge>
                : verdicts[r.key] === undefined ? <Badge>Checking…</Badge>
                : verdicts[r.key] === 'BLOCKED' ? <><Badge tone="bad">Blocked by the firewall</Badge><small>Not prepared</small></>
                : <Badge>Not prepared</Badge>}</td>
            </tr>
          ))}</tbody>
        </table>
      )}
      {chosen?.worker && <Review key={chosen.key} issue={chosen.key} changed={q.reload} opened={opened} />}
      {chosen && !chosen.worker && <LinkWorker key={chosen.key} issue={chosen.key} done={q.reload} opened={opened} />}
      <Legal />
    </section>
  );
}

function LinkWorker({ issue, done, opened }: { issue: string; done: () => Promise<void>; opened: RefObject<Element | null> }) {
  const people = useCall<Person[]>('workers'), [who, setWho] = useState(''), [country, setCountry] = useState<Country>('EU'), card = useArrival(opened, !!people.data);
  return (
    <div className="card" ref={card} tabIndex={-1} role="group" aria-labelledby="card-title"><h2 id="card-title">Who raised {issue}?</h2>
      <p className="lead">Requests from the portal carry no pay data. Link this one to a worker to start the deadline from the day it was raised.</p>
      <Problem text={people.error} />
      <div className="field"><label htmlFor="link">Worker</label><PersonSelect id="link" people={people.data ?? []} value={who} onChange={setWho} /></div>
      <div className="field"><label htmlFor="link-country">Country rules</label><CountrySelect id="link-country" value={country} onChange={setCountry} /></div>
      <Action kind="primary" disabled={!who} run={async () => { await call('link', { key: issue, worker: who, country }); await done(); }}>Link to this worker</Action>
    </div>
  );
}
