const fs = require("node:fs/promises");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { audit } = require("./auditor");

const TARGET_FILE = path.join("src", "profile.js");
const TEST_FILE = path.join("test", "security.test.js");
const MAX_TURNS = 3;
const MODEL = process.env.VIBEGUARD_MODEL || "qwen2.5-coder:3b";

const VERIFIED_TEMPLATE = `function updateProfile(currentUser, input) {
  const allowedFields = ["displayName", "avatarUrl"];
  const updates = {};

  for (const field of allowedFields) {
    if (Object.hasOwn(input, field)) {
      updates[field] = input[field];
    }
  }

  return { ...currentUser, ...updates };
}

module.exports = { updateProfile };
`;

function runSecurityTests(demoRoot) {
  const result = spawnSync(
    process.execPath,
    ["--test", TEST_FILE.replaceAll(path.sep, "/")],
    { cwd: demoRoot, encoding: "utf8", timeout: 15_000, windowsHide: true },
  );
  return {
    passed: result.status === 0,
    output: `${result.stdout || ""}${result.stderr || ""}`.trim(),
    error: result.error ? result.error.message : null,
  };
}

async function safeDemoFile(demoRoot, relativePath) {
  const resolvedRoot = path.resolve(demoRoot);
  const resolvedPath = path.resolve(resolvedRoot, relativePath);
  if (!resolvedPath.startsWith(resolvedRoot + path.sep)) {
    throw new Error("Agent file access is outside the demo app.");
  }

  const relative = path.relative(resolvedRoot, resolvedPath);
  let current = resolvedRoot;
  for (const segment of relative.split(path.sep)) {
    current = path.join(current, segment);
    const stat = await fs.lstat(current);
    if (stat.isSymbolicLink()) {
      throw new Error("Agent file access cannot follow symbolic links.");
    }
  }

  return resolvedPath;
}

async function readAgentFile(demoRoot, relativePath) {
  const normalized = relativePath.replaceAll("\\", "/");
  if (![TARGET_FILE.replaceAll(path.sep, "/"), TEST_FILE.replaceAll(path.sep, "/")].includes(normalized)) {
    throw new Error("Agent may only read the profile implementation and its security test.");
  }
  return fs.readFile(await safeDemoFile(demoRoot, normalized), "utf8");
}

async function writeAgentFile(demoRoot, relativePath, content) {
  const normalized = relativePath.replaceAll("\\", "/");
  if (normalized !== TARGET_FILE.replaceAll(path.sep, "/")) {
    throw new Error("Agent may only edit the profile implementation.");
  }
  if (typeof content !== "string" || content.length > 20_000) {
    throw new Error("Agent file content is invalid or too large.");
  }
  await fs.writeFile(await safeDemoFile(demoRoot, normalized), content, "utf8");
  return "Updated src/profile.js.";
}

async function callOllama(messages, tools) {
  const response = await fetch("http://127.0.0.1:11434/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ model: MODEL, messages, tools, stream: false }),
    signal: AbortSignal.timeout(90_000),
  });
  if (!response.ok) {
    throw new Error(`Ollama returned HTTP ${response.status}.`);
  }
  const result = await response.json();
  if (!result.message) {
    throw new Error("Ollama returned an empty response.");
  }
  return result.message;
}

async function getOllamaStatus() {
  try {
    const response = await fetch("http://127.0.0.1:11434/api/tags", {
      signal: AbortSignal.timeout(1_500),
    });
    if (!response.ok) {
      return { running: true, model: MODEL, modelInstalled: false, error: `HTTP ${response.status}` };
    }

    const result = await response.json();
    const models = Array.isArray(result.models) ? result.models : [];
    return {
      running: true,
      model: MODEL,
      modelInstalled: models.some((item) => item.name === MODEL || item.model === MODEL),
      error: null,
    };
  } catch (error) {
    return {
      running: false,
      model: MODEL,
      modelInstalled: false,
      error: error.name === "TimeoutError" ? "Ollama status check timed out." : error.message,
    };
  }
}

async function runLocalAgent(demoRoot) {
  const tools = [
    {
      type: "function",
      function: {
        name: "read_file",
        description: "Read the profile implementation or its fixed security test.",
        parameters: {
          type: "object",
          properties: { path: { type: "string" } },
          required: ["path"],
        },
      },
    },
    {
      type: "function",
      function: {
        name: "write_file",
        description: "Write a secure implementation to src/profile.js only.",
        parameters: {
          type: "object",
          properties: {
            path: { type: "string" },
            content: { type: "string" },
          },
          required: ["path", "content"],
        },
      },
    },
    {
      type: "function",
      function: {
        name: "run_tests",
        description: "Run the fixed profile security and normal-user tests.",
        parameters: { type: "object", properties: {} },
      },
    },
  ];

  const messages = [
    {
      role: "system",
      content: [
        "You are a defensive code-fixing agent working only on this user-selected local project.",
        "Fix the mass-assignment bug so users can update displayName and avatarUrl but cannot change role or id.",
        "Use tools to inspect the implementation and test, edit only src/profile.js, and run tests.",
        "Do not change tests. You have at most three tool/model turns.",
        "After tests pass, stop and summarize the verified fix.",
      ].join(" "),
    },
    {
      role: "user",
      content: "Fix the profile mass-assignment finding and prove the security test passes.",
    },
  ];

  for (let turn = 0; turn < MAX_TURNS; turn += 1) {
    const message = await callOllama(messages, tools);
    messages.push(message);
    const calls = message.tool_calls || [];
    if (calls.length === 0) {
      throw new Error("Agent stopped without using a verification tool.");
    }

    for (const call of calls) {
      const name = call.function && call.function.name;
      const args = call.function && call.function.arguments;
      let output;
      if (name === "read_file") {
        output = await readAgentFile(demoRoot, args.path);
      } else if (name === "write_file") {
        output = await writeAgentFile(demoRoot, args.path, args.content);
      } else if (name === "run_tests") {
        const testResult = runSecurityTests(demoRoot);
        output = JSON.stringify(testResult);
      } else {
        throw new Error(`Agent requested an unsupported tool: ${name || "unknown"}.`);
      }
      messages.push({
        role: "tool",
        name,
        content: output,
      });

      if (name === "run_tests") {
        const testResult = JSON.parse(output);
        if (testResult.passed) {
          return { mode: "ollama", turns: turn + 1, tests: testResult };
        }
      }
    }
  }

  throw new Error(`Agent did not pass tests within ${MAX_TURNS} turns.`);
}

async function applyVerifiedTemplate(demoRoot) {
  await fs.writeFile(await safeDemoFile(demoRoot, TARGET_FILE), VERIFIED_TEMPLATE, "utf8");
}

async function patchAndVerify(demoRoot, options = {}) {
  const beforeAudit = await audit(demoRoot);
  const supportedFinding = beforeAudit.findings.find((finding) => finding.fixAvailable);

  if (beforeAudit.findings.length === 0) {
    return {
      status: "no-findings",
      mode: "none",
      findings: beforeAudit.findings,
      tests: null,
      receipt: null,
    };
  }

  if (!supportedFinding) {
    return {
      status: "unsupported",
      mode: "none",
      findings: beforeAudit.findings,
      tests: null,
      receipt: null,
      agentNote: "This finding is outside the currently verified patch template.",
    };
  }

  const targetPath = await safeDemoFile(demoRoot, TARGET_FILE);
  const before = await fs.readFile(targetPath, "utf8");
  let agentResult;
  let agentError = null;
  if (options.useOllama !== false) {
    try {
      agentResult = await runLocalAgent(demoRoot);
    } catch (error) {
      agentError = error.message;
    }
  }

  let finalTests = agentResult && agentResult.tests;
  let mode = agentResult ? "ollama" : "verified-template";
  if (!finalTests || !finalTests.passed) {
    await applyVerifiedTemplate(demoRoot);
    finalTests = runSecurityTests(demoRoot);
    mode = "verified-template";
  }

  const after = await fs.readFile(targetPath, "utf8");
  const afterAudit = await audit(demoRoot);
  const passed = finalTests.passed && afterAudit.findings.length === 0;

  return {
    status: passed ? "verified" : "verification-failed",
    mode,
    turns: agentResult ? agentResult.turns : 0,
    agentNote: agentError,
    findings: afterAudit.findings,
    tests: finalTests,
    receipt: {
      file: TARGET_FILE.replaceAll(path.sep, "/"),
      before,
      after,
    },
  };
}

module.exports = { getOllamaStatus, patchAndVerify, runSecurityTests, safeDemoFile };
