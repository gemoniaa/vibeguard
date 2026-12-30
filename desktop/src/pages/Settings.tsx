import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, useNavigate, useParams } from 'react-router-dom';
import { PageHeader, Panel, Button, Toggle, Confirm, Empty, toast } from '../components/ui';
import { useStore, set, recordConsent, resetAll, type State } from '../hooks/store';
import { download, fmtDate } from '../utils';
import { clearBackendHistory, connectGithub, deleteBackendAccount, deleteBackendKey, disconnectGithub, getAccountStatus, getBackendKeys, getGithubStatus, logoutBackendAccount, startAccountLogin, type BackendKeyName } from '../services/backend';

const TABS = ['general', 'appearance', 'privacy', 'notifications', 'ai', 'github', 'feedback', 'about', 'updates', 'demo'] as const;
const LABEL: Record<string, string> = { general: 'General', appearance: 'Appearance', privacy: 'Privacy', notifications: 'Notifications', ai: 'AI preferences', github: 'GitHub', feedback: 'Feedback', about: 'About', updates: 'Updates', demo: 'Demo states' };
const exportData = (s: State) => ({ user: s.user, githubConnected: s.githubConnected, projects: s.projects, scans: s.scans, fixes: s.fixes, pullRequests: s.prs, consents: s.consents, provider: s.provider, apiKey: s.apiKeyLast4 ? `masked, ends ${s.apiKeyLast4}` : null });

export default function Settings() {
  const { tab = 'general' } = useParams();
  const s = useStore();
  const setting = (patch: Partial<State['settings']>) => set((x) => ({ settings: { ...x.settings, ...patch } }));
  const panels: Record<string, ReactNode> = {
    general: <General />,
    appearance: <Panel title="Appearance">
      <label className="field">Theme<select value={s.settings.theme} onChange={(e) => setting({ theme: e.target.value as State['settings']['theme'] })}><option value="dark">Dark</option><option value="light">Light</option><option value="system">Match system</option></select></label>
      <Toggle label="Reduce motion" checked={s.settings.reduceMotion} onChange={(v) => setting({ reduceMotion: v })} />
    </Panel>,
    privacy: <Privacy />,
    notifications: <Panel title="Notifications"><Toggle label="In-app notifications" checked={s.settings.notify} onChange={(v) => setting({ notify: v })} /></Panel>,
    ai: <Panel title="AI preferences"><p>Providers, keys, usage and local models live in AI Settings.</p><Link className="btn btn-default" to="/ai">Open AI Settings</Link></Panel>,
    github: <GithubSettings />,
    feedback: <Feedback />,
    about: <Panel title="About"><p>VibeGuard 0.2.0{window.vibeguard ? ', desktop build with local backend.' : ', browser preview.'} Built by Piyush Nandi.</p><p className="muted">“You vibe-code it, VibeGuard guards it.”</p><Link to="/help">Policies and help</Link></Panel>,
    updates: <Panel title="App updates"><p>Installed: 0.2.0. This build has no update server.</p><Button disabled why="Updates arrive with the first released installer">Check for updates</Button></Panel>,
    demo: <Panel title="Try every state">
      <p>These switches force failure states so you can see how the app recovers.</p>
      <Toggle label="Offline" checked={s.sim.offline} onChange={(v) => set({ sim: { ...s.sim, offline: v } })} />
      <Toggle label="Permission denied" checked={s.sim.denied} onChange={(v) => set({ sim: { ...s.sim, denied: v } })} />
      <Toggle label="Fail the next scans at dependency analysis" checked={s.sim.failScan} onChange={(v) => set({ sim: { ...s.sim, failScan: v } })} />
      <div className="row">
        <Button onClick={() => set({ auth: 'expired' })}>Expire session</Button>
        <Button onClick={() => set({ githubConnected: false })}>Disconnect GitHub</Button>
        <Button onClick={() => set({ acceptedVersion: 'older' })}>Publish new terms</Button>
        <Button variant="danger" onClick={() => { resetAll(); toast('Demo reset'); }}>Reset demo</Button>
      </div>
    </Panel>,
  };
  return (
    <>
      <PageHeader kicker="System" title="Settings" />
      <div className="settings">
        <nav aria-label="Settings sections">{TABS.filter((t) => !(window.vibeguard && t === 'demo')).map((t) => <NavLink key={t} to={`/settings/${t}`} className={t === tab ? 'active' : ''}>{LABEL[t]}</NavLink>)}</nav>
        <div>{window.vibeguard && tab === 'demo' ? <Empty title="Demo controls are only available in the browser preview" /> : panels[tab] ?? <Empty title="Unknown section" />}</div>
      </div>
    </>
  );
}
function General() {
  const s = useStore();
  const [name, setName] = useState(s.user.name);
  return <>
    <Panel title="Profile"><form onSubmit={(e) => { e.preventDefault(); set({ user: { ...s.user, name: name.trim() } }); toast('Profile saved'); }}><label className="field">Display name<input value={name} onChange={(e) => setName(e.target.value)} /></label><p className="mono muted">@{s.user.handle}</p><Button type="submit" variant="primary" disabled={!name.trim()}>Save</Button></form></Panel>
    {window.vibeguard && <BackendAccount />}
  </>;
}

function GithubSettings() {
  const s = useStore();
  const [connected, setConnected] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const desktop = !!window.vibeguard;

  async function refresh() {
    const result = await getGithubStatus();
    const user = typeof result.user === 'string' ? result.user : '';
    const next = !!user;
    setConnected(next);
    set({ githubConnected: next, ...(user ? { user: { name: user, handle: user } } : {}) });
    if (result.pending && typeof result.pending === 'object' && 'userCode' in result.pending && typeof result.pending.userCode === 'string') setCode(result.pending.userCode);
    else if (next) setCode('');
    return next;
  }

  useEffect(() => {
    if (desktop) void refresh().catch((reason: Error) => setError(reason.message));
  }, [desktop]);
  useEffect(() => {
    if (!desktop || !code || connected) return;
    const timer = window.setInterval(() => { void refresh().catch((reason: Error) => setError(reason.message)); }, 4000);
    return () => window.clearInterval(timer);
  }, [code, connected, desktop]);

  async function connect() {
    setBusy(true); setError('');
    try {
      const result = await connectGithub();
      setCode(result.userCode ?? '');
      await refresh();
    } catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  }
  async function disconnect() {
    setBusy(true); setError('');
    try { await disconnectGithub(); setConnected(false); setCode(''); set({ githubConnected: false }); }
    catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  }
  if (!desktop) return <Panel title="GitHub connection"><p>{s.githubConnected ? `Connected as @${s.user.handle} (simulated).` : 'Disconnected.'}</p><Button variant={s.githubConnected ? 'danger' : 'primary'} onClick={() => { set({ githubConnected: !s.githubConnected }); toast(s.githubConnected ? 'GitHub disconnected' : 'Reconnected (simulated)'); }}>{s.githubConnected ? 'Disconnect GitHub' : 'Reconnect GitHub'}</Button></Panel>;
  return <Panel title="GitHub connection">
    <p>{connected ? `Connected as @${s.user.handle}.` : 'Not connected. Local folder and bundled-demo scans do not require GitHub.'}</p>
    {connected ? <Button variant="danger" disabled={busy} onClick={() => void disconnect()}>Disconnect GitHub</Button> : <Button variant="primary" disabled={busy} onClick={() => void connect()}>{busy ? 'Opening GitHub…' : 'Connect GitHub'}</Button>}
    {code && !connected && <p className="note">Enter code <strong className="mono">{code}</strong> on the GitHub page opened by VibeGuard.</p>}
    {error && <p className="error" role="alert">{error}</p>}
  </Panel>;
}

function BackendAccount() {
  const [status, setStatus] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function refresh() {
    setError('');
    try { setStatus(await getAccountStatus()); }
    catch (reason) { setError((reason as Error).message); }
  }
  useEffect(() => { void refresh(); }, []);
  async function login(provider: 'github' | 'google') {
    setBusy(true); setError('');
    try { await startAccountLogin(provider); setError('Browser opened. Return here and refresh the account status after sign-in.'); }
    catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  }
  async function logout() {
    setBusy(true); setError('');
    try { await logoutBackendAccount(); await refresh(); }
    catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  }
  const signedIn = status?.signedIn === true;
  return <Panel title="VibeGuard account">
    <p>{signedIn ? `Signed in${typeof status?.username === 'string' && status.username ? ` as ${status.username}` : ''}.` : 'Optional. An account enables provider sync and account-backed fix access.'}</p>
    {signedIn ? <Button disabled={busy} onClick={() => void logout()}>Sign out</Button> : <div className="row"><Button disabled={busy} onClick={() => void login('github')}>Continue with GitHub</Button><Button disabled={busy} onClick={() => void login('google')}>Continue with Google</Button></div>}
    <Button variant="quiet" disabled={busy} onClick={() => void refresh()}>Refresh account status</Button>
    {error && <p className="note" role="status">{error}</p>}
  </Panel>;
}
function Feedback() {
  const [text, setText] = useState('');
  return <Panel title="Feedback"><p>There is no feedback server yet, so this saves your note as a file you can send.</p><label className="field">Your feedback<textarea rows={5} value={text} onChange={(e) => setText(e.target.value)} /></label><Button variant="primary" disabled={!text.trim()} why="Write something first" onClick={() => { download('vibeguard-feedback.txt', text); setText(''); }}>Save as file</Button></Panel>;
}
function Privacy() {
  const s = useStore();
  const nav = useNavigate();
  const [view, setView] = useState(false);
  const [ask, setAsk] = useState<'history' | 'key' | 'account' | 'github' | null>(null);
  const [backendKeys, setBackendKeys] = useState<Record<BackendKeyName, boolean> | null>(null);
  const [actionError, setActionError] = useState('');
  const desktop = !!window.vibeguard;
  const hasBackendAiKey = !!(backendKeys?.GEMINI_API_KEY || backendKeys?.GROQ_API_KEY || backendKeys?.OPENROUTER_API_KEY);
  useEffect(() => {
    if (desktop) void getBackendKeys().then(setBackendKeys).catch((reason: Error) => setActionError(reason.message));
  }, [desktop]);
  const latest = [...new Map([...s.consents].reverse().map((c) => [c.item, c])).values()];
  const actions = {
    history: { title: 'Delete scan history?', d: desktop ? 'Local backend scan history is deleted from this device. Synced account history may remain.' : 'All scans, fixes and pull request previews are removed.', run: () => set((x) => ({ scans: [], fixes: [], prs: [], projects: x.projects.map((p) => ({ ...p, lastScanId: null, findingStates: {} })) })) },
    key: { title: 'Delete API key?', d: desktop ? 'All configured cloud AI provider keys are removed from the encrypted local store.' : 'The masked key is removed.', run: () => set((x) => ({ apiKeyLast4: '', provider: x.provider === 'own-key' ? 'ollama' : x.provider })) },
    github: { title: 'Disconnect GitHub?', d: 'Scans pause until you reconnect.', run: () => set({ githubConnected: false }) },
    account: { title: 'Delete account and data?', d: desktop ? 'The VibeGuard account, synced backend history, stored credentials and local application data are deleted.' : 'Everything VibeGuard stored on this device for this demo is erased, and you are signed out.', run: () => { resetAll(); nav('/welcome'); } },
  };
  async function performPrivacyAction() {
    if (!ask) return;
    setActionError('');
    try {
      if (ask === 'history' && desktop) await clearBackendHistory();
      if (ask === 'key' && desktop) {
        for (const name of ['GEMINI_API_KEY', 'GROQ_API_KEY', 'OPENROUTER_API_KEY'] as BackendKeyName[]) {
          if (backendKeys?.[name]) await deleteBackendKey(name);
        }
        setBackendKeys(await getBackendKeys());
      }
      if (ask === 'github' && desktop) {
        await disconnectGithub();
        set({ githubConnected: false });
      }
      if (ask === 'account' && desktop) await deleteBackendAccount();
      actions[ask].run();
      setAsk(null);
      toast('Done');
    } catch (reason) { setActionError((reason as Error).message); }
  }
  return (
    <>
      <Panel title="Consent" aside={<span className="mono muted">version and date are recorded</span>}>
        {latest.length ? <div className="table-wrap"><table><thead><tr><th>Item</th><th>Status</th><th>Version</th><th>Date</th><th><span className="sr-only">Action</span></th></tr></thead><tbody>{latest.map((c) => <tr key={c.item}><td className="mono">{c.item}</td><td>{c.granted ? 'Granted' : 'Withdrawn'}</td><td className="mono">{c.version}</td><td>{fmtDate(c.date)}</td><td>{c.granted && !['terms', 'privacy', 'age-18+'].includes(c.item) && <Button variant="quiet" onClick={() => { recordConsent(c.item, false); if (c.item.startsWith('auto-guard:')) set((x) => ({ projects: x.projects.map((p) => (`auto-guard:${p.id}` === c.item ? { ...p, autoGuard: false } : p)) })); if (c.item === 'cloudflare') set({ cloudflare: false, rules: [] }); toast('Consent withdrawn'); }}>Withdraw</Button>}</td></tr>)}</tbody></table></div> : <Empty title="No consent records" />}
        <p className="muted">To withdraw Terms or Privacy acceptance, delete your account.</p>
      </Panel>
      <Panel title="Analytics">
        <p>Off by default. This build contains no analytics code, so the switch only records your choice.</p>
        <Toggle label="Allow optional analytics" checked={s.settings.analytics} onChange={(v) => { set({ settings: { ...s.settings, analytics: v } }); recordConsent('analytics', v); }} />
      </Panel>
      <Panel title="Your data">
        <div className="row"><Button onClick={() => setView(!view)} aria-expanded={view}>{view ? 'Hide data' : 'View data'}</Button><Button onClick={() => download('vibeguard-data.json', JSON.stringify(exportData(s), null, 2), 'application/json')}>Download data</Button><Link className="btn btn-default" to="/settings/general">Correct data</Link><Link className="btn btn-default" to="/legal/data-complaint">Data complaint</Link></div>
        {view && <pre className="prompt" tabIndex={0}>{JSON.stringify(exportData(s), null, 2)}</pre>}
        <div className="row"><Button variant="danger" onClick={() => setAsk('history')}>Delete scan history</Button><Button variant="danger" onClick={() => setAsk('github')}>Disconnect GitHub</Button><Button variant="danger" disabled={desktop ? !hasBackendAiKey : !s.apiKeyLast4} why="No key stored" onClick={() => setAsk('key')}>Delete API key</Button><Button variant="danger" onClick={() => setAsk('account')}>Delete account and data</Button></div>
        {actionError && <p className="note error" role="alert">{actionError}</p>}
      </Panel>
      <Confirm open={!!ask} onClose={() => setAsk(null)} title={ask ? actions[ask].title : ''} description={ask ? actions[ask].d : ''} ack="I understand this cannot be undone." confirmLabel="Confirm" onConfirm={() => void performPrivacyAction()} />
    </>
  );
}
