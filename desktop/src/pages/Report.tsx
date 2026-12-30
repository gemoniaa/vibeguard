import { useState } from 'react';
import { Link } from 'react-router-dom';
import { PageHeader, Panel, Button, Empty, StatusTag } from '../components/ui';
import { FindingCard, STATE_LABEL } from '../components/security/FindingCard';
import { GrainReveal } from '../components/effects/Transitions';
import { useStore, latestScan } from '../hooks/store';
import { findingService } from '../services';
import { AREAS } from '../mock/data';
import { SEVERITIES, fmtDate, download } from '../utils';
import { reportMarkdown } from '../utils/report';

const FILTERS = ['all', 'critical', 'high', 'medium', 'low', 'auto-fixable', 'manual'] as const;

export default function Report() {
  const s = useStore();
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('all');
  const project = s.projects.find((p) => p.id === s.currentId);
  const scan = project && latestScan(s, project.id);
  if (!project || !scan) return <Empty title="No report yet" action={<Link className="btn btn-primary" to="/scan">Go to Scan</Link>}>A report appears after the first scan.</Empty>;
  const all = scan.findingIds.map((id) => findingService.get(id)!).sort((a, b) => SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity));
  const match = (f: (typeof all)[number], k: string) => k === 'all' || f.severity === k || (k === 'auto-fixable' && f.autoFix) || (k === 'manual' && !f.autoFix);
  const shown = all.filter((f) => match(f, filter));
  return (
    <>
      <GrainReveal id={scan.id} />
      <PageHeader kicker={`Security report · ${project.backendTarget ? 'backend scan' : 'sample data'} · ${fmtDate(scan.date)}`} title={project.name}
        actions={<><Link className="btn btn-primary" to="/fix">Scan &amp; Fix</Link><Button onClick={() => download(`vibeguard-${project.id}-report.md`, reportMarkdown(project, scan), 'text/markdown')}>Download report</Button></>}>
        {all.length} findings. A PASS means these specific checks found nothing. It is not a guarantee.
      </PageHeader>
      <dl className="counts">
        {[['Total', 'all'], ['Critical', 'critical'], ['High', 'high'], ['Medium', 'medium'], ['Low', 'low'], ['Auto-fixable', 'auto-fixable'], ['Manual', 'manual']].map(([l, k]) => (
          <div key={k} className={`count-${k}`}><dt>{l}</dt><dd>{all.filter((f) => match(f, k)).length}</dd></div>
        ))}
      </dl>
      <div className="filters" role="group" aria-label="Filter findings">{FILTERS.map((f) => <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}>{f}</button>)}</div>
      <div className="findings" aria-live="polite">
        {shown.map((f) => <FindingCard key={f.id} finding={f} state={project.findingStates[f.id]} actions={<><Link className="btn btn-default" to={`/fix?f=${f.id}`}>{f.autoFix ? 'Fix this' : 'Review'}</Link><Link className="btn btn-quiet" to={`/fixmate?f=${f.id}`}>FixMate prompt</Link></>} />)}
        {!shown.length && <Empty title="Nothing matches this filter" action={<Button onClick={() => setFilter('all')}>Show all</Button>} />}
      </div>
      <Panel title="The fifteen areas">
        <ul className="areas">{AREAS.map((a) => {
          const status = scan.areas[a.id];
          const items = all.filter((f) => f.areaId === a.id);
          const applied = items.some((f) => project.findingStates[f.id] === 'fix-applied');
          return (
            <li key={a.id}>
              <strong>{a.name}</strong><StatusTag status={status} />
              <span className="muted">{status === 'FAIL' ? `${items.length} finding${items.length > 1 ? 's' : ''}${applied ? `. ${STATE_LABEL['fix-applied']}` : ''}` : status === 'PASS' ? `${a.note} No issue found.` : a.note}</span>
            </li>
          );
        })}</ul>
      </Panel>
    </>
  );
}
