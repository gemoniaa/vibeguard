import { read, rel, lineOf, lineText, finding } from "../util.js";

const RULES = [
  { rule: "NOSQL-001", severity: "CRITICAL", title: "User input is run inside a database query (NoSQL injection)",
    re: /\$where\s*:\s*(?:`[^`]*\$\{|["'][^"'\n]*["']\s*\+|[^,}\n]*\breq\.)/g, fix: "Do not use $where. Compare fields normally and check the input type." },
  { rule: "XXE-001", severity: "HIGH", title: "XML reader can be tricked into reading server files (XXE)",
    re: /\bnoent\s*:\s*true|resolve_entities\s*=\s*True|setFeature\([^)\n]*feature_external_ges\s*,\s*True/g, fix: "Turn off external entities." },
  { rule: "SSTI-001", severity: "CRITICAL", title: "User input becomes part of a page template (can run code on the server)",
    re: /render_template_string\(\s*(?:f["']|[^)\n]*(?:\+|%|\.format\())|(?:Template|compile)\(\s*req\.(?:body|query|params)/g, fix: "Keep the template fixed and pass the text as a variable." },
  { rule: "TPL-001", severity: "HIGH", title: "Page template shows data without cleaning it (XSS)", only: /\.(ejs|html|hbs|njk|jinja2?|twig|js|ts|py)$/,
    re: /<%-(?!\s*include\b)|\{\{[^}\n]*\|\s*safe\s*\}\}|\{\{\{[^}\n]+\}\}\}|\bautoescape\s*[:=]\s*(?:false|False)\b/g, fix: "Use the escaped form, such as <%= or {{ }}." },
];

export function scanTemplates(root, files) {
  const out = [];
  for (const file of files) {
    const name = rel(root, file);
    if (!/\.(js|ts|mjs|cjs|py|ejs|html|hbs|njk|jinja2?|twig)$/.test(name) || /(\.test\.|\.spec\.|(^|\/)(tests?|docs|vibeguard-tests)\/)/.test(name)) continue;
    const text = read(file);
    for (const r of RULES)
      for (const m of text.matchAll(r.re)) {
        const line = lineOf(text, m.index);
        out.push(finding({ category: "injection", rule: r.rule, severity: r.severity, title: r.title, file: name, line, snippet: lineText(text, line), fix: r.fix }));
      }
  }
  return out;
}
