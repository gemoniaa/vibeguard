import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { PageHeader, Panel, Button, Empty, SeverityTag, toast } from '../components/ui';
import { STATE_LABEL } from '../components/security/FindingCard';
import { useStore, latestScan, markFinding, startScan } from '../hooks/store';
import { findingService } from '../services';
import { getFixMatePrompt, markFixMateFinding } from '../services/backend';

export default function FixMate() {
  const s = useStore();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const project = s.projects.find((p) => p.id === s.currentId);
  const scan = project && latestScan(s, project.id);
  const ids = [...new Set([...(scan?.findingIds ?? []), ...Object.keys(project?.findingStates ?? {})])];
  const [prompt, setPrompt] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const desktop = !!window.vibeguard;
  const currentId = params.get('f') ?? ids[0] ?? '';
  useEffect(() => {
    const finding = findingService.get(currentId);
    setPrompt(finding?.prompt ?? '');
    setError('');
    if (!desktop || !currentId) return;
    let active = true;
    void getFixMatePrompt(currentId).then((result) => {
      if (active) setPrompt(result.prompt);
    }).catch((reason: Error) => {
      if (active) setError(reason.message);
    });
    return () => { active = false; };
  }, [currentId, desktop]);
  if (!project || !ids.length) return <Empty title="No prompts yet" action={<Link className="btn btn-primary" to="/scan">Scan a project</Link>}>FixMate writes a prompt for each finding.</Empty>;
  const current = findingService.get(params.get('f') ?? '') ?? findingService.get(ids[0])!;
  const state = project.findingStates[current.id] ?? 'open';
  const stillThere = scan?.findingIds.includes(current.id);
  const verification = state === 'resolved' ? ['pass', 'Verified: the latest scan no longer reports this.']
    : scan?.trigger !== 'manual' && stillThere && state === 'open' ? ['fail', 'The latest scan still reports this.']
      : state === 'addressed' || state === 'fix-applied' ? ['unknown', 'Not verified yet. Rescan to check.'] : ['unknown', 'Not verified.'];
  const copy = async () => {
    try { await navigator.clipboard.writeText(prompt); toast('Prompt copied'); } catch { toast('Copy is blocked here. Select the text and copy it.'); }
  };
  async function markAddressed() {
    if (!project) return;
    setBusy(true); setError('');
    try {
      if (desktop) await markFixMateFinding(current.id);
      markFinding(project.id, current.id, 'addressed');
      toast('Marked addressed. Not verified until you rescan.');
    } catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  }
  return (
    <>
      <PageHeader kicker="FixMate" title="A prompt your coding tool understands.">Paste into Claude Code, Cursor or a similar assistant. Review what it changes, then rescan.</PageHeader>
      <div className="grid-4-8">
        <Panel title="Findings">
          <ul className="list select">{ids.map((id) => { const f = findingService.get(id)!; return <li key={id}><button type="button" aria-current={id === current.id} onClick={() => setParams({ f: id })}><SeverityTag level={f.severity} /><span>{f.title}<small className="muted">{STATE_LABEL[project.findingStates[id] ?? 'open']}</small></span></button></li>; })}</ul>
        </Panel>
        <Panel title={current.title}>
          <pre className="prompt" tabIndex={0}>{prompt}</pre>
          <div className="row">
            <Button variant="primary" onClick={() => void copy()}>Copy prompt</Button>
            <Button disabled={state !== 'open' || busy} why="Already recorded" onClick={() => void markAddressed()}>Mark addressed</Button>
            <Button onClick={() => { void startScan(project.id, 'verify'); nav('/scan'); }}>Rescan to verify</Button>
          </div>
          {error && <p className="note error" role="alert">{error}</p>}
          <p className={`note verify-${verification[0]}`} role="status">{verification[1]}{state === 'addressed' && !desktop && ' (In this demo a rescan treats addressed items as changed; a real scanner would re-read your code.)'}</p>
        </Panel>
      </div>
    </>
  );
}
