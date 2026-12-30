const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { audit } = require("../src/auditor");

test("auditor reports mass assignment and clears it after a fix", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "vibeguard-audit-"));
  const sourceDirectory = path.join(root, "src");
  await fs.mkdir(sourceDirectory);
  const profilePath = path.join(sourceDirectory, "profile.js");

  try {
    await fs.writeFile(
      profilePath,
      "function updateProfile(user, input) { return { ...user, ...input }; }\n",
    );
    const vulnerable = await audit(root);
    assert.equal(vulnerable.findings.length, 1);
    assert.equal(vulnerable.findings[0].severity, "high");

    await fs.writeFile(
      profilePath,
      "function updateProfile(user, input) { return { ...user, displayName: input.displayName }; }\n",
    );
    const fixed = await audit(root);
    assert.equal(fixed.findings.length, 0);
    assert.equal(fixed.score, 100);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test("auditor scans project source but skips dependency folders", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "vibeguard-audit-"));
  const routeDirectory = path.join(root, "app", "api");
  const dependencyDirectory = path.join(root, "node_modules", "fixture");
  await fs.mkdir(routeDirectory, { recursive: true });
  await fs.mkdir(dependencyDirectory, { recursive: true });

  try {
    await fs.writeFile(
      path.join(routeDirectory, "route.js"),
      "function update(user, body) { return { ...user, ...body }; }\n",
    );
    await fs.writeFile(
      path.join(dependencyDirectory, "bad.js"),
      "function update(user, body) { return { ...user, ...body }; }\n",
    );

    const result = await audit(root);
    assert.equal(result.scannedFiles, 1);
    assert.equal(result.findings.length, 1);
    assert.equal(result.findings[0].file, "app/api/route.js");
    assert.equal(result.findings[0].fixAvailable, false);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});
