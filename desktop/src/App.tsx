import { lazy, Suspense, useEffect, useState } from 'react';
import { HashRouter, Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { MotionConfig } from 'motion/react';
import { Shell } from './layouts/Shell';
import { Button, Checkbox, Empty, Modal, Skeleton, Toaster } from './components/ui';
import { FloodLayer } from './components/effects/Transitions';
import { recordConsent, set, useStore } from './hooks/store';
import { useReducedMotion } from './hooks/useReducedMotion';
import { LEGAL_VERSION } from '../../shared/legal.js';
import Welcome from './pages/Welcome';
import Overview from './pages/Overview';

const page = (load: () => Promise<{ default: React.ComponentType }>) => { const C = lazy(load); return <C />; };
const routes: [string, React.ReactElement][] = [
  ['/projects', page(() => import('./pages/Projects'))],
  ['/projects/:id', page(() => import('./pages/Projects').then((m) => ({ default: m.ProjectDetail })))],
  ['/scan', page(() => import('./pages/Scan'))], ['/report', page(() => import('./pages/Report'))],
  ['/fix', page(() => import('./pages/Fix'))], ['/pr/:id', page(() => import('./pages/PullRequest'))],
  ['/fixmate', page(() => import('./pages/FixMate'))], ['/auto-guard', page(() => import('./pages/AutoGuard'))],
  ['/site-protection', page(() => import('./pages/SiteProtection'))], ['/ai', page(() => import('./pages/AiSettings'))],
  ['/history', page(() => import('./pages/History'))], ['/notifications', page(() => import('./pages/Notifications'))],
  ['/settings', page(() => import('./pages/Settings'))], ['/settings/:tab', page(() => import('./pages/Settings'))],
  ['/help', page(() => import('./pages/Help'))], ['/legal/:doc', page(() => import('./pages/Legal'))],
];

function Guarded() {
  const s = useStore();
  const { pathname } = useLocation();
  const [ok, setOk] = useState({ t: false, p: false });
  const isLegal = pathname.startsWith('/legal/');
  if (s.auth !== 'in') {
    if (isLegal) return <main className="standalone"><Suspense fallback={<Skeleton />}><Routes>{routes.filter(([p]) => p === '/legal/:doc').map(([p, el]) => <Route key={p} path={p} element={el} />)}</Routes></Suspense></main>;
    return pathname === '/welcome' ? <Welcome /> : <Navigate to="/welcome" replace />;
  }
  if (!s.onboarded && !isLegal && pathname !== '/onboarding') return <Navigate to="/onboarding" replace />;
  return (
    <>
      <Suspense fallback={<div className="standalone"><Skeleton lines={5} /></div>}>
        <Routes>
          <Route path="/onboarding" element={page(() => import('./pages/Onboarding'))} />
          <Route path="/welcome" element={<Navigate to="/" replace />} />
          <Route element={<Shell />}>
            <Route path="/" element={<Overview />} />
            {routes.map(([p, el]) => <Route key={p} path={p} element={<Suspense fallback={<Skeleton lines={5} />}>{el}</Suspense>} />)}
            <Route path="*" element={<Empty title="This screen does not exist" action={<Link className="btn btn-default" to="/">Back to Overview</Link>} />} />
          </Route>
        </Routes>
      </Suspense>
      <Modal open={s.acceptedVersion !== LEGAL_VERSION && !isLegal} onClose={() => set({ auth: 'out' })} title="Our terms have changed" description="Please review and accept the new versions to continue. Closing signs you out.">
        <Checkbox checked={ok.t} onChange={(t) => setOk({ ...ok, t })}>I accept the <Link to="/legal/terms">Terms of Use</Link>.</Checkbox>
        <Checkbox checked={ok.p} onChange={(p) => setOk({ ...ok, p })}>I accept the <Link to="/legal/privacy">Privacy Policy</Link>.</Checkbox>
        <div className="dialog-actions"><Button variant="primary" disabled={!ok.t || !ok.p} onClick={() => { recordConsent('terms', true); recordConsent('privacy', true); set({ acceptedVersion: LEGAL_VERSION }); setOk({ t: false, p: false }); }}>Accept and continue</Button></div>
      </Modal>
    </>
  );
}
export default function App() {
  const { settings } = useStore();
  const reduced = useReducedMotion();
  useEffect(() => {
    const m = window.matchMedia?.('(prefers-color-scheme: light)');
    const apply = () => { document.documentElement.dataset.theme = settings.theme === 'system' ? (m?.matches ? 'light' : 'dark') : settings.theme; };
    apply(); m?.addEventListener('change', apply);
    return () => m?.removeEventListener('change', apply);
  }, [settings.theme]);
  useEffect(() => { document.documentElement.dataset.motion = reduced ? 'reduced' : 'full'; }, [reduced]);
  return (
    <MotionConfig reducedMotion={reduced ? 'always' : 'never'}>
      <HashRouter><Guarded /></HashRouter>
      <Toaster /><FloodLayer />
    </MotionConfig>
  );
}
