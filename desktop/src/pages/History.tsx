import { useEffect, useState } from 'react';
import { PageHeader, Panel, Empty, SeverityTag, Button } from '../components/ui';
import { useStore } from '../hooks/store';
import { findingService, historyService } from '../services';
import { fmtDate, download } from '../utils';
import { getBackendHistory, getBackendReport } from '../services/backend';

export default function History() {
  return window.vibeguard ? <BackendHistory /> : <SampleHistory />;
}

function SampleHistory() {
  const s = useStore();
  const scans = s.scans.filter((x) => x.projectId === s.currentId);
  const fixes = s.fixes.filter((x) => x.projectId === s.currentId);
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const newer = scans.find((x) => x.id === b) ?? scans.at(-1);
  const older = scans.find((x) => x.id === a) ?? scans.at(-2);
  const diff = newer && older && historyService.compare(older, newer);
  const name = (id: string) => `${fmtDate(scans.find((x) => x.id === id)!.date)} · ${scans.find((x) => x.id === id)!.findingIds.length} findings`;
  return (
    <>
      <PageHeader kicker="History" title="What changed, and when." />
      {!scans.length ? <Empty title="No history for this project">Scans and fixes appear here.</Empty> : (
        <>
          <Panel title="Compare reports">
            {diff ? (
              <>
                <div className="row">
                  <label className="field">Earlier<select value={older.id} onChange={(e) => setA(e.target.value)}>{scans.map((x) => <option key={x.id} value={x.id}>{name(x.id)}</option>)}</select></label>
                  <label className="field">Later<select value={newer.id} onChange={(e) => setB(e.target.value)}>{scans.map((x) => <option key={x.id} value={x.id}>{name(x.id)}</option>)}</select></label>
                </div>
                <div className="results">{([['Newly discovered', diff.added], ['Resolved', diff.resolved], ['Unchanged', diff.unchanged]] as const).map(([t, ids]) => (
                  <div key={t}><p className="kicker">{t} · {ids.length}</p>{ids.map((id) => <p key={id}><SeverityTag level={findingService.get(id)!.severity} /> {findingService.get(id)!.title}</p>)}{!ids.length && <p className="muted">None</p>}</div>
                ))}</div>
                <p className="muted">“Resolved” means the later scan did not report it.</p>
              </>
            ) : <Empty title="Need two scans to compare" />}
          </Panel>
          <div className="grid-7-5">
            <Panel title="Past scans"><ul className="list">{[...scans].reverse().map((x) => <li key={x.id}>{name(x.id)} <span className="mono muted">{x.trigger}</span></li>)}</ul></Panel>
            <Panel title="Past fixes">{fixes.length ? <ul className="list">{fixes.map((f) => <li key={f.id}><span className="tag">{f.result}</span> {findingService.get(f.findingId)!.title}<small className="muted">{fmtDate(f.date)} · build {f.build}</small></li>)}</ul> : <Empty title="No fixes yet" />}</Panel>
          </div>
        </>
      )}
    </>
  );
}

function BackendHistory() {
  const [scans, setScans] = useState<{ id: string; at: string; project: string; total: number; urgent: number; gone: number | null; fresh: number | null }[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  useEffect(() => {
    void getBackendHistory().then((result) => setScans(result.scans)).catch((reason: Error) => setError(reason.message));
  }, []);
  async function downloadReport(id: string) {
    setBusy(id); setError('');
    try {
      const report = await getBackendReport(id);
      download(`vibeguard-report-${id}.html`, report, 'text/html');
    } catch (reason) { setError((reason as Error).message); }
    finally { setBusy(''); }
  }
  return <>
    <PageHeader kicker="History · local backend" title="What changed, and when." />
    {error && <p className="note error" role="alert">{error}</p>}
    {!scans.length ? <Empty title={error ? 'History could not be loaded' : 'No backend scans yet'}>Completed backend scans are listed here.</Empty> : (
      <Panel title="Recent scans">
        <div className="table-wrap"><table><thead><tr><th>Project</th><th>When</th><th>Findings</th><th>Critical</th><th>Change since last scan</th><th>Report</th></tr></thead>
          <tbody>{scans.map((scan) => <tr key={scan.id}>
            <td>{scan.project}</td><td>{fmtDate(scan.at)}</td><td>{scan.total}</td><td>{scan.urgent}</td>
            <td>{scan.gone === null ? 'First scan' : `${scan.fresh} new · ${scan.gone} resolved`}</td>
            <td><Button disabled={busy === scan.id} onClick={() => void downloadReport(scan.id)}>{busy === scan.id ? 'Preparing…' : 'Download HTML'}</Button></td>
          </tr>)}</tbody>
        </table></div>
      </Panel>
    )}
  </>;
}
