import { stopWork, useCheck } from '../check';
import ParticleShield from '../components/effects/ParticleShield';

export default function Working() {
  const { work } = useCheck();
  return (
    <section className="panel working">
      <ParticleShield size={150} label="Working" />
      <h2>{work.title}</h2>
      <div className="progress" role="progressbar" aria-label={work.title} aria-valuemin={0} aria-valuemax={100} aria-valuenow={work.percent}><span style={{ width: `${work.percent}%` }} /></div>
      <p role="status">{work.step} <span className="mono muted">{work.percent}%</span></p>
      {work.ai && <p className="mono muted">AI: {work.ai}</p>}
      <details>
        <summary>What it is doing</summary>
        <ul className="activity mono">{work.lines.map((line, i) => <li key={i}>{line}</li>)}</ul>
      </details>
      {work.canStop && <div className="row center"><button type="button" className="btn btn-default" onClick={stopWork}>Stop</button></div>}
    </section>
  );
}
