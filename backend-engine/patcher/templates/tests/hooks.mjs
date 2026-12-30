// Node module-loader hooks used only by the VibeGuard regression tests.
// - maps "@/..." to the app folder
// - swaps the real Supabase client for an in-memory mock (no network, no keys)
// - swaps "next/server" for a tiny stub
// - lets .js files with ESM syntax load without editing package.json
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

let appRoot = "";
let fallbackDir = "";
const here = path.dirname(fileURLToPath(import.meta.url));
const MOCK = pathToFileURL(path.join(here, "mock-supabase.mjs")).href;
const NEXT_STUB = pathToFileURL(path.join(here, "next-server-stub.mjs")).href;

export function initialize(data) {
  appRoot = path.resolve(data.appRoot || "");
  fallbackDir = data.fallbackDir || "";
}

export async function resolve(specifier, context, nextResolve) {
  if (specifier === "next/server") return { url: NEXT_STUB, shortCircuit: true };
  if (specifier === "@/lib/supabase") return { url: MOCK, shortCircuit: true };
  if (specifier.startsWith("@/")) {
    const base = path.join(appRoot, specifier.slice(2));
    for (const c of [base, base + ".js", base + ".mjs", path.join(base, "index.js")]) {
      if (fs.existsSync(c) && fs.statSync(c).isFile()) return { url: pathToFileURL(c).href, shortCircuit: true };
    }
  }
  try {
    return await nextResolve(specifier, context);
  } catch (e) {
    const bare = !/^(\.|\/|file:|node:|[A-Za-z]:)/.test(specifier);
    if (e.code === "ERR_MODULE_NOT_FOUND" && bare && fallbackDir) {
      return nextResolve(specifier, { ...context, parentURL: pathToFileURL(path.join(fallbackDir, "noop.js")).href });
    }
    throw e;
  }
}

export async function load(url, context, nextLoad) {
  if (url.startsWith("file:") && url.endsWith(".js") && !url.includes("/node_modules/")) {
    const file = fileURLToPath(url);
    if (file.toLowerCase().startsWith(appRoot.toLowerCase())) {
      return { format: "module", source: fs.readFileSync(file, "utf8"), shortCircuit: true };
    }
  }
  return nextLoad(url, context);
}
