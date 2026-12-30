# VibeGuard Privacy Policy

Last updated: 30 December 2026

## Who runs VibeGuard

VibeGuard is made by Piyush Nandi. Contact: https://github.com/gemoniaa/vibeguard/issues (public page: do not post passwords, keys or private details).

## What our server keeps

Your email address and the basic profile Google or GitHub gives at sign-in (such as name and picture). Your username. Your GitHub sign-in token, encrypted, with your GitHub username and ID. A summary of each check: project name, date and number of problems, at most 50. A count of AI answers used per day, also counted per computer (a random ID) and per network (your IP address in scrambled form) so the free limit cannot be taken twice. These counts are removed after about 30 days. Our server is hosted on Supabase.

## What stays on your computer

Full check results, fix reports, backups, your own AI keys and your sign-in session. Removing the app may leave these files on your computer.

## On the website

The website is hosted on Vercel, which like any web host sees your IP address. Your sign-in session and your recent check results and reports are kept in your browser. When you check a project on the website, our server downloads it, checks it and deletes it right after; the code is not stored. Fix does the same: parts of your code go to an AI service to be fixed, and the fix is put on your GitHub as a pull request. Always protect adds one file to your project on GitHub and works there. If you add your own AI key on the website, it is kept in your browser and sent to our server only while you fix or protect a project; it is not stored there. Always protect saves it as an encrypted secret in your own GitHub project. Package names and versions are sent to npm from there.

## What is sent to AI companies

Only when you fix, or when Always protect fixes: the file being fixed, the list of problems, and other code files from the project so the AI understands it. .env files and files where a secret was found are left out. Detection cannot find every secret, so remove secrets from your code.

## Which AI companies

Google Gemini, Groq and OpenRouter, on free plans. On the free Gemini plan Google uses what is sent to improve its products, and people at Google may read it. Some free OpenRouter models may store or train on what is sent. Groq says it does not train on it. Do not use AI fixing on code that must stay private.

## Other services

The package check sends names and versions of the packages your project uses to npm and to OSV (osv.dev). GitHub is used when you connect it.

## GitHub access

Signing in with GitHub also connects it. Connecting GitHub lets VibeGuard read and change your repositories, including private ones, and add workflow files. It changes code only when you ask, or for projects where you turned on Always protect. Disconnect in Settings, or remove access on GitHub under Settings, Applications.

## Delete your data

Settings, Delete account removes your account, username, GitHub connection, check summaries and your account's usage counts from our server. The scrambled GitHub, computer and network counts stay for up to about 30 days. It does not remove Always protect files already added to your repositories.

## What we do not do

No advertising, no selling of data, no analytics or tracking in the app.
