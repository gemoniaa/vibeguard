import { read, rel, lineOf, lineText, stripJsComments, finding } from "../util.js";

const CAT = "access-control-secrets";

/** Dangerous settings: Firebase rules and CORS that trusts any website with the user's login. */
export function scanConfig(root, files) {
  const out = [];
  for (const file of files) {
    const name = rel(root, file);
    if (/(\.test\.|\.spec\.|(^|\/)(tests?|vibeguard-tests)\/)/.test(name)) continue;
    const firestore = /\.rules$/.test(name), realtime = /(^|\/)database\.rules\.json$/.test(name);
    if (!firestore && !realtime && !/\.(js|ts|mjs|cjs|jsx|tsx|py)$/.test(name)) continue;
    const raw = read(file);
    const text = name.endsWith(".py") || realtime ? raw : stripJsComments(raw);
    const add = (index, rule, severity, title, fix) => {
      const line = lineOf(text, index);
      out.push(finding({ category: CAT, rule, severity, title, file: name, line, snippet: lineText(raw, line), fix }));
    };

    if (realtime) {
      for (const m of text.matchAll(/"\.(read|write)"\s*:\s*(?:true|"true")/g))
        add(m.index, "FB-001", m[1] === "write" ? "CRITICAL" : "HIGH", `Firebase lets anyone ${m[1]} your database`, "Allow only the logged-in owner of the data.");
    } else if (firestore) {
      for (const m of text.matchAll(/allow\s+([\w,\s]+?)\s*(?::\s*if\s+([^;]+))?;/g)) {
        const writes = /write|create|update|delete/.test(m[1]), cond = (m[2] || "true").trim();
        if (cond === "true" || /^request\.time\s*</.test(cond))
          add(m.index, "FB-001", writes ? "CRITICAL" : "HIGH", `Firebase lets anyone ${writes ? "change" : "read"} this data`, "Allow only the logged-in owner of the data.");
        else if (writes && /^request\.auth\s*!=\s*null$/.test(cond))
          add(m.index, "FB-002", "MEDIUM", "Any logged-in user can change other users' data", "Also check that request.auth.uid matches the owner.");
      }
    } else {
      const bad = /origin\s*:\s*true\b[^}]*credentials\s*:\s*true|credentials\s*:\s*true\b[^}]*origin\s*:\s*true|Access-Control-Allow-Origin["']\s*[,:]\s*(?:req|request)\.headers|CORS\(\s*app\s*,\s*supports_credentials\s*=\s*True\s*\)|allow_origin_regex\s*=\s*["']\.\*["']/g;
      for (const m of text.matchAll(bad))
        add(m.index, "CORS-002", "HIGH", "Any website can make requests using your user's login", "List the exact websites that are allowed.");
    }
  }
  return out;
}
