import { cpSync, mkdirSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { LEGAL, LEGAL_VERSION } from '../shared/legal.js';

const here = fileURLToPath(new URL('.', import.meta.url));
const SITE_URL = (process.env.SITE_URL || 'https://vibeguard.example').replace(/\/$/, '');
const DOWNLOAD_URL = process.env.DOWNLOAD_URL || '';
const out = here + 'dist/';
rmSync(out, { recursive: true, force: true });
mkdirSync(out + 'fonts', { recursive: true });
cpSync(here + 'static', out, { recursive: true });
const mods = here + '../desktop/node_modules/';
for (const [to, from] of [['serif', '@fontsource/instrument-serif/files/instrument-serif-latin-400-normal'], ['serif-italic', '@fontsource/instrument-serif/files/instrument-serif-latin-400-italic'], ['geist', '@fontsource-variable/geist/files/geist-latin-wght-normal'], ['mono', '@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal']]) {
  if (!existsSync(mods + from + '.woff2')) throw new Error('Run "npm install" in ../desktop first (fonts come from there).');
  cpSync(mods + from + '.woff2', `${out}fonts/${to}.woff2`);
}
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const DESC = 'VibeGuard is a desktop security companion for people who build with AI: scan, understand, fix, verify and protect.';
const home = 'index.html';
const legalLinks = [...Object.entries(LEGAL).map(([k, v]) => [`${k}.html`, v.title]), ['data-complaint.html', 'Data Complaint Form']];

// 404/500 can be served from any path, so they use a <base> tag.
function page(file, title, body, { base = false, ld = '' } = {}) {
  writeFileSync(out + file, `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
${base ? `<base href="${SITE_URL}/">` : ''}
<title>${esc(title)}</title>
<meta name="description" content="${esc(DESC)}">
<link rel="canonical" href="${SITE_URL}/${file === home ? '' : file}">
<link rel="icon" href="favicon.svg" type="image/svg+xml">
<meta property="og:type" content="website"><meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(DESC)}"><meta property="og:url" content="${SITE_URL}/${file === home ? '' : file}">
<meta property="og:image" content="${SITE_URL}/og.png"><meta name="twitter:card" content="summary_large_image">
<link rel="stylesheet" href="site.css">
${ld}
</head>
<body>
<header><div class="wrap"><a class="logo" href="index.html">VibeGuard</a><nav aria-label="Main"><a href="index.html#how">How it works</a><a href="index.html#features">Features</a><a href="index.html#pricing">Pricing</a><a href="app/">Open local app</a></nav></div></header>
<main>${body}</main>
<footer><div class="wrap"><p class="label">Built by Piyush Nandi</p><ul>${legalLinks.map(([h, t]) => `<li><a href="${h}">${esc(t)}</a></li>`).join('')}<li><button class="linklike" data-c="reopen">Cookie choices</button></li></ul></div></footer>
<div class="cookie" role="region" aria-label="Cookie choices" data-version="${LEGAL_VERSION}" hidden>
<p>We use no optional cookies or tracking unless you allow it. This site has no analytics installed today.</p>
<div class="row"><button class="btn" data-c="accept">Accept</button><button class="btn" data-c="reject">Reject</button><button class="btn" data-c="choose">Choose</button></div>
<div class="options" hidden><label><input type="checkbox" id="analytics">Optional analytics</label><button class="btn" data-c="save">Save choice</button></div>
</div>
<script src="site.js" defer></script>
</body>
</html>`);
}

const download = DOWNLOAD_URL
  ? `<a class="btn" data-download href="${esc(DOWNLOAD_URL)}">Download VibeGuard</a>`
  : `<a class="btn" aria-disabled="true">Download: installer not published yet</a>`;
const features = [
  ['Scan', 'Secrets, access rules, sessions, dependencies, configuration and more, across 15 areas.'],
  ['Understand', 'Each finding says what is wrong and why it matters, in plain English.'],
  ['Fix', 'Read the change, then confirm it. Or copy a prompt into your coding tool.'],
  ['Verify', 'Rescan to check. Anything that could not be checked says NOT VERIFIED.'],
  ['Protect', 'Auto-Guard checks every push when you switch it on. Site rules are previewed before they apply.'],
  ['Your choice of AI', 'Google Gemini, your own API key, or Ollama running on your computer.'],
];
const faqs = [
  ['Do I need to know security?', 'No. VibeGuard is written for people who do not.'],
  ['Does my code leave my computer?', 'With Gemini or your own API key, relevant code is sent to that provider after you consent. With Ollama it is processed on your computer.'],
  ['Does a PASS mean my app is secure?', 'No. It means a particular check found nothing. No automated tool can guarantee security.'],
  ['Will it change my code on its own?', 'No. Changes and pull requests need your confirmation.'],
  ['Is it available now?', 'The current build is a demo with sample data. A connected release has not been published.'],
];
const ld = `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'SoftwareApplication', name: 'VibeGuard', applicationCategory: 'SecurityApplication', operatingSystem: 'Windows, macOS, Linux', description: DESC, author: { '@type': 'Person', name: 'Piyush Nandi' }, offers: { '@type': 'Offer', price: '0', priceCurrency: 'INR', description: 'Currently free, with usage limits.' } })}</script>`;
page(home, 'VibeGuard: you vibe-code it, VibeGuard guards it', `
<div class="wrap hero"><p class="label">Local-first security companion</p><h1>You vibe-code it,<br><em>VibeGuard guards it.</em></h1>
<p>Find the risky parts of the app your AI helped you write, understand them, and fix them one confirmed step at a time.</p>${download}
<p><a class="btn" href="app/">Open the local web app</a></p>
${DOWNLOAD_URL ? '' : '<p class="label">Run the local web app with the bundled backend on your computer.</p>'}</div>
<section class="band dark" id="how"><div class="wrap"><p class="label">How it works</p><h2>Six moves, you approve the risky ones.</h2><ol class="steps">${['Connect', 'Scan', 'Understand', 'Fix', 'Verify', 'Protect'].map((s, i) => `<li><b>${s}</b><span class="label">0${i + 1}</span></li>`).join('')}</ol></div></section>
<section class="band" id="features"><div class="wrap"><h2>Features</h2><ul class="features">${features.map(([t, d], i) => `<li><span class="label">0${i + 1}</span><h3>${t}</h3><p>${d}</p></li>`).join('')}</ul></div></section>
<section class="band" id="pricing"><div class="wrap"><div class="price"><p class="label">Pricing</p><strong>Free</strong><p>VibeGuard is currently free, with usage limits. AI providers may apply their own limits or charges when you use your own key.</p></div></div></section>
<section class="band" id="faq"><div class="wrap"><h2>Questions</h2>${faqs.map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join('')}</div></section>
<section class="band" id="contact"><div class="wrap"><h2>Contact</h2><p><a href="contact.html">General contact</a> · <a href="grievance.html">Grievance contact</a> · <a href="security.html">Report a security issue</a></p></div></section>`, { ld });

const fields = '<label>Name<input name="Name" required></label><label>Email<input name="Email" type="email" required></label>';
const form = (file, label) => `<form data-file="${file}">${fields}<label>${label}<textarea name="Details" rows="6" required minlength="20"></textarea></label><button class="btn">Save as file</button><p role="status"></p></form>`;
for (const [key, doc] of Object.entries(LEGAL)) {
  page(`${key}.html`, `${doc.title} | VibeGuard`, `<div class="wrap doc"><p class="label">Draft ${LEGAL_VERSION}, pending legal review</p><h1>${esc(doc.title)}</h1>${doc.sections.map(([h, t]) => `<h3>${esc(h)}</h3><p>${esc(t)}</p>`).join('')}${key === 'security' ? form('security-report.txt', 'What you found') : ''}</div>`);
}
page('data-complaint.html', 'Data Complaint | VibeGuard', `<div class="wrap doc"><h1>Data complaint</h1><p>There is no submission server yet. Saving creates a file to send to the <a href="grievance.html">grievance contact</a>.</p>${form('data-complaint.txt', 'What happened')}</div>`);
page('thank-you.html', 'Thank you | VibeGuard', `<div class="wrap doc"><h1>Thank you.</h1><p>${DOWNLOAD_URL ? 'Your download should have started. Open the file to install.' : 'There is no installer to download yet.'}</p><a class="btn" href="index.html">Back to home</a></div>`);
for (const [file, h, t] of [['404.html', '404', 'This page does not exist.'], ['500.html', '500', 'Something failed on our side. Try again shortly.']])
  page(file, `${h} | VibeGuard`, `<div class="wrap doc"><h1>${h}</h1><p>${t}</p><a class="btn" href="index.html">Back to home</a></div>`, { base: true });

const listed = [home, ...legalLinks.map(([h]) => h)];
writeFileSync(out + 'sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${listed.map((f) => `<url><loc>${SITE_URL}/${f === home ? '' : f}</loc></url>`).join('\n')}\n</urlset>\n`);
writeFileSync(out + 'robots.txt', `User-agent: *\nAllow: /\nSitemap: ${SITE_URL}/sitemap.xml\n`);
console.log(`Built website/dist for ${SITE_URL}${DOWNLOAD_URL ? '' : ' (no DOWNLOAD_URL: download button disabled)'}`);
