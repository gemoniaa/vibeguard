import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type { AreaStatus } from '../../types';
import { AREAS } from '../../mock/data';
import { useReducedMotion } from '../../hooks/useReducedMotion';

/** Geodesic core; one node per security area. Drag or click to spin with inertia. */
export default function GuardCore({ areas }: { areas: Record<string, AreaStatus> }) {
  const host = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const [failed, setFailed] = useState(false);
  const signature = JSON.stringify(areas);
  const [theme, setTheme] = useState(document.documentElement.dataset.theme);
  useEffect(() => {
    const observer = new MutationObserver(() => setTheme(document.documentElement.dataset.theme));
    observer.observe(document.documentElement, { attributeFilter: ['data-theme'] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const el = host.current!;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' }); } catch { setFailed(true); return; }
    const state = JSON.parse(signature) as Record<string, AreaStatus>;
    const css = getComputedStyle(el);
    const color = (name: string) => new THREE.Color(css.getPropertyValue(name).trim() || '#888888');
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(40, 1, 0.1, 20);
    camera.position.z = 4.2;
    const group = new THREE.Group();
    scene.add(group);
    const disposables: { dispose(): void }[] = [];
    const wire = (r: number, detail: number, c: THREE.Color, opacity: number) => {
      const source = new THREE.IcosahedronGeometry(r, detail);
      const g = new THREE.WireframeGeometry(source);
      const m = new THREE.LineBasicMaterial({ color: c, transparent: true, opacity });
      disposables.push(source, g, m);
      group.add(new THREE.LineSegments(g, m));
    };
    wire(1.25, 1, color('--muted'), 0.35);
    wire(0.62, 0, color('--flare-ink'), 0.9);
    AREAS.forEach((a, i) => {
      const y = 1 - (i / (AREAS.length - 1)) * 2, rad = Math.sqrt(1 - y * y), th = i * 2.39996;
      const status = state[a.id] ?? 'NOT VERIFIED';
      const g = new THREE.OctahedronGeometry(status === 'FAIL' ? 0.09 : 0.06);
      const m = new THREE.MeshBasicMaterial({ color: color(status === 'FAIL' ? '--critical' : status === 'PASS' ? '--pass' : '--muted'), wireframe: status === 'NOT VERIFIED' });
      disposables.push(g, m);
      const node = new THREE.Mesh(g, m);
      node.position.set(Math.cos(th) * rad, y, Math.sin(th) * rad).multiplyScalar(1.32);
      group.add(node);
    });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
    el.appendChild(renderer.domElement);

    let vx = 0, vy = reduced ? 0 : 0.003, dragging = false, last = { x: 0, y: 0 }, moved = 0, frame = 0, visible = true;
    const render = () => renderer.render(scene, camera);
    const loop = () => {
      frame = 0;
      if (!dragging) { group.rotation.y += vy; group.rotation.x += vx; vx *= 0.95; vy += ((reduced ? 0 : 0.003) - vy) * 0.03; }
      render();
      if (visible && !document.hidden && (!reduced || dragging)) frame = requestAnimationFrame(loop);
    };
    const kick = () => { if (!frame) frame = requestAnimationFrame(loop); };
    const size = () => { const s = el.clientWidth || 300; renderer.setSize(s, s); render(); };
    const down = (e: PointerEvent) => { dragging = true; moved = 0; last = { x: e.clientX, y: e.clientY }; el.setPointerCapture(e.pointerId); kick(); };
    const move = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - last.x, dy = e.clientY - last.y;
      moved += Math.abs(dx) + Math.abs(dy);
      group.rotation.y += dx * 0.008; group.rotation.x += dy * 0.008;
      if (!reduced) { vy = dx * 0.008; vx = dy * 0.008; }
      last = { x: e.clientX, y: e.clientY };
    };
    const up = () => { if (dragging && moved < 4 && !reduced) { vy = 0.14; vx = 0.03; } dragging = false; kick(); };
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) kick(); });
    const ro = new ResizeObserver(size);
    io.observe(el); ro.observe(el);
    document.addEventListener('visibilitychange', kick);
    size(); kick();
    return () => {
      cancelAnimationFrame(frame); io.disconnect(); ro.disconnect();
      document.removeEventListener('visibilitychange', kick);
      el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up);
      disposables.forEach((d) => d.dispose());
      renderer.dispose(); renderer.domElement.remove();
    };
  }, [signature, reduced, theme]);

  const fails = Object.values(areas).filter((s) => s === 'FAIL').length;
  const label = `Guard core: ${fails} of 15 areas failing. The same information is listed in the report.`;
  return (
    <div ref={host} className="guard-core" role="img" aria-label={label}>
      {failed && <p className="muted">3D view unavailable on this device. {fails} of 15 areas failing.</p>}
    </div>
  );
}
