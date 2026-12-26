import { useSyncExternalStore } from 'react';
const mm = () => (typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null);
export function useReducedMotion() {
  return useSyncExternalStore((cb) => { const m = mm(); m?.addEventListener('change', cb); return () => m?.removeEventListener('change', cb); }, () => mm()?.matches ?? false);
}
