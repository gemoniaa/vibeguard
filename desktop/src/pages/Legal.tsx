import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { PageHeader, Panel, Button, Empty } from '../components/ui';
import { LEGAL, LEGAL_VERSION } from '../../../shared/legal.js';
import { download } from '../utils';

export default function Legal() {
  const { doc = '' } = useParams();
  const nav = useNavigate();
  if (doc === 'data-complaint') return <Complaint />;
  const page = LEGAL[doc];
  if (!page) return <Empty title="Page not found" action={<Link to="/help">Help</Link>} />;
  return (
    <>
      <PageHeader kicker={`Draft ${LEGAL_VERSION} · needs legal review`} title={page.title} actions={<Button onClick={() => nav(-1)}>Back</Button>} />
      <div className="prose">{page.sections.map(([h, t]) => <section key={h}><h2>{h}</h2><p>{t}</p></section>)}</div>
    </>
  );
}
function Complaint() {
  const nav = useNavigate();
  const [f, setF] = useState({ name: '', email: '', text: '' });
  const [tried, setTried] = useState(false);
  const bad = !f.name.trim() || !/^\S+@\S+\.\S+$/.test(f.email) || f.text.trim().length < 20;
  return (
    <>
      <PageHeader kicker="Privacy" title="Data complaint form" actions={<Button onClick={() => nav(-1)}>Back</Button>}>There is no submission server yet. Submitting saves a file for you to send to the grievance contact.</PageHeader>
      <Panel>
        <form noValidate onSubmit={(e) => { e.preventDefault(); setTried(true); if (!bad) download('data-complaint.txt', `Name: ${f.name}\nEmail: ${f.email}\n\n${f.text}`); }}>
          <label className="field">Name<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
          <label className="field">Email<input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
          <label className="field">What happened<textarea rows={6} value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} /><small>At least 20 characters.</small></label>
          {tried && bad && <p className="error" role="alert">Enter your name, a valid email and at least 20 characters.</p>}
          <Button type="submit" variant="primary">Save complaint file</Button>
        </form>
      </Panel>
    </>
  );
}
