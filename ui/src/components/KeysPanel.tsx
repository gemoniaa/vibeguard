import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ask } from '../api';
import { friendly } from '../../../dashboard/public/friendly.js';

const SERVICES = [
  ['GEMINI_API_KEY', 'Google Gemini', 'https://aistudio.google.com/apikey'],
  ['GROQ_API_KEY', 'Groq', 'https://console.groq.com/keys'],
  ['OPENROUTER_API_KEY', 'OpenRouter', 'https://openrouter.ai/keys'],
] as const;

const seen = () => { try { return !!localStorage.getItem('reviewed'); } catch { return false; } };

/** Your own AI key. It opens after a visit to the project page; a star is welcome but never needed. */
export default function KeysPanel() {
  const [step, setStep] = useState<'review' | 'opening' | 'keys'>(seen() ? 'keys' : 'review');
  const [thanks, setThanks] = useState(false);
  const [saved, setSaved] = useState<Record<string, boolean>>({});
  const [values, setValues] = useState<Record<string, string>>({});
  const [note, setNote] = useState('');
  const visiting = useRef(false);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const starred = () => ask<{ starred: boolean }>('/api/starred').then((r) => setThanks(r.starred), () => {});
    async function cameBack() {
      await starred();
      if (!visiting.current) return;
      visiting.current = false;
      try { localStorage.setItem('reviewed', '1'); } catch { /* asked again next time */ }
      setStep('opening');
      timer = setTimeout(() => setStep('keys'), 5000);
    }
    void starred();
    ask<Record<string, boolean>>('/api/keys').then(setSaved, (e: Error) => setNote(friendly(e.message)));
    window.addEventListener('focus', cameBack);
    return () => { window.removeEventListener('focus', cameBack); clearTimeout(timer); };
  }, []);

  async function save(event: FormEvent) {
    event.preventDefault();
    const filled = Object.entries(values).filter(([, value]) => value.trim());
    if (!filled.length) return setNote('Paste a key first.');
    try {
      for (const [name, value] of filled) setSaved(await ask<Record<string, boolean>>('/api/keys', { name, value: value.trim() }));
      setValues({});
      setNote('Saved.');
    } catch (e) { setNote(friendly((e as Error).message)); }
  }

  return (
    <section className="panel">
      <h2>Improve usage</h2>
      {thanks && <p role="status">Thank you for starring VibeGuard! It really helps the project.</p>}
      {step === 'review' && (
        <>
          <p>Step 1: take a look at VibeGuard on GitHub and tell us what you think.</p>
          <div className="row"><button type="button" className="btn btn-primary" onClick={() => { visiting.current = true; window.open('https://github.com/gemoniaa/vibeguard', '_blank', 'noopener'); }}>Review VibeGuard on GitHub</button></div>
          <p className="muted">Next, you can add your own key. Stars and feedback are welcome but never required.</p>
        </>
      )}
      {step === 'opening' && <p role="status">Opening your API key section...</p>}
      {step === 'keys' && (
        <form onSubmit={save}>
          <p>Get a free key from any of these services and paste it here. VibeGuard then uses your own free limit.</p>
          {SERVICES.map(([name, label, url]) => (
            <label className="field" key={name}>
              <span>{label} <a href={url} target="_blank" rel="noopener">Get a key</a></span>
              <input type="password" autoComplete="off" value={values[name] || ''} placeholder={saved[name] ? 'Saved. Paste a new key to replace it.' : 'Paste your key'} onChange={(e) => setValues({ ...values, [name]: e.target.value })} />
            </label>
          ))}
          <div className="row"><button type="submit" className="btn btn-default">Save keys</button></div>
          <p className="muted">Your code is sent to the service whose key is used. Free plans may keep it or learn from it.</p>
        </form>
      )}
      {note && <p className="note" role="status">{note}</p>}
    </section>
  );
}
