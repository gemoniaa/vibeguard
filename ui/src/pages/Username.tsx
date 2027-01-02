import type { Me } from '../api';
import UsernameForm from '../components/UsernameForm';

export default function Username({ onDone, onSignOut }: { onDone(me: Me): void; onSignOut(): void }) {
  return (
    <main className="standalone narrow">
      <h1>Choose your username</h1>
      <UsernameForm action="Continue" onDone={onDone}>
        <button type="button" className="btn btn-quiet" onClick={onSignOut}>Sign out</button>
      </UsernameForm>
      <p className="muted">You can change it later, once every 14 days.</p>
    </main>
  );
}
