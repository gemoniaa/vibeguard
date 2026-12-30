import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { PageHeader, Panel, Button, Confirm, Empty, SeverityTag, Checkbox, toast } from '../components/ui';
import { Diff } from '../components/security/Diff';
import { WorkflowGraph } from '../components/security/WorkflowGraph';
import { STATE_LABEL } from '../components/security/FindingCard';
import { colourFlood } from '../components/effects/Transitions';
import { useStore, latestScan, applyFixes, undoFix, markFinding, openPullRequest, startScan } from '../hooks/store';
import { findingService } from '../services';

export default function Fix() {
  const s = useStore();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const project = s.projects.find((p) => p.id === s.currentId);
  const scan = project && latestScan(s, project.id);
  const [confirm, setConfirm] = useState<string[] | null>(null);
  const [prConfirm, setPr] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [openPr, setOpenPr] = useState(false);
  const [pullRequestUrl, setPullRequestUrl] = useState('');
  if (!project || !scan?.findingIds.length) return <Empty title="Nothing to fix" action={<Link className="btn btn-primary" to="/scan">Scan a project</Link>}>There are no open findings in the latest scan.</Empty>;

  const items = scan.findingIds.map((id) => findingService.get(id)!);
  const stateOf = (id: string) => project.findingStates[id] ?? 'open';
  const eligible = items.filter((f) => f.autoFix && stateOf(f.id) === 'open');
  const applied = items.filter((f) => stateOf(f.id) === 'fix-applied');
  const desktop = !!window.vibeguard;
  const current = items.find((f) => f.id === params.get('f')) ?? eligible[0] ?? items[0];
  const state = stateOf(current.id);

  async function run(ids: string[], createPr = false) {
    setBusy(true); setError('');
    try {
      if (s.sim.offline || !navigator.onLine) throw new Error('You are offline, so nothing was changed.');
      if ((!project!.backendTarget || project!.backendTarget.mode === 'repo') && !s.githubConnected) throw new Error('GitHub is disconnected, so nothing was changed.');
      if (s.sim.denied) throw new Error('Permission denied: no write access (simulated). Nothing was changed.');
      const result = await applyFixes(project!.id, ids, { openPr: createPr });
      setPullRequestUrl(result.pullRequestUrl ?? '');
      setOpenPr(false);
      colourFlood('pass');
      toast(project!.backendTarget?.mode === 'demo'
        ? 'Backend patch verified in a disposable copy. The bundled project was not changed.'
        : 'Backend patch finished. Rescan the project to verify the result.');
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  }
  async function undo() {
    try { await undoFix(project!.id, current.id); toast('Backend backup restored'); }
    catch (e) { setError((e as Error).message); }
  }
  const groups = [
    ['Fixed', applied], ['Manual', items.filter((f) => !f.autoFix && stateOf(f.id) !== 'rejected')], ['Rejected', items.filter((f) => stateOf(f.id) === 'rejected')],
  ] as const;

  return (
    <>
      <PageHeader kicker={desktop ? 'Scan & Fix · backend verification required' : 'Scan & Fix · changes are simulated'} title="Fix it, with you in control."
        actions={<Button variant="primary" disabled={!eligible.length || busy} why={!eligible.length ? 'No eligible automatic fixes left' : undefined} onClick={() => setConfirm(eligible.map((f) => f.id))}>{desktop ? `Run verified fixes (${eligible.length})` : `Fix all eligible (${eligible.length})`}</Button>}>
        {desktop ? 'The bundled patcher prepares a change and checks it against regression tests. Local-folder changes are backed up first.' : 'Read the explanation, check the code, then decide. Nothing changes until you confirm.'}
      </PageHeader>
      {(busy || applied.length > 0) && <WorkflowGraph label="Fix workflow" nodes={[
        { id: 'a', label: 'Apply', detail: desktop ? 'Backend patcher' : 'Edit the demo copy', state: busy ? 'active' : 'done' },
        { id: 'b', label: 'Verify', detail: desktop ? 'Regression tests and security gate' : 'Simulated', state: busy ? 'waiting' : 'done' },
        { id: 'c', label: 'Verify', detail: 'Rescan the project', state: 'waiting' },
      ]} />}
      {error && <p className="note error" role="alert">{error}</p>}
      <div className="grid-4-8">
        <Panel title="Findings">
          <ul className="list select">{items.map((f) => <li key={f.id}><button type="button" aria-current={f.id === current.id} onClick={() => setParams({ f: f.id })}><SeverityTag level={f.severity} /><span>{f.title}<small className="muted">{stateOf(f.id) !== 'open' ? STATE_LABEL[stateOf(f.id)] : f.autoFix ? 'Auto-fixable' : 'Manual'}</small></span></button></li>)}</ul>
        </Panel>
        <Panel title={current.title}>
          <p>{current.explanation} {current.why}</p>
          <p><strong>Fix:</strong> {current.fix}</p>
          <details open={current.autoFix} key={current.id}><summary>{current.patchPreview ? 'Code change' : current.autoFix ? 'Backend patch plan' : 'Suggested fix'}</summary>{current.patchPreview
            ? <Diff before={current.before} after={current.after} file={current.location} />
            : <p className="note">{current.autoFix ? 'The backend selects a verified patch template and reports the exact changed files after testing.' : current.fix}</p>}</details>
          <div className="row">
            {current.autoFix && state === 'open' && <><Button variant="primary" disabled={busy} onClick={() => setConfirm(eligible.map((f) => f.id))}>{busy ? 'Running…' : desktop ? 'Run verified fixes' : 'Apply fix'}</Button><Button onClick={() => markFinding(project.id, current.id, 'rejected')}>Reject</Button></>}
            {state === 'fix-applied' && <Button onClick={() => void undo()}>Undo fix</Button>}
            {state === 'rejected' && <Button onClick={() => markFinding(project.id, current.id, 'open')}>Reconsider</Button>}
            {!current.autoFix && <Link className="btn btn-primary" to={`/fixmate?f=${current.id}`}>Get FixMate prompt</Link>}
          </div>
        </Panel>
      </div>
      <Panel title="Results" aside={applied.length > 0 && <span className="mono muted">Build check: {s.fixes.find((f) => f.projectId === project.id)?.build}</span>}>
        <div className="results">{groups.map(([name, list]) => <div key={name}><p className="kicker">{name} · {list.length}</p>{list.map((f) => <p key={f.id}>{f.title}</p>)}{!list.length && <p className="muted">None</p>}</div>)}</div>
        <div className="row">
          {!desktop && <Button disabled={!applied.length} why="Apply a fix first" onClick={() => setPr(true)}>Open pull request</Button>}
          {desktop && project.backendTarget?.mode === 'repo' && <Button disabled={!pullRequestUrl} why={!pullRequestUrl ? 'Choose “Open a pull request” before running the patcher' : undefined} onClick={() => {
            if (pullRequestUrl) void window.vibeguard?.openExternal(pullRequestUrl).catch((reason: Error) => setError(reason.message));
          }}>Open GitHub pull request</Button>}
          <Button disabled={!applied.length} why="Apply a fix first" onClick={() => { void startScan(project.id, 'verify'); nav('/scan'); }}>Rescan to verify</Button>
          {!desktop && s.prs.filter((p) => p.projectId === project.id).slice(0, 1).map((p) => <Link key={p.id} to={`/pr/${p.id}`}>View pull request #{p.number}</Link>)}
        </div>
      </Panel>
      <Confirm open={!!confirm} onClose={() => setConfirm(null)} title={`Run the patcher for ${confirm?.length ?? 0} finding${(confirm?.length ?? 0) === 1 ? '' : 's'}?`} description={project.backendTarget?.mode === 'demo'
        ? 'The patcher works on a disposable copy of the bundled demo, runs regression checks, and does not change the original demo files.'
        : project.backendTarget?.mode === 'folder'
          ? 'The patcher may change files in the selected folder. It creates a backup first; you can undo those changes.'
          : 'The patcher prepares changes from the selected repository scan and reports verification results.'}
        ack="I have permission to change this project and want to run the backend patcher." confirmLabel={desktop ? 'Run verified patcher' : 'Apply'} onConfirm={() => void run(confirm!, openPr)}>
        <ul className="list">{confirm?.map((id) => <li key={id}><span className="mono">{findingService.get(id)!.location}</span> {findingService.get(id)!.title}</li>)}</ul>
        {desktop && project.backendTarget?.mode === 'repo' && <Checkbox checked={openPr} onChange={setOpenPr}>Create a GitHub pull request with the proposed fixes.</Checkbox>}
      </Confirm>
      <Confirm open={!desktop && prConfirm} onClose={() => setPr(false)} title="Open a pull request?" description={`A branch with ${applied.length} fixes would be proposed on ${project.repo}. This demo sends nothing to GitHub.`} ack="I want to open this pull request." confirmLabel="Open pull request" onConfirm={() => nav(`/pr/${openPullRequest(project.id, applied.map((f) => f.id)).id}`)} />
    </>
  );
}
