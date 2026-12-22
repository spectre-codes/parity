import { useState } from 'react';
import { Action, Badge, call, day, Legal, Problem, Skeleton, useCall } from './lib.tsx';
import { OUTCOME } from './requests.tsx';

interface Row { seq: number; ref: string; category: string; outcome: string; approvedAt: number; hash: string }
interface Report { ok: boolean; text: string; note?: string }

export function LedgerTab() {
  const q = useCall<{ problem: string | null; entries: Row[] }>('ledger'), [result, setResult] = useState<Report & { test: boolean }>();
  const check = (name: string, test: boolean) => async () => { setResult(undefined); const r = await call<Report>(name); await q.reload(); setResult({ ...r, test }); };
  const entries = q.data?.entries.length ?? 0, verified = result?.ok && !result.test;
  return (
    <section>
      <h1 className="title">Ledger</h1>
      <p className="lead">Every approved answer, in the order it was approved. The SHA-256 of each entry also covers the entry before it.</p>
      <div className="buttons"><Action kind="primary" run={check('verifyLedger', false)}>Verify ledger</Action><Action run={check('testTamperCheck', true)}>Test tamper check</Action></div>
      {!result && <Problem text={q.data?.problem ?? undefined} />}
      {result && <div role="status" className={`verdict ${!result.ok || result.test ? 'bad' : 'good'}`}><span><b>{verified ? `Chain verified · ${entries} ${entries === 1 ? 'entry' : 'entries'}` : result.text}</b>{result.note && <small>{result.note}</small>}</span></div>}
      <Problem text={q.error} />
      {!q.data && !q.error && <Skeleton rows lines={5} />}
      {q.data && (
        <table className="queue"><thead><tr><th>Entry</th><th>Request</th><th>Category</th><th>Answer</th><th>Approved</th><th>SHA-256</th></tr></thead>
          <tbody>{q.data.entries.map((r) => <tr key={r.seq}><td>{r.seq}</td><td>{r.ref}</td><td>{r.category}</td><td><Badge tone={OUTCOME[r.outcome]![1]}>{OUTCOME[r.outcome]![0]}</Badge></td><td>{day(r.approvedAt)}</td><td><code title={r.hash}>{r.hash.slice(0, 16)}…</code></td></tr>)}</tbody>
        </table>
      )}
      <Legal />
    </section>
  );
}
