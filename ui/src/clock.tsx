import { type Country, PROFILES } from '../../engine/deadline.ts';
import { Badge, dueDay } from './lib.tsx';

const DAY = 86_400_000;
/** Whole UTC days, the same days dueDay() shows: 0 is the due date itself, -1 the day after it. */
export const daysLeft = (dueAt: number, at = Date.now()) => Math.floor(dueAt / DAY) - Math.floor(at / DAY);
/** From a week before the deadline it counts as near. */
export const urgency = (left: number) => (left < 0 ? 'bad' : left <= 7 ? 'warn' : 'info');
/** Ring that empties as the legal deadline approaches. With `legal`, the rule it follows stands under the date. */
export function Clock({ requestedAt, dueAt, country, deliveredAt, legal }: { requestedAt: number; dueAt: number; country: Country; deliveredAt?: number | null; legal?: boolean }) {
  const end = deliveredAt ?? Date.now(), left = daysLeft(dueAt, end), p = PROFILES[country];
  const share = Math.min(1, Math.max(0, (dueAt - end) / (dueAt - requestedAt))), len = 2 * Math.PI * 15;
  const tone = left >= 0 && deliveredAt ? 'good' : urgency(left);
  const text = deliveredAt ? `Answered on day ${Math.max(1, Math.ceil((deliveredAt - requestedAt) / DAY))}` : left < 0 ? `${-left} ${left === -1 ? 'day' : 'days'} late` : left === 0 ? 'Due today' : `${left} ${left === 1 ? 'day' : 'days'} left`;
  return (
    <span className={`clock ${tone}`} title={p.basis}>
      <svg viewBox="0 0 36 36" width="32" height="32" aria-hidden="true"><circle cx="18" cy="18" r="15" /><circle cx="18" cy="18" r="15" className="arc" strokeDasharray={`${(len * share).toFixed(1)} ${len.toFixed(1)}`} /></svg>
      <span><strong>{text}</strong><small>due {dueDay(dueAt)} · {p.name} {p.draft && <Badge>Draft</Badge>}</small>{legal && <small className="legal-basis">{p.label ?? p.basis}</small>}</span>
    </span>
  );
}
