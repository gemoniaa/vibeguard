import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { PageHeader, Panel, Button, Checkbox, Progress, Skeleton, Confirm, toast } from '../components/ui';
import { useStore, set, hasConsent, recordConsent } from '../hooks/store';
import { aiUsageService, ollamaService } from '../services';
import { deleteBackendKey, getBackendKeys, saveBackendKey, type BackendKeyName } from '../services/backend';
import type { AiProvider, Hardware, OllamaModel } from '../types';

export default function AiSettings() {
  const s = useStore();
  const [tab, setTab] = useState<AiProvider>(s.provider);
  return (
    <>
      <PageHeader kicker="AI Settings" title="Choose what reads your code.">Current: <strong>{{ gemini: 'Google Gemini', 'own-key': 'your own API key', ollama: 'Ollama on this PC' }[s.provider]}</strong></PageHeader>
      <div className="filters" role="tablist" aria-label="AI provider">{([['gemini', 'Gemini'], ['own-key', 'Own API key'], ['ollama', 'Ollama']] as const).map(([v, l]) => <button key={v} type="button" role="tab" aria-selected={tab === v} onClick={() => setTab(v)}>{l}</button>)}</div>
      <div role="tabpanel">{tab === 'gemini' ? <Gemini /> : tab === 'own-key' ? <OwnKey /> : <Ollama />}</div>
    </>
  );
}
const Use = ({ id, disabled, why }: { id: AiProvider; disabled?: boolean; why?: string }) => {
  const s = useStore();
  return <Button variant="primary" disabled={disabled || s.provider === id} why={s.provider === id ? 'Already in use' : why} onClick={() => { set({ provider: id }); toast('AI provider changed'); }}>Use this provider</Button>;
};
function Gemini() {
  const s = useStore();
  const u = aiUsageService.gemini();
  const ok = hasConsent(s, 'gemini');
  const desktop = !!window.vibeguard;
  const [configured, setConfigured] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (desktop) void getBackendKeys().then((keys) => setConfigured(!!(keys.GEMINI_API_KEY || keys.GROQ_API_KEY || keys.OPENROUTER_API_KEY)))
      .catch((reason: Error) => setError(reason.message));
  }, [desktop]);
  if (desktop) return (
    <div className="grid-7-5">
      <Panel title="Provider status" aside={<span className="mono muted">local backend</span>}>
        <p>Provider quotas are not exposed by the backend.</p>
        <p>{configured ? 'At least one cloud-provider key is configured.' : 'No cloud-provider key is configured yet.'}</p>
        {!configured && <Link className="btn btn-default" to="/ai">Add a provider key in AI Settings</Link>}
        {error && <p className="note error" role="alert">{error}</p>}
      </Panel>
      <Panel title="What Google receives">
        <p>Relevant code for the requested fix may be sent to the configured cloud provider. Provider terms apply to that data.</p>
        <Checkbox checked={ok} onChange={(v) => recordConsent('gemini', v)}>I consent to relevant code being sent to a configured cloud AI provider.</Checkbox>
        <Use id="gemini" disabled={!ok || !configured} why={!ok ? 'Consent is required' : 'Configure a cloud-provider key first'} />
      </Panel>
    </div>
  );
  return (
    <div className="grid-7-5">
      <Panel title="Usage" aside={<span className="mono muted">sample figures</span>}>
        <p className="big">{u.limit - u.used}<small> remaining of {u.limit}</small></p>
        <Progress value={(u.used / u.limit) * 100} label="Gemini usage" />
        <p className="muted">{u.used} used · {u.unit}. When the limit is reached, scans wait or you switch provider. Real limits may differ.</p>
      </Panel>
      <Panel title="What Google receives">
        <p>Relevant parts of your repository code and the question VibeGuard asks about them. Google’s terms apply to that data.</p>
        <Checkbox checked={ok} onChange={(v) => recordConsent('gemini', v)}>I consent to relevant code being sent to Google Gemini.</Checkbox>
        <Use id="gemini" disabled={!ok} why="Consent is required" />
      </Panel>
    </div>
  );
}
function OwnKey() {
  return window.vibeguard ? <BackendOwnKey /> : <SampleOwnKey />;
}
function SampleOwnKey() {
  const s = useStore();
  const [key, setKey] = useState('');
  const [status, setStatus] = useState('');
  const [del, setDel] = useState(false);
  const [busy, setBusy] = useState(false);
  async function test() {
    setBusy(true); setStatus('Testing…');
    const ok = await aiUsageService.testKey(key);
    setStatus(ok ? 'Simulated test passed (format only). No request was sent.' : 'Test failed: that key looks too short.'); setBusy(false);
  }
  return (
    <Panel title="Your API key">
      <p className="note">Demo: do not paste a real key. Only the last four characters are kept, to show the masked state.</p>
      {s.apiKeyLast4 ? (
        <>
          <p className="mono big-mono">••••••••••••{s.apiKeyLast4}</p>
          <div className="row"><Button variant="danger" onClick={() => setDel(true)}>Delete key</Button><Button onClick={() => toast('Simulated connection test passed. No request was sent.')}>Test connection</Button><Use id="own-key" /></div>
        </>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); set({ apiKeyLast4: key.slice(-4) }); setKey(''); setStatus(''); toast('Key saved (masked)'); }}>
          <label className="field">API key<input type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} /><small>At least 12 characters. Your provider’s charges and limits apply.</small></label>
          <div className="row"><Button type="submit" variant="primary" disabled={key.trim().length < 12}>Add key</Button><Button disabled={!key || busy} onClick={() => void test()}>Test connection</Button></div>
        </form>
      )}
      <p role="status">{status}</p>
      <Confirm open={del} onClose={() => setDel(false)} title="Delete API key?" description="You will need to add it again to use your own provider." ack="Delete this key." confirmLabel="Delete" onConfirm={() => set((x) => ({ apiKeyLast4: '', provider: x.provider === 'own-key' ? 'ollama' : x.provider }))} />
    </Panel>
  );
}
const CLOUD_KEYS: { id: BackendKeyName; label: string }[] = [
  { id: 'GEMINI_API_KEY', label: 'Google Gemini' },
  { id: 'GROQ_API_KEY', label: 'Groq' },
  { id: 'OPENROUTER_API_KEY', label: 'OpenRouter' },
];
function BackendOwnKey() {
  const s = useStore();
  const [keys, setKeys] = useState<Record<BackendKeyName, boolean> | null>(null);
  const [selected, setSelected] = useState<BackendKeyName>('GEMINI_API_KEY');
  const [key, setKey] = useState('');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [del, setDel] = useState(false);
  const [busy, setBusy] = useState(false);
  const consent = hasConsent(s, 'own-provider');
  useEffect(() => {
    void getBackendKeys().then(setKeys).catch((reason: Error) => setError(reason.message));
  }, []);
  async function save(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setStatus('');
    try {
      setKeys(await saveBackendKey(selected, key.trim()));
      setKey('');
      setStatus('Key saved in the encrypted local credential store.');
    } catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  }
  async function remove() {
    setBusy(true); setError('');
    try { setKeys(await deleteBackendKey(selected)); setStatus('Stored key deleted.'); }
    catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  }
  const configured = CLOUD_KEYS.some(({ id }) => keys?.[id]);
  return <Panel title="Cloud-provider API keys">
    <p>Keys are encrypted by the backend and stored on this computer. The backend tries configured providers in order; an API request is made only when you use a cloud model to prepare a fix.</p>
    <label className="field">Provider<select value={selected} onChange={(event) => { setSelected(event.target.value as BackendKeyName); setKey(''); setStatus(''); }}>
      {CLOUD_KEYS.map((provider) => <option key={provider.id} value={provider.id}>{provider.label}</option>)}
    </select></label>
    {keys?.[selected] ? <>
      <p className="mono big-mono">Key stored · {CLOUD_KEYS.find((provider) => provider.id === selected)?.label}</p>
      <div className="row"><Button variant="danger" disabled={busy} onClick={() => setDel(true)}>Delete key</Button><Use id="own-key" disabled={!consent || !configured} why={!consent ? 'Consent is required' : 'Add a provider key first'} /></div>
    </> : <form onSubmit={(event) => void save(event)}>
      <label className="field">API key<input type="password" autoComplete="new-password" value={key} onChange={(event) => setKey(event.target.value)} />
        <small>Only the selected provider key is sent to the encrypted backend store.</small>
      </label>
      <Button type="submit" variant="primary" disabled={busy || key.trim().length < 12}>Save key</Button>
    </form>}
    <Checkbox checked={consent} onChange={(value) => recordConsent('own-provider', value)}>I consent to relevant code being sent to the enabled cloud AI provider when preparing fixes.</Checkbox>
    {status && <p className="note" role="status">{status}</p>}
    {error && <p className="note error" role="alert">{error}</p>}
    <Confirm open={del} onClose={() => setDel(false)} title="Delete stored API key?" description="The selected provider key is removed from this computer." ack="Delete this key." confirmLabel="Delete" onConfirm={() => void remove()} />
  </Panel>;
}
function Ollama() {
  const [info, setInfo] = useState<{ installed: boolean; running?: boolean; models?: string[]; hardware: Hardware } | null>(null);
  const [allowed, setAllowed] = useState(false);
  const [dl, setDl] = useState<{ id: string; pct: number } | null>(null);
  const [ready, setReady] = useState<string[]>([]);
  const [msg, setMsg] = useState('');
  const abort = useRef<AbortController | null>(null);
  useEffect(() => {
    if (allowed) void ollamaService.detect().then((next) => {
      setInfo(next);
      setReady(next.models ?? []);
    }).catch((reason: Error) => setMsg(reason.message));
  }, [allowed]);
  useEffect(() => () => abort.current?.abort(), []);
  const fits = (m: OllamaModel) => info!.hardware.ramGb >= m.minRamGb;
  const best = info && [...ollamaService.models()].reverse().find(fits);
  async function get(id: string) {
    abort.current = new AbortController(); setDl({ id, pct: 0 });
    try {
      await ollamaService.download(id, (pct) => setDl({ id, pct }), abort.current.signal);
      const next = await ollamaService.detect();
      setInfo(next); setReady(next.models ?? []); setMsg(`${id} is downloaded and ready.`);
    } catch (reason) {
      const error = reason as Error;
      setMsg(error.name === 'AbortError' || /cancel/i.test(error.message) ? 'Download cancelled.' : error.message);
    }
    setDl(null);
  }
  async function testModel(id: string) {
    try { setMsg(await ollamaService.test(id)); }
    catch (reason) { setMsg((reason as Error).message); }
  }
  return (
    <>
      <Panel title="Local processing"><p>With Ollama, your code is processed on this computer and is not sent to an AI service. Speed and quality depend on your hardware and the model.</p>
        {!allowed && <Button variant="primary" onClick={() => { recordConsent('pc-specs', true); setAllowed(true); }}>Allow reading PC specifications</Button>}
      </Panel>
      {allowed && !info && <Panel><Skeleton /></Panel>}
      {info && (
        <div className="grid-4-8">
          <Panel title="This computer" aside={<span className="mono muted">detected locally</span>}>
            <dl className="data-list"><div><dt>Ollama</dt><dd>{info.running ? 'Running' : info.installed ? 'Installed, not running' : 'Not installed'}</dd></div><div><dt>CPU</dt><dd>{info.hardware.cpu}</dd></div><div><dt>GPU</dt><dd>{info.hardware.gpu}</dd></div><div><dt>RAM</dt><dd>{info.hardware.ramGb} GB</dd></div></dl>
            <details><summary>Installation guidance</summary><p>Download Ollama from ollama.com, install it, keep it running, then return to this screen.</p></details>
          </Panel>
          <Panel title="Models" aside={<Use id="ollama" disabled={!ready.length} why="Download a model first" />}>
            <ul className="rules">{ollamaService.models().map((m) => (
              <li key={m.id}>
                <div><strong className="mono">{m.id}</strong>{best?.id === m.id && <span className="tag on">Recommended</span>}<span className="tag">{fits(m) ? 'Should fit' : `Needs ${m.minRamGb} GB RAM`}</span></div>
                <p className="muted">About {m.sizeGb} GB. {m.note}</p>
                {dl?.id === m.id ? <><Progress value={dl.pct} label={`Downloading ${m.id}`} /><Button onClick={() => abort.current?.abort()}>Cancel ({dl.pct}%)</Button></>
                  : ready.includes(m.id) ? <Button onClick={() => void testModel(m.id)}>Test model</Button>
                    : <Button disabled={!fits(m) || !!dl} why={!fits(m) ? 'Not enough memory' : 'Another download is running'} onClick={() => void get(m.id)}>Download</Button>}
              </li>
            ))}</ul>
            <p role="status">{msg}</p>
          </Panel>
        </div>
      )}
      <p className="muted"><Link to="/legal/ai-notice">AI Notice</Link></p>
    </>
  );
}
