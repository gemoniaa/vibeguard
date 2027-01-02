import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import ParticleShield from '../components/effects/ParticleShield';
import { account, type Me } from '../api';

const WAIT_TRIES = 90; // 3 minutes, asking every 2 seconds

export default function Welcome({ onSignedIn }: { onSignedIn(me: Me): void }) {
  const [agreed, setAgreed] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!waiting) return;
    let tries = 0;
    const timer = setInterval(async () => {
      const me = await account.me().catch(() => null);
      if (me?.signedIn) return onSignedIn(me);
      if (++tries >= WAIT_TRIES) { setWaiting(false); setMessage('Sign-in took too long. Press the button again.'); }
    }, 2000);
    return () => clearInterval(timer);
  }, [waiting, onSignedIn]);

  async function signIn(provider: 'google' | 'github') {
    setMessage('');
    try {
      const { url } = await account.login(provider);
      // on the website the page itself goes to Google or GitHub; the desktop app opens the browser
      if (!url) return;
      window.open(url, '_blank', 'noopener');
      setWaiting(true);
    } catch (e) { setMessage((e as Error).message); }
  }

  return (
    <div className="welcome">
      <div className="welcome-copy">
        <p className="kicker">VibeGuard</p>
        <h1>You vibe-code it,<br /><em>VibeGuard guards it.</em></h1>
        <p className="lede">Check your app, see what is risky in plain words, and fix it. One account works on every device.</p>
        <label className="check">
          <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
          <span>I am 18 or older and I agree to the <Link to="/legal/terms">Terms</Link> and <Link to="/legal/privacy">Privacy Policy</Link>.</span>
        </label>
        <div className="row">
          <button type="button" className="btn btn-primary" disabled={!agreed} onClick={() => signIn('google')}>Continue with Google</button>
          <button type="button" className="btn btn-default" disabled={!agreed} onClick={() => signIn('github')}>Continue with GitHub</button>
        </div>
        {!agreed && <p className="muted">Tick the box to continue.</p>}
        {waiting && <p className="note" role="status">Finish signing in in your browser, then come back here.</p>}
        {message && <p className="note" role="alert">{message}</p>}
      </div>
      <div className="welcome-art"><ParticleShield size={380} /></div>
    </div>
  );
}
