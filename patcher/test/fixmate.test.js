import { test } from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildPrompt, redact, codeContext, mark, verify } from "../src/fixmate.js";

const fake = (...parts) => parts.join("");
const KEY = fake("sk_", "live_", "abcdefghij1234567890");
const finding = { id: "VG-001", rule: "SECRET-003", severity: "CRITICAL", title: "Hardcoded secret", file: "a.js", line: 3, snippet: "x", fix: "Use env." };

test("secrets never reach the prompt", (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "vg-fm-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.writeFileSync(path.join(root, "a.js"), `const password = "hunter2!";\nconst db = "postgres://admin:pa55word@host/db";\nconst k = "${KEY}";\nDB_PASSWORD=plainvalue123\n`);
  const prompt = buildPrompt({ finding, root, assistant: "cursor" });
  for (const secret of ["hunter2", "pa55word", KEY, "plainvalue123"]) assert.ok(!prompt.includes(secret), secret);
  assert.match(prompt, /Cursor/);
  assert.match(prompt, /a\.js, line 3/);
  assert.match(prompt, /leaked/);
});

test("ordinary code is kept, and files outside the project are never read", () => {
  assert.strictEqual(redact('const q = "SELECT * FROM users WHERE id=" + id;'), 'const q = "SELECT * FROM users WHERE id=" + id;');
  assert.strictEqual(codeContext(os.tmpdir(), { file: "../etc/passwd", line: 1 }), null);
  assert.strictEqual(codeContext(os.tmpdir(), { file: ".env", line: 1 }), null);
  assert.match(buildPrompt({ finding: { ...finding, file: "gone.js" }, root: os.tmpdir() }), /Do not guess/);
});

test("only a newer scan of the same project can mark it fixed", () => {
  const before = { generated_at: "2026-01-01T00:00:00Z", findings: [finding], notes: [] };
  const after = (findings, notes = []) => ({ generated_at: "2026-01-02T00:00:00Z", findings, notes });
  const rec = mark(finding, before, "p");
  assert.strictEqual(verify(rec, before, "p"), "awaiting");
  assert.strictEqual(verify(rec, after([]), "other"), "awaiting");
  assert.strictEqual(verify(rec, after([{ ...finding, line: 9 }]), "p"), "unresolved");
  assert.strictEqual(verify(rec, after([]), "p"), "resolved");
  assert.strictEqual(verify({ ...rec, rule: "SEM-001" }, after([], ["Semgrep not installed: skipped"]), "p"), "not-checked");
});
