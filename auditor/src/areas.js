// Groups findings into 15 security areas and says honestly how much was checked.
// PASS only when the checks could run and nothing essential has to be tested by hand.
const AREAS = [
  ["auth", "Login & authentication", /^(LOGIN|MFA|AUTH|RESET|VERIFY)-|^CRYPTO-/, "Try signup, login, password reset and email verification yourself on the running app."],
  ["authz", "Authorization (who can see what)", /^(IDOR|ADMIN|SAAS)-|^API-003|^DES-00[1-3]/, "Log in as two different users and try to open each other's data (npm run access-test)."],
  ["database", "Database rules", /^(RLS|FB)-/, null],
  ["api", "API security", /^API-00[12456]|^(DATA|HOOK|REDIR)-|^PAY-|^DES-00[4-6]/, "Send wrong and unexpected input to each endpoint and check it is refused."],
  ["secrets", "API keys & secrets", /^(SECRET|LEAK|HIST)-/, null],
  ["session", "Sessions & tokens", /^(COOKIE|SESS)-|^LIVE-006/, "Log out, then try the old session or token again. It must be refused."],
  ["injection", "Injection (SQL, NoSQL, commands, files)", /^(INJ|NOSQL|SSTI|XXE|SSRF|PATH|SEM)-/, null],
  ["browser", "XSS, CSRF & browser protection", /^(XSS|CSRF|TPL|SRI)-|^EDGE-|^LIVE-001/, null],
  ["abuse", "Rate limiting & abuse", /^(RATE|BOT|DOS)-/, null],
  ["data", "Data protection & encryption", /^(TLS|DNS|PRIV)-|^LIVE-00[2-4]/, "Check that the live site is HTTPS only and that you store no more personal data than you need."],
  ["upload", "File uploads", /^UPL-/, "Upload a wrong file type and a very large file. Both must be refused."],
  ["dependencies", "Outside packages", /^(DEP|ACT)-/, null],
  ["server", "Server & cloud configuration", /^(CORS|CONF)-|^LIVE-005|^ERR-003/, "Check your hosting and cloud dashboards: public storage, extra permissions, debug settings."],
  ["logging", "Logging, monitoring & recovery", /^(LOG|ALERT|BKP|ERR)-|^PAGE-/, "Restore a backup into a test database, and check that an alert really reaches you."],
  ["ai", "AI & prompt injection", /^AI-/, "Try to make your AI feature reveal its instructions or another user's data."],
];

const RANK = { CRITICAL: 0, HIGH: 1, MEDIUM: 2 };

export const areaOf = (rule) => AREAS.find(([, , re]) => re.test(rule))?.[0];

/** ctx: { codeChecked, web, depsRan, unchecked: ["Java"], notes: [] } */
export function buildAreas(findings, ctx) {
  const skipped = (re) => ctx.notes.some((n) => re.test(n));
  return AREAS.map(([id, name, re, manual]) => {
    const list = findings.filter((f) => re.test(f.rule)).sort((a, b) => RANK[a.severity] - RANK[b.severity]);
    let gap = "";
    if (!ctx.codeChecked) gap = "Your code was not scanned.";
    else if (ctx.unchecked.length) gap = `${ctx.unchecked.join(", ")} code was not checked.`;
    else if (id === "dependencies" && !ctx.depsRan) gap = "The package check was not run.";
    else if (id === "dependencies" && skipped(/(dependencies|packages) NOT checked/i)) gap = "The package database could not be reached.";
    else if (id === "injection" && skipped(/Deep injection check NOT run/i)) gap = "The deep check did not run (install semgrep).";
    else if (id === "secrets" && skipped(/(Extended secret check|Old commits) .*NOT|NOT (run|checked).*old commits/i)) gap = "Old commits or the extended secret check were skipped.";
    else if (["browser", "abuse"].includes(id) && !ctx.web) gap = "No website or server was found in this project.";

    let status;
    if (list.length) status = ["MEDIUM", "LOW"].includes(list[0].severity) ? "NEEDS REVIEW" : "FAIL";
    else status = gap || manual ? "NOT VERIFIED" : "PASS";

    return {
      id, name, status, severity: list[0]?.severity || null, count: list.length,
      evidence: list.slice(0, 3).map((f) => `${f.file}:${f.line} ${f.title}`),
      note: gap || (status === "PASS" ? "Automatic checks ran and found nothing. That is not a guarantee." : status === "NOT VERIFIED" ? "Automatic checks cannot prove this area." : ""),
      manual: manual || "",
    };
  });
}

/** The five most serious problems, without repeating the same title. */
export const urgent = (sorted) => sorted.filter((f, i) => sorted.findIndex((g) => g.title === f.title) === i).slice(0, 5)
  .map((f) => ({ id: f.id, severity: f.severity, title: f.title, file: f.file, line: f.line, fix: f.fix }));
