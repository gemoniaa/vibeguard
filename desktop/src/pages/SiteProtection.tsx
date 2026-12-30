import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { PageHeader, Panel, Button, Confirm, Empty, StatusTag, toast } from '../components/ui';
import { useStore, set, recordConsent } from '../hooks/store';
import { colourFlood } from '../components/effects/Transitions';
import type { AreaStatus } from '../types';
import { applyCloudflarePlan, deleteBackendKey, getBackendKeys, getCloudflarePreview, removeCloudflareRules, saveBackendKey, type BackendKeyName } from '../services/backend';

const RULES = [
  { id: 'rl', name: 'Slow down repeated logins', preview: 'IF path = "/api/login" AND requests > 10 per minute per IP\nTHEN block for 10 minutes' },
  { id: 'bot', name: 'Challenge obvious bots', preview: 'IF request matches automated-traffic signals\nTHEN show a managed challenge' },
  { id: 'files', name: 'Block probes for secret files', preview: 'IF path contains "/.env" OR "/.git"\nTHEN block' },
];
const CHECKS: [string, AreaStatus, string][] = [['HTTPS', 'PASS', 'Sample result'], ['HSTS header', 'FAIL', 'Sample result: header missing'], ['Content-Security-Policy', 'FAIL', 'Sample result: header missing'], ['Traffic protection', 'NOT VERIFIED', 'Needs a provider connection']];

export default function SiteProtection() {
  return window.vibeguard ? <BackendSiteProtection /> : <SampleSiteProtection />;
}

function SampleSiteProtection() {
  const s = useStore();
  const p = s.projects.find((x) => x.id === s.currentId);
  const [confirm, setConfirm] = useState<{ id: string; add: boolean } | null>(null);
  const [connect, setConnect] = useState(false);
  if (!p) return <Empty title="No project selected" action={<Link to="/projects">Add one</Link>} />;
  const rule = RULES.find((r) => r.id === confirm?.id);
  return (
    <>
      <PageHeader kicker={p.website} title="Site protection" actions={s.cloudflare
        ? <Button onClick={() => { set({ cloudflare: false, rules: [] }); toast('Cloudflare disconnected. Simulated rules cleared.'); }}>Disconnect Cloudflare</Button>
        : <Button variant="primary" onClick={() => setConnect(true)}>Connect Cloudflare</Button>}>
        {s.cloudflare ? 'Connected (simulated). No real traffic is affected.' : 'Not connected. Everything below is a recommendation, not protection.'}
      </PageHeader>
      <div className="grid-7-5">
        <Panel title="Live checks" aside={<span className="mono muted">sample data</span>}><ul className="areas">{CHECKS.map(([n, st, d]) => <li key={n}><strong>{n}</strong><StatusTag status={st} /><span className="muted">{d}</span></li>)}</ul></Panel>
        <Panel title="Domain">
          <dl className="data-list"><div><dt>Domain</dt><dd className="mono">{p.domain || 'Not set'}</dd></div><div><dt>Cloudflare</dt><dd>{s.cloudflare ? 'Connected (simulated)' : 'Not connected'}</dd></div><div><dt>Status</dt><dd>{s.rules.length ? `${s.rules.length} rules active (simulated)` : 'No active protection from VibeGuard'}</dd></div></dl>
          {!p.domain && <Link to={`/projects/${p.id}`}>Add a domain</Link>}
        </Panel>
      </div>
      <Panel title="Active rules">
        {s.rules.length ? <ul className="rules">{RULES.filter((r) => s.rules.includes(r.id)).map((r) => <li key={r.id}><div><strong>{r.name}</strong><span className="tag on">Active (simulated)</span></div><pre>{r.preview}</pre><Button variant="danger" onClick={() => setConfirm({ id: r.id, add: false })}>Remove</Button></li>)}</ul>
          : <Empty title="No active rules">Nothing is being blocked or challenged.</Empty>}
      </Panel>
      <Panel title="Recommendations">
        <ul className="rules">{RULES.filter((r) => !s.rules.includes(r.id)).map((r) => <li key={r.id}><div><strong>{r.name}</strong><span className="tag">Recommendation, not active</span></div><details><summary>Preview rule</summary><pre>{r.preview}</pre></details>
          <Button disabled={!s.cloudflare || !p.domain} why={!p.domain ? 'Add a domain first' : 'Connect Cloudflare first'} onClick={() => setConfirm({ id: r.id, add: true })}>Apply</Button></li>)}</ul>
      </Panel>
      <Confirm open={connect} onClose={() => setConnect(false)} title="Connect Cloudflare?" description="The finished product would request permission to read your zone and edit firewall rules. This demo connects nothing." ack="I control this domain's Cloudflare account." confirmLabel="Connect (simulated)" onConfirm={() => { set({ cloudflare: true }); recordConsent('cloudflare', true); colourFlood(); }} />
      <Confirm open={!!confirm} onClose={() => setConfirm(null)} title={confirm?.add ? `Apply “${rule?.name}”?` : `Remove “${rule?.name}”?`} description={`This changes how ${p.domain} treats visitors. Simulated here.`} ack="I want to change this Cloudflare rule." confirmLabel={confirm?.add ? 'Apply rule' : 'Remove rule'}
        onConfirm={() => { set((x) => ({ rules: confirm!.add ? [...x.rules, confirm!.id] : x.rules.filter((r) => r !== confirm!.id) })); toast(confirm!.add ? 'Rule added (simulated)' : 'Rule removed'); }}><pre>{rule?.preview}</pre></Confirm>
    </>
  );
}

function BackendSiteProtection() {
  const [keys, setKeys] = useState<Record<BackendKeyName, boolean> | null>(null);
  const [token, setToken] = useState('');
  const [zoneId, setZoneId] = useState('');
  const [plan, setPlan] = useState<{ id: string; lines: string[]; canApply: boolean } | null>(null);
  const [confirm, setConfirm] = useState<'apply' | 'remove' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  async function refreshKeys() {
    setError('');
    try { setKeys(await getBackendKeys()); }
    catch (reason) { setError((reason as Error).message); }
  }
  useEffect(() => { void refreshKeys(); }, []);
  const configured = !!keys?.CLOUDFLARE_API_TOKEN && !!keys.CLOUDFLARE_ZONE_ID;
  async function saveCredentials(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setMessage(''); setPlan(null);
    try {
      if (token.trim()) await saveBackendKey('CLOUDFLARE_API_TOKEN', token.trim());
      if (zoneId.trim()) await saveBackendKey('CLOUDFLARE_ZONE_ID', zoneId.trim());
      setToken(''); setZoneId('');
      await refreshKeys();
      setMessage('Cloudflare credentials saved to the encrypted local credential store.');
    } catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  }
  async function deleteCredential(name: BackendKeyName) {
    setBusy(true); setError(''); setMessage(''); setPlan(null);
    try { setKeys(await deleteBackendKey(name)); }
    catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  }
  async function preview() {
    setBusy(true); setError(''); setMessage('');
    try { setPlan(await getCloudflarePreview()); }
    catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  }
  async function apply() {
    if (!plan) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await applyCloudflarePlan(plan.id);
      setMessage(result.lines.join('\n'));
      setPlan(null);
      toast('Cloudflare plan applied.');
    } catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  }
  async function remove() {
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await removeCloudflareRules();
      setMessage(result.lines.join('\n'));
      setPlan(null);
      toast('VibeGuard Cloudflare rules removed.');
    } catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  }
  return <>
    <PageHeader kicker="Cloudflare · live account" title="Site protection">
      Nothing changes until you preview a plan and explicitly confirm applying it. The backend preserves rules it does not own.
    </PageHeader>
    <Panel title="Cloudflare credentials" aside={<span className="mono muted">{configured ? 'Credentials saved' : 'Not configured'}</span>}>
      <p className="muted">Use a scoped API token with Zone:Read and Zone:WAF:Edit access, plus the 32-character zone ID. Credentials stay in VibeGuard's encrypted local store and are never shown again.</p>
      <form onSubmit={(event) => void saveCredentials(event)}>
        <label className="field">API token<input type="password" autoComplete="new-password" value={token} onChange={(event) => setToken(event.target.value)} placeholder={keys?.CLOUDFLARE_API_TOKEN ? 'Saved; enter a new token to replace' : 'Cloudflare API token'} /></label>
        <label className="field">Zone ID<input autoComplete="off" value={zoneId} onChange={(event) => setZoneId(event.target.value)} placeholder={keys?.CLOUDFLARE_ZONE_ID ? 'Saved; enter a new ID to replace' : '32-character zone ID'} /></label>
        <div className="row"><Button type="submit" variant="primary" disabled={busy || (!token.trim() && !zoneId.trim())}>Save credentials</Button>
          {keys?.CLOUDFLARE_API_TOKEN && <Button disabled={busy} onClick={() => void deleteCredential('CLOUDFLARE_API_TOKEN')}>Delete token</Button>}
          {keys?.CLOUDFLARE_ZONE_ID && <Button disabled={busy} onClick={() => void deleteCredential('CLOUDFLARE_ZONE_ID')}>Delete zone ID</Button>}
        </div>
      </form>
    </Panel>
    <Panel title="Protection plan" aside={<div className="row">
      <Button variant="primary" disabled={!configured || busy} why={!configured ? 'Save Cloudflare credentials first' : undefined} onClick={() => void preview()}>{busy ? 'Working…' : 'Preview plan'}</Button>
      <Button disabled={!configured || busy} why={!configured ? 'Save Cloudflare credentials first' : undefined} onClick={() => setConfirm('remove')}>Remove VibeGuard rules</Button>
    </div>}>
      <p>The preview is read-only. Applying writes the reviewed rate-limiting and WAF rules; the backend checks that the plan has not changed since preview.</p>
      {plan && <><pre className="prompt" tabIndex={0}>{plan.lines.join('\n')}</pre>
        <Button variant="primary" disabled={!plan.canApply || busy} why={!plan.canApply ? 'Nothing can be added under the current plan limits' : undefined} onClick={() => setConfirm('apply')}>Review and apply</Button></>}
      {message && <pre className="note" role="status">{message}</pre>}
      {error && <p className="note error" role="alert">{error}</p>}
    </Panel>
    <Confirm open={confirm === 'apply'} onClose={() => setConfirm(null)} title="Apply this Cloudflare plan?" description="VibeGuard will add only the rules shown in the preview and retain other rules. This affects live traffic." ack="I control this Cloudflare zone and authorize these live firewall changes." confirmLabel={busy ? 'Applying…' : 'Apply rules'} onConfirm={() => void apply()}>
      {plan && <pre className="prompt">{plan.lines.join('\n')}</pre>}
    </Confirm>
    <Confirm open={confirm === 'remove'} onClose={() => setConfirm(null)} title="Remove VibeGuard Cloudflare rules?" description="This removes only rules tagged as VibeGuard's. Your other rules are retained." ack="I authorize removing VibeGuard rules from this Cloudflare zone." confirmLabel={busy ? 'Removing…' : 'Remove rules'} onConfirm={() => void remove()} />
  </>;
}
