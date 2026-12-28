// What this run could really check. A check that did not run must never show as passed.
import path from "node:path";
import { read, rel } from "./util.js";

const CODE = /\.(js|jsx|ts|tsx|mjs|cjs|py|html|sql)$/;

/** True only if every list of outside packages in the project could be checked. */
function packagesCovered(root, files, notes) {
  if (notes.some((n) => /(Dependencies|packages) NOT checked/i.test(n))) return false;
  const has = new Set(files.map((f) => rel(root, f)));
  const near = (name, locks) => {
    for (let dir = path.posix.dirname(name); ; dir = path.posix.dirname(dir)) {
      if (locks.some((l) => has.has(path.posix.join(dir, l)))) return true;
      if (dir === ".") return false;
    }
  };
  for (const file of files) {
    const name = rel(root, file), base = path.basename(file);
    if (base === "package.json") {
      let json;
      try { json = JSON.parse(read(file)); } catch { return false; }
      const count = Object.keys({ ...json.dependencies, ...json.devDependencies }).length;
      if (count && !near(name, ["package-lock.json"])) return false;
    }
    if ((base === "pyproject.toml" || base === "Pipfile") && !near(name, ["poetry.lock", "uv.lock"])) return false;
    if (/^requirements[\w.-]*\.txt$/.test(base) && read(file).split("\n").some((l) => /^\s*[A-Za-z]/.test(l) && !l.includes("=="))) return false;
  }
  return true;
}

const DATABASE = /@supabase\/|supabase\.co\b|from\s+["']firebase|firebaseConfig/;
const RULE_FILE = /\.sql$|(^|\/)(firestore|storage)\.rules$|database\.rules\.json$/;

/** A hosted database is protected by its rules. Without them in the project, they were not checked. */
function rulesVisible(root, files) {
  if (files.some((f) => RULE_FILE.test(rel(root, f)))) return true;
  return !files.some((f) => /\.(js|jsx|ts|tsx|mjs|cjs|html)$/.test(f) && DATABASE.test(read(f)));
}

export function coverage(root, files, { passiveOnly, deps, stack, notes, design }) {
  return {
    code: !passiveOnly && !stack.not_checked.length && files.some((f) => CODE.test(f)),
    history: !notes.some((n) => /Old commits NOT checked/i.test(n)),
    packages: !passiveOnly && deps && packagesCovered(root, files, notes),
    design,
    rules: rulesVisible(root, files),
  };
}
