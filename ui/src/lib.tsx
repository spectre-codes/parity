import { type ReactNode, type RefObject, createContext, useCallback, useEffect, useRef, useState } from 'react';
import { invoke } from '@forge/bridge';

export async function call<T>(name: string, payload?: object): Promise<T> {
  const r = (await invoke(name, payload as any)) as { ok?: T; error?: string };
  if (r?.error) throw new Plain(r.error); // the server sends plain sentences only
  return r.ok as T;
}
class Plain extends Error {}
/** Load on mount and on reload(); keeps the old data on screen while reloading. */
export function useCall<T>(name: string, payload?: object): { data?: T; error?: string; reload: () => Promise<void> } {
  const [s, set] = useState<{ data?: T; error?: string }>({}), key = JSON.stringify(payload ?? null);
  const reload = useCallback(async () => {
    try { set({ data: await call<T>(name, JSON.parse(key) ?? undefined) }); } catch (e) { set((old) => ({ ...old, error: message(e) })); }
  }, [name, key]);
  useEffect(() => { void reload(); }, [reload]);
  return { ...s, reload };
}
/** Opens another tab of the page. */
export const OpenTab = createContext<(tab: 'Representatives' | 'Requests') => void>(() => undefined);
/** Takes a person to the card they just opened. `opened` holds what had focus at their click; it is used up once, when the card is ready,
 *  so a reload never moves anyone. If focus is somewhere else by then, the person has moved on and stays there. */
export function useArrival(opened: RefObject<Element | null>, ready: boolean) {
  const card = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const from = opened.current;
    if (!ready || !from) return;
    opened.current = null;
    if (document.activeElement !== from) return;
    card.current?.focus({ preventScroll: true });
    card.current?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [opened, ready]);
  return card;
}
/** The text to show. Anything the server did not write for people goes to the console instead. */
export function message(e: unknown): string {
  if (e instanceof Plain) return e.message;
  console.error(e);
  return 'PARITY did not answer. Reload the page and try again.';
}

export { euro } from './proof.ts';
export const day = (ms: number) => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
/** Due dates are UTC days, so this page, the letter and Jira's "Due date" field show the same one in every time zone. */
export const dueDay = (ms: number) => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

export type Tone = 'good' | 'bad' | 'warn' | 'info' | 'plain';
/** The one lozenge of the app. `big` is the same one, sized for a verdict. */
export const Badge = ({ tone = 'plain', big, children }: { tone?: Tone; big?: boolean; children: ReactNode }) => <span className={`lozenge ${tone}${big ? ' big' : ''}`}>{children}</span>;
export const Verdict = ({ id, tone, state, children }: { id?: string; tone: 'good' | 'bad'; state: string; children: ReactNode }) => <div id={id} className={`verdict ${tone}`}><Badge tone={tone} big>{state}</Badge><span>{children}</span></div>;
export const Problem = ({ text }: { text?: string | undefined }) => (text ? <p className="problem" role="alert">{text}</p> : null);
export const Legal = () => <footer className="legal">Decision support, not legal advice. All people and amounts shown are synthetic.</footer>;

/** Grey rows while something loads: `rows` draws them as table rows. A label is shown; without one, only a screen reader hears "Loading…". */
export const Skeleton = ({ lines = 2, rows, label }: { lines?: number; rows?: boolean; label?: string }) => (
  <div role="status">{label ? <p className="lead">{label}</p> : <span className="sr">Loading…</span>}
    <div className={`skeleton${rows ? ' rows' : ''}`} aria-hidden="true">{Array.from({ length: lines }, (_, i) => (rows ? <i key={i}><b /><b /><b /><b /></i> : <b key={i} />))}</div>
  </div>
);

export function Action({ run, children, kind = 'default', disabled }: { run: () => Promise<unknown>; children: ReactNode; kind?: 'primary' | 'default'; disabled?: boolean }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState<string>();
  const go = async () => {
    setBusy(true); setError(undefined);
    try { await run(); } catch (e) { setError(message(e)); } finally { setBusy(false); }
  };
  return <><button className={`button ${kind}`} disabled={busy || disabled} aria-busy={busy} onClick={go}>{children}</button><Problem text={error} /></>;
}
