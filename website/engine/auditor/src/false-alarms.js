// Matches that are not real problems. Each rule here is narrow on purpose: when in doubt, report.
import fs from "node:fs";
import path from "node:path";

const TEST_FILE = /(\.test\.|\.spec\.|(^|\/)(tests?|__tests__|vibeguard-tests)\/)/;
const KEEP_IN_TESTS = /^(SECRET|DEP|HIST|SUP)/; // a real key or bad package in a test file still matters
const PATTERN_LINE = /^\s*(\{\s*)?(re|regex|pattern)\s*:\s*\//; // a search pattern that names the bad code
// an empty catch is fine when the code says why
const EXPLAINED = /^[^\n]*?(catch\s*(\([^)]*\))?\s*\{\s*(\/\*[\s\S]{8,}?\*\/|\/\/[^\n]{8,}\n)\s*\}|except[^:\n]*:\s*(#[^\n]{8,}\n\s*pass|pass\s*#[^\n]{8,}))/;

export function dropFalseAlarms(root, findings) {
  const cache = new Map();
  const lines = (file) => {
    if (!cache.has(file)) {
      try { cache.set(file, fs.readFileSync(path.join(root, file), "utf8").split(/\r?\n/)); }
      catch { cache.set(file, []); /* not a file, such as a domain check */ }
    }
    return cache.get(file);
  };
  return findings.filter((f) => {
    if (TEST_FILE.test(f.file) && !KEEP_IN_TESTS.test(f.rule)) return false;
    const rest = lines(f.file).slice(f.line - 1, f.line + 4);
    if (PATTERN_LINE.test(rest[0] || "")) return false;
    if (f.rule === "LOG-001" && EXPLAINED.test(rest.join("\n"))) return false;
    return true;
  });
}
