import { HOURLY_NOTE, HOURS } from '../../engine/answers.ts';
import type { Indicators } from '../../engine/indicators.ts';
import { Badge, euro, Legal, Problem, Skeleton, useCall } from './lib.tsx';
import { people } from './proof.ts';

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const BANDS = ['Lowest-paid quarter', 'Lower middle quarter', 'Upper middle quarter', 'Highest-paid quarter'];
/** Art. 9 size thresholds. */
const reporting = (n: number) => (n >= 250 ? 'must report by 7 June 2027 and every year after' : n >= 150 ? 'must report by 7 June 2027 and every three years after'
  : n >= 100 ? 'must report by 7 June 2031 and every three years after' : 'reports voluntarily, unless national law requires it');

function Gap({ letter, title, gap, of, what }: { letter: string; title: string; gap: number | null; of: { women: number; men: number }; what: string }) {
  return (
    <div className="card"><h2>({letter}) {title}</h2>
      <p className="figure">{gap === null ? 'n/a' : pct(gap)}</p>
      <p className="lead small">{gap === null ? 'Needs both women and men.' : `Women's ${what} is ${pct(Math.abs(gap))} ${gap >= 0 ? 'below' : 'above'} men's, as a share of men's.`}</p>
      <dl className="means">{(['women', 'men'] as const).map((s) => <div key={s}><dt><i className={`key ${s}`} />{s === 'women' ? 'Women' : 'Men'}, {what}</dt><dd>{euro(of[s])}<small>{euro(of[s] / HOURS)} an hour</small></dd></div>)}</dl>
    </div>
  );
}

/** `records` also counts the people who have left: Setup shows that number. */
export function headcount({ count: { women, men }, records }: { count: Indicators['count']; records: number }): string {
  const left = records - women - men;
  return `${women + men} ${women + men === 1 ? 'worker' : 'workers'} now employed (${records} in the records; ${left} ${left === 1 ? 'has' : 'have'} left): ${people(women, 'women')} and ${people(men, 'men')}.`;
}

export function IndicatorsTab() {
  const q = useCall<Indicators & { records: number }>('indicators'), d = q.data, n = d ? d.count.women + d.count.men : 0;
  return (
    <section>
      <h1 className="title">Art. 9 indicators <Badge>HR only</Badge></h1>
      <p className="lead">Computed for everyone now employed. These figures are not checked by the firewall, so do not publish them next to Art. 7 answers without a review.</p>
      <Problem text={q.error} />
      {!d && !q.error && <><Skeleton lines={1} /><div className="half">{[1, 2].map((i) => <div key={i} className="card"><Skeleton lines={4} /></div>)}</div><div className="card"><Skeleton rows lines={4} /></div></>}
      {d && <>
        <p>{headcount(d)} An employer of this size {reporting(n)}.</p>
        <div className="half">
          <Gap letter="a" title="Gender pay gap" gap={d.gap} of={d.mean} what="average pay" />
          <Gap letter="c" title="Median gender pay gap" gap={d.medianGap} of={d.median} what="median pay" />
        </div>
        <p className="lead small">{HOURLY_NOTE}</p>
        <div className="card"><h2>(f) Women and men in each quartile pay band</h2>
          <div className="scroll"><table className="bands"><thead><tr><th>Band</th><th className="num"><i className="key women" />Women</th><th><span className="sr">Share of women and men</span></th><th className="num"><i className="key men" />Men</th></tr></thead>
            <tbody>{d.quartiles.map((b, i) => (
              <tr key={i} title={`${BANDS[i]}: ${pct(b.women)} women, ${pct(b.men)} men`}><td>{BANDS[i]}</td><td className="num">{pct(b.women)}</td>
                <td className="bar"><span><i className="women" style={{ flexGrow: b.women }} /><i className="men" style={{ flexGrow: b.men }} /></span></td><td className="num">{pct(b.men)}</td></tr>
            )).reverse()}</tbody>
          </table></div>
        </div>
        <details><summary>How these are calculated</summary>
          <p className="lead">Pay is gross annual full-time-equivalent pay, basic plus variable. Hourly pay is that amount divided by 2,080 (52 weeks of 40 hours), so each percentage is the same for annual and hourly pay. Gaps follow Art. 3(1)(c) and (e): men minus women, as a percentage of men. The four bands hold exactly a quarter of the workers each. People with the same pay on a boundary are split across it in proportion to their women and men, and so is the remainder when the headcount does not divide by four.</p></details>
      </>}
      <Legal />
    </section>
  );
}
