import { Tip } from './Extras';
import { useEffect, useState } from 'react';
import { api, github } from '../../api';
import { Button, Panel } from '../ui';

const KEYS = [['NVIDIA_API_KEY', 'NVIDIA', 'https://build.nvidia.com'], ['GEMINI_API_KEY', 'Google Gemini', 'https://aistudio.google.com/apikey'], ['OPENROUTER_API_KEY', 'OpenRouter', 'https://openrouter.ai/keys']] as const;
const reviewed = () => { try { return !!localStorage.getItem('reviewed'); } catch { return false; } };

export function KeysPanel() {
  const [step, setStep] = useState<'review' | 'opening' | 'keys'>(reviewed() ? 'keys' : 'review');
  const [visiting, setVisiting] = useState(false);
  const [thanks, setThanks] = useState(false);
  const [saved, setSaved] = useState<Record<string, boolean>>({});
  const [values, setValues] = useState<Record<string, string>>({});
  const [note, setNote] = useState('');
  useEffect(() => { api.keys().then(setSaved, () => {}); void github.starred().then(setThanks); }, []);
  // A star only gets a thank you; the keys open with or without it, after the same short wait for everyone.
  useEffect(() => {
    if (!visiting) return;
    const back = () => {
      void github.starred().then(setThanks);
      try { localStorage.setItem('reviewed', '1'); } catch { /* asked again next time */ }
      setVisiting(false); setStep('opening');
    };
    window.addEventListener('focus', back);
    return () => window.removeEventListener('focus', back);
  }, [visiting]);
  useEffect(() => {
    if (step !== 'opening') return;
    const t = setTimeout(() => setStep('keys'), 5000);
    return () => clearTimeout(t);
  }, [step]);
  async function save() {
    setNote('');
    try {
      let latest = saved;
      for (const [name] of KEYS) if (values[name]?.trim()) latest = await api.saveKey(name, values[name].trim());
      setSaved(latest); setValues({}); setNote('Saved.');
    } catch (e) { setNote((e as Error).message); }
  }
  return (
    <Panel title="Improve usage">
      {thanks && <p className="note" role="status">Thank you for starring VibeGuard! It really helps the project.</p>}
      {step === 'opening' && <p role="status">Opening your API key section…</p>}
      {step === 'review' && <>
        <p>Step 1: take a look at VibeGuard on GitHub and tell us what you think.</p>
        <Button variant="primary" onClick={() => { setVisiting(true); window.open('https://github.com/gemoniaa/vibeguard', '_blank', 'noopener'); }}>Review VibeGuard on GitHub</Button>
        <p className="muted">Next, you can add your own key. Stars and feedback are welcome but never required.</p>
      </>}
      {step === 'keys' && <form onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <p>Get a key from any of these services and paste it here.<Tip>A key is a password that lets VibeGuard use an AI service.</Tip> VibeGuard then uses your own free limit. When one reaches its limit, the next one is used.</p>
        {KEYS.map(([name, label, href]) => <label key={name} className="field"><span>{label} <a href={href} target="_blank" rel="noopener">Get a key</a></span><input type="password" autoComplete="off" value={values[name] ?? ''} placeholder={saved[name] ? 'Saved. Paste a new key to replace it.' : 'Paste your key'} onChange={(e) => setValues({ ...values, [name]: e.target.value })} /></label>)}
        <Button type="submit">Save keys</Button>
        <p role="status">{note}</p>
        <p className="muted">Your code is sent to the service whose key is used. Free plans may keep it or learn from it, and NVIDIA's free plan is for testing only.</p>
      </form>}
    </Panel>
  );
}
