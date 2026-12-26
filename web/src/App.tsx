import { useCallback, useEffect, useState } from 'react';
import { github, type GitHubState } from './api';
import SignIn from './pages/SignIn';
import { Shell } from './layouts/Shell';
import { Button, Confirm, Empty, Problem, Skeleton, Toaster } from './components/ui';
import { useRoute } from './lib/router';
import { load, useStore } from './lib/store';
import Overview from './pages/Overview';
import Scan from './pages/Scan';
import Report from './pages/Report';
import Fix from './pages/Fix';
import History from './pages/History';
import AutoGuard from './pages/AutoGuard';
import SiteProtection from './pages/SiteProtection';
import FixMate from './pages/FixMate';
import AiSettings from './pages/AiSettings';
import Help from './pages/Help';

export default function App() {
  const route = useRoute();
  const { loaded, loadError } = useStore();
  const [state, setState] = useState<GitHubState | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [guest, setGuest] = useState(false);
  const [leaving, setLeaving] = useState(false);

  const refresh = useCallback(async () => {
    try { setState(await github.status()); setError(''); }
    catch (e) { setError((e as Error).message); }
  }, []);
  // The server waits for GitHub and remembers the sign-in; this page only shows it.
  useEffect(() => {
    void refresh(); void load();
    const onFocus = () => void refresh(); // coming back from the browser
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [refresh]);
  useEffect(() => {
    if (!state?.pending) return;
    const t = setTimeout(() => void refresh(), 2000);
    return () => clearTimeout(t);
  }, [state, refresh]);

  async function act(work: () => Promise<unknown>) {
    setBusy(true); setError('');
    try { await work(); setState(await github.status()); }
    catch (e) { setError((e as Error).message); }
    setBusy(false);
  }

  if (!state) {
    return (
      <main className="standalone">
        {error ? <Problem title="Could not reach VibeGuard" action={<Button onClick={() => void refresh()}>Try again</Button>}>{error}</Problem> : <Skeleton />}
      </main>
    );
  }
  if (!state.user && !guest) {
    return <SignIn state={state} busy={busy} error={error} onLogin={(stay) => void act(() => github.login(stay))} onCheck={() => void act(github.checkNow)} onSkip={() => setGuest(true)} />;
  }
  const user = state.user;
  const pages: Record<string, React.ReactElement> = {
    '/': <Overview />, '/scan': <Scan user={user} />, '/report': <Report />, '/fix': <Fix />, '/history': <History />,
    '/auto-guard': <AutoGuard user={user} />, '/site-protection': <SiteProtection />, '/fixmate': <FixMate />, '/ai': <AiSettings />, '/help': <Help />,
  };
  return (
    <>
      <Shell route={route} user={user} onSignOut={() => setLeaving(true)} onSignIn={() => setGuest(false)}>
        {(error || state.error) && <p className="note error" role="alert">{error || state.error}</p>}
        {!loaded ? <Skeleton lines={5} /> : loadError ? <Problem title="Could not read your saved checks" action={<Button onClick={() => void load()}>Try again</Button>}>{loadError}</Problem>
          : pages[route] ?? <Empty title="This screen does not exist" action={<a className="btn btn-default" href="#/">Back to Overview</a>} />}
      </Shell>
      <Confirm open={leaving} onClose={() => setLeaving(false)} title="Sign out of GitHub?" description="VibeGuard forgets the GitHub sign-in on this computer." ack="Sign me out." confirmLabel="Sign out" onConfirm={() => { setGuest(false); void act(github.logout); }} />
      <Toaster />
    </>
  );
}
