import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ask, type Me } from '../api';
import UsernameForm from '../components/UsernameForm';
import { friendly } from '../../../dashboard/public/friendly.js';
import type { GithubState } from '../types';

const plain = (e: unknown) => friendly((e as Error).message);

function Usage() {
  const [text, setText] = useState('Checking...');
  useEffect(() => {
    const reset = new Date();
    reset.setUTCHours(24, 0, 0, 0); // the day is counted from midnight UTC
    ask<{ used: number; limit: number }>('/api/account/usage').then(
      ({ used, limit }) => setText(`${used} of ${limit} free AI requests used today. Resets at ${reset.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}.`),
      () => setText('Your usage could not be loaded right now.'));
  }, []);
  return (
    <section className="panel">
      <h2>Free AI limit</h2>
      <p role="status">{text}</p>
      <p className="muted">If you add your own key, it is used first and does not count here. <Link to="/ai">Add a key</Link></p>
    </section>
  );
}

function Github() {
  const [user, setUser] = useState<string | null | undefined>(undefined);
  const [error, setError] = useState('');
  useEffect(() => { ask<GithubState>('/api/github').then((g) => setUser(g.user), (e) => setError(plain(e))); }, []);

  async function disconnect(another: boolean) {
    const question = another
      ? 'GitHub connects the account your browser is signed in to. VibeGuard will disconnect and open GitHub so you can sign out there, then press Connect GitHub.'
      : 'Disconnect GitHub from your VibeGuard account on all devices?';
    if (!confirm(question)) return;
    try {
      await ask('/api/github/logout', {});
      if (another) window.open('https://github.com/logout', '_blank', 'noopener');
      setUser(null);
    } catch (e) { setError(plain(e)); }
  }

  return (
    <section className="panel">
      <h2>GitHub</h2>
      {user === undefined && !error && <p className="muted" role="status">Loading...</p>}
      {user === null && <p>Not connected. <Link to="/">Connect it on Check my app</Link></p>}
      {user && (
        <>
          <p>Connected: <strong>{user}</strong></p>
          <div className="row">
            <button type="button" className="btn btn-default" onClick={() => disconnect(false)}>Disconnect GitHub</button>
            <button type="button" className="btn btn-quiet" onClick={() => disconnect(true)}>Use another GitHub</button>
          </div>
        </>
      )}
      {error && <p className="note bad" role="alert">{error}</p>}
    </section>
  );
}

function Delete({ username }: { username: string }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [note, setNote] = useState('');
  const phrase = `delete/${username}`;

  async function remove() {
    if (typed !== phrase) return setNote(`Nothing was deleted. Type exactly ${phrase}, with the same small and capital letters.`);
    try {
      await ask('/api/account/delete', {});
      sessionStorage.clear();
      localStorage.removeItem('vg-follow');
      location.reload();
    } catch (e) { setNote(plain(e)); }
  }

  return (
    <section className="panel danger-zone">
      <h2>Delete account</h2>
      {!open && <div className="row"><button type="button" className="btn btn-danger" onClick={() => setOpen(true)}>Delete my account permanently</button></div>}
      {open && (
        <>
          <p>This cannot be undone. Your account, username, saved keys and past checks are removed. Projects with Always protect stay on until you turn them off.</p>
          <label className="field"><span>Type <strong className="mono">{phrase}</strong> to confirm</span><input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoFocus /></label>
          <div className="row">
            <button type="button" className="btn btn-danger" onClick={remove}>Yes, delete forever</button>
            <button type="button" className="btn btn-quiet" onClick={() => { setOpen(false); setTyped(''); setNote(''); }}>Keep my account</button>
          </div>
        </>
      )}
      {note && <p className="note" role="alert">{note}</p>}
    </section>
  );
}

export default function Settings({ me, onMe, onSignOut }: { me: Me & { changeAfter?: string }; onMe(me: Me): void; onSignOut(): void }) {
  const [saved, setSaved] = useState(false);
  return (
    <>
      <header className="page-head"><div><p className="kicker">Your account</p><h1>Settings</h1></div></header>
      {me.offline && <p className="note" role="alert">The account server could not be reached.</p>}
      <section className="panel">
        <h2>Account</h2>
        <p>Username: <strong>{me.username || 'not loaded'}</strong></p>
        <p className="muted">{me.email}</p>
        {saved && <p className="note" role="status">Username changed.</p>}
        {!me.offline && (me.changeAfter
          ? <p className="muted">You can change your username again on {new Date(me.changeAfter).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}.</p>
          : <UsernameForm key={me.username} action="Save new username" onDone={(next) => { setSaved(true); onMe(next); }} />)}
      </section>
      {!me.offline && <><Usage /><Github /></>}
      <section className="panel">
        <div className="row">
          <button type="button" className="btn btn-default" onClick={onSignOut}>Sign out of VibeGuard</button>
          <Link className="btn btn-quiet" to="/legal/privacy">Privacy Policy</Link>
          <Link className="btn btn-quiet" to="/legal/terms">Terms of Use</Link>
        </div>
      </section>
      {!me.offline && me.username && <Delete username={me.username} />}
    </>
  );
}
