// A few hash routes; no router package needed.
import { useSyncExternalStore } from 'react';
const subscribe = (l: () => void) => { window.addEventListener('hashchange', l); return () => window.removeEventListener('hashchange', l); };
export const useRoute = () => useSyncExternalStore(subscribe, () => window.location.hash.slice(1) || '/');
export const go = (path: string) => { window.location.hash = path; };
