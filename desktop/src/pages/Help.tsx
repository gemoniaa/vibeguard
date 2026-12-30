import { Link } from 'react-router-dom';
import { PageHeader, Panel } from '../components/ui';
import { LEGAL } from '../../../shared/legal.js';

const FAQ = [
  ['Is my app secure if everything says PASS?', 'No tool can promise that. PASS means a specific check found nothing.'],
  ['What does NOT VERIFIED mean?', 'VibeGuard could not check it. Treat it as unknown.'],
  ['Will VibeGuard change my code by itself?', 'No. Every change needs your confirmation.'],
  ['Which shortcuts exist?', 'Ctrl or Cmd + K opens the command palette. Ctrl or Cmd + B collapses the sidebar.'],
];
export default function Help() {
  return (
    <>
      <PageHeader kicker="System" title="Help" />
      <div className="grid-7-5">
        <Panel title="Questions">{FAQ.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}</Panel>
        <Panel title="Policies and contact"><ul className="list">{Object.entries(LEGAL).map(([k, v]) => <li key={k}><Link to={`/legal/${k}`}>{v.title}</Link></li>)}<li><Link to="/legal/data-complaint">Data Complaint Form</Link></li><li><Link to="/settings/feedback">Send feedback</Link></li></ul></Panel>
      </div>
    </>
  );
}
