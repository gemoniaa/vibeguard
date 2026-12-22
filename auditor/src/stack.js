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
