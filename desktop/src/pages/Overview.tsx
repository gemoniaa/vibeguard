import { Link } from 'react-router-dom';
import { lazy, Suspense } from 'react';
import { PageHeader, Panel, Button, Empty, SeverityTag, Skeleton } from '../components/ui';
import { LiquidReveal } from '../components/effects/LiquidReveal';
import { useScanGate } from '../components/ScanGate';
import { useStore, latestScan } from '../hooks/store';
import { findingService } from '../services';
import { AREAS } from '../mock/data';
import { SEVERITIES, fmtDate } from '../utils';

const GuardCore = lazy(() => import('../components/effects/GuardCore'));

export default function Overview() {
  const s = useStore();
  const { request, gate } = useScanGate();
  const project = s.projects.find((p) => p.id === s.currentId) ?? s.projects[0];
  if (!project) return <Empty title="No projects yet" action={<Link className="btn btn-primary" to="/projects">Add a project</Link>}>Add a repository to start guarding it.</Empty>;
  const desktop = !!window.vibeguard;
  const scan = latestScan(s, project.id);
  const found = (scan?.findingIds ?? []).map((id) => findingService.get(id)!).sort((a, b) => SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity));
  const unverified = scan ? Object.values(scan.areas).filter((x) => x === 'NOT VERIFIED').length : 15;
  const urgent = found.filter((f) => f.severity === 'critical' || f.severity === 'high').length;
  const verdict = !scan ? 'Not scanned yet.' : urgent ? `${urgent} thing${urgent > 1 ? 's' : ''} to fix before you ship.` : found.length ? 'No urgent problems found.' : 'No problems found by these checks.';

  return (
    <>
      <PageHeader kicker={`${project.repo}${scan ? ` · scanned ${fmtDate(scan.date)}` : ''}`} title={verdict}
        actions={<><Button variant="primary" onClick={() => request(project.id)}>{scan ? 'Scan again' : 'Run first scan'}</Button>{scan && <Link className="btn btn-default" to="/report">Read report</Link>}</>}>
        {scan ? `${unverified} of 15 areas could not be verified. Not verified does not mean safe.` : 'A scan reads your code and site. It changes nothing.'}
      </PageHeader>
      <div className="grid-7-5">
        <section className="hero corners">
          <LiquidReveal
            front={<Suspense fallback={<Skeleton lines={5} />}><GuardCore areas={scan?.areas ?? {}} /></Suspense>}
            hidden={<div className="exposed">
              <p className="kicker">{desktop && scan ? 'Exposed paths, backend scan' : 'Exposed paths, sample data'}</p>
              {found.slice(0, 6).map((f) => <p key={f.id} className="mono"><span className={`dot sev-${f.severity}`} />{f.location}<small>{f.title}</small></p>)}
              {!found.length && <p className="mono">Nothing to reveal yet.</p>}
            </div>}
          />
          <p className="mono muted hero-caption">Guard core · drag or click to turn · each node is one security area</p>
        </section>
        <Panel title="Fix first">
          {found.length ? <ul className="list">{found.slice(0, 4).map((f) => <li key={f.id}><Link to="/report"><SeverityTag level={f.severity} /><span>{f.title}</span></Link></li>)}</ul>
            : <Empty title="Nothing queued">{scan ? 'These checks found no problems. Areas not verified are still unknown.' : 'Run a scan to see what matters.'}</Empty>}
          {found.some((f) => f.autoFix) && <Link className="btn btn-default" to="/fix">Review {found.filter((f) => f.autoFix).length} automatic fixes</Link>}
        </Panel>
      </div>
      <Panel title="Fifteen areas" aside={<span className="mono muted">{scan ? 'latest scan' : 'not verified'}</span>}>
        <ContactSheet areas={scan?.areas ?? {}} />
      </Panel>
      <div className="strip">
        <Link to="/auto-guard"><span className="kicker">Auto-Guard</span><strong>{desktop ? project.autoGuard ? 'GitHub checks enabled' : 'Not configured' : project.autoGuard ? 'Watching every push (simulated)' : 'Off'}</strong></Link>
        <Link to="/site-protection"><span className="kicker">Site protection</span><strong>{desktop ? 'Manage Cloudflare rules' : s.cloudflare && s.rules.length ? `${s.rules.length} rules active (simulated)` : 'No active rules'}</strong></Link>
        <Link to="/ai"><span className="kicker">AI</span><strong>{s.provider === 'gemini' ? 'Google Gemini' : s.provider === 'ollama' ? 'Ollama, on this PC' : 'Your API key'}</strong></Link>
      </div>
      {gate}
    </>
  );
}
export function ContactSheet({ areas }: { areas: Record<string, string> }) {
  return (
    <ul className="sheet">{AREAS.map((a, i) => {
      const status = areas[a.id] ?? 'NOT VERIFIED';
      return <li key={a.id} className={`cell ${status === 'PASS' ? 'pass' : status === 'FAIL' ? 'fail' : 'unknown'}`}><span className="mono">{String(i + 1).padStart(2, '0')}</span><strong>{a.name}</strong><em className="mono">{status}</em></li>;
    })}</ul>
  );
}
