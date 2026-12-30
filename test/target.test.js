const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { resolveProjectFolder } = require("../src/target");

test("target selection accepts a local JavaScript project folder", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "vibeguard-target-"));

  try {
    await fs.writeFile(path.join(root, "package.json"), '{"name":"fixture"}');
    assert.equal(await resolveProjectFolder(root), await fs.realpath(root));
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test("target selection rejects folders without a package manifest", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "vibeguard-target-"));

  try {
    await assert.rejects(
      resolveProjectFolder(root),
      /containing package\.json/,
    );
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});
