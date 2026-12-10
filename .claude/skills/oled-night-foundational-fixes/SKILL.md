---
name: oled-night-foundational-fixes
description: Use when fixing any OLED Night rendering or design bug, such as grey or dim text, invisible icons, wrong button or brand colors, unreadable popups or tooltips, hard-to-see switches, flashes, or a page freezing when the extension turns on, on any site, including when the user names one site.
---

# OLED Night foundational fixes

## Core rule

Fix the general rule that produced the wrong color, for every site at once. A bug report about one site is a sample of a pattern. The user wants global foundational fixes, never band-aids.

## The fix is not done until it has these parts, in order

1. **Live reproduction.** Measure the wrong value on the real page: public pages with `node tests/audit/design-audit.mjs --url <url>` (see the `oled-night-design-audit` skill), signed-in pages read-only in the user's active Chrome. Record the native value and the themed value.
2. **Root cause in shared code.** Trace the wrong value to the measurement or mapping that produced it (for example `backdropOf`, `textTier`, `mapForeground`, the SVG branch, the batch scheduler). Find why it was wrong, not where to override it.
3. **The pattern, in one sentence with no site name.** Example: "Text is measured against a surface we already painted black, so main text is ranked as muted." Example: "Dark SVG text keeps its fill after we darken the shape behind it."
4. **One change to that shared rule.** It applies to every page that has the pattern.
5. **A pattern test that fails first.** Generic markup named after the pattern (`tests/e2e/site/pattern-<pattern>.html`), with synthetic text and no class names, ids, or structure copied from the reported site. Watch it fail on the old build, then pass. If generic markup cannot reproduce the bug, use the live audit finding as the red proof and say so.
6. **A design audit before and after.** Run `node tests/audit/design-audit.mjs --all` with `--package` pointed at the base build, then on the fixed build with `--compare <base>/report.json`. The reported finding is gone and the comparison shows `0 new`. Then run `node tests/e2e/run.mjs` and `node tests/firefox/run.mjs`.
7. **Report.** State the pattern sentence, the rule changed, and the audit counts before and after.

## Never ship these as the fix

| Move | Why it is a band-aid | Do instead |
|---|---|---|
| Gating on a hostname, site profile or `ctx.<site>` flag "to limit blast radius" | Every other site with the pattern stays broken | Run the design audit before and after; that is the blast-radius check |
| CSS or code keyed on the site's class names, ids or selectors (`.a-color-base`, `.VictoryContainer`) | Breaks when the site ships new markup and helps no other site | Key on measured properties: colors, contrast, surface we painted, element role |
| Clamping the output when it looks wrong (force tier 1 when the backdrop is dark, force white text) | Hides a wrong measurement that breaks other cases | Fix the measurement so the backdrop read is the native one |
| Adding the site's markup to a fixture (`amazon-home.html`, a copy of the Rover card) | Proves only that one layout | Write a generic pattern fixture |
| Verifying only on the reported page | Cannot see regressions elsewhere | Audit across all pages |

The code already has site profiles (`styleAmazonSearch`, `ctx.sofi` and others). Add no new ones. When a fix touches one, prefer replacing it with the general rule, and audit the result.

## Red flags: stop and go back to step 2

- The diff contains a site name, hostname, or a class name copied from the site.
- You are explaining why the fix "only affects" the reported site.
- The fix makes the symptom go away without explaining why the measurement was wrong.
- The only proof is a check on the reported page.

## When the pattern cannot be fixed generally yet

Say so to the user with the evidence, and ask before shipping anything narrower. Do not ship a site-specific patch on your own judgment.
