import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ask } from '../api';
import PhoneSoon from '../components/PhoneSoon';
import { friendly } from '../../../dashboard/public/friendly.js';
import type { GithubState } from '../types';

interface Status {
  installed: boolean;
  auto: boolean;
  pending: { number: number; sha: string; check: 'passed' | 'waiting' | 'failed' | 'unchecked'; warning?: string | false; files: { name: string; patch: string }[] } | null;
  last: { number: number } | null;
}
const WORDS = {
  passed: 'Tested: your app still builds and its tests pass.',
  waiting: 'Testing the fix now. This takes a few minutes.',
  failed: 'Do not use this fix: your app fails with it.',
  unchecked: 'This fix could not be tested, so it cannot be added here.',
};
const plain = (e: unknown) => friendly((e as Error).message);

export default function Protect() {
  const [connected, setConnected] = useState<boolean | null>(null);
  const [repos, setRepos] = useState<string[] | null>(null);
  const [repo, setRepo] = useState('');
  const [status, setStatus] = useState<Status | null>(null);
  const [auto, setAuto] = useState(true);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [list, setList] = useState<{ on: string[]; unknown: number } | null>(null);
  const asked = useRef(''); // the project on screen: an older project's late answer is ignored
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const listProtected = useCallback(() => {
    ask<{ on: string[]; unknown: number }>('/api/protected').then(setList).catch((e) => setError(plain(e)));
  }, []);

  const load = useCallback(async (name: string) => {
    clearTimeout(timer.current);
    asked.current = name;
    if (!name) return;
    try {
      const next = await ask<Status>(`/api/fixes?repo=${encodeURIComponent(name)}`);
      if (asked.current !== name) return;
      setStatus(next);
      setAuto(next.installed ? next.auto : true);
      if (next.pending?.check === 'waiting') timer.current = setTimeout(() => void load(name), 15000);
    } catch (e) { if (asked.current === name) setError(plain(e)); }
  }, []);

  useEffect(() => {
    ask<GithubState>('/api/github').then(async (github) => {
      setConnected(!!github.user);
      if (!github.user) return;
      listProtected();
      setRepos((await ask<{ repos: string[] }>('/api/github/repos', {})).repos);
    }).catch((e) => setError(plain(e)));
    return () => { asked.current = ''; clearTimeout(timer.current); };
  }, [listProtected]);

  function choose(name: string) {
    setRepo(name); setStatus(null); setNote(''); setError('');
    void load(name);
  }

  async function act(question: string, work: () => Promise<unknown>, done: string) {
    if (question && !confirm(question)) return false;
    setBusy(true); setNote(''); setError('');
    let ok = true;
    try { await work(); setNote(done); } catch (e) { ok = false; setError(plain(e)); }
    setBusy(false);
    await load(repo);
    return ok;
  }

  const protect = (on: boolean, automatic: boolean, question: string) => act(question,
    async () => { await ask('/api/protect', { repo, on, auto: on && automatic }); listProtected(); },
    on ? (status?.installed ? 'Saved.' : 'Activated. The first check and fix is now running on GitHub. It takes a few minutes.') : 'Turned off.');

  const activate = () => protect(true, auto, `VibeGuard will add a file to your project and save your AI keys as GitHub secrets.${auto ? " Fixes that pass your app's build and tests will be added without asking, and your live site may update. Tests cannot catch everything. Database changes still wait for you." : ''} Continue?`);

  function changeAuto(next: boolean) {
    if (next && !confirm('Fixes that pass the build and tests will go into your project without asking. Tests cannot catch everything. Continue?')) return;
    setAuto(next);
    if (status?.installed) void protect(true, next, '');
  }

  const pending = status?.pending;
  return (
    <>
      <header className="page-head"><h1>Always protect</h1></header>
      <p className="lede">Turn it on once. VibeGuard checks and fixes your project now, then again every time your code changes on GitHub, even when your computer is off.</p>
      {error && <p className="note bad" role="alert">{error}</p>}
      {note && <p className="note" role="status">{note}</p>}
      {connected === null && !error && <p className="muted" role="status">Loading...</p>}
      {connected === false && <div className="empty"><h3>Connect GitHub first</h3><Link className="btn btn-primary" to="/">Go to Check my app</Link></div>}
      {connected && (
        <>
          <section className="panel">
            <h2>Choose your project</h2>
            <div className="row">
              <select aria-label="Project" value={repo} disabled={busy} onChange={(e) => choose(e.target.value)}>
                <option value="">{!repos ? 'Loading projects...' : repos.length ? 'Select a project' : 'No projects found'}</option>
                {repos?.map((r) => <option key={r}>{r}</option>)}
              </select>
            </div>
            {repo && !status && !error && <p className="muted" role="status">Looking at your project...</p>}
            {status && (
              <>
                <p role="status"><strong>{status.installed ? 'VibeGuard is active on this project.' : 'VibeGuard is off for this project.'}</strong></p>
                <label className="check"><input type="checkbox" checked={auto} disabled={busy} onChange={(e) => changeAuto(e.target.checked)} /> Add tested fixes by itself</label>
                <p className="muted">Only fixes that pass your app's build and tests. Database changes always wait for you.</p>
                <div className="row">
                  {status.installed
                    ? <button type="button" className="btn btn-default" disabled={busy} onClick={() => protect(false, false, 'Stop protecting this project?')}>Turn off</button>
                    : <button type="button" className="btn btn-primary big" disabled={busy} onClick={activate}>Activate VibeGuard</button>}
                </div>
              </>
            )}
          </section>

          {status && (pending || status.last) && (
            <section className="panel">
              <h2>{pending ? 'A fix is waiting' : 'Last fix'}</h2>
              {pending && (
                <>
                  <p role="status">{WORDS[pending.check]}{pending.warning && ` Look carefully: ${pending.warning}.`}</p>
                  <details>
                    <summary>See what changes</summary>
                    {pending.files.map((f) => <div key={f.name}><p className="mono muted">{f.name}</p><pre className="diff">{f.patch}</pre></div>)}
                  </details>
                </>
              )}
              <div className="row">
                {pending?.check === 'passed' && (
                  <button type="button" className="btn btn-primary" disabled={busy}
                    onClick={() => act(['Add this fix to your project?', pending.warning && `Note: ${pending.warning}.`, 'Your live site may update right away.'].filter(Boolean).join('\n'), () => ask('/api/accept', { repo, number: pending.number, sha: pending.sha, untested: false }), 'Fix added.')}>Accept fix</button>
                )}
                {status.last && (
                  <button type="button" className="btn btn-default" disabled={busy}
                    onClick={() => act('Put your code back to how it was before the last fix? Automatic merging will be turned off.', () => ask('/api/undo', { repo, number: status.last!.number }), 'Your code is back.')}>Undo last fix</button>
                )}
              </div>
            </section>
          )}

          <section className="panel">
            <h2>Protected projects</h2>
            {!list && <p className="muted" role="status">Checking your projects...</p>}
            {list && !list.on.length && <p>No project is protected yet.</p>}
            {list?.on.map((r) => <p key={r}><span className="pass-mark" aria-hidden>✓</span> {r}</p>)}
            {!!list?.unknown && <p className="muted">{list.unknown} {list.unknown === 1 ? 'project' : 'projects'} could not be checked.</p>}
            <p className="muted">Each protected project uses your AI limit when its code changes. The more projects you protect, the faster the limit runs out.</p>
          </section>
        </>
      )}
      <PhoneSoon />
    </>
  );
}
