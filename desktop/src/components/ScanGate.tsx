import { useCallback, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Modal, Button, Checkbox } from './ui';
import { Tunnel } from './effects/Transitions';
import { getState, hasConsent, recordConsent, startScan } from '../hooks/store';

/** Every scan goes through here: explicit project authorization, then demo AI consent if needed. */
export function useScanGate() {
  const nav = useNavigate();
  const [pending, setPending] = useState<string | null>(null);
  const [own, setOwn] = useState(false);
  const [gemini, setGemini] = useState(false);
  const [tunnel, setTunnel] = useState<string | null>(null);
  const s = getState();
  const needsGemini = !window.vibeguard && s.provider === 'gemini' && !hasConsent(s, 'gemini');

  const done = useCallback(() => {
    setTunnel((id) => { if (id) queueMicrotask(() => { void startScan(id); nav('/scan'); }); return null; });
  }, [nav]);
  const request = (projectId: string) => { setOwn(false); setGemini(false); setPending(projectId); };
  const project = s.projects.find((p) => p.id === pending);

  const gate = (
    <>
      <Modal open={!!pending} onClose={() => setPending(null)} title={`Scan ${project?.name ?? ''}`} description="The audit reads the selected project and does not change its files.">
        <Checkbox checked={own} onChange={setOwn}>I own this project or have permission to test it.</Checkbox>
        {needsGemini && <Checkbox checked={gemini} onChange={setGemini}>I consent to the demo's stated Google Gemini data processing.</Checkbox>}
        <div className="dialog-actions">
          <Button onClick={() => setPending(null)}>Cancel</Button>
          <Button variant="primary" disabled={!own || (needsGemini && !gemini)} onClick={() => {
            recordConsent(`authorisation:${pending}`, true);
            if (needsGemini) recordConsent('gemini', true);
            setTunnel(pending); setPending(null);
          }}>Start scan</Button>
        </div>
      </Modal>
      {tunnel && <Tunnel onDone={done} />}
    </>
  );
  return { request, gate };
}
