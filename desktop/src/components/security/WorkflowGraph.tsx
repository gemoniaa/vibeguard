import { Check, LoaderCircle, Circle, AlertTriangle } from 'lucide-react';

export type NodeState = 'waiting' | 'active' | 'done' | 'failed';
export interface WfNode { id: string; label: string; detail: string; state: NodeState }
/** Connected nodes driven by real workflow events; also the accessible step timeline. */
export function WorkflowGraph({ nodes, label }: { nodes: WfNode[]; label: string }) {
  return (
    <ol className="graph" aria-label={label}>
      {nodes.map((n, i) => {
        const Icon = n.state === 'done' ? Check : n.state === 'active' ? LoaderCircle : n.state === 'failed' ? AlertTriangle : Circle;
        return (
          <li key={n.id} className={`node node-${n.state}`} aria-current={n.state === 'active' ? 'step' : undefined}>
            <span className="node-dot"><Icon size={14} aria-hidden /></span>
            <span className="node-text"><strong>{n.label}</strong><small>{n.detail}</small></span>
            <span className="mono node-state">{String(i + 1).padStart(2, '0')} {n.state}</span>
          </li>
        );
      })}
    </ol>
  );
}
