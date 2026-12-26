import { Empty, PageHeader, Panel } from '../components/ui';
import { useStore } from '../lib/store';
import { when } from '../lib/util';

export default function History() {
  const { scans } = useStore();
  return (
    <>
      <PageHeader kicker="History" title="Past checks.">Only titles, file names and line numbers are kept, on this computer.</PageHeader>
      {!scans.length ? <Empty title="No checks yet" action={<a className="btn btn-primary" href="#/scan">Run a check</a>} /> : (
        <Panel>
          <div className="table-wrap"><table>
            <thead><tr><th>Project</th><th>When</th><th>Problems</th><th>Urgent</th><th>Since before</th><th>Report</th></tr></thead>
            <tbody>{scans.map((s) => (
              <tr key={s.id}>
                <td className="mono">{s.project === 'demo-app' ? 'Sample app' : s.project}</td><td>{when(s.at)}</td><td>{s.total}</td><td>{s.urgent}</td>
                <td className="muted">{s.gone === null ? 'First check' : `${s.gone} no longer found, ${s.fresh} new`}</td>
                <td><a href={`/api/report/${s.id}`} download>Download</a></td>
              </tr>
            ))}</tbody>
          </table></div>
        </Panel>
      )}
    </>
  );
}
