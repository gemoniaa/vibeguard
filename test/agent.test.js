const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { patchAndVerify } = require("../src/agent");

test("verified local template fixes a supported selected project", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "vibeguard-agent-"));
  const fixture = path.join(__dirname, "..", "demo-app");

  try {
    await fs.mkdir(path.join(root, "src"));
    await fs.mkdir(path.join(root, "test"));
    await fs.copyFile(path.join(fixture, "src", "profile.js"), path.join(root, "src", "profile.js"));
    await fs.copyFile(path.join(fixture, "test", "security.test.js"), path.join(root, "test", "security.test.js"));

    const result = await patchAndVerify(root, { useOllama: false });

    assert.equal(result.status, "verified");
    assert.equal(result.mode, "verified-template");
    assert.equal(result.tests.passed, true);
    assert.equal(result.findings.length, 0);
    assert.match(result.receipt.after, /allowedFields/);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});
