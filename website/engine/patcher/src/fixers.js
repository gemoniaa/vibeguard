import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { generateRlsMigration } from "./sqlgen.js";

const here = path.dirname(fileURLToPath(import.meta.url));
export const TEMPLATES = path.resolve(here, "../templates");
const tpl = (p) => fs.readFileSync(path.join(TEMPLATES, p), "utf8");

const SKIP = new Set(["node_modules", ".next", ".git", "vibeguard-tests"]);
const TEXT_EXT = new Set([".js", ".jsx", ".ts", ".tsx", ".mjs", ".json", ".md", ".sql", ".yml", ".yaml", ".example", ""]);

function walk(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const p = path.join(dir, e.name);
    e.isDirectory() ? out.push(...walk(p)) : out.push(p);
  }
  return out;
}

// Known-good templates for route shapes we recognise (the demo app).
const ROUTE_TEMPLATES = [
  { re: /app\/api\/profile\/route\.js$/, file: "routes/profile.route.js" },
  { re: /app\/api\/invoices\/\[id\]\/route\.js$/, file: "routes/invoice.route.js" },
  { re: /app\/api\/checkout\/route\.js$/, file: "routes/checkout.route.js" },
];

/** 1. Rename secrets exposed through public env prefixes. */
function fixEnvRename(ctx) {
  const vars = new Set();
  for (const f of ctx.findings.filter((x) => x.rule === "SECRET-001")) {
    const m = f.title.match(/\b((?:NEXT_PUBLIC_|VITE_|REACT_APP_|PUBLIC_)[A-Z0-9_]+)\b/);
    if (m) vars.add(m[1]);
  }
  for (const v of vars) {
    const safe = v.replace(/^(NEXT_PUBLIC_|VITE_|REACT_APP_|PUBLIC_)/, "");
    for (const file of walk(ctx.dir)) {
      const base = path.basename(file);
      if (!TEXT_EXT.has(path.extname(file)) && !base.startsWith(".env")) continue;
      const text = fs.readFileSync(file, "utf8");
      if (text.includes(v)) fs.writeFileSync(file, text.split(v).join(safe));
    }
    ctx.renamedVars.push(v);
  }
}

/** 2. Supabase RLS migration. */
function fixSql(ctx) {
  if (!ctx.findings.some((f) => f.rule.startsWith("RLS-"))) return;
  const sqlFiles = walk(ctx.dir).filter((f) => f.endsWith(".sql"));
  const result = generateRlsMigration(sqlFiles.map((f) => fs.readFileSync(f, "utf8")));
  if (!result) return;
  const dir = sqlFiles.length ? path.dirname(sqlFiles[0]) : path.join(ctx.dir, "supabase");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "02_vibeguard_rls.sql"), result.sql);
  ctx.rlsTables.push(...result.tables);
}

/** 3. API routes: AI first (if enabled, with feedback from the last turn), verified template as the safe fallback. */
async function fixRoutes(ctx) {
  const files = [...new Set(ctx.findings.filter((f) => /^(API|PAY)-/.test(f.rule) && /app\/api\//.test(f.file)).map((f) => f.file))];
  for (const rel of files) {
    const abs = path.join(ctx.dir, rel);
    const source = fs.readFileSync(abs, "utf8");
    const mine = ctx.findings.filter((f) => f.file === rel);
    const template = ROUTE_TEMPLATES.find((t) => t.re.test(rel));
    let next = null;

    if (ctx.mode === "ai") {
      const cached = ctx.aiCache.get(rel);
      // only re-ask the AI for files implicated by the last errors (reprompt === null means all)
      const redo = !cached || !ctx.reprompt || ctx.reprompt.has(rel);
      try {
        if (redo) {
          next = await ctx.generate({ file: rel, source, findings: mine, feedback: ctx.feedback, previous: cached });
          ctx.aiCache.set(rel, next);
          ctx.notes.push(`${rel}: ${cached ? "revised by AI using the error output" : "written by AI"}`);
        } else {
          next = cached;
          ctx.notes.push(`${rel}: kept previous AI version (not implicated)`);
        }
        ctx.aiFiles.add(rel);
      } catch (e) {
        if (e.fatal) throw e; // bad key / model: stop the AI loop
        ctx.notes.push(`${rel}: AI output failed or was rejected (${e.message.slice(0, 90)}), template used for this file`);
      }
    }
    if (!next && template) {
      next = tpl(template.file);
      if (ctx.mode !== "ai") ctx.notes.push(`${rel}: patched from verified template`);
    }
    if (!next) {
      ctx.notes.push(`${rel}: NO template for this route. Re-run with --ai (needs GEMINI_API_KEY).`);
      continue;
    }
    fs.writeFileSync(abs, next);
    ctx.usesZod = true;
  }
}

/** 4. Security headers in next.config.* */
function fixNextConfig(ctx) {
  if (!ctx.findings.some((f) => f.rule === "EDGE-001")) return;
  const rel = walk(ctx.dir).map((f) => path.relative(ctx.dir, f)).find((f) => /^next\.config\.(js|mjs|cjs)$/.test(f));
  if (!rel) return void ctx.notes.push("next.config not found: add security headers manually");
  const abs = path.join(ctx.dir, rel);
  let text = fs.readFileSync(abs, "utf8");
  if (!/const nextConfig\s*=\s*\{/.test(text)) return void ctx.notes.push(`${rel}: unfamiliar shape, add headers manually`);

  const block = `const isDev = process.env.NODE_ENV !== "production";
const securityHeaders = [
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      \`script-src 'self' 'unsafe-inline'\${isDev ? " 'unsafe-eval'" : ""}\`,
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https:",
      "font-src 'self' data:",
      "connect-src 'self' https://*.supabase.co wss://*.supabase.co",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join("; "),
  },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
];

`;
  text = text.replace(/(\/\*\*[\s\S]*?\*\/\s*)?(\/\/[^\n]*\n)*\s*const nextConfig\s*=\s*\{/, (m) => block + m);
  text = text.replace(/const nextConfig\s*=\s*\{/, `const nextConfig = {\n  poweredByHeader: false,\n  async headers() {\n    return [{ source: "/(.*)", headers: securityHeaders }];\n  },`);
  fs.writeFileSync(abs, text);
}

/** 5. Rate limiting middleware. */
function fixMiddleware(ctx) {
  if (!ctx.findings.some((f) => f.rule === "RATE-001")) return;
  const exists = ["middleware.js", "middleware.ts", "src/middleware.js", "src/middleware.ts"].some((p) => fs.existsSync(path.join(ctx.dir, p)));
  if (exists) return void ctx.notes.push("middleware already exists: merge the rate limiter manually (see patcher/templates/middleware.js)");
  fs.writeFileSync(path.join(ctx.dir, "middleware.js"), tpl("middleware.js"));
}

/** 6. zod dependency when new code uses it. */
function fixPackageJson(ctx) {
  if (!ctx.usesZod) return;
  const p = path.join(ctx.dir, "package.json");
  const pkg = JSON.parse(fs.readFileSync(p, "utf8"));
  pkg.dependencies = { ...pkg.dependencies, zod: pkg.dependencies?.zod || "^3.23.8" };
  fs.writeFileSync(p, JSON.stringify(pkg, null, 2) + "\n");
}

export async function applyFixes(ctx) {
  Object.assign(ctx, { renamedVars: [], rlsTables: [], notes: [], usesZod: false });
  ctx.aiFiles ||= new Set();
  ctx.aiCache ||= new Map();
  fixEnvRename(ctx);
  fixSql(ctx);
  await fixRoutes(ctx);
  fixNextConfig(ctx);
  fixMiddleware(ctx);
  fixPackageJson(ctx);
}

/** Permanent regression suite + CI workflow. Returns the CI file (repo-relative path -> content). */
export function installHarness(dir) {
  fs.cpSync(path.join(TEMPLATES, "tests"), path.join(dir, "vibeguard-tests"), { recursive: true });
}

/** Every file the PR must contain: the fixes, the test harness CI runs, and the workflow. */
export function buildPrFiles({ changes, appDir, workflow = true }) {
  const prefix = appDir === "." ? "" : appDir.replace(/\/$/, "") + "/";
  const dir = path.join(TEMPLATES, "tests");
  const harness = fs.readdirSync(dir).sort().map((n) => ({ path: `${prefix}vibeguard-tests/${n}`, content: fs.readFileSync(path.join(dir, n), "utf8") }));
  return [
    ...changes.filter((c) => !c.path.startsWith("vibeguard-tests/")).map((c) => ({ path: prefix + c.path, content: c.after })),
    ...harness,
    // the Actions token is not allowed to write workflow files
    ...(workflow ? [{ path: ".github/workflows/vibeguard-ci.yml", content: ciWorkflow(appDir) }] : []),
  ];
}

export function ciWorkflow(appDirInRepo) {
  return tpl("ci/vibeguard-ci.yml").replace("__APP_DIR__", appDirInRepo || ".");
}
