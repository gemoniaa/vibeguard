import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { account, Refused, type Me } from '../api';

/** A username box: yellow while checking, green when free, with ideas when it is taken. */
export default function UsernameForm({ action, onDone, children }: { action: string; onDone(me: Me): void; children?: ReactNode }) {
  const [name, setName] = useState('');
  const [state, setState] = useState<{ text: string; tone: 'wait' | 'free' | 'no' | '' }>({ text: '', tone: '' });
  const [ideas, setIdeas] = useState<string[]>([]);

  useEffect(() => {
    setIdeas([]);
    if (!name.trim()) return setState({ text: '', tone: '' });
    setState({ text: 'Checking...', tone: 'wait' });
    let current = true;
    const timer = setTimeout(async () => {
      try {
        const answer = await account.check(name.trim());
        if (!current) return;
        setState(answer.free ? { text: `✓ ${name.trim().toLowerCase()} is available`, tone: 'free' } : { text: answer.reason || 'That name is not available.', tone: 'no' });
        setIdeas(answer.suggestions || []);
      } catch (e) { if (current) setState({ text: (e as Error).message, tone: 'no' }); }
    }, 500);
    return () => { current = false; clearTimeout(timer); };
  }, [name]);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (state.tone !== 'free') return;
    try { onDone(await account.setUsername(name.trim())); }
    catch (e) { setState({ text: (e as Error).message, tone: 'no' }); setIdeas(e instanceof Refused ? e.suggestions : []); }
  }

  return (
    <form onSubmit={save}>
      <label className="field">Username<input value={name} onChange={(e) => setName(e.target.value)} maxLength={20} placeholder="letters, numbers or _" autoComplete="off" /></label>
      <p role="status" className={`name-state ${state.tone}`}>{state.text}</p>
      <div className="row">{ideas.map((idea) => <button key={idea} type="button" className="btn btn-default" onClick={() => setName(idea)}>{idea}</button>)}</div>
      <div className="row">
        <button type="submit" className="btn btn-primary" disabled={state.tone !== 'free'}>{action}</button>
        {children}
      </div>
    </form>
  );
}
