---
name: oled-night-design-audit
description: Use when checking whether OLED Night renders pages correctly or stays fast while someone types, hovers, moves the mouse, scrolls or opens menus, proving a rendering fix, checking for regressions before a PR or release, or when the user reports grey or dim text, invisible icons, changed button colors, unreadable tooltips or popups, hard-to-see switches, a white flash while a page loads, or a page freezing when the extension is switched on or off.
---

# OLED Night design audit

`tests/audit/design-audit.mjs` loads each page with OLED Night on, turns it off through extension storage on the same DOM, and compares every visible element with its native self. It reports only what OLED Night made worse.

## Commands

Package first: `node tools/package.mjs` (the audit loads `dist/chrome`; `--package <dir>` loads another build).

| Goal | Command |
|---|---|
| One page | `node tests/audit/design-audit.mjs --url <url> --out <dir>` |
| Some fixtures | `node tests/audit/design-audit.mjs --fixtures --fixture pattern-cta.html --out <dir>` |
| Everything (live list plus all fixtures, about 45 minutes) | `node tests/audit/design-audit.mjs --all --out <dir>` |
| Interaction sweep (typing, hover, mouse, menus, focus, selection, scroll, resize) | add `--interact`, or `--interact-only` to skip the paint pass; `--rounds 3` and `--cpu 4` are the defaults |
| Compare with an earlier run | add `--compare <old>/report.json`; add `--gate` to exit 1 on new findings |

Write output to `C:\Projects\_work\oled-night\<task>-<yyyymmdd>\`, never into the repository. Open `report.html` for before and after crops; `report.json` holds the numbers.

## Interaction sweep

`--interact` loads each page fresh with OLED Night off, then on, for each round, and drives real mouse and keyboard input through CDP: idle, a mouse sweep across the page, hovering menus and tooltips, typing into the search field (with backspaces), opening collapsed menus and tabs, Tab focus, triple-click selection, wheel scrolling and a resize. Each scenario records Chrome's script, style and layout time at 4x CPU slowdown. It reports `slow <scenario>` when the median with OLED Night is at least 2x and 600 ms above the median without, and every run with OLED Night is slower than every run without. The first round also checks typed text, placeholders, hover popups, opened panels, focus rings and text selection against the native page.

It never clicks links or submit buttons, never presses Enter, and skips sign-in, payment and cookie-banner fields. A scenario that changes the URL is dropped and the page reloads.

## Proving a fix

1. Build the base package in its own worktree: `git worktree add C:\Projects\worktrees\oled-night-base <base-sha>`, then `npm ci` and `node tools/package.mjs` there. Run the audit with `--package C:\Projects\worktrees\oled-night-base\dist\chrome` and keep the report. Remove that worktree when done.
2. Build the fixed package and run the same scope with `--compare <base>/report.json`.
3. Report three things: the reported finding is gone, `0 new`, and the count of resolved findings. Live pages compare by page, check and element, so rotating content does not count as new.

## Checks

| Check | Fails when | Typical cause |
|---|---|---|
| readable | text under 4.5:1 (3:1 large) themed, but readable natively | measurement or mapping picked the wrong ink |
| image-text | text over a background image under 3:1 themed, readable natively (pixels) | an unpainted image counted as a photo, or a painted one missed |
| lost-shape | a button face at 4:1 or more against its surroundings natively falls under 1.5:1 | a button mapped to the same black as its surroundings |
| filled-field | a field the browser autofilled is under 3:1 themed, readable natively | the browser's own fill measured as the site's color |
| emphasis | main text natively, muted or secondary grey themed, on a dark neutral surface | backdrop measured after we painted it |
| icon, graphic | strongest ink under 2:1 themed, 3:1 or more natively (pixels); graphic means over 48 px, such as a QR code | dark sprite, SVG, canvas or image left on a darkened surface |
| brand-color | colored button loses hue or chroma, or is darkened heavily; black button turns light | button treated as a surface |
| switch | track invisible themed, or the on-state color lost | track painted like the page |
| popup | text revealed on hover under 4.5:1 (pixels) | tooltip text kept dark on a darkened flyout |
| freeze | page blocked longer than 600 ms when switching on or off | long synchronous pass |
| slow (scenario) | an interaction needs 2x the main-thread work and 600 ms more with OLED Night, with no overlap between runs | rechecking more of the page than the interaction changed |
| typed text, placeholder, opened panel | typed text, placeholder or text revealed by opening a menu under 4.5:1 themed, readable natively | field or flyout ink not remapped |
| focus ring, selection | focus or selected text visibly changes the page natively but not themed | outline or selection color matches the dark surface |
| flash | over 30% of the screen bright while loading (4x CPU slowdown), dark once loaded | a frame painted before or between theme sheets |

Text checks start from computed colors and are confirmed in the screenshot: a finding stays only when the painted text is also too faint themed and clearly painted natively. Elements covered by an opaque layer, or whose pixels change between two captures 400 ms apart (carousels, animations), are skipped in both passes.

## Inverted light pages

`tests/audit/invert-audit.mjs` does the same for "Invert light pages" on the public pages in `invert-pages.json`. It also reports pictures and colored buttons that lost their real colors, and keeps an on and an off screenshot of every screen. Run four parts at once: `--shard 1/4` to `--shard 4/4`, each with `--out <dir>`. The numbers miss what only an eye sees, such as content covered by a banner, so also review the screenshot pairs before calling a build good.

## Pages

`tests/audit/pages.json` is the public live list. Signed-in pages cannot run here: check them read-only in the user's active Chrome with computed colors only, and say which pages were not audited. Pages that show a challenge or block automation are reported as skipped; never solve a challenge.

## When a finding looks wrong

Read its crops. If the native crop is also unreadable or the element is decorative, the check needs a fix: change `tests/audit/checks.mjs` and prove the change on `tests/e2e/site/pattern-*.html`. Do not delete findings to make a run green.

## Fixing what it finds

Use the `oled-night-foundational-fixes` skill.
