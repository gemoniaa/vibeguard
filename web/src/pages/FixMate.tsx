import { Tip } from '../components/security/Extras';
import { useEffect, useState } from 'react';
import { api, type FixMateStatus } from '../api';
import { Button, Empty, PageHeader, Panel } from '../components/ui';
import { findingKey, plain, Sev } from '../components/security';
import { set, useStore } from '../lib/store';
import { copy } from '../lib/util';

const STATUS: Record<string, [string, string]> = {
  awaiting: ['Awaiting fix', 'Change the code, then check again.'],
  resolved: ['Verified fixed', 'The last check no longer finds this.'],
  unresolved: ['Still there', 'The last check still finds this. Make the prompt again for a stronger one.'],
  'not-checked': ['Not checked', 'The tool that found this did not run in the last check.'],
};
export default function FixMate() {
  const { report, assistant } = useStore();
  const [fm, setFm] = useState<FixMateStatus>({ assistants: [], marks: [] });
  const [id, setId] = useState('');
  const [prompt, setPrompt] = useState<{ id: string; text: string; previous: boolean } | null>(null);
  const [error, setError] = useState('');
  const refresh = () => api.fixmate<FixMateStatus>({ action: 'status' }).then(setFm, (e) => setError(e.message));
  useEffect(() => { setPrompt(null); void refresh(); }, [report]);
  if (!report || (!report.findings.length && !fm.marks.length)) return <Empty title="No prompts yet" action={<a className="btn btn-primary" href="#/scan">Check a project</a>}>FixMate writes a prompt for each problem.</Empty>;
  const current = report.findings.find((f) => f.id === id) ?? report.findings[0];
  const mark = current && fm.marks.find((m) => m.key === findingKey(current));
  const made = prompt && prompt.id === current?.id ? prompt : null;
  const act = async (work: () => Promise<void>) => { setError(''); try { await work(); } catch (e) { setError((e as Error).message); } };
  return (
    <>
      <PageHeader kicker="FixMate" title="A prompt your coding tool understands.">Paste it into your AI coding tool, review what it changes, then check again.</PageHeader>
      {error && <p className="note error" role="alert">{error}</p>}
      {fm.marks.length > 0 && <Panel title="Your tracked fixes"><ul className="list">{fm.marks.map((m) => <li key={m.key}><strong>{STATUS[m.status]?.[0] ?? m.status}</strong> · {m.title} <span className="mono muted">{m.file}</span><small className="muted">{STATUS[m.status]?.[1]}</small></li>)}</ul></Panel>}
      {current && (
        <div className="grid-4-8">
          <Panel title="Findings">
            <ul className="list select">{report.findings.map((f) => <li key={f.id}><button type="button" aria-current={f.id === current.id} onClick={() => setId(f.id)}><Sev level={f.severity} /><span>{plain(f)}<small className="muted">{f.file}</small></span></button></li>)}</ul>
          </Panel>
          <Panel title={plain(current)}>
            <label className="field">My AI tool<Tip>The tool you build your app with. The prompt is written for it.</Tip>
              <select value={assistant} onChange={(e) => { set({ assistant: e.target.value }); setPrompt(null); }}>{fm.assistants.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}</select>
            </label>
            <div className="row">
              <Button variant="primary" onClick={() => void act(async () => { const d = await api.fixmate<{ prompt: string; previous: boolean }>({ action: 'prompt', id: current.id, assistant }); setPrompt({ id: current.id, text: d.prompt, previous: d.previous }); })}>{made ? 'Make prompt again' : 'Make fix prompt'}</Button>
              {made && <Button onClick={() => void copy(made.text)}>Copy</Button>}
              {made && <Button onClick={() => void act(async () => { await api.fixmate({ action: 'mark', id: current.id }); await refresh(); })}>Mark as awaiting fix</Button>}
              <a className="btn btn-quiet" href="#/scan">Check again to verify</a>
            </div>
            {mark && <p className="note">{STATUS[mark.status]?.[0]}: {STATUS[mark.status]?.[1]}</p>}
            {made && <><p className="muted">{made.previous ? 'The last fix did not work, so this prompt is stronger.' : 'Secrets are removed, but read it once before pasting.'}</p><textarea className="prompt-box" rows={16} readOnly value={made.text} aria-label="Fix prompt" /></>}
          </Panel>
        </div>
      )}
    </>
  );
}
