import { Link, useParams } from 'react-router-dom';
import { PageHeader, Panel, Empty } from '../components/ui';
import { Diff } from '../components/security/Diff';
import { useStore } from '../hooks/store';
import { findingService } from '../services';
import { fmtDate } from '../utils';

export default function PullRequest() {
  const { id } = useParams();
  const s = useStore();
  const pr = s.prs.find((p) => p.id === id);
  if (!pr) return <Empty title="Pull request not found" action={<Link className="btn btn-default" to="/fix">Back to Scan &amp; Fix</Link>} />;
  const project = s.projects.find((p) => p.id === pr.projectId);
  return (
    <>
      <PageHeader kicker={`Preview only · ${fmtDate(pr.date)}`} title={`#${pr.number} ${pr.title}`} actions={<Link className="btn btn-default" to="/fix">Back</Link>}>
        Simulated pull request for {project?.repo}. It does not exist on GitHub.
      </PageHeader>
      <Panel title="Description"><ul className="list">{pr.findingIds.map((f) => <li key={f}>{findingService.get(f)!.title}: {findingService.get(f)!.fix}</li>)}</ul></Panel>
      {pr.findingIds.map((f) => { const x = findingService.get(f)!; return <Diff key={f} before={x.before} after={x.after} file={x.location} />; })}
    </>
  );
}
