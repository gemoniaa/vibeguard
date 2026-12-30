const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { audit } = require("./src/auditor");
const { getOllamaStatus, patchAndVerify } = require("./src/agent");
const { resolveProjectFolder } = require("./src/target");

const ROOT = __dirname;
const DEMO_ROOT = path.join(ROOT, "demo-app");
const PUBLIC_ROOT = path.join(ROOT, "dashboard", "public");
const PORT = Number(process.env.PORT || 4173);
let targetRoot = DEMO_ROOT;
let patchRunning = false;

const mimeTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
};

function sendJson(response, status, value) {
  response.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(value));
}

function serveStatic(request, response) {
  const requestPath = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
  const relativePath = requestPath === "/" ? "index.html" : requestPath.slice(1);
  const filePath = path.resolve(PUBLIC_ROOT, relativePath);

  if (!filePath.startsWith(PUBLIC_ROOT + path.sep)) {
    response.writeHead(403);
    response.end("Forbidden");
    return;
  }

  fs.readFile(filePath, (error, content) => {
    if (error) {
      response.writeHead(error.code === "ENOENT" ? 404 : 500);
      response.end(error.code === "ENOENT" ? "Not found" : "Unable to read file");
      return;
    }

    response.writeHead(200, {
      "content-type": mimeTypes[path.extname(filePath)] || "application/octet-stream",
      "x-content-type-options": "nosniff",
      "x-frame-options": "DENY",
      "referrer-policy": "no-referrer",
    });
    response.end(content);
  });
}

function readJson(request) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let length = 0;
    let tooLarge = false;

    request.on("data", (chunk) => {
      length += chunk.length;
      if (length > 16_384) {
        tooLarge = true;
        chunks.length = 0;
        request.resume();
      } else if (!tooLarge) {
        chunks.push(chunk);
      }
    });
    request.on("end", () => {
      if (tooLarge) {
        reject(new Error("Request body is too large."));
        return;
      }

      try {
        const body = Buffer.concat(chunks).toString("utf8");
        resolve(body ? JSON.parse(body) : {});
      } catch {
        reject(new Error("Request body must be valid JSON."));
      }
    });
    request.on("error", reject);
  });
}

async function handleApi(request, response, pathname) {
  if (request.method === "GET" && pathname === "/api/status") {
    const ollama = await getOllamaStatus();
    return sendJson(response, 200, {
      targetName: path.basename(targetRoot),
      targetPath: targetRoot,
      ollama,
    });
  }

  if (request.method === "GET" && pathname === "/api/audit") {
    const result = await audit(targetRoot);
    result.targetPath = targetRoot;
    return sendJson(response, 200, result);
  }

  if (request.method === "POST" && pathname === "/api/target") {
    if (patchRunning) {
      return sendJson(response, 409, { error: "Wait for the current patch run to finish." });
    }

    let body;
    try {
      body = await readJson(request);
    } catch (error) {
      return sendJson(response, 400, { error: error.message });
    }

    try {
      const selectedRoot = await resolveProjectFolder(body.path);
      const result = await audit(selectedRoot);
      if (result.scannedFiles === 0) {
        return sendJson(response, 400, {
          error: "No JavaScript source files were found in that project folder.",
        });
      }
      targetRoot = selectedRoot;
      result.targetPath = targetRoot;
      return sendJson(response, 200, result);
    } catch (error) {
      return sendJson(response, 400, { error: error.message });
    }
  }

  if (request.method === "POST" && pathname === "/api/patch") {
    if (patchRunning) {
      return sendJson(response, 409, { error: "A patch run is already in progress." });
    }

    let body;
    try {
      body = await readJson(request);
    } catch (error) {
      return sendJson(response, 400, { error: error.message });
    }
    if (body.useOllama !== undefined && typeof body.useOllama !== "boolean") {
      return sendJson(response, 400, { error: "useOllama must be true or false." });
    }

    patchRunning = true;
    try {
      const result = await patchAndVerify(targetRoot, {
        useOllama: body.useOllama !== false,
      });
      result.target = path.basename(targetRoot);
      result.targetPath = targetRoot;
      return sendJson(response, 200, result);
    } catch (error) {
      console.error("Patch run failed:", error);
      return sendJson(response, 500, { error: error.message || "Patch run failed." });
    } finally {
      patchRunning = false;
    }
  }

  return sendJson(response, 404, { error: "API route not found." });
}

const server = http.createServer(async (request, response) => {
  const pathname = new URL(request.url, "http://localhost").pathname;
  const allowedHosts = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`]);
  const host = request.headers.host;
  const origin = request.headers.origin;

  try {
    if (!allowedHosts.has(host) || (origin && origin !== `http://${host}`)) {
      response.writeHead(403);
      response.end("Local VibeGuard requests only.");
      return;
    }

    if (pathname.startsWith("/api/")) {
      if (request.method === "POST" && request.headers["x-vibeguard-action"] !== "user-action") {
        return sendJson(response, 403, { error: "This action must be initiated from the VibeGuard dashboard." });
      }
      await handleApi(request, response, pathname);
      return;
    }

    if (request.method !== "GET") {
      response.writeHead(405, { allow: "GET" });
      response.end("Method not allowed");
      return;
    }

    serveStatic(request, response);
  } catch (error) {
    console.error("Request failed:", error);
    if (!response.headersSent) {
      sendJson(response, 500, { error: error.message || "Request failed." });
    }
  }
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`VibeGuard is running at http://127.0.0.1:${PORT}`);
});
