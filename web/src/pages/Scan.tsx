import { useEffect, useState } from 'react';
import { github, type Target } from '../api';
import { Button, PageHeader, Panel } from '../components/ui';
import { JobProgress } from '../components/security/Progress';
import { runAudit, set, useStore } from '../lib/store';
import { go } from '../lib/router';

export default function Scan({ user }: { user: string | null }) {
  const { repo, job, target } = useStore();
  const [repos, setRepos] = useState<string[] | null>(null);
  const [error, setError] = useState('');
  const [appDir, setAppDir] = useState(target?.appDir ?? '.');
  const [domain, setDomain] = useState(target?.domain ?? '');
  const [url, setUrl] = useState(target?.url ?? '');
  const [access, setAccess] = useState<{ message: string; steps: { ok: boolean; text: string }[] } | null>(null);
  const running = !!job?.running;
  useEffect(() => {
    if (!user) return;
    github.repos().then((r) => setRepos(r.repos), (e) => setError(e.message));
  }, [user]);

  const start = async (t: Target) => {
    setError('');
    await runAudit(t);
  };
  const extra = { ...(domain.trim() ? { domain: domain.trim() } : {}), ...(url.trim() ? { url: url.trim() } : {}) };
  async function testAccess() {
    setError(''); setAccess(null);
    try { setAccess(await github.check(repo)); } catch (e) { setError((e as Error).message); }
  }
  return (
    <>
      <PageHeader kicker="Scan" title="Check your app for security problems."
        actions={job?.kind === 'audit' && !job.running && !job.error ? <Button variant="primary" onClick={() => go('/report')}>Open report</Button> : undefined}>
        A check reads your code and site. It changes nothing.
      </PageHeader>
      {(error || (job?.kind === 'audit' && job.error)) && <p className="note error" role="alert">{error || job?.error}</p>}
      {job?.kind === 'audit' && <JobProgress job={job} />}
      <div className="grid-7-5">
        <Panel title="Your project">
          {user ? (
            <>
              <label className="field">Choose your project
                <select value={repo} disabled={!repos} onChange={(e) => { set({ repo: e.target.value }); setAccess(null); }}>
                  <option value="">{!repos ? 'Loading…' : repos.length ? 'Select a project' : 'No projects found'}</option>
                  {repos?.map((r) => <option key={r} value={r}>{r}</option>)}
                </select>
              </label>
              <div className="row">
                <Button variant="primary" disabled={!repo || running} onClick={() => void start({ mode: 'repo', repo, appDir: appDir.trim() || '.', ...extra })}>Check my app</Button>
                <Button disabled={!repo} onClick={() => void testAccess()}>Test GitHub connection</Button>
              </div>
              {access && <ul className="list">{access.steps.map((s) => <li key={s.text}>{s.ok ? '✓' : '✗'} {s.text}</li>)}<li><strong>{access.message}</strong></li></ul>}
            </>
          ) : <p>Sign in with GitHub to check your own project.</p>}
          <div className="row"><Button disabled={running} onClick={() => void start({ mode: 'demo', ...extra })}>Try it on a sample app</Button></div>
        </Panel>
        <Panel title="More options">
          <label className="field">App folder in the project<input value={appDir} onChange={(e) => setAppDir(e.target.value)} placeholder="." /></label>
          <label className="field">Domain (email DNS: SPF, DKIM, DMARC)<input value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="example.com" /></label>
          <label className="field">Live URL (security headers)<input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://example.com" /></label>
          <div className="row"><Button disabled={running || (!domain.trim() && !url.trim())} onClick={() => void start({ mode: 'passive', ...extra })}>Check the website only</Button></div>
          <p className="muted">A website check is read-only and does not look at your code.</p>
        </Panel>
      </div>
    </>
  );
}
