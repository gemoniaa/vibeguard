import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ask } from '../api';
import { friendly } from '../../../dashboard/public/friendly.js';

interface Scan { id: string; at: string; project: string; total: number; urgent: number; gone: number | null; fresh: number | null; elsewhere?: boolean }

export default function History() {
  const [scans, setScans] = useState<Scan[] | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => {
    setError('');
    ask<{ scans: Scan[] }>('/api/history').then((r) => setScans(r.scans)).catch((e: Error) => setError(friendly(e.message)));
  }, []);
  useEffect(load, [load]);

  return (
    <>
      <header className="page-head"><div><p className="kicker">Your checks</p><h1>Past checks</h1></div></header>
      {error && <div className="empty" role="alert"><p>{error}</p><button type="button" className="btn btn-default" onClick={load}>Try again</button></div>}
      {!scans && !error && <p className="muted" role="status">Loading...</p>}
      {scans && !scans.length && <div className="empty"><h3>No checks yet</h3><p>Your first check shows up here.</p><Link className="btn btn-default" to="/">Check my app</Link></div>}
      {scans?.slice(0, 10).map((s) => (
        <section className="panel" key={s.id}>
          <div className="panel-head">
            <h2>{s.project}</h2>
            <span className="mono muted">{new Date(s.at).toLocaleString('en-IN')}</span>
          </div>
          <p>{s.total} {s.total === 1 ? 'problem' : 'problems'}, {s.urgent} urgent{s.gone != null && ` · ${s.gone} no longer found, ${s.fresh} new`}</p>
          {s.elsewhere
            ? <p className="muted">Checked on another device</p>
            : <div className="row"><a className="btn btn-default" href={`/api/report/${s.id}`} data-report={s.id} download>Download report</a></div>}
        </section>
      ))}
    </>
  );
}
