import path from "node:path";
import { read } from "./util.js";

const DEPS = {
  next: "Next.js", react: "React", vue: "Vue", svelte: "Svelte", "@angular/core": "Angular",
  express: "Express", fastify: "Fastify", hono: "Hono",
  "@supabase/supabase-js": "Supabase", firebase: "Firebase", "firebase-admin": "Firebase",
  mongoose: "MongoDB", mongodb: "MongoDB", "@prisma/client": "Prisma", stripe: "Stripe", razorpay: "Razorpay",
};
const PY = { flask: "Flask", fastapi: "FastAPI", django: "Django" };
// Languages we can see but do not check yet. Reported so nobody assumes they are safe.
const UNCHECKED = { ".php": "PHP", ".rb": "Ruby", ".go": "Go", ".java": "Java", ".cs": "C#", ".dart": "Dart", ".kt": "Kotlin", ".swift": "Swift", ".rs": "Rust" };

const SERVER_DEPS = ["next", "react", "vue", "svelte", "@angular/core", "express", "fastify", "hono", "koa", "@nestjs/core", "nuxt", "astro", "vite"];
const HOSTING = /^(next\.config\.\w+|vercel\.json|netlify\.toml|_headers)$/;
const NOT_A_SITE = /(^|\/)(target|build|reports?|coverage|tests?|cypress|fixtures|docs?|node_modules)\//i;

/** True when the project serves a website or API. Test-automation and library projects do not. */
export function servesWeb(root, files) {
  return files.some((f) => {
    const r = path.relative(root, f).split(path.sep).join("/");
    const base = path.basename(f);
    if (HOSTING.test(base)) return true;
    if (/\.(html|php|ejs|hbs|jsx|tsx|vue|svelte)$/.test(base)) return !NOT_A_SITE.test(r);
    if (base === "package.json") {
      try { return SERVER_DEPS.some((d) => JSON.parse(read(f)).dependencies?.[d]); } catch { return false; }
    }
    if (base === "requirements.txt" || base === "pyproject.toml") return /flask|fastapi|django/i.test(read(f));
    if (/\.(js|mjs|cjs|ts)$/.test(base)) return !NOT_A_SITE.test(r) && /\bcreateServer\s*\(/.test(read(f));
    if (base.endsWith(".py")) return /^\s*(from|import)\s+(flask|fastapi|django|http\.server)\b/m.test(read(f));
    return false;
  });
}

/** Work out what a project is built with. Deterministic: reads manifests and file names only. */
export function detectStack(files) {
  const found = new Set();
  const unchecked = new Set();
  for (const f of files) {
    const base = path.basename(f);
    const ext = path.extname(f);
    if (base === "package.json") {
      try {
        const p = JSON.parse(read(f));
        for (const d of Object.keys({ ...p.dependencies, ...p.devDependencies })) if (DEPS[d]) found.add(DEPS[d]);
      } catch { /* unreadable manifest: ignore */ }
    }
    if (base === "requirements.txt" || base === "pyproject.toml") {
      const t = read(f).toLowerCase();
      for (const [k, v] of Object.entries(PY)) if (t.includes(k)) found.add(v);
    }
    if (ext === ".html") {
      found.add("HTML");
      if (/supabase/i.test(read(f))) found.add("Supabase");
    }
    if (ext === ".sql") found.add("SQL");
    if (ext === ".py") found.add("Python");
    if (UNCHECKED[ext]) unchecked.add(UNCHECKED[ext]);
  }
  return { detected: [...found].sort(), not_checked: [...unchecked].sort() };
}
