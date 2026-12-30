import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { PageHeader, Panel, Button, Confirm, Toggle, Empty, Checkbox, toast } from '../components/ui';
import { WorkflowGraph, type NodeState } from '../components/security/WorkflowGraph';
import { colourFlood } from '../components/effects/Transitions';
import { useStore, updateProject, notify, startScan, recordConsent, hasConsent } from '../hooks/store';
import { autoGuardService } from '../services';
import { fmtDate } from '../utils';
import { acceptGithubFix, getGithubFixStatus, getProtectedRepositories, getBackendHistory, setGithubProtection, undoGithubFix, type GithubFixStatus } from '../services/backend';

export default function AutoGuard() {
  return window.vibeguard ? <BackendAutoGuard /> : <SampleAutoGuard />;
}

function SampleAutoGuard() {
  const s = useStore();
  const p = s.projects.find((x) => x.id === s.currentId);
  const [confirm, setConfirm] = useState(false);
  const [alerts, setAlerts] = useState(true);
  if (!p) return <Empty title="No project selected" action={<Link to="/projects">Add one</Link>} />;
  const pushes = s.scans.filter((x) => x.projectId === p.id && x.trigger === 'push').reverse();
  const history = s.scans.filter((x) => x.projectId === p.id).reverse();
  const running = s.run?.projectId === p.id && s.run.trigger === 'push' ? s.run : null;
  const state = (from: number, to: number): NodeState => !running ? 'waiting' : running.status === 'done' || running.step >= to ? 'done' : running.step >= from && running.status === 'running' ? 'active' : 'waiting';
  const needsGemini = s.provider === 'gemini' && !hasConsent(s, 'gemini');
  function simulatePush() {
    if (needsGemini) return toast('Gemini consent was withdrawn. Grant it in Settings, Privacy.');
    void startScan(p!.id, 'push').then(() => alerts && notify('Auto-Guard checked a push', `${p!.name}: see the latest report (sample data).`, '/report'));
  }
  return (
    <>
      <PageHeader kicker="Auto-Guard" title={p.autoGuard ? 'Standing watch.' : 'Off duty.'}
        actions={<Toggle label={`Auto-Guard for ${p.name}`} checked={p.autoGuard} onChange={(v) => { if (v) setConfirm(true); else { updateProject(p.id, () => ({ autoGuard: false })); toast('Auto-Guard off'); } }} />}>
        {p.autoGuard ? 'In the finished product every push is checked. Here, use “Simulate a push”. It never changes code on its own.' : 'Turn on to check every push. It reports and suggests; it never changes code on its own.'}
      </PageHeader>
      <Panel title="Every push" aside={<Button disabled={!p.autoGuard || running?.status === 'running'} why={!p.autoGuard ? 'Turn Auto-Guard on first' : undefined} onClick={simulatePush}>Simulate a push</Button>}>
        <WorkflowGraph label="Auto-Guard workflow" nodes={[
          { id: 'push', label: 'Push received', detail: 'New commits', state: state(0, 1) },
          { id: 'check', label: 'Checks run', detail: autoGuardService.checksOnPush.join(', '), state: state(1, 7) },
          { id: 'report', label: 'Report and alert', detail: 'You decide what happens next', state: state(7, 8) },
        ]} />
        {running && running.status !== 'running' && running.status !== 'done' && <p className="note error" role="alert">{running.message}</p>}
      </Panel>
      <div className="grid-7-5">
        <Panel title="Scan history">{history.length ? <div className="table-wrap"><table><thead><tr><th>When</th><th>Trigger</th><th>Findings</th></tr></thead><tbody>{history.map((x) => <tr key={x.id}><td>{fmtDate(x.date)}</td><td>{x.trigger}</td><td>{x.findingIds.length}</td></tr>)}</tbody></table></div> : <Empty title="No scans yet" />}</Panel>
        <Panel title="Recent events">
          {pushes.length || s.prs.length ? <ul className="list">
            {pushes.map((x) => <li key={x.id}>Push checked · {fmtDate(x.date)}</li>)}
            {s.prs.filter((r) => r.projectId === p.id).map((r) => <li key={r.id}><Link to={`/pr/${r.id}`}>Pull request #{r.number} (simulated)</Link></li>)}
          </ul> : <Empty title="Quiet so far">Pushes and pull requests appear here.</Empty>}
          <h3>Settings</h3>
          <Checkbox checked={alerts} onChange={setAlerts}>Alert me after each push check</Checkbox>
          <p className="muted">App-wide notification settings are in <Link to="/settings/notifications">Settings</Link>.</p>
        </Panel>
      </div>
      <Confirm open={confirm} onClose={() => setConfirm(false)} title={`Turn on Auto-Guard for ${p.name}?`} description="VibeGuard would watch this repository and analyse each push with your selected AI provider." ack="I own this project or have permission to test it, and I authorise automatic checks on every push." confirmLabel="Turn on"
        onConfirm={() => { updateProject(p.id, () => ({ autoGuard: true })); recordConsent(`auto-guard:${p.id}`, true); recordConsent(`authorisation:${p.id}`, true); colourFlood(); toast('Auto-Guard on (simulated)'); }} />
    </>
  );
}

function BackendAutoGuard() {
  const s = useStore();
  const p = s.projects.find((x) => x.id === s.currentId);
  const [protectedRepos, setProtectedRepos] = useState<string[] | null>(null);
  const [history, setHistory] = useState<{ id: string; at: string; project: string; total: number; urgent: number }[]>([]);
  const [fixStatus, setFixStatus] = useState<GithubFixStatus | null>(null);
  const [confirm, setConfirm] = useState<'install' | 'remove' | 'merge' | 'untested' | 'undo' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const repo = p?.backendTarget?.mode === 'repo' ? p.backendTarget.repo : '';
  const projectId = p?.id;
  useEffect(() => {
    let active = true;
    if (repo) {
      void getProtectedRepositories().then((result) => {
        if (!active) return;
        setProtectedRepos(result.on);
        if (projectId) updateProject(projectId, () => ({ autoGuard: result.on.includes(repo) }));
      }).catch((reason: Error) => { if (active) setError(reason.message); });
      void getGithubFixStatus(repo).then((result) => { if (active) setFixStatus(result); })
        .catch((reason: Error) => { if (active) setError(reason.message); });
    }
    void getBackendHistory().then((result) => { if (active) setHistory(result.scans); })
      .catch((reason: Error) => { if (active) setError(reason.message); });
    return () => { active = false; };
  }, [repo, projectId]);
  if (!p) return <Empty title="No project selected" action={<Link to="/projects">Add one</Link>} />;
  const enabled = !!repo && (fixStatus?.installed ?? protectedRepos?.includes(repo) === true);
  async function configure() {
    if (!repo || !p) return;
    setBusy(true); setError('');
    try {
      const on = confirm === 'install';
      await setGithubProtection(repo, on, p.backendTarget?.mode === 'repo' ? p.backendTarget.appDir : '.');
      setProtectedRepos((current) => on ? [...new Set([...(current ?? []), repo])] : (current ?? []).filter((item) => item !== repo));
      updateProject(p.id, () => ({ autoGuard: on }));
      setFixStatus(await getGithubFixStatus(repo));
      toast(on ? 'GitHub protection workflow installed.' : 'GitHub protection workflow removed.');
      setConfirm(null);
    } catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  }
  async function refresh() {
    if (!repo || !p) return;
    setBusy(true); setError('');
    try {
      const [protectedState, status] = await Promise.all([getProtectedRepositories(), getGithubFixStatus(repo)]);
      setProtectedRepos(protectedState.on); setFixStatus(status);
      updateProject(p.id, () => ({ autoGuard: status.installed }));
    } catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  }
  async function mergeFix(untested: boolean) {
    const pending = fixStatus?.pending;
    if (!repo || !pending) return;
    setBusy(true); setError('');
    try {
      await acceptGithubFix(repo, pending.number, pending.sha, untested);
      setFixStatus(await getGithubFixStatus(repo));
      toast('Verified VibeGuard fix merged.');
    } catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  }
  async function undoLastFix() {
    if (!repo || !fixStatus?.last) return;
    setBusy(true); setError('');
    try {
      await undoGithubFix(repo, fixStatus.last.number);
      setFixStatus(await getGithubFixStatus(repo));
      toast('Undo commit created.');
    } catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  }
  return <>
    <PageHeader kicker="Auto-Guard · GitHub Actions" title={enabled ? 'Checks are installed.' : 'Protect every push.'}>
      The backend installs VibeGuard's GitHub Actions workflow. It audits pushes, opens a proposed fix for serious findings, and verifies builds. Auto-merge remains off.
    </PageHeader>
    {!repo ? <Panel title="Choose a GitHub repository">
      <p>Auto-Guard requires a GitHub repository target; the bundled demo and local folders are not connected to GitHub Actions.</p>
      <Link className="btn btn-primary" to="/projects">Choose a repository</Link>
    </Panel> : <Panel title={repo} aside={<span className="mono muted">{protectedRepos === null ? 'Checking GitHub…' : enabled ? 'Workflow installed' : 'Not installed'}</span>}>
      <p>Install or remove the workflow in this repository. VibeGuard requests GitHub Actions permissions and writes its workflow file and configuration variables.</p>
      <div className="row">
        <Button variant={enabled ? 'danger' : 'primary'} disabled={busy || protectedRepos === null} onClick={() => setConfirm(enabled ? 'remove' : 'install')}>
          {enabled ? 'Turn off GitHub protection' : 'Install GitHub protection'}
        </Button>
        <Button disabled={busy} onClick={() => void refresh()}>Refresh status</Button>
      </div>
    </Panel>}
    {repo && fixStatus?.pending && <Panel title={`VibeGuard pull request #${fixStatus.pending.number}`} aside={<span className="mono muted">Check: {fixStatus.pending.check}</span>}>
      <p>{fixStatus.pending.warning || 'Review the proposed changes before merging.'}</p>
      <ul className="list">{fixStatus.pending.files.map((file) => <li key={file.name} className="mono">{file.name}</li>)}</ul>
      <div className="row">
        <Button onClick={() => void window.vibeguard?.openExternal(fixStatus.pending!.url).catch((reason: Error) => setError(reason.message))}>Review on GitHub</Button>
        {fixStatus.pending.check === 'passed' && <Button variant="primary" disabled={busy} onClick={() => setConfirm('merge')}>Merge verified fix</Button>}
        {fixStatus.pending.check === 'unchecked' && <Button variant="danger" disabled={busy} onClick={() => setConfirm('untested')}>Merge without checks</Button>}
      </div>
    </Panel>}
    {repo && fixStatus?.last && <Panel title={`Most recent merged fix #${fixStatus.last.number}`}>
      <p>Merged {fmtDate(fixStatus.last.when)}. Undo creates a new commit and refuses if the affected files changed afterward.</p>
      <div className="row"><Button onClick={() => void window.vibeguard?.openExternal(fixStatus.last!.url).catch((reason: Error) => setError(reason.message))}>View merged pull request</Button>
        <Button variant="danger" disabled={busy} onClick={() => setConfirm('undo')}>Undo merged fix</Button></div>
    </Panel>}
    {history.length > 0 && <Panel title="Backend scan history">
      <div className="table-wrap"><table><thead><tr><th>Project</th><th>When</th><th>Findings</th><th>Critical / high</th></tr></thead>
        <tbody>{history.map((scan) => <tr key={scan.id}><td>{scan.project}</td><td>{fmtDate(scan.at)}</td><td>{scan.total}</td><td>{scan.urgent}</td></tr>)}</tbody>
      </table></div>
    </Panel>}
    {error && <p className="note error" role="alert">{error}</p>}
    <Confirm open={confirm !== null} onClose={() => setConfirm(null)}
      title={confirm === 'install' ? 'Install GitHub protection?' : confirm === 'remove' ? 'Remove GitHub protection?' : confirm === 'merge' ? 'Merge verified fix?' : confirm === 'untested' ? 'Merge without checks?' : 'Undo merged fix?'}
      description={confirm === 'install' ? 'This writes the VibeGuard workflow and repository settings. It will analyze future pushes and open fix pull requests; it will not merge them automatically.'
        : confirm === 'remove' ? 'This removes the VibeGuard workflow and disables automatic checks for future pushes.'
          : confirm === 'merge' ? 'This merges the exact pull request version whose GitHub Actions check passed.'
            : confirm === 'untested' ? 'This merges despite no passing verification. Review the pull request and accept the risk.'
              : 'This creates a new commit that reverts the VibeGuard fix. The backend checks that affected files have not changed.'}
      ack={confirm === 'install' ? 'I own this repository or have permission to change its GitHub Actions settings.'
        : confirm === 'remove' ? 'I authorize removing VibeGuard protection from this repository.'
          : confirm === 'merge' ? 'I reviewed this pull request and authorize merging it.'
            : confirm === 'untested' ? 'I reviewed the untested changes and explicitly authorize merging them.'
              : 'I authorize creating an undo commit for the merged VibeGuard fix.'}
      confirmLabel={busy ? 'Working…' : confirm === 'install' ? 'Install workflow' : confirm === 'remove' ? 'Remove workflow' : confirm === 'merge' ? 'Merge fix' : confirm === 'untested' ? 'Merge without checks' : 'Create undo commit'}
      onConfirm={() => {
        if (confirm === 'install' || confirm === 'remove') void configure();
        else if (confirm === 'merge' || confirm === 'untested') void mergeFix(confirm === 'untested');
        else if (confirm === 'undo') void undoLastFix();
      }} />
  </>;
}
