import { Panel, Progress } from '../ui';
import type { Job } from '../../lib/store';

const CATEGORY: Record<string, string> = {
  'access-control-secrets': 'Access control and secrets', injection: 'Injection and XSS', dependencies: 'Old or unsafe packages',
  'error-handling': 'Errors and logging', 'payment-logic': 'Payment logic', 'rate-limit-ddos': 'Rate limit / DDoS', 'anti-phishing-hygiene': 'Anti-phishing / DNS',
};
export function JobProgress({ job }: { job: Job }) {
  const cats = Object.entries(job.categories);
  return (
    <Panel title={job.kind === 'audit' ? 'Checking your app' : 'Fixing your app'} aside={<span className="mono muted">{job.percent}%</span>}>
      <Progress value={job.percent} label="Progress" />
      <p role="status" className="muted">{job.running ? `${job.step}. Keep VibeGuard running.` : job.error ? 'Stopped.' : 'Done.'}</p>
      {cats.length > 0 && <ul className="list">{cats.map(([id, c]) => <li key={id}>{CATEGORY[id] ?? id} <span className="mono muted">{c.status === 'skipped' ? 'not checked' : c.status === 'running' ? 'checking' : `${c.count} found`}</span></li>)}</ul>}
      {job.tests.length > 0 && <div className="table-wrap"><table><thead><tr><th>Test</th><th>Before</th><th>After</th></tr></thead><tbody>{job.tests.map((t) => <tr key={t.name}><td>{t.name}</td><td>{t.before}</td><td>{t.after}</td></tr>)}</tbody></table></div>}
      {job.log.length > 0 && <details><summary>Live log</summary><pre tabIndex={0}>{job.log.join('\n')}</pre></details>}
    </Panel>
  );
}
