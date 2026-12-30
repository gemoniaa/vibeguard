import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from '../../hooks/useReducedMotion';

/** Hyperspace tunnel shown while entering a live scan. Skippable. */
export function Tunnel({ onDone }: { onDone(): void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const reduced = useReducedMotion();
  useEffect(() => {
    if (reduced) { onDone(); return; }
    const canvas = ref.current!, ctx = canvas.getContext('2d');
    const timer = setTimeout(onDone, 1100);
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onDone();
    addEventListener('keydown', key);
    let frame = 0;
    if (ctx) {
      const w = (canvas.width = innerWidth), h = (canvas.height = innerHeight), start = performance.now();
      const color = getComputedStyle(canvas).color;
      const draw = (now: number) => {
        const t = (now - start) / 1100;
        ctx.clearRect(0, 0, w, h);
        ctx.strokeStyle = color;
        for (let i = 0; i < 16; i++) {
          const z = (i / 16 + t * 1.6) % 1, r = Math.pow(z, 2.4) * Math.max(w, h);
          ctx.globalAlpha = z * 0.8;
          ctx.beginPath();
          for (let k = 0; k <= 6; k++) { const a = (k / 6) * Math.PI * 2 + z; ctx[k ? 'lineTo' : 'moveTo'](w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r); }
          ctx.stroke();
        }
        frame = requestAnimationFrame(draw);
      };
      frame = requestAnimationFrame(draw);
    }
    return () => { clearTimeout(timer); cancelAnimationFrame(frame); removeEventListener('keydown', key); };
  }, [reduced, onDone]);
  if (reduced) return null;
  return (
    <div className="tunnel">
      <canvas ref={ref} aria-hidden />
      <button type="button" className="btn btn-default" onClick={onDone}>Skip transition</button>
    </div>
  );
}

let fire: (tone: 'flare' | 'pass') => void = () => {};
export const colourFlood = (tone: 'flare' | 'pass' = 'flare') => fire(tone);
export function FloodLayer() {
  const [flood, setFlood] = useState<{ tone: string; key: number } | null>(null);
  const reduced = useReducedMotion();
  useEffect(() => { fire = (tone) => !reduced && setFlood({ tone, key: Date.now() }); return () => { fire = () => {}; }; }, [reduced]);
  return flood ? <div key={flood.key} className={`flood flood-${flood.tone}`} onAnimationEnd={() => setFlood(null)} aria-hidden /> : null;
}

/** Grain "develops" away to reveal fresh content. */
export function GrainReveal({ id }: { id: string }) {
  const [done, setDone] = useState(false);
  const reduced = useReducedMotion();
  useEffect(() => setDone(false), [id]);
  return done || reduced ? null : <div className="grain-reveal" onAnimationEnd={() => setDone(true)} aria-hidden />;
}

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
