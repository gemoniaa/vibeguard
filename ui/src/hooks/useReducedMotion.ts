import { useSyncExternalStore } from 'react';

const media = () => window.matchMedia('(prefers-reduced-motion: reduce)');
export function useReducedMotion() {
  return useSyncExternalStore((cb) => { const m = media(); m.addEventListener('change', cb); return () => m.removeEventListener('change', cb); }, () => media().matches);
}
