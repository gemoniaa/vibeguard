import { Tip } from './Extras';
import { useCallback, useEffect, useState } from 'react';
import { api, type LocalAi } from '../../api';
import { Button, Confirm, Panel, Progress, Skeleton } from '../ui';
import { cancel, clear, pause, start, useTransfer } from '../../lib/ollama';
import { set, useStore } from '../../lib/store';

export function LocalAiPanel() {
  const { model } = useStore();
  const [info, setInfo] = useState<LocalAi | null>(null);
  const [error, setError] = useState('');
  const [ask, setAsk] = useState<'pull' | 'install' | 'cancel' | null>(null);
  const t = useTransfer();
  const look = useCallback(() => { setError(''); api.localAi().then(setInfo, (e) => setError(e.message)); }, []);
  useEffect(() => { look(); }, [look, t?.phase]);

  const best = info?.suggestion.model?.name;
  const downloaded = info?.downloaded ?? [];
  const names = info ? [...new Set([...info.models.map((m) => m.name), ...downloaded])] : [];
  const chosen = names.includes(model) ? model : best || downloaded[0] || names[0] || '';
  useEffect(() => { if (info && chosen !== model) set({ model: chosen }); }, [info, chosen, model]);
  if (error) return <Panel title="On my computer"><p className="note error" role="alert">{error}</p><Button onClick={look}>Look again</Button></Panel>;
  if (!info) return <Panel title="On my computer"><p>Looking at your computer…</p><Skeleton /></Panel>;

  const { specs, suggestion, models, canInstall, installed, ok, running } = info;
  const sizeOf = (n: string) => models.find((m) => m.name === n)?.sizeGb;
  const rank = (n: string) => models.findIndex((m) => m.name === n);
  const size = sizeOf(chosen), have = downloaded.includes(chosen), up = ok || running;
  const noSpace = !have && !!size && specs.diskGb !== null && specs.diskGb < size + 3;
  const warn = noSpace ? 'There is not enough free disk space for this model.'
    : size && best && rank(chosen) > rank(best) ? 'This model is bigger than recommended. It may be very slow or fail on this computer.'
      : models.find((m) => m.name === chosen)?.note ?? '';
  const status = !up ? (canInstall && !installed ? 'Ollama is not installed yet.' : info.message) : have ? `Ready. Using ${chosen} on your computer.`
    : ok ? `${chosen} is not downloaded yet. Until then VibeGuard uses ${info.model}.` : 'No model is downloaded yet.';
  const busy = t?.phase === 'running';
  const stopped = t && (t.phase === 'paused' || t.phase === 'failed');
  return (
    <Panel title="On my computer" aside={<Button onClick={look}>Look again</Button>}>
      <p className="mono muted">{[`${specs.cpu} (${specs.cores} threads)`, specs.gpu ? `${specs.gpu.name}${specs.gpu.vramGb ? ` ${specs.gpu.vramGb} GB` : ''}` : 'No graphics card found', `${specs.ramGb} GB memory`, specs.diskGb === null ? '' : `${specs.diskGb} GB free disk`].filter(Boolean).join(' · ')}</p>
      <p>{best ? `Recommended for your computer: ${best}. ` : ''}{suggestion.reason}</p>
      <label className="field">Model to use<Tip>A model is the AI's brain. Bigger ones fix better but need a stronger computer.</Tip>
        <select value={chosen} disabled={busy} onChange={(e) => { set({ model: e.target.value }); clear(); }}>
          {names.map((n) => <option key={n} value={n}>{[n, sizeOf(n) && `${sizeOf(n)} GB`, n === best && 'recommended', downloaded.includes(n) && 'downloaded'].filter(Boolean).join(' · ')}</option>)}
        </select>
      </label>
      {warn && <p className="muted">{warn}</p>}
      <p role="status">{status}</p>
      {t && <><Progress value={t.percent} label="Download" /><p role="status">{t.text}</p></>}
      <div className="row">
        {busy && <><Button disabled={!t.canStop} onClick={pause}>Pause</Button><Button disabled={!t.canStop} onClick={() => setAsk('cancel')}>Cancel</Button></>}
        {stopped && <><Button variant="primary" onClick={() => void start(t.kind, t.model)}>{t.phase === 'paused' ? 'Resume download' : 'Try again'}</Button><Button onClick={() => setAsk('cancel')}>Cancel</Button></>}
        {!busy && !stopped && !up && (canInstall
          ? <Button variant="primary" onClick={() => (installed ? void start('install', '') : setAsk('install'))}>{installed ? 'Start Ollama' : 'Install Ollama'}</Button>
          : <a className="btn btn-default" href="https://ollama.com/download" target="_blank" rel="noopener">Get Ollama</a>)}
        {!busy && !stopped && up && !have && !!size && !noSpace && <Button variant="primary" onClick={() => setAsk('pull')}>Download {size} GB</Button>}
      </div>
      <Confirm open={ask === 'pull'} onClose={() => setAsk(null)} title={`Download ${chosen}?`} description={`About ${size} GB will be saved on your computer.`} ack="Download it." confirmLabel="Download" onConfirm={() => void start('pull', chosen)} />
      <Confirm open={ask === 'install'} onClose={() => setAsk(null)} title="Install Ollama on this computer?" description="VibeGuard downloads it (about 2 GB) from Ollama's official GitHub page, checks the signature and installs it." ack="Install it." confirmLabel="Install" onConfirm={() => void start('install', '')} />
      <Confirm open={ask === 'cancel'} onClose={() => setAsk(null)} title="Cancel this download?" description="The download stops." ack="Cancel it." confirmLabel="Cancel download" onConfirm={cancel} />
    </Panel>
  );
}
