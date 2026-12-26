import { useState } from 'react';
import { api } from '../api';
import { Button, Confirm, PageHeader, Panel } from '../components/ui';
import { Sev } from '../components/security';
import { useStore } from '../lib/store';
import { copy } from '../lib/util';

export default function SiteProtection() {
  const { report, patches } = useStore();
  const [preview, setPreview] = useState<{ id: string; canApply: boolean } | null>(null);
  const [lines, setLines] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [ask, setAsk] = useState(false);
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);
  async function act(label: string, work: () => Promise<void>) {
    setBusy(label); setError('');
    try { await work(); } catch (e) { setError((e as Error).message); setPreview(null); }
    setBusy('');
  }
  const dns = report?.dns;
  const edge = (report?.findings ?? []).filter((f) => /^(dns:|url:)/.test(f.file));
  return (
    <>
      <PageHeader kicker="Site Protection" title="Guard the front door.">Email anti-phishing, live site headers and Cloudflare rules.</PageHeader>
      {error && <p className="note error" role="alert">{error}</p>}
      <Panel title="Cloudflare rules" aside={<span className="mono muted">needs CLOUDFLARE_API_TOKEN and CLOUDFLARE_ZONE_ID in .env</span>}>
        <p>Preview first. Nothing changes until you press Apply.</p>
        <div className="row">
          <Button disabled={!!busy} onClick={() => void act('Reading your Cloudflare rules…', async () => { setPreview(null); setLines([]); const p = await api.cfPreview(); setPreview(p); setLines(p.lines); })}>Preview changes</Button>
          <Button variant="primary" disabled={!!busy || !preview?.canApply} onClick={() => setAsk(true)}>Apply to Cloudflare</Button>
        </div>
        {busy && <p role="status">{busy}</p>}
        {lines.length > 0 && <pre tabIndex={0}>{lines.join('\n')}</pre>}
      </Panel>
      <Panel title="Email anti-phishing (SPF, DKIM, DMARC)">
        {dns ? <ul className="list">
          <li><strong>Domain</strong> <span className="mono">{dns.domain}</span></li>
          <li><strong>SPF</strong> <span className="mono">{dns.spf || 'not found'}</span></li>
          <li><strong>DMARC</strong> <span className="mono">{dns.dmarc || 'not found'}</span></li>
          <li><strong>DKIM</strong> <span className="mono">{dns.dkimSelectorsFound?.length ? `found: ${dns.dkimSelectorsFound.join(', ')}` : 'no common selector found'}</span></li>
        </ul> : <p>Not checked. Enter a domain on the <a href="#/scan">Scan</a> screen.</p>}
        {edge.length > 0 && <ul className="list">{edge.map((f) => <li key={f.id}><Sev level={f.severity} /> {f.title} <small className="muted">{f.fix}</small></li>)}</ul>}
      </Panel>
      <Panel title="Rule files and checklist" aside={<span className="mono muted">from the last sample app fix</span>}>
        {patches.length ? <>
          <p className="muted">These were generated for the bundled sample app. Read and adjust them before using them on your own site.</p>
          <ul className="list">{patches.map((n) => <li key={n}><span className="mono">{n}</span> <Button onClick={() => void act('', async () => setFile({ name: n, text: await api.patchFile(n) }))}>View</Button> <a href={`/api/patches/${encodeURIComponent(n)}`} download={n}>Download</a></li>)}</ul>
          {file && <><div className="row"><strong className="mono">{file.name}</strong><Button onClick={() => void copy(file.text)}>Copy</Button></div><pre tabIndex={0}>{file.text}</pre></>}
        </> : <p>None yet. They appear after the sample app is fixed.</p>}
      </Panel>
      <Confirm open={ask} onClose={() => setAsk(false)} title="Apply these rules to your Cloudflare domain?" description="This changes your live Cloudflare settings."
        ack="I have read the preview and want to apply it." confirmLabel="Apply"
        onConfirm={() => preview && void act('Applying…', async () => { const r = await api.cfApply(preview.id); setLines(r.lines); setPreview(null); })} />
    </>
  );
}
