import './style.css';
import './hero.css';
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { view } from '@forge/bridge';
import { OpenTab, Problem, useCall } from './lib.tsx';
import { HeroTab } from './hero.tsx';
import { IndicatorsTab } from './indicators.tsx';
import { LedgerTab } from './ledger.tsx';
import { Nav, type Tab, TABS } from './nav.tsx';
import { RepsTab, RoutedAnswers } from './reps.tsx';
import { RequestsTab } from './requests.tsx';
import { Setup } from './setup.tsx';
import { WorkerTab } from './worker.tsx';

function App() {
  const status = useCall<{ hr: boolean; seeded: boolean }>('status'), [tab, setTab] = useState<Tab>(TABS[0]), s = status.data;
  const page = s && !s.seeded && tab !== 'Attack demo' ? 'Setup' : tab;
  // The issue panel links here with ?tab=representatives or ?tab=requests.
  useEffect(() => { view.getContext().then((c: any) => { const to = /[?&]tab=(representatives|requests)/.exec(String(c.extension?.location))?.[1]; if (to) setTab(to === 'requests' ? 'Requests' : 'Representatives'); }, () => undefined); }, []);
  return (
    <OpenTab.Provider value={setTab}><main>
      <header className="top"><strong className="logo"><img src="./icon.svg" alt="" />PARITY</strong>
        {s?.hr && <Nav page={page} seeded={s.seeded} open={setTab} />}
      </header>
      <Problem text={status.error} />
      {page === 'Attack demo' && <HeroTab seeded={!!s?.seeded} open={s?.hr ? () => setTab(s.seeded ? 'Requests' : 'Setup') : undefined} />}
      {s && !s.hr && <RoutedAnswers alone={page !== 'Attack demo'} />}
      {s?.hr && page === 'Requests' && <RequestsTab />}
      {s?.hr && page === 'Act as a worker' && <WorkerTab />}
      {s?.hr && page === 'Representatives' && <RepsTab />}
      {s?.hr && page === 'Ledger' && <LedgerTab />}
      {s?.hr && page === 'Indicators' && <IndicatorsTab />}
      {s?.hr && page === 'Setup' && <Setup seeded={s.seeded} onDone={status.reload} />}
    </main></OpenTab.Provider>
  );
}
view.theme.enable().catch(() => undefined);
createRoot(document.querySelector('#app')!).render(<App />);
