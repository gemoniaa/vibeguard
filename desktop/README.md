# VibeGuard desktop

The desktop application is the React + TypeScript VibeGuard interface in an
Electron shell. In Electron, it connects to the bundled backend on a random
loopback port. The separate `npm run dev` browser preview uses fictional sample
services; use `npm run desktop` for backend-connected desktop workflows.

## Run and validate

Requires Node.js 20.19+ or 22.12+. From the repository root, install the
backend dependency set once, then install and run the desktop app:

```powershell
Set-Location backend-engine
npm run setup
Set-Location ..\desktop
npm install
npm run desktop
```

Other desktop commands, run from `desktop`:

```powershell
npm run dev
npm run typecheck
npm run lint
npm test
npm run build
npm run package:win
```

`npm run dev` starts the browser preview with mock services. `npm run desktop`
builds the renderer and opens Electron. `npm run package:win` creates an
unsigned Windows ZIP; it is not an installer or auto-updater.

## Features

- **Overview:** Shows current project/scan state, urgent findings, 15 security
  areas, and an interactive Guard Core. `PASS`, `FAIL`, and `NOT VERIFIED` are
  check statuses, not an overall security guarantee.
- **Projects:** Add one target per project: a local folder, a GitHub repository,
  or a passive website URL. GitHub repositories require a connection; adding a
  project requires confirming that you own it or have permission to test it.
- **Scan and Report:** Run backend audits with progress, view findings and
  evidence, filter by severity and fixability, and download a Markdown report.
  Passive website checks are read-only and cannot be patched.
- **Fix:** Run supported backend patches only after confirmation. The UI reports
  backend verification results. Folder fixes create backups; undo keeps files
  changed after the patch. Repository fixes can open a pull request. Findings
  without a supported verified patch remain manual.
- **Pull Requests:** Review fix PR status and available merge/undo actions.
  Automatic merging is disabled. Normal merges use backend verification; a
  separate, explicitly confirmed option can merge without those checks.
- **FixMate:** Generate remediation prompts for selected findings and record
  finding decisions.
- **History:** Read backend scan history, download stored HTML reports, and
  delete local history.
- **Auto-Guard:** Configure GitHub repository protection and inspect proposed
  fix PRs. Actions that change GitHub require confirmation.
- **Site Protection:** Preview Cloudflare changes, apply a plan only after
  confirmation and a fresh plan check, or remove VibeGuard-managed rules.
- **AI Settings:** Configure Gemini, Groq, or OpenRouter API keys in the
  backend's encrypted local store, or use local Ollama. Cloud-provider code use
  requires consent. The Ollama screen can inspect local hardware/model status,
  download supported models, and test a downloaded model.
- **Settings and support screens:** Manage theme/reduced motion, in-app
  notifications, GitHub and VibeGuard account connections, recorded consent,
  data export/deletion, help, and legal information. Feedback is saved as a
  file; no feedback server is included. The update screen is informational;
  there is no update service.

The 15 areas shown in the Overview and report are Authentication, Sessions,
Password reset, Permissions and API security, Uploads, Data protection, Server
configuration, Dependencies, Secrets, Logging, Backups, AI security, Bots and
DDoS, Payments, and Additional application security. The backend may leave an
area `NOT VERIFIED`; the UI does not treat that as a pass.

The shell also has a collapsible sidebar, a command palette (`Ctrl+K`), and a
sidebar shortcut (`Ctrl+B`). Theme can be dark, light, or system-matched.

## Electron/backend boundary and data

Electron starts `../backend-engine/dashboard/server.js` with data and
credentials under Electron's per-user data directory. The renderer has no Node
integration. A context-isolated preload bridge permits a limited set of
validated backend routes and proxies progress events; it does not expose the
backend port. Provider credentials use the backend encrypted key store, not
renderer `localStorage`.

The app itself does not require environment configuration. Users add provider
credentials from AI Settings or Site Protection. Local folders are chosen with
Electron's folder picker. Do not select a project you do not have permission to
test.

## Browser and website distinction

- `npm run dev` from this folder is a mock browser preview; it does not connect
  to the real backend.
- The separate `../website` app reuses these React screens and connects to a
  locally started backend through a loopback proxy. See
  [website/README.md](../website/README.md).
- The website is local-only and must not be deployed as a public backend.

## Release limitations

The Windows ZIP and real GitHub, Cloudflare, account-auth, and Ollama service
flows have not been verified on a release machine with live credentials. Legal
text and contact details still need review. The build is unsigned and has no
auto-update or release-hosting service. Keyboard and reduced-motion support
exist, but a screen-reader, formal contrast, and low-end performance audit has
not been completed.
