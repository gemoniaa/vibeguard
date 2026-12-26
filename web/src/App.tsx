import { useCallback, useEffect, useState } from 'react';
import { github, type GitHubState } from './api';
import SignIn from './pages/SignIn';
import { Button, PageHeader, Panel, Problem, Skeleton } from './components/ui';

export default function App() {
  const [state, setState] = useState<GitHubState | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    try { setState(await github.status()); setError(''); }
    catch (e) { setError((e as Error).message); }
  }, []);
  // The server waits for GitHub and remembers the sign-in; this page only shows it.
  useEffect(() => {
    void refresh();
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
  if (!state.user) {
    return <SignIn state={state} busy={busy} error={error} onLogin={(stay) => void act(() => github.login(stay))} onCheck={() => void act(github.checkNow)} />;
  }
  return (
    <main className="standalone">
      <PageHeader kicker="VibeGuard" title={`Signed in as ${state.user}`} actions={<Button disabled={busy} onClick={() => void act(github.logout)}>Sign out</Button>}>
        GitHub is connected.
      </PageHeader>
      {error && <p className="note error" role="alert">{error}</p>}
      <Panel title="Next steps">
        <p>Choosing a project and scanning are not in the new design yet. Use the classic dashboard for those. You are already signed in there.</p>
        <p className="row"><a className="btn btn-primary" href="/">Open the classic dashboard</a></p>
      </Panel>
    </main>
  );
}
