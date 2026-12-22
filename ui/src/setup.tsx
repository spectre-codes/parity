import { useContext, useState } from 'react';
import { router } from '@forge/bridge';
import { Action, Badge, call, Legal, message, OpenTab, Problem } from './lib.tsx';

const STEPS: [step: string, label: string, done: (r: any) => string][] = [
  ['project', 'Service project', (r) => (r.created ? 'created' : 'already there')],
  ['requestType', 'Request type "Pay information request (Art. 7)"', (r) => (r.onPortal ? 'ready, visible on the portal' : 'ready, not in a portal group yet')],
  ['guard', 'Firewall check on every transition into Done', (r) => r.guarded.join(', ')],
  ['panel', 'PARITY panel on each request', () => 'pinned'],
  ['clean', 'Remove requests from an earlier demo', (r) => `${r.deleted} removed`],
  ['data', 'Synthetic company in Forge SQL', (r) => `${r.workers} workers, ${r.categories} categories, ${r.earlierAnswers} earlier answers`],
  ['requests', 'Open requests', (r) => `${r.requests} created${r.dated < r.requests ? `, Jira due date not set on ${r.requests - r.dated}` : ''}`],
];
type State = { state: 'wait' | 'run' | 'done' | 'fail'; note?: string };

export function Setup({ seeded, onDone }: { seeded: boolean; onDone: () => void }) {
  const [rows, setRows] = useState<State[]>(STEPS.map(() => ({ state: 'wait' }))), [busy, setBusy] = useState(false), [portal, setPortal] = useState<boolean>(), [error, setError] = useState<string>(), [sure, setSure] = useState(false), [reset, setReset] = useState(false), [removing, setRemoving] = useState(false), [noJsm, setNoJsm] = useState(false);
  const openTab = useContext(OpenTab);
  const mark = (i: number, s: State) => setRows((old) => old.map((x, k) => (k === i ? s : x)));
  const load = async () => {
    setReset(false); setBusy(true); setError(undefined); setNoJsm(false); setRows(STEPS.map(() => ({ state: 'wait' })));
    try {
      if (!(await call<{ available: boolean }>('setup', { step: 'check' })).available) { setNoJsm(true); setBusy(false); return; }
    } catch (e) { setError(message(e)); setBusy(false); return; }
    for (const [i, [step, , done]] of STEPS.entries()) {
      mark(i, { state: 'run' });
      try {
        const r = await call<any>('setup', { step });
        if (step === 'requestType') setPortal(r.onPortal);
        mark(i, { state: 'done', note: done(r) });
      } catch (e) { mark(i, { state: 'fail' }); setError(message(e)); setBusy(false); return; }
    }
    setBusy(false); onDone();
  };
  const now = rows.findIndex((r) => r.state === 'run'), said = now >= 0 ? `Step ${now + 1} of ${STEPS.length}: ${STEPS[now]![1]}` : rows.every((r) => r.state === 'done') ? `All ${STEPS.length} steps are done.` : '';
  return (
    <section>
      <h1 className="title">Demo data</h1>
      <p className="lead">Loads Aurelia Homecare, a fictional company. One of its teams had 6 women, and Maria has since left. Loading again resets the demo.</p>
      <div className="buttons">
        {seeded ? <button className="button primary" disabled={busy} onClick={() => openTab('Requests')}>Open the requests</button>
          : <button className="button primary" disabled={busy} aria-busy={busy} onClick={load}>Load the demo</button>}
        {seeded && !reset && <button className="button default" disabled={busy} aria-busy={busy} onClick={() => setReset(true)}>Reset the demo</button>}
      </div>
      {seeded && reset && (
        <div className="note-box" role="alert"><p>This deletes the demo requests, every approved answer and the ledger, then loads the demo again.</p>
          <div className="buttons"><button className="button default" onClick={load}>Reset the demo</button><button className="button default" onClick={() => setReset(false)}>Cancel</button></div>
        </div>
      )}
      <Problem text={error} />
      {noJsm && <div className="note-box" role="alert"><p>PARITY needs Jira Service Management (the free plan works). Add it to this site, then come back.</p></div>}
      <p className="lead steps-note">These steps run when you press {seeded ? 'Reset the demo' : 'Load the demo'}. Each one is ticked as it finishes.</p>
      <p className="sr" role="status">{said}</p>
      <ol className="steps">{STEPS.map(([step, label], i) => (
        <li key={step} className={rows[i]!.state}><span>{label}</span><span className="note">{rows[i]!.note}</span></li>
      ))}</ol>
      {portal === false && (
        <div className="note-box"><Badge tone="warn">One manual step</Badge>
          <p>Jira has no API for portal groups. To show the request type on the customer portal, open Request types, choose "Pay information request (Art. 7)" and add it to a portal group. The demo works without it.</p>
          <button className="button default" onClick={() => router.open('/jira/servicedesk/projects/PARITY/settings/request-types')}>Open Request types</button>
        </div>
      )}
      {seeded && (
        <div className="note-box"><h2>Remove the demo</h2>
          <p>Takes the firewall check out of the workflow, deletes the requests PARITY created and drops all PARITY tables. Do this before uninstalling: Jira keeps a validator in place after its app is gone, and it would block every request.</p>
          {sure ? <><p>What stays on the site: the project, the request type and the panel pin.</p><div className="buttons"><Action run={async () => { setRemoving(true); try { for (const step of ['unguard', 'clean', 'drop']) await call('setup', { step }); } finally { setRemoving(false); } setSure(false); onDone(); }}>Remove demo data and validator</Action>
            <button className="button default" disabled={removing} onClick={() => setSure(false)}>Cancel</button></div></>
            : <button className="button default" onClick={() => setSure(true)}>Remove the demo</button>}
        </div>
      )}
      <Legal />
    </section>
  );
}
