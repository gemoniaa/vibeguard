# VibeGuard design system

**Cinematic when exploring. Precise when working. Trustworthy when protecting.**

## 1. Brand identity
VibeGuard is a *security instrument*, not an admin panel. Metaphor: a darkroom and a field instrument. Graphite chassis, bone paper, one phosphor accent ("Flare"), editorial serif for judgement, mono for evidence. Recognisable without the logo by: the Flare accent, serif headlines set against mono coordinates, hairline "registration" corners, grain, and the three-point shield.

## 2. Principles
1. Plain words first, technical detail one step away.
2. Never imply more certainty than we have. NOT VERIFIED is its own state (hatched), never green.
3. Nothing changes without an explicit confirmation.
4. Motion explains a state change. Ordinary navigation is instant.
5. Simulated data is always labelled.

## 3. Colour tokens (`src/styles/tokens.css`)
| Token | Dark | Light | Use |
|---|---|---|---|
| --bg | #0C0D0B | #EDE9DE | app chassis |
| --surface | #141612 | #F7F4EC | panels |
| --raised | #1C1F19 | #FFFFFF | dialogs, menus |
| --line | #2C3027 | #D3CDBD | hairlines |
| --text | #EFEBE0 | #17180F | body |
| --muted | #A2A392 | #575849 | secondary (AA) |
| --flare | #D2FF3A | #D2FF3A | brand fill, primary action (with --on-flare) |
| --flare-ink | #D2FF3A | #4A6100 | accent used as text |
| --critical | #FF5A4E | #B3231A | |
| --high | #FF9447 | #9A4A00 | |
| --medium | #F2CB4F | #765B00 | |
| --low | #8FB8FF | #2B579A | |
| --pass | #5EE0B5 | #0B6B4F | |

Palettes considered: cobalt on navy (reads as any developer SaaS), vermilion on black (collides with critical), amber darkroom (collides with medium), **chartreuse Flare on warm graphite (chosen)**: distinct from every severity and status hue. Flare means "VibeGuard / act here", never "safe". Status is always icon + word, never colour alone.

## 4-5. Typography and scale
Instrument Serif (display, verdicts) · Geist Variable (interface) · IBM Plex Mono (paths, labels, code). Bundled locally, no font CDN.
Scale: 11 mono label · 13 small · 14 body · 17 title · 24 section · 40 page · 72 hero.

## 6-7. Spacing and layout
4px base: 4, 8, 12, 16, 24, 32, 48. Shell = sidebar 232px (68px collapsed) + 56px header + scrolling workspace, max content 1180px. Editorial asymmetric grids (7/5), not equal card rows.

## 8. Sidebar
Four groups (Workspace, Protection, Intelligence, System), mono group labels, 2px Flare tick on the active item. Collapses to icons with accessible names.
## 9. Headers
Mono kicker, serif H1, one sentence of context, actions right.
## 10-12. Borders, radius, shadows
1px hairlines do the separating. Radius 3px (controls), 6px (panels), never pill except status dots. Shadow only on overlays.
## 13. Icons
Lucide, 1.6 stroke, always with text or an aria-label. No emoji.
## 14. Buttons
primary (Flare fill) · default (hairline) · quiet (text) · danger (critical outline). Min height 36px. Disabled buttons say why.
## 15. Inputs
Label above, hint below, error text with role="alert".
## 16-17. Dialogs and drawers
Radix Dialog: focus trap, Escape, restore focus. Confirmations name the exact effect and need a tick for anything that changes code or infrastructure.
## 18. Navigation
Hash routes, Ctrl/Cmd+K command palette, Ctrl/Cmd+B sidebar.
## 19. Tables
Mono headers, hairline rows, horizontal scroll inside their own box.
## 20. Findings
Severity rail on the left, title, plain-English line, location in mono. Expand for why/fix; flip for technical details.
## 21. Status indicators
PASS (filled check) · FAIL (cross) · NOT VERIFIED (dashed outline, hatched).
## 22. Report visualisation
A 15-cell "contact sheet" of security areas and a severity strip. No invented score.
## 23. Progress
Hairline bar with mono step counter; workflow graph for agentic steps.
## 24-26. Empty, error, skeleton
Every empty/error state states what happened and offers one recovery action. Skeletons match the final layout.
## 27. Toasts
Bottom right, polite live region, 4s.
## 28. Command palette
Type to filter; arrows and Enter.
## 29. 3D language
Wireframe geodesic "guard core" with small solid nodes. Thin lines, no bloom, no glass.
## 30. Textures
3% SVG film grain, 45° hatch for "unverified", registration corners on hero panels.

## 31-32. Motion and transitions
Easing `cubic-bezier(.2,.8,.2,1)`. UI 120-200ms. Signature effects:

| Effect | Where · trigger | Duration | Purpose | Completes | Reduced motion | Cost guard |
|---|---|---|---|---|---|---|
| Liquid reveal | Overview hero · pointer move | follows pointer | reveals the threat-surface layer | closes on leave | layer toggled by button | one CSS mask var + static SVG filter |
| Particle assembly | Welcome, scan complete | 1.8s | points become a shield | holds still, loop stops | drawn assembled | 700 points, canvas 2D, DPR ≤2 |
| Agentic graph | Scan, Scan & Fix | event driven | shows the real (mock) step order | all nodes settle | no pulses | SVG only |
| 3D flythrough | Onboarding steps · Next/Back | 380ms | sense of progress | flat at rest | instant swap | transform/opacity |
| Object momentum | Guard core · drag, click | settles ~2s | explore areas | returns to slow idle | no spin, no inertia | lazy three.js, pauses off-screen |
| Tunnel | Scan start | 1.1s, skippable | marks entering live scan | unmounts | skipped | canvas 2D |
| Card flip | Finding · "Technical details" | 450ms | back side holds evidence | stays until flipped | instant face swap | CSS 3D |
| Grain dissolve | Report reveal | 700ms | results "develop" | overlay removed | none | one SVG overlay |
| Colour flood | Fix applied, Auto-Guard on, connected | 800ms | confirms a state change | fades out | toast only | one element |
| Brushstroke | Welcome to onboarding | 850ms | chapter change | unmounts | skipped | one SVG path |

## 33. Performance
Route-level code split; three.js only on Overview; no effects behind dense text; dispose geometries, materials, renderer; SVG fallback without WebGL; pause when hidden.
## 34. Accessibility
Landmarks, skip link, visible 2px focus ring, live regions for scan progress, labelled controls, `prefers-reduced-motion` plus an in-app setting.
## 35-36. Light and dark
Same tokens, swapped by `data-theme` on `<html>`; "system" follows the OS.
