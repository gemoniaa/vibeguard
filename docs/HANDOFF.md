# VibeGuard handoff: front end and going live

## What you change
- `dashboard/public/simple.css` (look) and the design inside `dashboard/public/index.html`.
- Work on your own branch.

## What you must not do
- Do not remove or rename any `id` of a button or box. The scripts find them by `id`.
- Do not edit files in `website/engine/` or the copied screens in `website/`. `node website/sync.mjs` writes them.
- Do not put keys, tokens or `.env` files in the code or in git.

## Run it (Windows PowerShell, from the project folder)
Desktop app:

    npm --prefix patcher install
    npm --prefix desktop install
    npm --prefix desktop start

Website on your computer (opens at http://localhost:5173):

    npm --prefix website install
    node website/sync.mjs
    node website/serve.mjs

All tests (no failures expected):

    npm test

## Go live
Website (Vercel project `vibeguard-website`, Root Directory `website`):

    node website/sync.mjs
    git add -A
    git commit -m "Update website"
    git push origin HEAD:main

Vercel publishes it by itself.

Desktop installer:

    npm --prefix desktop run installer

Publish `desktop/release/VibeGuard-Setup.exe` in a GitHub release of `gemoniaa/vibeguard`, keeping that file name.
The website shows the download button only when such a release exists. The installer is not code signed, so Windows
warns the first time (More info, then Run anyway).

## Final test after the new design
Sign in, choose a username, connect GitHub, check a project you may change, wait for the test, press Fix my app,
then Undo this fix. In the desktop app also: Add folder, Fix, Undo last fix.

## Not yet confirmed
- Endless mode (AI on your computer) is tested only with a stand-in, not with a real Ollama.
- The test-then-fix flow and the website fixes of 2027-01-01 are tested with stand-ins, not yet on the live site.
- The installer has not been tested end to end by a person.

## Known findings when VibeGuard checks itself
- `demo-app` is unsafe on purpose: it is the sample that VibeGuard fixes.
- The `npm` package bundled with the website, and desktop build tools, carry warnings from their own parts.
  Do not run `npm audit fix --force`.
