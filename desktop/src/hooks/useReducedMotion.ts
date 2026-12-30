import { useSyncExternalStore } from 'react';
import { useStore } from './store';
const q = '(prefers-reduced-motion: reduce)';
const mm = () => (typeof window.matchMedia === 'function' ? window.matchMedia(q) : null);
export function useReducedMotion() {
  const { settings } = useStore();
  const os = useSyncExternalStore((cb) => { const m = mm(); m?.addEventListener('change', cb); return () => m?.removeEventListener('change', cb); }, () => mm()?.matches ?? false);
  return settings.reduceMotion || os;
}
