const fs = require("node:fs/promises");
const path = require("node:path");

async function resolveProjectFolder(folderPath) {
  if (typeof folderPath !== "string" || folderPath.trim() === "") {
    throw new Error("Enter the full path to a local project folder.");
  }

  const requestedPath = folderPath.trim();
  if (!path.isAbsolute(requestedPath)) {
    throw new Error("Use an absolute path to the project folder.");
  }

  let projectRoot;
  try {
    projectRoot = await fs.realpath(requestedPath);
  } catch (error) {
    if (error.code === "ENOENT") {
      throw new Error("That project folder does not exist.");
    }
    throw error;
  }

  const projectStat = await fs.stat(projectRoot);
  if (!projectStat.isDirectory() || path.dirname(projectRoot) === projectRoot) {
    throw new Error("Choose a project folder, not a file or filesystem root.");
  }

  const packagePath = path.join(projectRoot, "package.json");
  let packageStat;
  try {
    packageStat = await fs.lstat(packagePath);
  } catch (error) {
    if (error.code === "ENOENT") {
      throw new Error("Choose a JavaScript project folder containing package.json.");
    }
    throw error;
  }

  if (!packageStat.isFile() || packageStat.isSymbolicLink()) {
    throw new Error("The project's package.json must be a regular file.");
  }

  return projectRoot;
}

module.exports = { resolveProjectFolder };
