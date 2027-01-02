// The rules and words both designs use live in dashboard/public, and are tested there.
declare module '*dashboard/public/legal.js' {
  export const UPDATED: string;
  export const PRIVACY: [string, string][];
  export const TERMS: [string, string][];
}
declare module '*dashboard/public/checklist.js' {
  type Finding = import('./types').Finding;
  export function autoFixable(findings: Finding[], stack?: string[]): Finding[];
  export function tally(findings: Finding[], coverage?: import('./types').Coverage): { unchecked: { name: string }[]; yours: { name: string }[] };
  export function master(findings: Finding[], options: { left: Finding[]; coverage?: import('./types').Coverage; tool?: string; fixed?: number }): string;
}
declare module '*dashboard/public/verdict.js' {
  export function verdict(summary: import('./types').Summary, areas: unknown[]): { serious: number; title: string; detail: string };
}
declare module '*dashboard/public/explain.js' {
  export const EXPLAIN: Record<string, { what: string; risk: string; fix: string }>;
}
declare module '*dashboard/public/friendly.js' {
  export function friendly(message: unknown): string;
}
