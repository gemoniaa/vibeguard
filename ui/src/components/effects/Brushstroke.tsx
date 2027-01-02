import { useEffect } from 'react';
import { useReducedMotion } from '../../hooks/useReducedMotion';

/** The wipe after signing in. */
export function Brushstroke({ onDone }: { onDone(): void }) {
  const reduced = useReducedMotion();
  useEffect(() => { const t = setTimeout(onDone, reduced ? 0 : 850); return () => clearTimeout(t); }, [reduced, onDone]);
  if (reduced) return null;
  return (
    <svg className="brush" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
      <path d="M-20 18 C 25 8, 70 30, 120 12 M120 46 C 70 34, 30 66, -20 48 M-20 82 C 30 68, 72 100, 120 78" />
    </svg>
  );
}
