import { useCallback, useEffect, useRef, useState } from 'react';
import { ask } from '../api';
import { check, useCheck } from '../check';
import { friendly } from '../../../dashboard/public/friendly.js';
import type { GithubState } from '../types';

/** Pick what to check: a GitHub project, a folder (desktop app only) or the sample app. */
export default function Choose() {
  const { error } = useCheck();
  const [github, setGithub] = useState<GithubState | null>(null);
  const [repos, setRepos] = useState<string[] | null>(null);
  const [repo, setRepo] = useState('');
  const [problem, setProblem] = useState('');
  const [connecting, setConnecting] = useState(false);
  const asking = useRef(false);
  const [app, setApp] = useState(false);

  // on the website: offer the desktop app, but only once an installer is really published
  useEffect(() => {
    if (window.vibeguard || location.hostname === '127.0.0.1') return; // 127.0.0.1 is the desktop app's own program
    fetch('https://api.github.com/repos/gemoniaa/vibeguard/releases/latest')
      .then((r) => (r.ok ? r.json() : null))
      .then((release) => setApp(!!release?.assets?.some((a: { name: string }) => a.name === 'VibeGuard-Setup.exe')))
      .catch(() => {});
  }, []);

  const refresh = useCallback(async () => {
    try {
      const next = await ask<GithubState>('/api/github');
      if (next.conflict && !asking.current) {
        asking.current = true;
        const move = confirm(`The GitHub account ${next.conflict} is already connected to another VibeGuard account. Move it to this account? The other account will be disconnected from it.`);
        await ask(move ? '/api/github/move' : '/api/github/keep', {});
        asking.current = false;
        return void refresh();
      }
      setGithub(next);
      if (next.error) setProblem(friendly(next.error));
    } catch (e) { setProblem(friendly((e as Error).message)); }
  }, []);

  useEffect(() => {
    void refresh();
    window.addEventListener('focus', refresh); // coming back from the browser
    return () => window.removeEventListener('focus', refresh);
  }, [refresh]);

  const waiting = !github?.user && (connecting || !!github?.pending);
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(refresh, 2000);
    return () => clearInterval(timer);
  }, [waiting, refresh]);

  useEffect(() => {
    if (!github?.user) return setRepos(null);
    setConnecting(false);
    ask<{ repos: string[] }>('/api/github/repos', {}).then((r) => setRepos(r.repos)).catch((e: Error) => setProblem(friendly(e.message)));
  }, [github?.user]);

  async function connect() {
    setProblem('');
    try {
      const { open } = await ask<{ open?: string }>('/api/github/login', { stay: true });
      if (open) { window.open(open, '_blank', 'noopener'); setConnecting(true); }
      await refresh();
    } catch (e) { setProblem(friendly((e as Error).message)); }
  }
  async function disconnect() {
    if (!confirm('Disconnect GitHub from VibeGuard?')) return;
    await ask('/api/github/logout', {}).catch((e: Error) => setProblem(friendly(e.message)));
    await refresh();
  }
  async function folder() {
    const picked = await window.vibeguard?.pickFolder();
    if (picked) void check({ mode: 'folder', folder: picked });
  }

  return (
    <>
      {(error || problem) && <p className="note bad" role="alert">{error || problem}</p>}
      <section className="panel">
        <div className="panel-head"><h2>A project on GitHub</h2>{github?.user && <button type="button" className="btn btn-quiet" onClick={disconnect}>Disconnect {github.user}</button>}</div>
        {!github && <p className="muted" role="status">Loading...</p>}
        {github && !github.user && (
          <>
            <p>{github.ended ? 'Connect GitHub again to see your projects.' : 'Connect GitHub once. You will not be asked again.'}</p>
            <div className="row"><button type="button" className="btn btn-primary" disabled={!github.canSignIn} onClick={connect}>Connect GitHub</button></div>
            {github.pending && (
              <div className="note">
                <p>Enter this code on GitHub: <strong className="mono code">{github.pending.userCode}</strong></p>
                <button type="button" className="btn btn-default" onClick={() => { void navigator.clipboard.writeText(github.pending!.userCode).catch(() => {}); window.open(github.pending!.url, '_blank', 'noopener'); }}>Copy code and open GitHub</button>
              </div>
            )}
            {connecting && <p className="muted" role="status">Press Authorize on the GitHub page.</p>}
          </>
        )}
        {github?.user && (
          <div className="row">
            <select aria-label="Project" value={repo} onChange={(e) => setRepo(e.target.value)}>
              <option value="">{!repos ? 'Loading projects...' : repos.length ? 'Select a project' : 'No projects found'}</option>
              {repos?.map((r) => <option key={r}>{r}</option>)}
            </select>
            <button type="button" className="btn btn-primary" disabled={!repo} onClick={() => check({ mode: 'repo', repo })}>Check my app</button>
          </div>
        )}
        <p className="muted">Check only projects you own or are allowed to test.</p>
      </section>
      {window.vibeguard?.pickFolder && (
        <section className="panel">
          <h2>A folder on this computer</h2>
          <div className="row"><button type="button" className="btn btn-default" onClick={folder}>Add a folder</button></div>
        </section>
      )}
      <div className="row"><button type="button" className="btn btn-quiet" onClick={() => check({ mode: 'demo' })}>Try the sample app</button></div>
      {app && <p className="get-app"><a href="https://github.com/gemoniaa/vibeguard/releases/latest/download/VibeGuard-Setup.exe">Download the desktop app for Windows</a></p>}
    </>
  );
}
