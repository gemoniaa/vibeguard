import { useEffect, useState } from 'react';
import PhoneSoon from '../components/PhoneSoon';
import { Link } from 'react-router-dom';
import { ask } from '../api';
import { check, fix, fixable, name, startOver, stopTest, undoAdded, undoFolder, useCheck } from '../check';
import { master, tally } from '../../../dashboard/public/checklist.js';
import { verdict } from '../../../dashboard/public/verdict.js';
import { EXPLAIN } from '../../../dashboard/public/explain.js';
import { friendly } from '../../../dashboard/public/friendly.js';
import type { Finding, Level } from '../types';

const LEVEL: Record<Level, string> = { CRITICAL: 'Urgent', HIGH: 'Important', MEDIUM: 'Improve', LOW: 'Check' };

function Clock({ since }: { since: number }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const gone = Math.max(0, Math.round((now - since) / 1000));
  return (
    <>
      <p role="status">Testing your fix {Math.floor(gone / 60)}:{String(gone % 60).padStart(2, '0')} (usually about 3 minutes)</p>
      <div className="progress" role="progressbar" aria-label="Testing your fix" aria-valuemin={0} aria-valuemax={180} aria-valuenow={Math.min(gone, 180)}><span style={{ width: `${Math.min(100, gone / 1.8)}%` }} /></div>
    </>
  );
}

function Guard({ folder }: { folder: string }) {
  const [watched, setWatched] = useState('');
  useEffect(() => { void window.vibeguard?.guardState().then(setWatched); }, []);
  if (!window.vibeguard?.setGuard) return null;
  const on = watched === folder;
  return <button type="button" className="btn btn-default" onClick={async () => setWatched(await window.vibeguard!.setGuard(on ? '' : folder))}>{on ? 'Stop Live Guard' : 'Turn on Live Guard'}</button>;
}

export default function Results() {
  const { report, target, done, waiting, retry, error, note } = useCheck();
  const [tools, setTools] = useState<{ id: string; label: string }[]>([]);
  const [tool, setTool] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    ask<{ assistants: { id: string; label: string }[] }>('/api/fixmate', { action: 'status' })
      .then((r) => { setTools(r.assistants); setTool((t) => t || r.assistants[0]?.id || ''); })
      .catch((e: Error) => setMessage(friendly(e.message)));
  }, [report?.scan.id]);

  if (!report || !target) return null;
  const covered = report.coverage ?? { code: false, history: false, packages: false };
  const answer = verdict(report.summary, report.areas);
  const can = done ? [] : waiting ? report.findings.filter((f) => !waiting.left.some((l) => l.rule === f.rule && l.file === f.file)) : fixable(report);
  const left = done?.left ?? waiting?.left ?? report.findings.filter((f) => !can.includes(f));
  const sum = tally(report.findings, covered);
  const yours = [...left.map(name), ...sum.unchecked.map((i) => i.name), ...sum.yours.map((i) => i.name)];
  const mine = done ? done.names : can.map(name);
  const count = done?.fixed ?? (waiting ? waiting.fixed : can.length);
  const mineLabel = done ? 'Fixed by VibeGuard' : waiting ? 'Ready, not added yet' : 'VibeGuard can try to fix';

  const title = done ? (done.fixed ? `VibeGuard fixed ${done.fixed} ${done.fixed === 1 ? 'problem' : 'problems'}` : 'Nothing was changed')
    : !covered.code && !answer.serious ? 'Not fully checked' : answer.title;
  const detail = done?.detail ?? (report.findings.length
    ? `${report.findings.length} ${report.findings.length === 1 ? 'problem' : 'problems'} found in your code, ${report.summary.CRITICAL} urgent.`
    : covered.code ? 'No problem found by the code check. This is not a guarantee.' : "VibeGuard could not read all of this project's code.");
  const why = done?.why ?? waiting?.why ?? [];
  const showFix = !!waiting || (!done && can.length > 0) || retry;

  async function copy(text: () => Promise<string> | string) {
    setMessage('');
    try { await navigator.clipboard.writeText(await text()); setMessage('Copied. Paste it into your AI tool, then check again.'); }
    catch (e) { setMessage(friendly((e as Error).message)); }
  }
  const one = (f: Finding) => copy(async () => {
    const { prompt } = await ask<{ prompt: string }>('/api/fixmate', { action: 'prompt', id: f.id, assistant: tool });
    await ask('/api/fixmate', { action: 'mark', id: f.id });
    return prompt;
  });
  const everything = () => copy(() => master(report.findings, { left, coverage: report.coverage, fixed: done?.fixed ?? 0, tool: tools.find((t) => t.id === tool)?.label }));

  return (
    <>
      {error && <p className="note bad" role="alert">{error}</p>}
      {note && <p className="note" role="status">{note}</p>}
      <section className="panel verdict">
        <h2>{title}</h2>
        <p className="muted">{detail}</p>
        <div className="score">
          <div className="tile good"><b>{count}</b><span>{mineLabel}</span></div>
          <div className="tile bad"><b>{yours.length}</b><span>Needs you and your AI</span></div>
        </div>
        {why.length > 0 && (
          <div className="why-not">
            <h3>Why some were not fixed</h3>
            <ul>{why.map((line) => <li key={line}>{line}</li>)}</ul>
          </div>
        )}
        {waiting?.status === 'testing' && <><Clock since={waiting.since} /><PhoneSoon /></>}
        {waiting?.status === 'ready' && <p role="status">Tested and ready.{waiting.database && ' It also edits your database file, which Undo cannot take back.'}</p>}
        {done?.limit && <p className="note" role="status">The free AI limit is used up for now. Add your own free key to continue. <Link to="/ai">Improve usage</Link></p>}
        <div className="row center">
          {showFix && <button type="button" className="btn btn-primary big" disabled={waiting?.status === 'testing'} onClick={() => fix()}>{retry ? 'Try the fix again' : 'Fix my app'}</button>}
          {waiting?.status === 'testing' && <button type="button" className="btn btn-default" onClick={stopTest}>Stop</button>}
        </div>
      </section>

      <section className="panel">
        <h2>Everything else, in one prompt</h2>
        <div className="row">
          <label className="inline">Your AI tool <select value={tool} onChange={(e) => setTool(e.target.value)}>{tools.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select></label>
          <button type="button" className={`btn ${showFix ? 'btn-default' : 'btn-primary'} big`} onClick={everything}>Copy one prompt for the rest</button>
        </div>
        {message && <p className="note" role="status">{message}</p>}
      </section>

      <div className="row center">
        {done?.undo && <button type="button" className="btn btn-default" onClick={undoAdded}>Undo this fix</button>}
        {target.mode === 'folder' && report.canUndo && <button type="button" className="btn btn-default" onClick={undoFolder}>Undo last fix</button>}
        {target.mode === 'folder' && <Guard folder={target.folder!} />}
        <a className="btn btn-default" href={`/api/report/${report.scan.id}`} data-report={report.scan.id} download>Download report</a>
        <button type="button" className="btn btn-default" disabled={waiting?.status === 'testing'} onClick={() => check(target)}>Check again</button>
        <button type="button" className="btn btn-quiet" onClick={startOver}>Check another app</button>
      </div>

      <details className="panel">
        <summary>See details</summary>
        <h3>{mineLabel} ({mine.length})</h3>
        <ul>{mine.map((item, i) => <li key={i}>{item}</li>)}</ul>
        <h3>Needs you and your AI ({yours.length})</h3>
        <ul>{yours.map((item, i) => <li key={i}>{item}</li>)}</ul>
        <h3>Problems in your code</h3>
        {report.findings.map((f, i) => (
          <details key={`${f.id}-${i}`} className="finding">
            <summary><span className={`level level-${f.severity}`}>{LEVEL[f.severity]}</span> {EXPLAIN[f.rule]?.what || f.title}</summary>
            {EXPLAIN[f.rule] && <p>{EXPLAIN[f.rule].risk}</p>}
            <p className="mono muted">{f.title} ({f.file}, line {f.line})</p>
            <button type="button" className="btn btn-default" onClick={() => one(f)}>Copy fix prompt</button>
          </details>
        ))}
      </details>
    </>
  );
}
