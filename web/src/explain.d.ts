declare module '*/dashboard/public/explain.js' {
  export const GLOSSARY: Record<string, string>;
  export const EXPLAIN: Record<string, { what: string; risk: string; fix: string }>;
}
