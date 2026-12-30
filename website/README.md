# VibeGuard website and local web app

This directory contains two things:

1. The VibeGuard landing and legal pages, generated as static HTML.
2. A browser app at `/app/` that reuses the desktop React screens and talks to
   the bundled backend through a local-only proxy.

The app is intended to run on the same computer as the project being scanned.
It is **not** a public, multi-user web service.

## What the web app includes

The browser app imports the same desktop `App`, pages, components, styles, and
service adapter. Its screens and backend operations are:

- **Overview and Projects:** Add a local folder, GitHub repository, or passive
  website URL as a project. The browser asks for an absolute folder path
  instead of using Electron's native folder picker.
- **Scan and Report:** Run supported local-folder, GitHub-repository, bundled
  demo, and passive website checks; inspect findings/status and download
  reports. Passive website checks are read-only.
- **Finding areas:** The UI shows Authentication, Sessions, Password reset,
  Permissions and API security, Uploads, Data protection, Server configuration,
  Dependencies, Secrets, Logging, Backups, AI security, Bots and DDoS, Payments,
  and Additional application security. Areas the backend did not verify remain
  `NOT VERIFIED`.
- **Fix and Pull Requests:** Explicitly run supported backend patches, review
  results, use folder backups/undo, and prepare/review repository fix PRs.
  Automatic PR merging is disabled. Normal merges use backend verification; a
  separate, explicitly confirmed option can merge without those checks.
- **FixMate and History:** Get remediation prompts, review prior scans and
  download saved reports, and delete history.
- **GitHub Auto-Guard:** Configure repository protection and view/review
  backend fix PRs. GitHub changes require explicit action.
- **Cloudflare Site Protection:** Preview a plan, explicitly apply the
  unchanged reviewed plan, or remove VibeGuard-managed rules.
- **AI and settings:** Use local Ollama or configure supported cloud-provider
  keys for Gemini, Groq, or OpenRouter; manage account/GitHub connection,
  consent, theme, reduced motion, notifications, and local data controls. The
  shell also has a collapsible sidebar and a `Ctrl+K` command palette.

The same backend limits apply as in desktop: some findings have no automatic
patch and remain manual. A report's `PASS` is not a guarantee of security.

## Install prerequisites and run

Requires Node.js 20.19+ or 22.12+. `website` reuses UI packages and fonts from
`desktop/node_modules`; the backend requires the patcher dependencies. From
the repository root, install them if they are not already present:

```powershell
Set-Location backend-engine
npm run setup
Set-Location ..\desktop
npm install
Set-Location ..\website
npm run build
npm run web
```

Open `http://localhost:4322/app/`. Leave the terminal running while using the
app and press Ctrl+C to stop the local web server and its backend process.
`npm run build` also builds the static landing/legal pages. `npm run preview`
serves static files only and does not start the backend-connected app.

## Local data and browser differences

The web server binds to `127.0.0.1`, starts a backend on another loopback port,
and proxies only its allowlisted API routes. Web-app backend data and
credentials are stored under the current user's `.vibeguard-web` directory,
separate from desktop storage. The browser UI's local preferences are also
separate from the desktop app's state.

The browser asks you to type the absolute local project path. External sign-in
and pull-request links open in the current tab; use Back to return to VibeGuard.
The app does not directly edit files using browser file-system APIs; local
folder operations are performed by the local backend after the project path is
provided and you confirm the action.

## Website environment and limits

- `SITE_URL` sets canonical, sitemap, and Open Graph URLs for the static pages.
- `DOWNLOAD_URL` enables the landing-page download link. Without it, that link
  is disabled; this repository does not provide a hosted installer.
- Contact, feedback, data-complaint, and security forms save text files in the
  browser. There is no submission server. Optional analytics are not installed.
- Do not expose `npm run web` or the backend through a public reverse proxy.
  The backend is single-user and loopback-only. Public multi-user hosting needs
  a separate authenticated backend with per-user isolation.
