import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Button, Inline, Link, Lozenge, SectionMessage, Stack, Text } from '@forge/react';
import { invoke, router } from '@forge/bridge';

const DAY = 86_400_000;
// The same words and colours as the lozenges on the PARITY page (OUTCOME in ui/src/requests.tsx).
const OUTCOME = { exact: ['Exact averages', 'success'], repeat: ['Earlier answer repeated', 'inprogress'], coarser: ['Broader group', 'inprogress'], route: ['To the representatives', 'moved'] };
const SOURCE = { graph: ['Teamwork Graph', 'inprogress'], jira: ['Jira fallback', 'default'], sample: ['Sample data (synthetic people)', 'default'] };
const Tag = ({ of: [text, appearance] }) => <Lozenge appearance={appearance} maxWidth="240px">{text}</Lozenge>;
const ROUTE = 'Exact averages to the workers\' representatives only.';
const deadline = (left) => [left < 0 ? `${-left} ${left === -1 ? 'day' : 'days'} late` : left === 0 ? 'Due today' : `${left} ${left === 1 ? 'day' : 'days'} left`, left < 0 ? 'removed' : left <= 7 ? 'moved' : 'inprogress'];
const date = (ms, timeZone) => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone });
const eur = new Intl.NumberFormat('en-IE', { style: 'currency', currency: 'EUR' });

/** What the button below approves: the same candidate the server picks for this outcome. */
const suggested = (d) => {
  if (d.recommended === 'repeat') return { what: `Answer #${d.repeat.seq} again, as of ${date(d.repeat.asOf, 'UTC')}.`, figures: d.repeat.figures };
  if (d.recommended !== 'coarser') return { what: null, figures: d.exact.figures };
  const wide = d.coarser.find((c) => c.status === 'SAFE');
  return { what: `Group: ${wide.scope.join(' and ')}.`, figures: wide.figures };
};
const Averages = ({ of }) => <Text>Average pay a year: {['women', 'men'].map((s) => `${s} ${of[s] ? eur.format(of[s].mean / 100) : 'none'}`).join(', ')}.</Text>;

/** Why the exact averages are blocked, read from the firewall's proof. "Earlier answers" only if the proof uses one. The small group is the same rule as smallGroup() on the page. */
const reason = ({ kind, terms, own, alsoExposed }) => {
  if (terms.some((t) => t.seq !== null)) return 'Combined with earlier answers they would reveal one person\'s pay.';
  const [{ n, sex }] = terms;
  return kind === 'single-worker' && terms.length === 1 && own.length === 1 && n === 2 && alsoExposed === 1
    ? `Only ${n} ${sex} are in this group, so each could work out the other's pay from the average.`
    : 'Sending these exact averages would let someone work out one person\'s pay.';
};
const PAGE = { target: 'module', moduleKey: 'parity-page', projectKey: 'PARITY' };

const Panel = () => {
  const [s, setS] = useState(null), [error, setError] = useState(null), [busy, setBusy] = useState(false), [ask, setAsk] = useState(null), [reps, setReps] = useState(null), [sure, setSure] = useState(false), [proofUrl, setProofUrl] = useState(null);
  const run = async (name, payload) => {
    setBusy(true); setError(null);
    const r = await invoke(name, payload).catch((e) => { console.error(e); return { error: 'PARITY did not answer. Reload the page and try again.' }; });
    if (r.error) setError(r.error);
    setBusy(false);
    return r;
  };
  const load = async () => {
    const r = await run('panel');
    if (!r.ok) return;
    setS(r.ok);
    if (r.ok.decision?.recommended === 'route') setReps((await run('reps', { key: r.ok.key })).ok ?? null);
  };
  const act = async (name, payload) => { const r = await run(name, { key: s.key, ...payload }); setAsk(r.ok?.choose ? r.ok : null); if (!r.error && !r.ok?.choose) await load(); };
  const openReps = () => router.navigate({ ...PAGE, path: '?tab=representatives' });
  // Without an address the sentence stays plain text.
  useEffect(() => { load(); router.getUrl({ ...PAGE, path: '?tab=requests' }).then((u) => setProofUrl(u?.href ?? null), () => undefined); }, []);

  if (!s) return error ? <SectionMessage appearance="information"><Text>{error}</Text></SectionMessage> : <Text>Checking with PARITY…</Text>;
  const d = s.decision, to = s.approved?.audience, left = Math.floor(s.dueAt / DAY) - Math.floor(Date.now() / DAY);
  return (
    <Stack space="space.200">
      {error ? <SectionMessage appearance="error"><Text>{error}</Text></SectionMessage> : null}
      {s.ledgerProblem ? <SectionMessage appearance="error"><Text>{s.ledgerProblem}</Text></SectionMessage> : null}
      {s.deliveredAt ? <Text>Answered on {date(s.deliveredAt)}. Category: {s.category}.</Text> : <Text><Tag of={deadline(left)} /> due {date(s.dueAt, 'UTC')}. Category: {s.category}.</Text>}
      {d ? (
        <Stack space="space.100">
          <Text>Exact averages: <Tag of={[d.exact.status, d.exact.status === 'SAFE' ? 'success' : 'removed']} /></Text>
          {d.exact.status === 'BLOCKED' ? <Text>{reason(d.exact.why)} {proofUrl ? <Link href={proofUrl}>The proof is on the PARITY page</Link> : 'The proof is on the PARITY page'}.</Text> : null}
          <Text>Suggested answer: <Tag of={OUTCOME[d.recommended]} />{d.recommended === 'route' ? ` ${ROUTE}` : ''}</Text>
          {suggested(d).what ? <Text>{suggested(d).what}</Text> : null}
          <Averages of={suggested(d).figures} />
          {reps?.people.length ? <Text>Recipients: {reps.name}, {reps.people.map((p) => p.name).join(', ')}. <Tag of={SOURCE[reps.source]} /></Text> : null}
          {reps?.youAreIn ? <SectionMessage appearance="warning"><Text>You are in this team, so you will also receive the exact answer.</Text></SectionMessage> : null}
          {reps?.askerRemoved ? <SectionMessage appearance="information"><Text>The person who asked was removed from the recipients.</Text></SectionMessage> : null}
          <Inline><Button appearance="primary" isDisabled={busy} onClick={() => act('approve', { outcome: d.recommended })}>Approve suggested answer</Button></Inline>
          {/* allowed: the same list that switches the options on the page on or off. SAFE has one, the exact averages. */}
          <Text size="small" color="color.text.subtle">Approval is final.{d.allowed.length > 1 ? ' Other options are on the PARITY page.' : ''}</Text>
          {ask ? (
            <SectionMessage appearance="information">
              <Stack space="space.100">
                <Text>Choose who receives this answer.</Text>
                {ask.problem ? <Text>{ask.problem}</Text> : null}
                <Inline space="space.100" shouldWrap>
                  <Button appearance="primary" onClick={openReps}>Open Representatives</Button>
                  <Button isDisabled={busy} onClick={() => act('approve', { outcome: 'route', sample: true })}>Use sample representatives (synthetic)</Button>
                </Inline>
              </Stack>
            </SectionMessage>
          ) : null}
        </Stack>
      ) : (
        <Stack space="space.100">
          <Text><Tag of={[s.deliveredAt ? 'SENT' : 'APPROVED', 'success']} /> <Tag of={OUTCOME[s.approved.outcome]} /> {s.approved.outcome === 'route' ? `${ROUTE} ` : ''}Ledger entry #{s.approved.seq}.</Text>
          {to ? <Text>Given to: {to.name} ({to.people ? to.people.join(', ') : `${to.count} ${to.count === 1 ? 'person' : 'people'}`}) <Tag of={SOURCE[to.source]} /></Text> : null}
          {/* On the right, because the approve buttons are on the left: a second click cannot land here. */}
          {s.deliveredAt ? null : <Inline grow="fill" alignInline="end"><Button appearance={sure ? 'default' : 'primary'} isDisabled={busy} onClick={() => setSure(true)}>Send answer</Button></Inline>}
          {sure && !s.deliveredAt ? (
            <SectionMessage appearance="warning">
              <Stack space="space.100">
                <Text>Send this answer to the worker as a public reply on the request?</Text>
                <Inline space="space.100">
                  <Button appearance="primary" isDisabled={busy} onClick={() => act('send')}>Send</Button>
                  <Button isDisabled={busy} onClick={() => setSure(false)}>Cancel</Button>
                </Inline>
              </Stack>
            </SectionMessage>
          ) : null}
        </Stack>
      )}
      <Text size="small" color="color.text.subtle">Decision support, not legal advice.</Text>
    </Stack>
  );
};
ForgeReconciler.render(<Panel />);
