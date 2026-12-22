export const TABS = ['Attack demo', 'Requests', 'Act as a worker', 'Representatives', 'Ledger', 'Indicators', 'Setup'] as const;
export type Tab = (typeof TABS)[number];
const NEEDS_DEMO = 'Load the demo in Setup first.';

/** Tabs that need the demo stay focusable (aria-disabled, not disabled), so the keyboard can reach the reason too. */
export function Nav({ page, seeded, open }: { page: Tab; seeded: boolean; open: (t: Tab) => void }) {
  return (
    <nav>{TABS.map((t, i) => {
      if (seeded || t === 'Attack demo' || t === 'Setup') return <button key={t} aria-current={t === page ? 'page' : undefined} onClick={() => open(t)}>{t}</button>;
      return <span key={t} className="locked"><button aria-disabled="true" aria-describedby={`needs-demo-${i}`}>{t}</button><span role="tooltip" id={`needs-demo-${i}`}>{NEEDS_DEMO}</span></span>;
    })}</nav>
  );
}
