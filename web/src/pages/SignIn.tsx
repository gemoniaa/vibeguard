import { Tip } from '../components/security/Extras';
import { useState } from 'react';
import ParticleShield from '../components/effects/ParticleShield';
import { Button, Checkbox } from '../components/ui';
import type { GitHubState } from '../api';

interface Props {
  state: GitHubState;
  busy: boolean;
  error: string;
  onLogin(stay: boolean): void;
  onCheck(): void;
  onSkip(): void;
}
export default function SignIn({ state, busy, error, onLogin, onCheck, onSkip }: Props) {
  const [stay, setStay] = useState(true);
  const [copied, setCopied] = useState('');
  const { pending } = state;

  async function openGitHub() {
    if (!pending) return;
    try { await navigator.clipboard.writeText(pending.userCode); setCopied('Code copied. Paste it on GitHub.'); }
    catch { setCopied('Copy the code above, then paste it on GitHub.'); }
    window.open(pending.url, '_blank', 'noopener');
  }

  return (
    <div className="welcome">
      <div className="welcome-copy">
        <p className="kicker">VibeGuard</p>
        <h1>You vibe-code it,<br /><em>VibeGuard guards it.</em></h1>
        <p className="lede">Sign in so VibeGuard can read your project and send you the fix. It changes nothing until you accept a fix.</p>
        <ol className="steps-line mono">{['Connect', 'Scan', 'Understand', 'Fix', 'Verify', 'Protect'].map((x) => <li key={x}>{x}</li>)}</ol>
        {(error || state.error) && <p className="note error" role="alert">{error || state.error}</p>}
        {pending ? (
          <div aria-live="polite">
            <p>Type this code on the GitHub page:</p>
            <p className="user-code">{pending.userCode}</p>
            <div className="row">
              <Button variant="primary" onClick={() => void openGitHub()}>Copy code and open GitHub</Button>
              <Button onClick={onCheck} disabled={busy}>I have approved, check now</Button>
            </div>
            <p className="muted">{copied || 'After you approve on GitHub, this screen changes by itself.'}</p>
          </div>
        ) : (
          <>
            <Checkbox checked={stay} onChange={setStay}>Stay signed in on this computer<Tip>Keeps you signed in until you press Sign out. Untick it on a shared computer.</Tip></Checkbox>
            <div className="row">
              <Button variant="primary" disabled={busy || state.canSignIn === false} onClick={() => onLogin(stay)}>{busy ? 'Connecting…' : 'Sign in with GitHub'}</Button>
            </div>
          </>
        )}
        <p className="legal-links"><button type="button" className="btn btn-quiet" onClick={onSkip}>Try it on a sample app first</button> <a href="/">Open the classic dashboard</a></p>
      </div>
      <div className="welcome-art"><ParticleShield size={380} /></div>
    </div>
  );
}
