const elements = {
  score: document.querySelector("#score"),
  scoreLabel: document.querySelector("#score-label"),
  scoreFill: document.querySelector("#score-fill"),
  findingCount: document.querySelector("#finding-count"),
  resultsCount: document.querySelector("#results-count"),
  findings: document.querySelector("#findings"),
  targetForm: document.querySelector("#target-form"),
  targetPathInput: document.querySelector("#target-path-input"),
  targetButton: document.querySelector("#target-button"),
  targetName: document.querySelector("#target-name"),
  targetPathLabel: document.querySelector("#target-path-label"),
  auditButton: document.querySelector("#audit-button"),
  patchButton: document.querySelector("#patch-button"),
  patchButtonLabel: document.querySelector("#patch-button-label"),
  fixCount: document.querySelector("#fix-count"),
  agentState: document.querySelector("#agent-state"),
  agentDetail: document.querySelector("#agent-detail"),
  ollamaEnabled: document.querySelector("#ollama-enabled"),
  ollamaStatus: document.querySelector("#ollama-status"),
  ollamaIndicator: document.querySelector("#ollama-indicator"),
  receiptPanel: document.querySelector("#receipt-panel"),
  toast: document.querySelector("#toast"),
};

let latestAudit = null;

function showToast(message) {
  elements.toast.textContent = message;
  elements.toast.classList.add("show");
  setTimeout(() => elements.toast.classList.remove("show"), 2800);
}

async function request(url, options) {
  const response = await fetch(url, options);
  const result = await response.json();
  if (!response.ok) {
    throw new Error(result.error || `Request failed (${response.status}).`);
  }
  return result;
}

function actionHeaders() {
  return {
    "content-type": "application/json",
    "x-vibeguard-action": "user-action",
  };
}

async function loadStatus() {
  try {
    const status = await request("/api/status");
    elements.targetPathInput.value = status.targetPath;
    const ollama = status.ollama;
    elements.ollamaIndicator.title = ollama.running ? "Ollama is running" : "Ollama is not running";
    elements.ollamaIndicator.style.background = ollama.running ? "var(--green)" : "#f8c46b";
    if (ollama.running && ollama.modelInstalled) {
      elements.ollamaStatus.textContent = `Ready · ${ollama.model}`;
      elements.ollamaStatus.className = "ollama-status available";
      elements.agentState.textContent = "Ollama";
      elements.agentDetail.textContent = "Local model ready";
    } else if (ollama.running) {
      elements.ollamaStatus.textContent = `Running, model not found · ollama pull ${ollama.model}`;
      elements.ollamaStatus.className = "ollama-status unavailable";
      elements.agentState.textContent = "Model missing";
      elements.agentDetail.textContent = "Template fallback available";
    } else {
      elements.ollamaStatus.textContent = "Not running · verified template fallback is ready";
      elements.ollamaStatus.className = "ollama-status unavailable";
      elements.agentState.textContent = "Template";
      elements.agentDetail.textContent = "Ollama optional";
    }
  } catch (error) {
    elements.ollamaStatus.textContent = `Could not check Ollama: ${error.message}`;
    elements.ollamaStatus.className = "ollama-status unavailable";
  }
}

function renderFindings(findings) {
  elements.findings.replaceChildren();
  if (findings.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = "No findings for the current checks.";
    elements.findings.append(empty);
    return;
  }

  for (const finding of findings) {
    const card = document.createElement("article");
    card.className = "finding";
    const icon = document.createElement("span");
    icon.className = "finding-icon";
    icon.textContent = "!";
    const main = document.createElement("div");
    main.className = "finding-main";
    const title = document.createElement("strong");
    title.textContent = finding.title;
    const meta = document.createElement("div");
    meta.className = "finding-meta";
    const severity = document.createElement("span");
    severity.className = "severity";
    severity.textContent = finding.severity.toUpperCase();
    const location = document.createElement("span");
    location.textContent = `${finding.file}:${finding.line}`;
    meta.append(severity, location);
    if (!finding.fixAvailable) {
      const support = document.createElement("span");
      support.className = "scan-only";
      support.textContent = "SCAN ONLY";
      meta.append(support);
    }
    const description = document.createElement("p");
    description.className = "finding-description";
    description.textContent = finding.evidence;
    main.append(title, meta, description);
    card.append(icon, main);
    elements.findings.append(card);
  }
}

function renderAudit(result) {
  latestAudit = result;
  const count = result.findings.length;
  const patchable = result.findings.some((finding) => finding.fixAvailable);
  elements.targetName.textContent = result.target || "Selected project";
  elements.targetPathLabel.textContent = result.targetPath || "Bundled local fixture";
  elements.score.textContent = result.score;
  elements.scoreLabel.textContent = count ? "High risk" : "Looks good";
  elements.scoreLabel.style.color = count ? "var(--red)" : "var(--green)";
  elements.scoreFill.style.width = `${result.score}%`;
  elements.findingCount.textContent = count;
  elements.resultsCount.textContent = count;
  renderFindings(result.findings);
  elements.patchButton.disabled = !patchable;
  elements.patchButtonLabel.textContent = count === 0
    ? "No patch needed"
    : patchable ? "Auto-patch supported finding" : "No verified patch available";
}

function setStep(step, state) {
  const element = document.querySelector(`#step-${step}`);
  element.textContent = state === "done" ? "✓" : state === "active" ? "◌" : "○";
  element.className = `step-status ${state}`;
}

function showReceipt(result) {
  elements.receiptPanel.hidden = false;
  const passed = result.status === "verified" || result.status === "already-fixed";
  document.querySelector("#receipt-title").textContent =
    result.status === "already-fixed" ? "Already secure" : "Patch verification receipt";
  const status = document.querySelector("#receipt-status");
  status.textContent = passed ? "VERIFIED" : "NOT VERIFIED";
  status.className = `receipt-badge ${passed ? "" : "failed"}`;
  document.querySelector("#receipt-file").textContent = result.receipt.file;
  document.querySelector("#receipt-mode").textContent =
    result.mode === "ollama" ? `Local AI · ${result.turns} turns` :
      result.mode === "verified-template" ? "Verified template fallback" : "No patch required";
  const testNames = (result.tests && result.tests.output) || "";
  document.querySelector("#security-result").textContent =
    passed && testNames.includes("cannot assign themselves privileged fields")
      ? "✓ Privileged fields blocked"
      : passed ? "✓ Security checks passed" : "✕ Security check failed";
  document.querySelector("#normal-result").textContent =
    passed && testNames.includes("can update their display name")
      ? "✓ Profile update works"
      : passed ? "✓ User behavior preserved" : "✕ User test failed";
  document.querySelector("#before-code").textContent = result.receipt.before;
  document.querySelector("#after-code").textContent = result.receipt.after;
  const note = document.querySelector("#agent-note");
  note.hidden = !result.agentNote;
  note.textContent = result.agentNote
    ? `Local AI unavailable or unable to verify. The verified template was used instead. (${result.agentNote})`
    : "";
  elements.fixCount.textContent = passed && result.status !== "already-fixed" ? "1" : "0";
  elements.agentState.textContent = result.mode === "ollama" ? "Local AI" : "Template";
  elements.agentDetail.textContent = result.mode === "ollama"
    ? `${result.turns} turns · tests passed`
    : "Reliable fallback · tests passed";
  renderAudit({
    findings: result.findings,
    score: result.findings.length === 0 ? 100 : 28,
  });
  if (!passed) {
    elements.patchButton.disabled = false;
    elements.patchButtonLabel.textContent = "Retry patch";
  }
}

async function runAudit() {
  elements.auditButton.disabled = true;
  elements.auditButton.innerHTML = "◌ <span>Scanning…</span>";
  try {
    const result = await request("/api/audit");
    renderAudit(result);
    const unsupported = result.findings.some((finding) => !finding.fixAvailable);
    showToast(result.findings.length
      ? unsupported ? "Audit complete — some findings are scan-only in this MVP." : "Audit complete — supported finding ready to patch."
      : "Audit complete — no supported findings.");
  } catch (error) {
    showToast(error.message);
  } finally {
    elements.auditButton.disabled = false;
    elements.auditButton.innerHTML = "↻ <span>Run security audit</span>";
  }
}

async function selectTarget(event) {
  event.preventDefault();
  elements.targetButton.disabled = true;
  elements.targetButton.textContent = "Checking folder…";
  try {
    const result = await request("/api/target", {
      method: "POST",
      headers: actionHeaders(),
      body: JSON.stringify({ path: elements.targetPathInput.value }),
    });
    elements.receiptPanel.hidden = true;
    elements.fixCount.textContent = "0";
    setStep(1, "");
    setStep(2, "");
    setStep(3, "");
    renderAudit(result);
    showToast(`Selected ${result.target}. Audit complete.`);
  } catch (error) {
    showToast(error.message);
  } finally {
    elements.targetButton.disabled = false;
    elements.targetButton.textContent = "Use this folder";
  }
}

async function patchAndVerify() {
  if (!latestAudit || !latestAudit.findings.some((finding) => finding.fixAvailable)) return;
  elements.patchButton.disabled = true;
  elements.patchButtonLabel.textContent = "Agent working…";
  elements.auditButton.disabled = true;
  elements.receiptPanel.hidden = true;
  setStep(1, "active");
  setStep(2, "");
  setStep(3, "");
  try {
    const result = await request("/api/patch", {
      method: "POST",
      headers: actionHeaders(),
      body: JSON.stringify({ useOllama: elements.ollamaEnabled.checked }),
    });
    setStep(1, "done");
    setStep(2, "done");
    setStep(3, result.status === "verified" || result.status === "already-fixed" ? "done" : "");
    if (result.receipt) {
      showReceipt(result);
    }
    showToast(result.status === "verified"
      ? "Fix verified: attack blocked, normal update preserved."
      : result.agentNote || result.status);
  } catch (error) {
    setStep(1, "");
    setStep(2, "");
    setStep(3, "");
    showToast(error.message);
    elements.patchButton.disabled = false;
    elements.patchButtonLabel.textContent = "Retry patch";
  } finally {
    elements.auditButton.disabled = false;
    if (elements.patchButtonLabel.textContent === "Agent working…") {
      elements.patchButtonLabel.textContent = "Auto-patch finding";
    }
  }
}

elements.targetForm.addEventListener("submit", selectTarget);
elements.auditButton.addEventListener("click", runAudit);
elements.patchButton.addEventListener("click", patchAndVerify);
window.addEventListener("DOMContentLoaded", async () => {
  await loadStatus();
  await runAudit();
});
