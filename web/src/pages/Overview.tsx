import { Score } from '../components/security/Extras';
import { Empty, PageHeader, Panel } from '../components/ui';
import { ContactSheet, plain, Sev } from '../components/security';
import ParticleShield from '../components/effects/ParticleShield';
import { subject, useStore } from '../lib/store';
import { when } from '../lib/util';

export default function Overview() {
  const { report, scans } = useStore();
  if (!report) return <Empty title="Not checked yet" action={<a className="btn btn-primary" href="#/scan">Run your first check</a>}>A check reads your code and site. It changes nothing.</Empty>;
  const about = subject(scans);
  const urgent = report.summary.CRITICAL + report.summary.HIGH;
  const unchecked = (report.areas ?? []).filter((a) => a.status === 'NOT VERIFIED').length;
  const verdict = urgent ? `${urgent} thing${urgent > 1 ? 's' : ''} to fix before you ship.` : report.summary.total ? 'No urgent problems found.' : about.kind === 'passive' ? 'Website checked. Your code was not.' : 'No problems found by these checks.';
  return (
    <>
      <PageHeader kicker={`${about.name}${scans[0] ? ` · checked ${when(scans[0].at)}` : ''}`} title={verdict}
        actions={<><a className="btn btn-primary" href="#/scan">Check again</a><a className="btn btn-default" href="#/report">Read report</a></>}>
        {unchecked} of {report.areas?.length ?? 15} areas could not be checked. Not checked does not mean safe.
      </PageHeader>
      <Score report={report} codeChecked={about.kind !== 'passive'} />
      <div className="grid-7-5">
        <section className="hero corners center"><ParticleShield size={300} /></section>
        <Panel title="Fix first">
          {report.findings.length ? <ul className="list">{report.findings.slice(0, 5).map((f) => <li key={f.id}><a href="#/report"><Sev level={f.severity} /><span>{plain(f)}</span></a></li>)}</ul>
            : <p>Nothing queued. Areas not checked are still unknown.</p>}
        </Panel>
      </div>
      {report.areas && <Panel title="Security areas" aside={<span className="mono muted">latest check</span>}><ContactSheet areas={report.areas} /></Panel>}
    </>
  );
}
