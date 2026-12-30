import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Button, Checkbox, Skeleton } from '../components/ui';
import ParticleShield from '../components/effects/ParticleShield';
import { colourFlood } from '../components/effects/Transitions';
import { recordConsent, set, useStore } from '../hooks/store';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { projectService } from '../services';
import { demoUrlError } from '../utils';
import type { AiProvider } from '../types';

const TITLES = ['Connect GitHub', 'Choose a repository', 'Your live website', 'Domain (optional)', 'Permission to test', 'Your tech stack', 'Choose your AI', 'What we collect', 'Your consent', 'Ready'];

export default function Onboarding() {
  const s = useStore();
  const nav = useNavigate();
  const reduced = useReducedMotion();
  const [step, setStep] = useState(0);
  const [dir, setDir] = useState(1);
  const [repos, setRepos] = useState<string[] | null>(null);
  const [repo, setRepo] = useState('');
  const [url, setUrl] = useState('https://corner-shop.example');
  const [domain, setDomain] = useState('');
  const [own, setOwn] = useState(false);
  const [stack, setStack] = useState<string[] | null>(null);
  const [provider, setProvider] = useState<AiProvider>('gemini');
  const [consent, setConsent] = useState(false);

  useEffect(() => { if (step === 1 && !repos) void projectService.availableRepos().then(setRepos); }, [step, repos]);
  useEffect(() => { if (step === 5) { setStack(null); void projectService.detectStack(repo).then(setStack); } }, [step, repo]);

  const urlError = demoUrlError(url);
  const can = [s.githubConnected, !!repo, !urlError, !domain || /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(domain), own, !!stack, true, true, consent, true][step];
  const go = (d: number) => { setDir(d); setStep(step + d); };

  function finish() {
    const existing = s.projects.find((p) => p.repo === repo);
    const id = existing?.id ?? repo.split('/')[1];
    const name = id.split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
    recordConsent(`authorisation:${id}`, true);
    recordConsent(provider === 'ollama' ? 'local-processing' : provider === 'gemini' ? 'gemini' : 'own-provider', true);
    const patch = { repo, website: url, domain, stack: stack! };
    set({
      onboarded: true, provider, currentId: id,
      projects: existing ? s.projects.map((p) => (p.id === id ? { ...p, ...patch } : p)) : [...s.projects, { id, name, autoGuard: false, lastScanId: null, findingStates: {}, ...patch }],
    });
    colourFlood();
    nav('/');
  }

  const body = [
    <>{s.githubConnected ? <p className="note">GitHub connected as @{s.user.handle} (simulated).</p> : <Button variant="primary" onClick={() => set({ githubConnected: true })}>Connect GitHub</Button>}</>,
    repos ? <fieldset className="choices"><legend className="sr-only">Repository</legend>{repos.map((r) => <label key={r}><input type="radio" name="repo" checked={repo === r} onChange={() => setRepo(r)} /><span className="mono">{r}</span></label>)}</fieldset> : <Skeleton lines={4} />,
    <label className="field">Live website address<input value={url} onChange={(e) => setUrl(e.target.value)} aria-invalid={!!urlError} />{urlError ? <small className="error" role="alert">{urlError}</small> : <small>Used for live checks. Demo addresses only.</small>}</label>,
    <label className="field">Domain<input value={domain} onChange={(e) => setDomain(e.target.value.trim())} placeholder="corner-shop.example" /><small>Leave empty to skip. Needed later for Site Protection.</small></label>,
    <Checkbox checked={own} onChange={setOwn}>I own this project or have permission to test it.</Checkbox>,
    stack ? <><p>Detected from sample data:</p><ul className="chips">{stack.map((x) => <li key={x}>{x}</li>)}</ul></> : <Skeleton lines={2} />,
    <fieldset className="choices"><legend className="sr-only">AI provider</legend>{([['gemini', 'Google Gemini', 'Easiest. Relevant code is sent to Google. Usage limits apply.'], ['own-key', 'Your own API key', 'Code goes to your provider. Their limits and charges apply.'], ['ollama', 'Ollama on this PC', 'Code stays on your computer. Speed depends on your hardware.']] as const).map(([v, t, d]) => <label key={v}><input type="radio" name="ai" checked={provider === v} onChange={() => { setProvider(v); setConsent(false); }} /><span><strong>{t}</strong><small>{d}</small></span></label>)}</fieldset>,
    <dl className="data-list">{[['GitHub account', 'Sign you in'], ['Repository code', 'Find and fix problems'], ['Site URL and domain', 'Live checks'], ['API key', 'Call your chosen AI (only if you add one)'], ['PC specifications', 'Recommend an Ollama model']].map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>)}<p><Link to="/legal/privacy">Read the Privacy Policy</Link></p></dl>,
    <Checkbox checked={consent} onChange={setConsent}>{provider === 'gemini' ? 'I consent to relevant code being sent to Google Gemini when I scan.' : provider === 'own-key' ? 'I consent to relevant code being sent to the provider of my API key when I scan.' : 'I consent to VibeGuard reading my repository and PC specifications. AI processing stays on this PC.'}</Checkbox>,
    <div className="center"><ParticleShield size={200} label="Setup complete" /><p>{repo} is ready for its first scan. Auto-Guard stays off until you switch it on.</p></div>,
  ][step];

  return (
    <div className="onboarding">
      <ol className="rail" aria-label="Setup progress">{TITLES.map((t, i) => <li key={t} aria-current={i === step ? 'step' : undefined} className={i < step ? 'done' : ''}><span className="mono">{String(i + 1).padStart(2, '0')}</span>{t}</li>)}</ol>
      <div className="stage">
        <AnimatePresence mode="wait" initial={false}>
          <motion.section key={step} className="step-card corners"
            initial={reduced ? false : { opacity: 0, z: -220 * dir, rotateY: 7 * dir }} animate={{ opacity: 1, z: 0, rotateY: 0 }}
            exit={reduced ? { opacity: 1 } : { opacity: 0, z: 160 * dir, rotateY: -5 * dir }} transition={{ duration: reduced ? 0 : 0.19 }}>
            <p className="kicker">Step {step + 1} of {TITLES.length}</p>
            <h1>{TITLES[step]}</h1>
            {body}
            <div className="dialog-actions">
              {step > 0 && <Button onClick={() => go(-1)}>Back</Button>}
              {step < 9 ? <Button variant="primary" disabled={!can} onClick={() => go(1)}>{step === 3 && !domain ? 'Skip' : 'Continue'}</Button> : <Button variant="primary" onClick={finish}>Finish setup</Button>}
            </div>
          </motion.section>
        </AnimatePresence>
      </div>
    </div>
  );
}
