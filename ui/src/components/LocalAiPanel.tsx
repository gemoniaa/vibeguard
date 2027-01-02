import { useEffect, useState } from 'react';
import { cancel, lookAgain, pause, transfer, useOllama, type Task } from '../ollama';
import { aiChoice, saveAiChoice } from '../ai';

export default function LocalAiPanel() {
  const { info, task, paused, percent, status, canPause, error } = useOllama();
  const [chosen, setChosen] = useState(aiChoice().model || '');
  useEffect(() => { void lookAgain(); }, []);

  const downloaded = info?.downloaded ?? [];
  const best = info?.suggestion.model?.name;
  const names = info ? [...new Set([...info.models.map((m) => m.name), ...downloaded])] : [];
  const model = names.includes(chosen) ? chosen : best || downloaded[0] || names[0] || '';
  useEffect(() => { if (model) saveAiChoice({ agent: 'ollama', model }); }, [model]);

  if (!info) return <p className="muted" role="status">{error || 'Looking at your computer...'}</p>;
  const { specs } = info;
  const size = info.models.find((m) => m.name === model)?.sizeGb;
  const rank = (n?: string) => info.models.findIndex((m) => m.name === n);
  const have = downloaded.includes(model), up = info.ok || info.running;
  const noSpace = !have && !!size && specs.diskGb !== null && specs.diskGb < size + 3;
  const warning = noSpace ? 'There is not enough free disk space for this model.'
    : size && rank(model) > rank(best) ? 'This model is bigger than recommended. It may be very slow or fail on this computer.'
    : info.models.find((m) => m.name === model)?.note || '';
  const ready = !up ? (info.canInstall && !info.installed ? 'Ollama is not installed yet. Press Install Ollama.' : info.message)
    : have ? `Ready. Using ${model} on your computer.`
    : info.ok ? `${model} is not downloaded yet. Until then VibeGuard uses ${info.model}.` : 'No model is downloaded yet.';

  const button = (kind: Task, label: string, question: string) => {
    if (task === kind) return <button type="button" className="btn btn-default" disabled={!canPause} onClick={pause}>Pause</button>;
    if (task) return null;
    return (
      <button type="button" className="btn btn-primary" onClick={() => { if (paused === kind || !question || confirm(question)) void transfer(kind, model); }}>
        {paused === kind ? 'Resume download' : label}
      </button>
    );
  };
  const showInstall = task === 'install' || (!up && info.canInstall);
  const showDownload = task === 'download' || (up && !have && !!size && !noSpace);

  return (
    <div>
      <p className="muted">{[`${specs.cpu} (${specs.cores} threads)`, specs.gpu ? `${specs.gpu.name}${specs.gpu.vramGb ? ` ${specs.gpu.vramGb} GB` : ''}` : 'No graphics card found', `${specs.ramGb} GB memory`, specs.diskGb === null ? null : `${specs.diskGb} GB free disk`].filter(Boolean).join(' · ')}</p>
      <p>{best ? `Recommended for your computer: ${best}. ${info.suggestion.reason}` : info.suggestion.reason}</p>
      <label className="inline">Model to use
        <select value={model} disabled={!!task} onChange={(e) => setChosen(e.target.value)}>
          {names.map((n) => <option key={n} value={n}>{[n, info.models.find((m) => m.name === n)?.sizeGb && `${info.models.find((m) => m.name === n)!.sizeGb} GB`, n === best && 'recommended', downloaded.includes(n) && 'downloaded'].filter(Boolean).join(' · ')}</option>)}
        </select>
      </label>
      {warning && <p className="muted">{warning}</p>}
      <p role="status"><strong>{ready}</strong></p>
      {percent !== null && <div className="progress" role="progressbar" aria-label="Download" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}><span style={{ width: `${percent}%` }} /></div>}
      {status && <p role="status">{status}</p>}
      {error && <p className="note bad" role="alert">{error}</p>}
      <div className="row">
        {showInstall && button('install', info.installed ? 'Start Ollama' : 'Install Ollama', info.installed ? '' : "Install Ollama on this computer? VibeGuard downloads it (about 2 GB) from Ollama's official GitHub page, checks the signature and installs it.")}
        {showDownload && button('download', `Download ${size ?? ''} GB`, `Download ${model} (${size} GB) to your computer?`)}
        {(task || paused) && <button type="button" className="btn btn-quiet" disabled={!canPause} onClick={() => void cancel()}>Cancel</button>}
        {!up && !info.canInstall && <a className="btn btn-default" href="https://ollama.com/download" target="_blank" rel="noopener">Get Ollama</a>}
        <button type="button" className="btn btn-quiet" onClick={() => void lookAgain()}>Look again</button>
      </div>
    </div>
  );
}
