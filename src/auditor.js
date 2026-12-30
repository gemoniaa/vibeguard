const fs = require("node:fs/promises");
const path = require("node:path");

const PROFILE_FILE = "src/profile.js";
const SECURITY_TEST_FILE = "test/security.test.js";
const SKIPPED_DIRECTORIES = new Set([
  ".git",
  ".next",
  ".turbo",
  "build",
  "coverage",
  "dist",
  "node_modules",
]);
const SOURCE_EXTENSIONS = new Set([".cjs", ".js", ".mjs"]);
const MASS_ASSIGNMENT_PATTERN = /\.\.\.\s*(?:input|body|req\.body)\s*\}?/;
const SUPPORTED_PROFILE_PATTERN =
  /^\s*function updateProfile\(currentUser,\s*input\)\s*\{\s*return\s*\{\s*\.\.\.currentUser,\s*\.\.\.input\s*\};\s*\}\s*module\.exports\s*=\s*\{\s*updateProfile\s*\};\s*$/s;
const MAX_SOURCE_FILES = 2_000;

async function listSourceFiles(root) {
  const files = [];
  const pending = [root];

  while (pending.length > 0) {
    const directory = pending.pop();
    const entries = await fs.readdir(directory, { withFileTypes: true });

    for (const entry of entries) {
      if (entry.isSymbolicLink()) {
        continue;
      }

      const filePath = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        if (!SKIPPED_DIRECTORIES.has(entry.name)) {
          pending.push(filePath);
        }
      } else if (entry.isFile() && SOURCE_EXTENSIONS.has(path.extname(entry.name))) {
        files.push(filePath);
        if (files.length > MAX_SOURCE_FILES) {
          throw new Error(`The project contains more than ${MAX_SOURCE_FILES} JavaScript files; narrow the selected folder.`);
        }
      }
    }
  }

  return files;
}

async function isSupportedPatchTarget(root) {
  const sourcePath = path.join(root, PROFILE_FILE);
  const testPath = path.join(root, SECURITY_TEST_FILE);
  try {
    const [sourceStat, testStat] = await Promise.all([
      fs.lstat(sourcePath),
      fs.lstat(testPath),
    ]);
    if (!sourceStat.isFile() || sourceStat.isSymbolicLink() ||
      !testStat.isFile() || testStat.isSymbolicLink()) {
      return false;
    }

    const [source, securityTest] = await Promise.all([
      fs.readFile(sourcePath, "utf8"),
      fs.readFile(testPath, "utf8"),
    ]);
    return SUPPORTED_PROFILE_PATTERN.test(source) &&
      securityTest.includes('test("users can update their display name"') &&
      securityTest.includes('test("users cannot assign themselves privileged fields"') &&
      securityTest.includes('assert.equal(updated.role, "user")');
  } catch (error) {
    if (error.code === "ENOENT") {
      return false;
    }
    throw error;
  }
}

async function audit(projectRoot) {
  const sourceFiles = await listSourceFiles(projectRoot);
  const patchSupported = await isSupportedPatchTarget(projectRoot);
  const findings = [];

  for (const filePath of sourceFiles) {
    const source = await fs.readFile(filePath, "utf8");
    const lines = source.split(/\r?\n/);
    const relativeFile = path.relative(projectRoot, filePath).replaceAll(path.sep, "/");

    lines.forEach((line, index) => {
      if (MASS_ASSIGNMENT_PATTERN.test(line)) {
        const supported = patchSupported && relativeFile === PROFILE_FILE;
        findings.push({
          id: `mass-assignment:${relativeFile}:${index + 1}`,
          title: "Profile update accepts privileged fields",
          severity: "high",
          category: "Mass assignment",
          file: relativeFile,
          line: index + 1,
          evidence: "User-supplied update fields are merged into a record.",
          fixAvailable: supported,
        });
      }
    });
  }

  const canPatch = findings.length === 1 &&
    findings[0].file === PROFILE_FILE &&
    patchSupported;
  for (const finding of findings) {
    finding.fixAvailable = canPatch;
  }

  return {
    target: path.basename(projectRoot),
    patchSupported,
    scannedFiles: sourceFiles.length,
    findings,
    score: Math.max(0, 100 - findings.length * 25),
    scannedAt: new Date().toISOString(),
  };
}

module.exports = { audit, isSupportedPatchTarget, listSourceFiles };
