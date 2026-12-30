import { Link } from 'react-router-dom';
import { PageHeader, Panel, Button, Progress, Empty } from '../components/ui';
import { WorkflowGraph, type NodeState } from '../components/security/WorkflowGraph';
import ParticleShield from '../components/effects/ParticleShield';
import { useScanGate } from '../components/ScanGate';
import { useStore, cancelScan, startScan, set } from '../hooks/store';
import { scanService } from '../services';

export default function Scan() {
  const s = useStore();
  const { request, gate } = useScanGate();
  const run = s.run;
  const project = s.projects.find((p) => p.id === (run?.projectId ?? s.currentId));
  if (!project) return <Empty title="Nothing to scan" action={<Link className="btn btn-primary" to="/projects">Add a project</Link>} />;
  const total = scanService.steps.length;
  const nodes = scanService.steps.map((st, i) => {
    let state: NodeState = 'waiting';
    if (run) {
      if (i < run.step || run.status === 'done') state = 'done';
      else if (i === run.step) state = run.status === 'running' ? 'active' : run.status === 'error' ? 'failed' : 'waiting';
    }
    return { ...st, state };
  });
  const pct = run ? (run.status === 'done' ? 100 : (run.step / total) * 100) : 0;
  const title = !run ? 'Ready when you are.' : run.status === 'running' ? `${scanService.steps[run.step].label}…` : run.status === 'done' ? 'Scan complete.' : run.status === 'cancelled' ? 'Scan cancelled.' : run.status === 'offline' ? 'You are offline.' : 'Scan stopped.';
  const source = project.backendTarget?.mode === 'demo' ? 'Bundled backend demo'
    : project.backendTarget?.mode === 'folder' ? 'Local folder'
      : project.backendTarget?.mode === 'repo' ? 'GitHub repository'
        : project.backendTarget?.mode === 'passive' ? 'Website checks'
          : 'Sample scan';
  return (
    <>
      <PageHeader kicker={`${source} · ${project.repo}`} title={title}
        actions={run?.status === 'running' ? <Button variant="danger" onClick={cancelScan}>Cancel scan</Button>
          : run?.status === 'done' ? <><Link className="btn btn-primary" to="/report" onClick={() => set({ currentId: project.id })}>Open report</Link><Button onClick={() => request(project.id)}>Scan again</Button></>
            : run ? <Button variant="primary" onClick={() => void startScan(project.id)}>Retry</Button>
              : <Button variant="primary" onClick={() => request(project.id)}>Start scan</Button>}>
        {run?.message || 'The audit reads the selected project and does not change its files. You can leave this page; the scan keeps going.'}
      </PageHeader>
      <p className="sr-only" role="status">{title} {run?.status === 'running' ? `Step ${run.step + 1} of ${total}` : ''}</p>
      <Progress value={pct} label="Scan progress" />
      <div className="grid-7-5">
        <Panel title="Workflow" aside={<span className="mono muted">{nodes.filter((n) => n.state === 'done').length}/{total} complete</span>}>
          <WorkflowGraph nodes={nodes} label="Scan steps" />
        </Panel>
        <section className="hero corners center">
          {run?.status === 'done' ? <><ParticleShield size={260} label="Scan complete" /><p className="mono muted">Report assembled</p></>
            : <><div className={`radar ${run?.status === 'running' ? 'on' : ''}`} aria-hidden><i /><i /><i /></div><p className="mono muted">{run?.status === 'running' ? `${Math.round(pct)}%` : 'Idle'}</p></>}
        </section>
      </div>
      {gate}
    </>
  );
}
