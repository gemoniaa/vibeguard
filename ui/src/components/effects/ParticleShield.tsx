import { useEffect, useRef } from 'react';
import { useReducedMotion } from '../../hooks/useReducedMotion';

/** Three-point shield outline and guard check, in unit coordinates. */
const PATHS: [number, number][][] = [
  [[0.5, 0.06], [0.88, 0.2], [0.82, 0.62], [0.5, 0.94], [0.18, 0.62], [0.12, 0.2], [0.5, 0.06]],
  [[0.33, 0.5], [0.46, 0.63], [0.69, 0.36]],
];
function samplePoints(n: number): [number, number][] {
  const segs = PATHS.flatMap((p) => p.slice(1).map((b, i) => [p[i], b] as const));
  const lens = segs.map(([a, b]) => Math.hypot(b[0] - a[0], b[1] - a[1]));
  const total = lens.reduce((x, y) => x + y, 0);
  return Array.from({ length: n }, (_, i) => {
    let d = (i / n) * total, k = 0;
    while (d > lens[k] && k < segs.length - 1) d -= lens[k++];
    const [a, b] = segs[k], t = d / lens[k], j = () => (Math.random() - 0.5) * 0.018;
    return [a[0] + (b[0] - a[0]) * t + j(), a[1] + (b[1] - a[1]) * t + j()];
  });
}
export default function ParticleShield({ size = 260, label = 'VibeGuard shield' }: { size?: number; label?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const reduced = useReducedMotion();
  useEffect(() => {
    const canvas = ref.current, ctx = canvas?.getContext?.('2d');
    if (!canvas || !ctx) return;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = canvas.height = size * dpr;
    ctx.scale(dpr, dpr);
    const points = samplePoints(700).map(([x, y]) => ({ x, y, sx: Math.random() * 1.6 - 0.3, sy: Math.random() * 1.6 - 0.3, d: Math.random() * 0.35 }));
    const color = getComputedStyle(canvas).color;
    let frame = 0;
    const start = performance.now();
    const draw = (now: number) => {
      const t = reduced ? 1.35 : (now - start) / 1400;
      ctx.clearRect(0, 0, size, size);
      ctx.fillStyle = color;
      for (const p of points) {
        const e = 1 - Math.pow(1 - Math.min(1, Math.max(0, t - p.d)), 3);
        ctx.globalAlpha = 0.25 + 0.75 * e;
        ctx.fillRect((p.sx + (p.x - p.sx) * e) * size, (p.sy + (p.y - p.sy) * e) * size, 1.7, 1.7);
      }
      if (t < 1.35) frame = requestAnimationFrame(draw); // stops once assembled
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [size, reduced]);
  return <canvas ref={ref} className="particle-shield" style={{ width: size, height: size }} role="img" aria-label={label} />;
}
