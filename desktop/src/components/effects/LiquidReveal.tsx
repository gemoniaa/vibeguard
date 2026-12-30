import { useState, type PointerEvent, type ReactNode } from 'react';

/** Pointer "lens" with a distorted edge reveals a second layer. Keyboard users get a toggle. */
export function LiquidReveal({ front, hidden }: { front: ReactNode; hidden: ReactNode }) {
  const [all, setAll] = useState(false);
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty('--x', `${e.clientX - r.left}px`);
    e.currentTarget.style.setProperty('--y', `${e.clientY - r.top}px`);
  };
  return (
    <div className={`liquid ${all ? 'show-all' : ''}`} onPointerMove={move} onPointerLeave={(e) => { e.currentTarget.style.setProperty('--x', '-400px'); }}>
      <svg width="0" height="0" aria-hidden><filter id="liquid"><feTurbulence baseFrequency="0.015" numOctaves="2" seed="4" /><feDisplacementMap in="SourceGraphic" scale="7" /></filter></svg>
      <div className="liquid-front">{front}</div>
      <div className="liquid-hidden" aria-hidden={!all}>{hidden}</div>
      <button type="button" className="btn btn-quiet liquid-toggle" aria-pressed={all} onClick={() => setAll(!all)}>{all ? 'Hide exposed paths' : 'Show exposed paths'}</button>
    </div>
  );
}
