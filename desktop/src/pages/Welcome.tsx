import { useCallback, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import ParticleShield from '../components/effects/ParticleShield';
import { Brushstroke } from '../components/effects/Transitions';
import { Button, Checkbox, Modal, Skeleton, Problem } from '../components/ui';
import { getState, recordConsent, set, useStore } from '../hooks/store';
import { LEGAL_VERSION } from '../../../shared/legal.js';
import { wait } from '../services/mock/util';

export default function Welcome() {
  const s = useStore();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [agree, setAgree] = useState({ terms: false, privacy: false, adult: false });
  const [brush, setBrush] = useState(false);
  const all = agree.terms && agree.privacy && agree.adult;

  const enter = useCallback(() => {
    set({ auth: 'in', githubConnected: window.vibeguard ? getState().githubConnected : true });
    nav(getState().onboarded ? '/' : '/onboarding', { replace: true });
  }, [nav]);

  async function authorise() {
    setError(''); setBusy(true);
    if (!window.vibeguard) await wait(900);
    setBusy(false);
    if (getState().sim.offline || !navigator.onLine) return setError('You appear to be offline. Reconnect and try again.');
    recordConsent('terms', true); recordConsent('privacy', true); recordConsent('age-18+', true);
    set({ acceptedVersion: LEGAL_VERSION });
    setOpen(false); setBrush(true);
  }

  return (
    <div className="welcome">
      <div className="welcome-copy">
        <p className="kicker">VibeGuard · {window.vibeguard ? 'desktop' : 'demo build'}</p>
        <h1>You vibe-code it,<br /><em>VibeGuard guards it.</em></h1>
        <p className="lede">{window.vibeguard ? 'Scan a local project with the bundled security engine, review findings, and run verified fixes.' : 'Connect a repository, see what is risky in plain English, and fix it one confirmed step at a time.'}</p>
        {s.auth === 'expired' && <p className="note" role="alert">Your session expired. Sign in again to continue where you left off.</p>}
        <ol className="steps-line mono">{['Connect', 'Scan', 'Understand', 'Fix', 'Verify', 'Protect'].map((x) => <li key={x}>{x}</li>)}</ol>
        <div className="row"><Button variant="primary" onClick={() => setOpen(true)}>{window.vibeguard ? 'Continue' : 'Sign in with GitHub'}</Button>{!window.vibeguard && <span className="muted">Simulated in this build.</span>}</div>
        <p className="legal-links"><Link to="/legal/terms">Terms</Link><Link to="/legal/privacy">Privacy</Link><Link to="/legal/ai-notice">AI Notice</Link></p>
      </div>
      <div className="welcome-art"><ParticleShield size={380} /></div>
      <Modal open={open} onClose={() => !busy && setOpen(false)} title={window.vibeguard ? 'Before you continue' : 'Before you connect GitHub'} description={window.vibeguard ? 'GitHub is optional for local scans. You choose a project folder and confirm permission before it is read.' : 'VibeGuard would ask for your name, username, avatar and read access to repositories you choose. Write access is only needed to open pull requests.'}>
        <Checkbox checked={agree.terms} onChange={(v) => setAgree({ ...agree, terms: v })}>I accept the <Link to="/legal/terms">Terms of Use</Link>.</Checkbox>
        <Checkbox checked={agree.privacy} onChange={(v) => setAgree({ ...agree, privacy: v })}>I accept the <Link to="/legal/privacy">Privacy Policy</Link>.</Checkbox>
        <Checkbox checked={agree.adult} onChange={(v) => setAgree({ ...agree, adult: v })}>I am 18 or older.</Checkbox>
        {busy && <Skeleton lines={2} />}
        {error && <Problem title="Could not sign in">{error}</Problem>}
        <div className="dialog-actions">
          <Button onClick={() => setOpen(false)} disabled={busy}>Cancel</Button>
          <Button variant="primary" disabled={!all || busy} onClick={authorise}>{busy ? 'Continuing…' : window.vibeguard ? 'Accept and continue' : 'Authorise (simulated)'}</Button>
        </div>
      </Modal>
      {brush && <Brushstroke onDone={enter} />}
    </div>
  );
}
