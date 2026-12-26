import { Score, Tip } from '../components/security/Extras';
import { useEffect, useState } from 'react';
import { api, type Finding, type FixMateStatus } from '../api';
import { Button, Empty, PageHeader, Panel } from '../components/ui';
import { areaLook, findingKey, FindingCard, LEVEL } from '../components/security';
import { subject, useStore } from '../lib/store';
import { go } from '../lib/router';
import { copy } from '../lib/util';

const FILTERS = ['ALL', 'CRITICAL', 'HIGH', 'MEDIUM'] as const;
export default function Report() {
  const { report, scans, assistant } = useStore();
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('ALL');
  const [fm, setFm] = useState<FixMateStatus>({ assistants: [], marks: [] });
  const [error, setError] = useState('');
  const refresh = () => api.fixmate<FixMateStatus>({ action: 'status' }).then(setFm, (e) => setError(e.message));
  useEffect(() => { void refresh(); }, [report]);
  if (!report) return <Empty title="No report yet" action={<a className="btn btn-primary" href="#/scan">Go to Scan</a>}>A report appears after the first check.</Empty>;

  const about = subject(scans);
  const latest = scans[0];
  const shown = report.findings.filter((f) => filter === 'ALL' || f.severity === filter);
  const unchecked = (report.areas ?? []).filter((a) => a.status === 'NOT VERIFIED').length;
  async function prompt(f: Finding) {
    setError('');
    try {
      const { prompt } = await api.fixmate<{ prompt: string }>({ action: 'prompt', id: f.id, assistant });
      if (await copy(prompt, 'Copied. Paste it into your AI tool, then check again.')) { await api.fixmate({ action: 'mark', id: f.id }); await refresh(); }
    } catch (e) { setError((e as Error).message); }
  }
  return (
    <>
      <PageHeader kicker={`Security report · ${about.name}`} title={report.summary.total ? `${report.summary.total} problem${report.summary.total === 1 ? '' : 's'} found.` : about.kind === 'passive' ? 'No website problems found. Your code was not checked.' : 'No problems found by these checks.'}
        actions={<><Button variant="primary" onClick={() => go('/fix')} disabled={!report.summary.total}>Fix my app</Button>{latest && <a className="btn btn-default" href={`/api/report/${latest.id}`} download>Save report</a>}</>}>
        {unchecked} of {report.areas?.length ?? 15} areas could not be checked. Not checked does not mean safe.
        {latest && latest.gone !== null && ` Since the last check: ${latest.gone} no longer found, ${latest.fresh} new.`}
      </PageHeader>
      {about.kind === 'demo' && <p className="note">This is the bundled sample app, not your project.</p>}
      {error && <p className="note error" role="alert">{error}</p>}
      <Score report={report} codeChecked={about.kind !== 'passive'} />
      <dl className="counts">{FILTERS.map((k) => <div key={k} className={`count-${k.toLowerCase()}`}><dt>{k === 'ALL' ? 'Total' : <>{LEVEL[k]}<Tip>{{ CRITICAL: 'Fix this now. Someone could break in or steal data.', HIGH: 'Fix this soon. It makes an attack much easier.', MEDIUM: 'Makes your app safer. Fix it when you can.' }[k]}</Tip></>}</dt><dd>{k === 'ALL' ? report.summary.total : report.summary[k]}</dd></div>)}</dl>
      <div className="row">
        <div className="filters" role="group" aria-label="Filter findings">{FILTERS.map((k) => <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)}>{k === 'ALL' ? 'All' : LEVEL[k]}</button>)}</div>
      </div>
      <div className="findings">
        {shown.map((f) => <FindingCard key={f.id} finding={f} note={fm.marks.find((m) => m.key === findingKey(f))?.status === 'unresolved' ? 'Your last change did not fix this. Copy the prompt again.' : undefined}
          actions={<><Button onClick={() => void prompt(f)}>Copy fix prompt</Button><a className="btn btn-quiet" href="#/fixmate">Open FixMate</a></>} />)}
        {!shown.length && <Empty title="Nothing to list here" />}
      </div>
      {report.areas && (
        <Panel title="What was checked">
          <ul className="areas">{report.areas.map((a) => {
            const [cls, label] = areaLook(a.status);
            return (
              <li key={a.id}>
                <strong>{a.name}</strong><span className={`status status-${cls}`}>{label}</span>
                <span className="muted">{[a.count ? `${a.count} found.` : '', a.note, a.manual && `Check yourself: ${a.manual}`].filter(Boolean).join(' ')}{a.evidence?.length ? <details><summary>Evidence</summary>{a.evidence.map((e) => <div key={e} className="mono">{e}</div>)}</details> : null}</span>
              </li>
            );
          })}</ul>
        </Panel>
      )}
    </>
  );
}
