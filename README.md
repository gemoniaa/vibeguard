# VibeGuard

VibeGuard is a local-first security auditing and remediation project. This
repository contains three distinct ways to use it: the original narrow MVP,
the Electron desktop application, and a browser UI that runs locally with the
bundled backend.

## Which version should I run?

| Component | Purpose | Run command |
|---|---|---|
| Root MVP | Small mass-assignment demonstration with a deliberately narrow patch | `npm start` from the repository root |
| Desktop app | Full desktop UI connected to the bundled local backend | `npm run desktop` from `desktop` |
| Local web app | Same React screens as desktop, served in a browser and connected to a local backend | `npm run web` from `website` after `npm run build` |

The website's `/app/` is a local web app, not an internet-hosted multi-user
service. Do not expose its backend through a public reverse proxy.

## Root MVP

Requires Node.js 20 or newer. The root MVP has no npm dependencies or paid API
keys. From the repository root:

```powershell
npm start
```

Open `http://127.0.0.1:4173`. It starts with a bundled vulnerable fixture. To
scan another folder, enter its absolute path and choose **Use this folder**.
The folder must contain `package.json`. The scanner reads supported source
files without running the target project's scripts.

This MVP focuses on a mass-assignment example. Its automatic patch only runs
when the finding is in `src/profile.js` and the project has
`test/security.test.js`; other findings are scan-only. It is not the desktop
application and does not provide the desktop GitHub, Cloudflare, history, or
account workflows.

## Desktop application

The desktop app is React, TypeScript, Vite, and Electron. It starts the bundled
backend locally and uses a restricted preload bridge for backend requests.
See [desktop/README.md](desktop/README.md) for its architecture and full run
instructions.

Implemented screens and workflows include:

- **Overview and projects:** Add a local folder, GitHub repository, or passive
  website target. These target types are mutually exclusive. GitHub repositories
  can be selected after connecting GitHub.
- **Scan and report:** Run the bundled auditor with progress feedback, inspect
  findings and evidence, filter findings by severity/fixability, view check
  status, and download a report. The UI shows 15 security areas; a
  `NOT VERIFIED` status is not a pass.
- **Fix and undo:** Explicitly run supported backend patches. Local folder fixes
  have backups, and undo checks for later file changes. GitHub fixes can prepare
  a pull request and use backend verification gates. Findings without a
  supported safe patch remain for manual review.
- **FixMate and history:** Generate guided remediation prompts, mark findings,
  review backend scan history, download saved reports, and delete history.
- **GitHub Auto-Guard:** Configure repository protection, inspect proposed fix
  pull requests, and manually review, merge, or undo eligible fixes. Automatic
  merging is disabled.
- **Cloudflare Site Protection:** Preview protection rules, explicitly apply a
  reviewed plan, or remove VibeGuard-managed rules.
- **AI settings:** Use local Ollama or configure cloud API keys for Gemini,
  Groq, or OpenRouter. Cloud-code use requires consent; provider keys are stored
  by the backend's encrypted local key store.
- **App settings:** Manage account/GitHub connections, consent, in-app
  notifications, appearance, privacy/data export and deletion, help, and legal
  pages. Feedback is saved as a file; there is no feedback submission server.

## Local web app

The site keeps its landing and legal pages and adds the desktop app at `/app/`.
It reuses the desktop React screens and calls the same backend features through
a local-only HTTP proxy. See [website/README.md](website/README.md).

From the repository root, install the backend and desktop dependencies, then
build and run the website:

```powershell
Set-Location backend-engine
npm run setup
Set-Location ..\desktop
npm install
Set-Location ..\website
npm run build
npm run web
```

Open `http://localhost:4322/app/`. The web server launches a backend on a
loopback port and proxies only its allowed API routes. Web-app data is stored
separately under the current user's `.vibeguard-web` directory. Since a browser
cannot open Electron's native folder picker, the web app asks for an absolute
project path. External sign-in and pull-request links open in the current tab.
`npm run preview` serves static pages only; use `npm run web` for the
backend-connected local app.

## Boundaries and release status

- The Electron app and local web app use a project security auditor, not a
  guarantee that a project is secure. Some findings are not automatically
  fixable.
- The browser app is single-user and local-only. A public web deployment would
  need a separate authenticated, per-user backend; the current backend must not
  be exposed publicly.
- Live GitHub, Cloudflare, account-auth, and Ollama workflows have not been
  verified against real services and credentials.
- Windows packaging and running the packaged build on Windows still need
  verification. The configured Windows ZIP is unsigned; there is no
  auto-update or release-hosting service.
- Legal text and contact details are drafts/placeholders. Website contact,
  feedback, and security forms save local files; they do not submit to a server.
- Keyboard and reduced-motion support are present, but a full screen-reader,
  contrast, and low-end performance audit has not been completed.
