# VibeGuard

Autonomous security auditing, hardening and auto-patching for AI-built
(Next.js + Supabase + Vercel) apps.

Apps made quickly with Cursor, Lovable, Bolt or Claude Code often ship with the
same gaps: exposed keys, missing Row Level Security, no ownership checks, trusted
client prices, no rate limits. VibeGuard finds them, generates fixes, **proves the
fixes work with regression tests**, and only then opens a pull request.

```
 audit  ─►  findings.json  ─►  patch (copy of your app)  ─►  tests FAIL→PASS  ─►  gate  ─►  PR
```

## What you get

| Folder | What it does |
|---|---|
| `demo-app/` | Intentionally vulnerable invoice + checkout app (test target) |
| `auditor/` | Static code, SQL and logic audit + passive header and DNS checks |
| `patcher/` | Fix generator (verified templates, optional Gemini), test verifier, Cloudflare rules, Octokit PR engine |
| `dashboard/` | Dark glass web UI that drives everything (runs on your computer only) |
| `data/` | Generated output: findings, patched copy, PR preview, Cloudflare files |

## Quick start (Windows 11, PowerShell)

Requires **Node 20+** (`node -v`). Run from the `vibeguard` folder:

```powershell
npm run setup        # one time: installs the patcher dependencies
npm test             # 38 unit tests, expect all pass
npm run dashboard    # opens the UI at http://localhost:4173
```

No API keys are needed for the demo. Copy `.env.example` to `.env` only when you
want the optional features below.

## 3-minute hackathon demo

1. **The problem (20s).** "AI builds apps fast. It also ships the same security holes every time."
2. Open http://localhost:4173 and click **Demo Mode**, then **Run Audit**.
   Four checks tick off (Access Control and Secrets, Payment Logic, Rate Limit / DDoS, Anti-Phishing / DNS).
   Result: **16 findings, score 19, "high risk"**. Expand two findings to show file, line and fix.
3. **Why it matters (30s).** Open `demo-app/app/api/checkout/route.js`: the server trusts a client-sent `price`.
   "Anyone can buy a plan for 1 cent."
4. Go to **Patch & Verify** and click **Auto-Patch & Verify**.
   Nine security tests flip from red **FAIL** to green **PASS** while five normal-user tests stay green.
   The gate banner turns green. The score goes to **97**. Open a diff to show the real code change.
5. **Edge & DNS tab (30s).** Show the generated Cloudflare rate-limit rules and the hardening checklist
   ("human phishing needs MFA and DNS hygiene, not just code").
6. **Close (20s).** "Every fix ships with a permanent CI workflow, so the hole cannot come back."
   Show `data/pr-preview.md` (the before/after table that goes in the pull request).

Reset between rehearsals: `npm run reset`.

## Command line

| Command | Does |
|---|---|
| `npm run audit` | Audits `demo-app`, writes `data/findings.json` |
| `npm run patch` | Patches a copy, runs tests before and after, writes `data/pr-preview.md` |
| `npm run demo` | audit, then patch |
| `npm run patch:ai` | Agentic loop: Gemini writes fixes, build + tests give feedback, max 3 turns (needs `GEMINI_API_KEY`) |
| `npm run test:loop` | Offline proof of the agentic loop using a fake Gemini (takes ~2 min) |
| `npm run reset` | Clears generated files in `data/` |

Audit options (from `auditor/`): `--domain example.com` (SPF, DKIM, DMARC), `--url https://example.com` (live security headers), `--passive-only` (no code).
Patch options (from `patcher/`): `--ai`, `--open-pr`, `--apply-cloudflare`.

## Optional features (need your own keys in `.env`)

- **Gemini agentic patching (Step 7):** set `GEMINI_API_KEY` (free key: aistudio.google.com/apikey), then run `npm run patch:ai`.
  Each turn: Gemini writes the fixes, then a real `npm install` + `next build` and the security tests run in a temp copy
  with no secrets in its environment. If anything fails, the exact error text goes back to Gemini to diagnose and rewrite.
  Maximum 3 turns, then the verified templates take over. A bad key or model stops after one request and falls back.
  Change the model with `GEMINI_MODEL` in `.env`. Your route files are sent to Google's API when this mode is on.
  Offline proof of the loop (no key needed): `npm run test:loop`.
- **Real pull request:** set `GITHUB_TOKEN`, `GITHUB_OWNER`, `GITHUB_REPO`, `APP_DIR_IN_REPO`,
  then run `node src/index.js --open-pr` in `patcher/` (or tick "Open GitHub PR" in the dashboard).
  The PR only opens when the gate passes.
- **Cloudflare:** set `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ZONE_ID`, run with `--apply-cloudflare`.
  It keeps your existing rules and only replaces rules whose description starts with `VibeGuard:`.
- **Your own repo in the dashboard:** enter `owner/repo` (needs `GITHUB_TOKEN` with push access; this is the ownership gate).

## How verification works

1. The auditor scans the original code (baseline findings).
2. The patcher copies the app (your original is never touched) and runs the regression suite on the **vulnerable** copy: security tests fail.
3. It applies fixes, adds `vibeguard-tests/` and `.github/workflows/vibeguard-ci.yml`, then runs the suite on the **patched** copy.
4. It re-audits the patched copy.
5. **Gate:** every test passes AND no Critical or High findings remain. Otherwise no PR is opened.

The tests run the real route handlers against an in-memory Supabase mock, so they need no network or keys.
The patched demo app was also built with a real `next build` and served: all five security headers were present and the
11th checkout request within a minute returned `429`.

## Safety design

- Passive by default: static code analysis, public headers and DNS TXT lookups. No exploitation, no scanning of third-party systems.
- Full code audits and PRs require a connected repo with push access (Demo Mode uses the bundled app).
- No secrets in source. Everything lives in `.env` (git-ignored). Findings redact key values.
- The dashboard binds to `127.0.0.1`, checks the Host header, requires a custom header on actions, validates every input, and never uses `innerHTML` for scanned data.

## Honest limitations

- The auditor is pattern-based static analysis tuned for Next.js route handlers and Supabase SQL. It is a strong first pass, not a replacement for a penetration test.
- Built-in fix templates cover the demo app's route shapes. For other apps use `--ai`, and always review the PR.
- RLS policies are verified by static analysis, not against a live database. Run the generated SQL in a **staging** Supabase project first.
- The in-memory rate limiter is per server instance. Add the generated Cloudflare rules (or Upstash) for real protection.
- DKIM can only be checked for common selector names. Confirm it with your mail provider.
- Rotating an exposed key, enabling MFA and DNS changes are manual steps (listed in the checklist).

## Troubleshooting

| Problem | Fix |
|---|---|
| `Missing script` | You are in the wrong folder. Open PowerShell in the folder that holds that `package.json` |
| Tests say "need Node 20" | Install Node 20 or newer from nodejs.org |
| `data/findings.json not found` | Run `npm run audit` first |
| Port 4173 busy | Set `DASHBOARD_PORT=4180` in `.env` |

## Agents (Step 8)

The patch loop can use different agents: `gemini` (cloud), `ollama` (local) or `teammate`
(drop-in `patcher/agents/teammate/agent.js`). Same 3-turn loop, same build + test gate, same
template fallback for all of them.

```
npm run agents                                   # which agents are ON/OFF
node patcher/src/index.js --target demo-app --agent ollama
npm run test:agents                              # offline test with a fake local model
```
Contract and safety rules: `patcher/agents/README.md`.

## GitHub connection (Step 9)

1. Create a **fine-grained token** (github.com/settings/personal-access-tokens/new):
   "Only select repositories" -> your test repo. Repository permissions, all **Read and write**:
   Contents, Pull requests, Workflows.
2. In `.env`: `GITHUB_TOKEN=...`, `GITHUB_OWNER=your-username`, `GITHUB_REPO=your-test-repo`.
3. `npm run github:check`, then `npm run dashboard` (restart it after editing `.env`).
4. In the dashboard: type `owner/repo`, Test GitHub connection, Run Audit, tick "Open GitHub PR", patch.

VibeGuard only pushes a new `vibeguard/*` branch and opens a PR. You decide whether to merge.
The repo needs at least one commit.

## Cloudflare apply (Step 10)

In `.env`: `CLOUDFLARE_API_TOKEN` (permissions Zone > Zone > Read and Zone > WAF > Edit, this
domain only) and `CLOUDFLARE_ZONE_ID`.

```
npm run cloudflare           # preview, changes nothing
npm run cloudflare:apply     # apply
npm run cloudflare:remove    # undo: removes only VibeGuard rules
```
Or use the Edge & DNS tab (Preview, then Apply). Free plans get one combined rate-limit rule.
Your own rules are never removed. Rules affect traffic only for proxied (orange cloud) records.

## Auto-Secure on every push (Step 11)

Copy `patcher/templates/ci/vibeguard-autosecure.yml` into your app repo at `.github/workflows/`.
Set the Actions variable `VIBEGUARD_REPO` (where this tool lives), allow Actions to create pull
requests, and optionally add the secret `GEMINI_API_KEY`. It opens a PR, never merges.
