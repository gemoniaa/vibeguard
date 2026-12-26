import { Tip } from '../components/security/Extras';
import { useEffect, useState } from 'react';
import { api, github } from '../api';
import { Button, Checkbox, Confirm, PageHeader, Panel } from '../components/ui';
import { GuardCard, useFixes } from '../components/security/GuardCard';
import { set, useStore } from '../lib/store';

export default function AutoGuard({ user }: { user: string | null }) {
  const { repo } = useStore();
  const [repos, setRepos] = useState<string[] | null>(null);
  const [wantAuto, setWantAuto] = useState(true);
  const [ask, setAsk] = useState<'on' | 'off' | 'auto' | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const chosen = user ? repo : '';
  const guard = useFixes(chosen);
  const { fixes } = guard;
  useEffect(() => { if (user) github.repos().then((r) => setRepos(r.repos), (e) => setError(e.message)); }, [user]);
  useEffect(() => { setNote(''); setError(''); setWantAuto(true); }, [repo]);
  const auto = fixes?.installed ? fixes.auto : wantAuto;

  async function protect(on: boolean, automerge: boolean) {
    setBusy(true); setNote(''); setError('');
    try {
      await api.protect(chosen, on, on && automerge);
      setNote(on ? 'Saved. VibeGuard now checks and fixes on GitHub. The first run takes a few minutes.' : 'Turned off.');
    } catch (e) { setError((e as Error).message); }
    setBusy(false); guard.refresh();
  }
  return (
    <>
      <PageHeader kicker="Always protect" title={fixes?.installed ? 'Standing watch.' : 'Protect your app on every change.'}>
        Turn it on once. VibeGuard checks and fixes your project now, then again every time your code changes on GitHub, even when your computer is off.
      </PageHeader>
      {!user ? <Panel><p>Sign in with GitHub first.</p></Panel> : (
        <Panel title="Project">
          <label className="field">Choose your project
            <select value={repo} disabled={!repos || busy} onChange={(e) => set({ repo: e.target.value })}>
              <option value="">{repos ? 'Select a project' : 'Loading…'}</option>
              {repos?.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
          </label>
          {fixes && (
            <>
              <p role="status">{fixes.installed ? 'VibeGuard is active on this project.' : 'VibeGuard is off for this project.'}</p>
              <Checkbox checked={auto} onChange={(v) => { if (v) setAsk('auto'); else { setWantAuto(false); if (fixes.installed) void protect(true, false); } }}>Add tested fixes by itself</Checkbox><Tip>Only fixes that pass your app's build and tests. Database changes always wait for you.</Tip>
              <p className="muted">Only fixes that pass your app's build and tests. Database changes always wait for you.</p>
              <div className="row">{fixes.installed ? <Button variant="danger" disabled={busy} onClick={() => setAsk('off')}>Turn off</Button> : <Button variant="primary" disabled={busy} onClick={() => setAsk('on')}>Activate VibeGuard</Button>}</div>
            </>
          )}
          {note && <p className="note" role="status">{note}</p>}
          {error && <p className="note error" role="alert">{error}</p>}
        </Panel>
      )}
      {chosen && <GuardCard repo={chosen} {...guard} />}
      <Confirm open={ask === 'on'} onClose={() => setAsk(null)} title="Activate VibeGuard?"
        description={`VibeGuard will add a file to your project and save your AI keys as GitHub secrets.${auto ? " Fixes that pass your app's build and tests will be added without asking, and your live site may update. Tests cannot catch everything. Database changes still wait for you." : ''}`}
        ack="I own this project or have permission, and I want this." confirmLabel="Activate" onConfirm={() => void protect(true, auto)} />
      <Confirm open={ask === 'off'} onClose={() => setAsk(null)} title="Stop protecting this project?" description="The VibeGuard file is removed from your project." ack="Turn it off." confirmLabel="Turn off" onConfirm={() => void protect(false, false)} />
      <Confirm open={ask === 'auto'} onClose={() => setAsk(null)} title="Add tested fixes by itself?" description="Fixes that pass the build and tests will go into your project without asking. Tests cannot catch everything."
        ack="Add them without asking me." confirmLabel="Turn on" onConfirm={() => { setWantAuto(true); if (fixes?.installed) void protect(true, true); }} />
    </>
  );
}
