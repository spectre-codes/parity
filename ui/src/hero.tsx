import { useEffect, useState } from 'react';
import { Firewall } from '../../engine/firewall.ts';
import { QUERY_A, QUERY_B, RECOVERED, WOMEN } from '../../sim/maria.ts';
import { CHECKER, RESULTS, RUN } from './gate2.ts';
import { euro, Legal } from './lib.tsx';
import { boundary, MEMBERSHIP } from './proof.ts';

// The proof on this screen is not a script: the engine that guards the workflow runs here, on Maria's data.
const fw = new Firewall();
const first = fw.submit([QUERY_A.release]), second = fw.check([QUERY_B.release]);
if (first.status !== 'SAFE' || second.status !== 'BLOCKED') throw new Error('The engine did not block the Maria scenario.');
const { proof } = second, coef = new Map(proof.releases.map((r) => [r.id, Number(r.coef.n)]));
/** The engine adds and subtracts totals; a total is the group size times the published average. */
const term = (q: typeof QUERY_A, what: string) => `${coef.get(q.release.id)! < 0 ? '− ' : ''}${Math.abs(coef.get(q.release.id)!) * q.release.group.length} × ${what}`;

const name = (w: string) => w[0]!.toUpperCase() + w.slice(1);
// Maria last, so that the five who stayed line up under themselves. Widths are to scale.
const TEAM = [...WOMEN.slice(1), WOMEN[0]!], columns = TEAM.map(([, pay]) => `${pay}fr`).join(' ');
const actual = WOMEN[0]![1], a = QUERY_A.mean * 100, b = QUERY_B.mean * 100;

const BEATS: { label: string; text: string; hold: number }[] = [
  { label: 'First answer', text: 'A worker asks for the average pay of their category. Six women are in it, so a "minimum group of 5" rule lets the answer out.', hold: 3800 },
  { label: 'Second answer', text: 'Maria leaves. Nobody\'s pay changes. Someone asks again: five women, so the rule lets this one out too.', hold: 3800 },
  { label: 'Subtract', text: 'Now take the second total away from the first. Five people cancel out.', hold: 2600 },
  { label: 'Maria\'s pay', text: 'What is left is one person\'s salary.', hold: 5200 },
  { label: 'With PARITY', text: 'PARITY checks the second answer against every answer already given out, and stops it.', hold: 0 },
];
const LAST = BEATS.length - 1;
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function CountUp({ to, run }: { to: number; run: boolean }) {
  const [x, set] = useState(0);
  useEffect(() => {
    if (!run) { set(0); return; }
    if (still()) { set(to); return; }
    let id = 0; const t0 = performance.now() + 500;
    const step = (t: number) => { const p = Math.min(1, Math.max(0, (t - t0) / 900)); set(Math.round(to * (1 - (1 - p) ** 3))); if (p < 1) id = requestAnimationFrame(step); };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [to, run]);
  return <>{euro(x)}</>;
}

export function HeroTab({ open, seeded }: { open?: (() => void) | undefined; seeded: boolean }) {
  const [beat, setBeat] = useState(() => (still() ? LAST : 0)), [playing, setPlaying] = useState(() => !still());
  useEffect(() => {
    if (!playing || beat === LAST) return;
    const t = setTimeout(() => setBeat(beat + 1), BEATS[beat]!.hold);
    return () => clearTimeout(t);
  }, [playing, beat]);
  const go = (i: number, play: boolean) => { setBeat(i); setPlaying(play); };

  return (
    <section>
      <div className="stage" data-beat={beat}>
        <h1>{beat === LAST ? 'With PARITY, the second one never leaves.' : 'Two averages went out. One salary came back.'}</h1>
        <p className="caption" aria-live={playing ? 'off' : 'polite'}>{BEATS[beat]!.text}</p>
        <div className="rows">
          <div className="lane one"><div className="who"><small>First answer, 6 women</small><strong>{euro(a)}</strong><small>average</small></div>
            <div className="track" style={{ gridTemplateColumns: columns }}>{TEAM.map(([w], i) => <span key={w} className={i === 5 ? 'block maria' : 'block'} style={{ transitionDelay: `${i * 60}ms` }}>{name(w)}</span>)}</div></div>
          <div className="lane two"><div className="who"><small>Second answer, 5 women</small>{beat === LAST ? <><strong className="held">held back</strong><small>not published</small></> : <><strong>{euro(b)}</strong><small>average</small></>}</div>
            <div className="track" style={{ gridTemplateColumns: columns }}>{TEAM.slice(0, 5).map(([w], i) => <span key={w} className="block" style={{ transitionDelay: `${i * 60}ms` }}>{name(w)}</span>)}
              <span className="shutter" aria-hidden={beat !== LAST}><b>BLOCKED</b></span></div></div>
          <div className="lane three"><div className="who"><small>What anyone can work out</small></div>
            <div className="track result">
              <div className="leak" aria-hidden={beat !== 3}><strong><CountUp to={Math.round(RECOVERED * 100)} run={beat === 3} /></strong><small>Maria's pay. Really {euro(actual * 100)}: published averages are rounded, so the result is {Math.round(Math.abs(actual - RECOVERED) * 100)} cents off.</small></div>
              <div className="nothing" aria-hidden={beat !== LAST}><strong>Nobody's exact pay</strong><small>The second average was never published, so there is nothing to subtract.</small></div>
            </div></div>
        </div>
        <div className="sum">
          {beat < LAST ? <p className="equation"><span className={beat >= 0 ? 'on' : ''}>6 × {euro(a)}</span><span className={beat >= 1 ? 'on' : ''}>− 5 × {euro(b)}</span><span className={beat >= 3 ? 'on hot' : ''}>= {beat >= 3 ? euro(Math.round(RECOVERED * 100)) : '?'}</span></p>
            : <p className="equation proof-line"><span className="on">Proof: {term(QUERY_A, 'first average')} {term(QUERY_B, 'this average')} = {name(proof.exposure.exposed.worker)}'s pay.</span></p>}
          <small className="boundary" aria-hidden={beat < 3}>{beat === LAST ? MEMBERSHIP : boundary(Math.round(Math.abs(actual - RECOVERED) * 100))}</small>
        </div>
        <div className="controls">
          <ol>{BEATS.map((x, i) => <li key={x.label}><button aria-current={i === beat ? 'step' : undefined} className={i <= beat ? 'past' : ''} onClick={() => go(i, false)}>{x.label}</button></li>)}</ol>
          <button className={`button replay${beat === LAST ? ' ended' : ''}`} onClick={() => (playing && beat < LAST ? setPlaying(false) : go(beat === LAST ? 0 : beat, true))}>{playing && beat < LAST ? 'Pause' : beat === LAST ? 'Replay' : 'Play'}</button>
        </div>
      </div>
      {open && <p className="after">{seeded ? 'The demo company has this same case in its request queue.' : 'Load the demo company to try this on real Jira requests.'} <button className="link" onClick={open}>{seeded ? 'Open the requests' : 'Open Setup'}</button></p>}
      <Measured />
      <details><summary>What PARITY does not defend against</summary>
        <ul className="lead"><li>Several workers pooling their own salaries.</li><li>Partial leaks, such as a narrow range. PARITY stops exact recovery only.</li><li>Outside knowledge, such as a uniform raise everyone knows about.</li><li>One person's raise. If only their pay changed between two answers, the difference shows the raise.</li><li>Published Art. 9 figures, which is why the indicators here are for HR only.</li></ul></details>
      <Legal />
    </section>
  );
}

function Measured() {
  const [i, setI] = useState(0), c = RESULTS[i]!, five = c.naive.find((n) => n.k === 5)!;
  return (
    <section className="measured">
      <h2 className="title">Is Maria a rare case? We simulated it.</h2>
      <div className="switch" role="group" aria-label="Company size">{RESULTS.map((r, k) => <button key={r.workers} aria-pressed={k === i} onClick={() => setI(k)}>{r.workers} workers</button>)}</div>
      <p className="finding"><strong>{five.leaking}</strong> of simulated companies with {c.workers} workers let out at least one exact salary under a minimum group of 5. With PARITY: <strong className="ok">0</strong>.</p>
      <table className="queue"><thead><tr><th>Rule</th><th className="num">Requests answered exactly</th><th className="num">Companies where an exact salary leaked</th><th className="num">Salaries exposed per company</th></tr></thead>
        <tbody>
          {c.naive.map((n) => <tr key={n.k}><td>Minimum group of {n.k}</td><td className="num">{n.answered}</td><td className="num">{n.leaking}</td><td className="num">{n.mean} on average, {n.max} at most</td></tr>)}
          <tr className="open"><td><strong>PARITY</strong></td><td className="num">{c.parity.exact}%</td><td className="num">0%</td><td className="num">0</td></tr>
        </tbody></table>
      <p className="lead">The rest of PARITY's answers: {c.parity.repeated}% repeat an earlier answer up to {RUN.policyDays} days old, {c.parity.coarser}% cover a broader group, {c.parity.route}% go to the workers' representatives.</p>
      <p className="lead small">Measured {RUN.date}: {c.companies} random synthetic companies, {RUN.months} simulated months, {RUN.ask} of workers asking each month; turnover and raise rates are assumptions fixed before the first run. An independent Python checker agreed on all {CHECKER.decisions} decisions in {CHECKER.sequences} random attack sequences.</p>
    </section>
  );
}
