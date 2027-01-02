import { Link, useParams } from 'react-router-dom';
import { PRIVACY, TERMS, UPDATED } from '../../../dashboard/public/legal.js';

export default function Legal() {
  const privacy = useParams().doc === 'privacy';
  return (
    <main className="standalone narrow">
      <Link to="/">Back</Link>
      <h1>{privacy ? 'Privacy Policy' : 'Terms of Use'}</h1>
      <p className="muted">Updated {UPDATED}</p>
      {(privacy ? PRIVACY : TERMS).map(([title, text]) => <section key={title}><h2>{title}</h2><p>{text}</p></section>)}
    </main>
  );
}
