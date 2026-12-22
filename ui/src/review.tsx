import { type RefObject, useContext, useState } from 'react';
import { HOURLY_NOTE, HOURS, type Outcome, type Sex } from '../../engine/answers.ts';
import { Clock } from './clock.tsx';
import { Action, Badge, call, day, dueDay, euro, OpenTab, Problem, Skeleton, useArrival, useCall, Verdict } from './lib.tsx';
import { CurrentReps, SourceBadge } from './reps.tsx';
import { oneLine, people, smallGroup } from './proof.ts';
import { OUTCOME } from './requests.tsx';

type Figures = Partial<Record<Sex, { n: number; mean: number }>>;
export interface Why { kind: string; exposed: string; attacker?: string; alsoExposed: number; terms: { seq: number | null; sex: Sex; coef: number; n: number; mean: number }[]; own: { coef: number; cents: number }[]; recovered: number; actual: number }
interface Candidate { scope: string[]; status: 'SAFE' | 'BLOCKED'; figures: Figures; why: Why | null }
interface Data {
  ledgerProblem: string | null;
  key: string; category: string; country: any; requestedAt: number; dueAt: number; deliveredAt: number | null;
  approved: { seq: number; outcome: Outcome; scope: string[]; figures: Figures; asOf: number; approvedAt: number; hash: string; audience?: { source: string; name: string; count: number; people?: string[] } } | null;
  decision: { exact: Candidate; coarser: Candidate[]; allowed: Outcome[]; recommended: Outcome; repeat: { seq: number; asOf: number; figures: Figures } | null } | null;
  earlier: { seq: number; at: number; category: string }[];
}

const Means = ({ f }: { f: Figures }) => (
  <table className="pay"><thead><tr><td /><th>Annual</th><th>Hourly</th></tr></thead>
    <tbody>{(['women', 'men'] as const).map((s) => <tr key={s}><th>{s === 'women' ? 'Women' : 'Men'}</th>{f[s] ? <><td>{euro(f[s]!.mean)}</td><td>{euro(f[s]!.mean / HOURS)}</td></> : <td colSpan={2}>none</td>}</tr>)}</tbody></table>
);
const HourlyNote = () => <p className="lead small">{HOURLY_NOTE}</p>;
const times = (c: number) => (Math.abs(c) === 1 ? '' : `${Number(Math.abs(c).toFixed(4))} × `);

/** The same sentence as in the attack demo, above the full sum. The numbers are in the sum. */
function ProofLine({ why }: { why: Why }) {
  const l = oneLine(why, why.exposed);
  return <div className="one-line">{l.proof && <p><strong>{l.proof}</strong></p>}<p className="lead small">{l.note}</p></div>;
}

/** The subtraction as a sum on paper. */
export function Proof({ why, earlier }: { why: Why; earlier: Data['earlier'] }) {
  const lines = [
    ...why.terms.map((t) => ({ id: `${t.seq}${t.sex}`, sign: t.coef, amount: t.coef * t.n * t.mean, text: `${times(t.coef)}${people(t.n, t.sex)} × ${euro(t.mean)}`,
      from: t.seq === null ? 'this answer' : `answer #${t.seq}, ${earlier.find((e) => e.seq === t.seq)?.category}, ${day(earlier.find((e) => e.seq === t.seq)!.at)}` })),
    ...why.own.map((o, i) => ({ id: `own${i}`, sign: o.coef, amount: o.coef * o.cents, text: `${times(o.coef)}own pay of ${why.attacker}`, from: 'known to that worker' })),
  ];
  return (
    <table className="proof"><tbody>
      {lines.map((l, i) => <tr key={l.id}><td className="sign">{l.sign < 0 ? '−' : i ? '+' : ''}</td><td>{l.text}<small>{l.from}</small></td><td className="num">{euro(Math.abs(l.amount))}</td></tr>)}
      <tr className="result"><td className="sign">=</td><td>{why.exposed}'s pay<small>actual pay: {euro(why.actual)}</small></td><td className="num">{euro(why.recovered)}</td></tr>
    </tbody></table>
  );
}

export function Review({ issue, changed, opened }: { issue: string; changed: () => Promise<void>; opened: RefObject<Element | null> }) {
  const q = useCall<Data>('review', { key: issue }), [pick, setPick] = useState<Outcome>(), [ask, setAsk] = useState<{ problem?: string }>(), d = q.data, card = useArrival(opened, !!d);
  if (!d) return q.error ? <Problem text={q.error} /> : <div className="card"><Skeleton lines={4} label="Checking this answer against every earlier one…" /></div>;
  const refresh = async () => { await q.reload(); await changed(); };
  const approve = async (outcome: Outcome, sample?: boolean) => {
    const r = await call<{ choose?: boolean; problem?: string }>('approve', { key: issue, outcome, ...(sample ? { sample } : {}) });
    if (r.choose) setAsk(r); else { setAsk(undefined); await refresh(); }
  };
  return (
    <div className="card review" ref={card} tabIndex={-1} role="group" aria-labelledby="card-title" aria-describedby="card-result">
      <div className="row"><h2 id="card-title">{d.key}: {d.category}</h2><Clock requestedAt={d.requestedAt} dueAt={d.dueAt} country={d.country} deliveredAt={d.deliveredAt} /></div>
      <Problem text={d.ledgerProblem ?? undefined} />
      <Problem text={q.error} />
      {d.approved ? <Approved a={d.approved} sent={d.deliveredAt} send={async () => { try { await call('send', { key: issue }); } finally { await refresh(); } }} />
        : <Decide d={d} choice={pick ?? d.decision!.recommended} setPick={(o) => { setPick(o); setAsk(undefined); }} approve={approve} />}
      {!d.approved && ask && <ChooseReceivers problem={ask.problem} useSample={() => approve('route', true)} />}
    </div>
  );
}

/** Approving the representatives route before anyone is chosen to receive it. */
function ChooseReceivers({ problem, useSample }: { problem?: string | undefined; useSample: () => Promise<void> }) {
  const openTab = useContext(OpenTab);
  return (
    <div className="note-box" role="alert"><p><strong>Choose who receives this answer.</strong></p>
      {problem && <p className="lead">{problem}</p>}
      <div className="buttons"><button className="button primary" onClick={() => openTab('Representatives')}>Open Representatives</button>
        <Action run={useSample}>Use sample representatives (synthetic)</Action></div>
    </div>
  );
}

function Decide({ d, choice, setPick, approve }: { d: Data; choice: Outcome; setPick: (o: Outcome) => void; approve: (o: Outcome) => Promise<void> }) {
  const [busy, setBusy] = useState(false), x = d.decision!, why = x.exact.why, safe = x.exact.status === 'SAFE', wide = x.coarser.find((c) => c.status === 'SAFE'), few = why && smallGroup(why);
  if (safe) return (
    <>
      <Verdict id="card-result" tone="good" state="SAFE">No single person can get a colleague's exact pay by adding and subtracting the published averages.</Verdict>
      <Means f={x.exact.figures} /><HourlyNote />
      <Action kind="primary" run={() => approve('exact')}>Approve exact averages</Action>
      <p className="lead small">Once approved, the averages count as public for every later check.</p>
    </>
  );
  const options: [Outcome, string, string, Figures | undefined][] = [
    ['repeat', 'Repeat the earlier answer', x.repeat ? `Answer #${x.repeat.seq}, labelled "as of ${dueDay(x.repeat.asOf)}". It reveals nothing new.` : 'Not available: no exact answer from the last 90 days.', x.repeat?.figures],
    ['coarser', 'Answer for a broader group', wide ? `${wide.scope.join(' and ')}. Checked and safe. Needs your approval and is not a substitute for legal advice.` : `Not available: ${x.coarser.map((c) => `adding ${c.scope[1]} would still reveal ${c.why!.exposed}'s pay`).join('; ') || 'there is no neighbouring level'}.`, wide?.figures],
    ['route', 'Give the exact averages to the workers\' representatives only', 'Art. 12(3), where national law provides. The worker is told why; the averages stay out of the public pool. If a representative works in this category, they may learn a colleague\'s pay. Check before you approve.', x.exact.figures],
  ];
  return (
    <>
      <Verdict id="card-result" tone="bad" state="BLOCKED">{few ? `Only ${few.n} ${few.sex} are in this group. Each of them, knowing their own pay, could work out the other's.`
        : <>The exact averages would let {why!.kind === 'direct' ? 'anyone' : `${why!.attacker}, knowing their own pay,`} work out {why!.exposed}'s pay{why!.alsoExposed ? ` (and ${why!.alsoExposed} more)` : ''}.</>}</Verdict>
      <ProofLine why={why!} />
      <Proof why={why!} earlier={d.earlier} />
      <p className="lead small">Shown to HR only. Art. 12(3) lets national law limit answers that would disclose a worker's pay "directly or indirectly". {why!.terms.length + why!.own.length === 1 ? 'Here the average itself is that person\'s pay.' : 'This subtraction is the indirect way.'}</p>
      {/* Locked while an approval runs: the button moves with the choice, and a new one would not know about it. */}
      <fieldset className="options" disabled={busy}><legend>What you can send instead</legend>
        {options.map(([o, title, text, f]) => {
          const on = x.allowed.includes(o);
          return (
            <div key={o} className={`option${x.recommended === o ? ' suggested' : ''}${choice === o ? ' chosen' : ''}${on ? '' : ' off'}`}>
              <label>
                <input type="radio" name="outcome" disabled={!on} checked={choice === o} onChange={() => setPick(o)} />
                <span><strong>{title}</strong> {x.recommended === o && <Badge tone="info">PARITY's suggestion</Badge>}<small>{text}</small></span>
                {on && f && <Means f={f} />}
              </label>
              {o === 'route' && <div className="reps"><CurrentReps issue={d.key} /></div>}
              {choice === o && <div className="approve"><Action kind="primary" run={async () => { setBusy(true); try { await approve(o); } finally { setBusy(false); } }}>Approve this answer</Action></div>}
            </div>
          );
        })}
      </fieldset>
      <HourlyNote />
    </>
  );
}

function Approved({ a, sent, send }: { a: NonNullable<Data['approved']>; sent: number | null; send: () => Promise<void> }) {
  return (
    <>
      <Verdict id="card-result" tone="good" state={sent ? 'SENT' : 'APPROVED'}><Badge tone={OUTCOME[a.outcome]![1]}>{OUTCOME[a.outcome]![0]}</Badge> {a.outcome === 'route' ? 'The worker\'s answer contains no averages.' : `${a.scope.join(' and ')}, as of ${dueDay(a.asOf)}.`}</Verdict>
      {/* The server allows this route only when the firewall blocked the exact averages, so the first sentence always holds here. */}
      {a.outcome === 'route' && <p>The firewall blocked the exact averages for the worker, so they are now available to the workers' representatives (Art. 12(3)). {sent ? 'The worker was told why.' : 'The worker is told why when you send the answer.'}</p>}
      {a.outcome !== 'route' && <><Means f={a.figures} /><HourlyNote /></>}
      {a.audience && <p>Exact averages given to <strong>{a.audience.name}</strong> ({a.audience.count} {a.audience.count === 1 ? 'person' : 'people'}){a.audience.people && `: ${a.audience.people.join(', ')}`} <SourceBadge source={a.audience.source} /></p>}
      <p className="lead small">Ledger entry #{a.seq}, {day(a.approvedAt)}, SHA-256 <code>{a.hash.slice(0, 16)}…</code></p>
      {sent ? <p className="lead">Sent to the requester on {day(sent)} as a reply on the request.</p> : <SendAnswer send={send} />}
    </>
  );
}

/** Right-hand side, because every approve button is on the left: a second click cannot land here. Opening the question moves nothing. */
export function SendAnswer({ send }: { send: () => Promise<void> }) {
  const [sure, setSure] = useState(false), [busy, setBusy] = useState(false);
  return (
    <div className="send">
      <button className={`button ${sure ? 'default' : 'primary'}`} aria-expanded={sure} disabled={busy} onClick={() => setSure(true)}>Send answer</button>
      {sure && <div className="confirm" role="alert"><span>Send this answer to the worker as a public reply on the request?</span>
        <Action kind="primary" run={async () => { setBusy(true); try { await send(); } finally { setBusy(false); } }}>Send</Action>
        <button className="button default" disabled={busy} onClick={() => setSure(false)}>Cancel</button></div>}
    </div>
  );
}
