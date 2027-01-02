import { useCallback, useEffect, useState } from 'react';
import { HashRouter, Route, Routes } from 'react-router-dom';
import { account, type Me } from './api';
import { Brushstroke } from './components/effects/Brushstroke';
import { Shell } from './layouts/Shell';
import Legal from './pages/Legal';
import Welcome from './pages/Welcome';
import Username from './pages/Username';
import AiSetup from './pages/AiSetup';
import Help from './pages/Help';
import Endless from './pages/Endless';
import Settings from './pages/Settings';
import Check from './pages/Check';
import History from './pages/History';
import Protect from './pages/Protect';

export default function App() {
  const [me, setMe] = useState<Me | null>(null);
  const [problem, setProblem] = useState('');
  const [wipe, setWipe] = useState(false);

  const load = useCallback(() => {
    setProblem('');
    account.me().then(setMe).catch((e: Error) => setProblem(e.message));
  }, []);
  useEffect(load, [load]);

  const signedIn = useCallback((next: Me) => { setWipe(true); setMe(next); }, []);
  const signOut = useCallback(() => { account.logout().then(setMe).catch((e: Error) => setProblem(e.message)); }, []);
  const endWipe = useCallback(() => setWipe(false), []);

  let screen;
  if (!me) {
    screen = (
      <main className="standalone narrow">
        {problem ? <div className="empty" role="alert"><p>{problem}</p><button type="button" className="btn btn-default" onClick={load}>Try again</button></div> : <p role="status">Loading...</p>}
      </main>
    );
  } else if (!me.signedIn) screen = <Welcome onSignedIn={signedIn} />;
  else if (!me.username && !me.offline) screen = <Username onDone={setMe} onSignOut={signOut} />;
  else {
    const name = me.username || me.email || '';
    screen = (
      <Routes>
        <Route element={<Shell />}>
          <Route path="/" element={<Check name={name} />} />
          <Route path="/settings" element={<Settings me={me} onMe={setMe} onSignOut={signOut} />} />
          <Route path="/always-protect" element={<Protect />} />
          <Route path="/history" element={<History />} />
          <Route path="/ai" element={<AiSetup />} />
          <Route path="/help" element={<Help />} />
          <Route path="/endless" element={<Endless />} />
          <Route path="*" element={<Check name={name} />} />
        </Route>
      </Routes>
    );
  }

  return (
    <HashRouter>
      <Routes>
        <Route path="/legal/:doc" element={<Legal />} />
        <Route path="*" element={screen} />
      </Routes>
      {wipe && <Brushstroke onDone={endWipe} />}
    </HashRouter>
  );
}
