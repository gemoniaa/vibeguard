import { useState } from 'react';
import { api } from '../api';
import { Button, Checkbox, Confirm, Empty, PageHeader, Panel } from '../components/ui';
import { plain } from '../components/security';
import { JobProgress } from '../components/security/Progress';
import { Diff } from '../components/security/Diff';
import { GuardCard, useFixes } from '../components/security/GuardCard';
import { AssistantSelect } from '../components/security/AssistantSelect';
import { runFix, subject, targetMatches, useStore } from '../lib/store';
import { copy } from '../lib/util';

export default function Fix() {
  const { report, patch, scans, target, job, outcome, agent, assistant } = useStore();
  const [confirm, setConfirm] = useState(false);
  const [ai, setAi] = useState(false);
  const [pr, setPr] = useState(false);
  const [error, setError] = useState('');
  const about = subject(scans);
  const guardRepo = about.kind === 'repo' ? (target?.mode === 'repo' && targetMatches(target, scans) ? target.repo! : about.name.split('/').slice(0, 2).join('/')) : '';
  const guard = useFixes(job?.running ? '' : guardRepo);
  if (!report) return <Empty title="Nothing to fix" action={<a className="btn btn-primary" href="#/scan">Check a project</a>}>Run a check first.</Empty>;

  const ready = targetMatches(target, scans) && about.kind !== 'passive';
  const fixing = job?.kind === 'patch' ? job : null;
  const why = about.kind === 'passive' ? 'A website-only check cannot be fixed. Check your code.' : !ready ? 'Check the project again first' : !report.summary.total ? 'No problems to fix' : undefined;
  async function copyRest() {
    setError('');
    try { await copy((await api.leftPrompt(assistant)).prompt, 'Copied. Paste it into your AI tool, then check again.'); }
    catch (e) { setError((e as Error).message); }
  }
  return (
    <>
      <PageHeader kicker={`Scan and fix · ${about.name}`} title="Fix it, with you in control."
        actions={<><Button variant="primary" disabled={!!why || !!job?.running} why={why} onClick={() => (about.kind === 'repo' ? setConfirm(true) : void runFix({ ai, openPr: pr }))}>Fix my app</Button>{!ready && <a className="btn btn-default" href="#/scan">Check again</a>}</>}>
        {about.kind === 'demo' ? 'The sample app is fixed in a safe copy and tested.' : 'VibeGuard opens a pull request. Your code does not change until you accept it.'}
      </PageHeader>
      <p className="muted">Fixes are made by: <strong>{agent === 'ollama' ? 'AI on your computer (Ollama)' : 'Online AI'}</strong> · <a href="#/ai">Change</a></p>
      {about.kind === 'demo' && <Panel title="Sample app options"><Checkbox checked={ai} onChange={setAi}>Use AI for the fixes (needs a key)</Checkbox><Checkbox checked={pr} onChange={setPr}>Also open a pull request (needs GITHUB_OWNER and GITHUB_REPO)</Checkbox></Panel>}
      {(error || fixing?.error) && <p className="note error" role="alert">{error || fixing?.error}</p>}
      {fixing && <JobProgress job={fixing} />}
      {outcome && (
        <Panel title={`${outcome.fixed}/${outcome.total} problems fixed`}>
          <p>{!outcome.repo ? 'Fixed in a safe copy of the sample app. The sample app itself is not changed.' : outcome.pr ? 'Check the fix below, accept it, then test your app.' : 'No code was changed automatically. Use the prompt below.'}</p>
          {outcome.pr && <p><a href={outcome.pr} target="_blank" rel="noopener">Open the pull request</a></p>}
          {outcome.left.length > 0 && <>
            <h3>Still to fix</h3>
            <ul className="list">{outcome.left.map((f) => <li key={`${f.rule}|${f.file}|${f.line}|${f.title}`}>{plain(f)} <span className="mono muted">{f.file}:{f.line}</span></li>)}</ul>
            <label className="field">Your AI tool<AssistantSelect /></label>
            <Button variant="primary" onClick={() => void copyRest()}>Copy prompt for the other {outcome.left.length}</Button>
          </>}
          {outcome.report && <details><summary>Fix report</summary><pre tabIndex={0}>{outcome.report}</pre></details>}
        </Panel>
      )}
      {guardRepo && !job?.running && <GuardCard repo={guardRepo} {...guard} />}
      {about.kind === 'demo' && patch && !job?.running && (
        <Panel title={`Before / after, sample app (${patch.changes.length} files)`}>
          {patch.changes.map((c) => <Diff key={c.path} file={c.path} before={c.before} after={c.after} />)}
        </Panel>
      )}
      <Confirm open={confirm} onClose={() => setConfirm(false)} title="Open a pull request?" description="VibeGuard will open a pull request on your GitHub project. Your code does not change until you accept it."
        ack="I own this project or have permission, and I want VibeGuard to open it." confirmLabel="Fix my app" onConfirm={() => void runFix()} />
    </>
  );

}
