// Hovering or scrolling over Gmail-style rows must not recheck each row more
// than once per crossing. The fixture's :has() hover rule leaves the extension
// unable to prove what a row hover repaints, as on real Gmail, so this checks
// the conservative path. decide() calls are counted exactly by V8 coverage.
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { launchChrome, wait } from "../lab/browser.mjs";

const html = readFileSync(join(import.meta.dirname, "site", "row-hover.html"), "utf8");
const reveal = readFileSync(join(import.meta.dirname, "site", "pattern-hidden-hover-reveal.html"), "utf8");
const browser = await launchChrome({ onEvent(event) {
  if (event.method !== "Fetch.requestPaused") return;
  const url = event.params.request.url;
  const fulfil = (body, type = "text/html") => browser.send("Fetch.fulfillRequest", { requestId: event.params.requestId, responseCode: 200,
    responseHeaders: [{ name: "Content-Type", value: type }], body: Buffer.from(body).toString("base64") }, event.sessionId);
  if (url.endsWith("/hold.js")) setTimeout(() => fulfil("", "text/javascript"), 1500);
  else if (url.startsWith("https://reveal.example/")) fulfil(url.includes("held") ? reveal.replace("<!--hold-->", '<script src="hold.js"></script>') : reveal);
  else fulfil(html);
} });
let failures = 0, passes = 0;
const check = (name, ok, detail = "") => { ok ? passes++ : failures++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`); };
try {
  await browser.send("Extensions.loadUnpacked", { path: resolve(process.env.EXT_PATH || resolve(import.meta.dirname, "../..")) });
  const page = await browser.open(), S = page.sessionId;
  await browser.send("Fetch.enable", { patterns: [{ urlPattern: "https://inbox.example/*" }] }, S);
  await browser.send("Target.activateTarget", { targetId: page.targetId });
  await browser.send("Profiler.enable", {}, S);
  await page.go("https://inbox.example/"); await wait(2500);
  // takePreciseCoverage resets the counts, so each call returns calls since the last one.
  const decides = async (session = S) => { const { result } = await browser.send("Profiler.takePreciseCoverage", {}, session); let n = 0;
    for (const script of result) if (script.url.endsWith("/content.js")) for (const fn of script.functions) if (fn.functionName === "decide") n += fn.ranges[0].count;
    return n; };
  await browser.send("Profiler.startPreciseCoverage", { callCount: true, detailed: false }, S);
  const x = 500;
  await browser.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y: 20 }, S); await wait(400); await decides();
  for (let i = 1; i <= 20; i++) { await browser.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y: 20 + i * 41 }, S); await wait(40); }
  await wait(400); const sweep = await decides();
  for (let i = 0; i < 20; i++) { await browser.send("Input.dispatchMouseEvent", { type: "mouseWheel", x, y: 300, deltaX: 0, deltaY: 41 }, S); await wait(60); }
  await wait(400); const scroll = await decides();
  // A row whose hover paint comes from a site listener (a class added on
  // mouseover) must still read as dark with light text once it lands.
  await page.eval("window.scriptedHover = true");
  await browser.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y: 200 }, S); await wait(150);
  await browser.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y: 245 }, S); await wait(600);
  const scripted = await page.eval(`(() => { const row = document.querySelector("tr.zA.hl"); if (!row) return null;
    const ch = value => value.match(/[0-9.]+/g).slice(0, 3).map(Number), lum = rgb => { const [r, g, b] = rgb.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const bg = ch(getComputedStyle(row).backgroundColor), ink = ch(getComputedStyle(row.querySelector("b")).color);
    const [hi, lo] = [lum(ink), lum(bg)].sort((a, b) => b - a);
    return { id: row.id, bg: bg.join(","), ink: ink.join(","), contrast: +((hi + 0.05) / (lo + 0.05)).toFixed(2), darkBg: Math.max(...bg) < 80 }; })()`);
  check("row hover: a row painted by a site hover listener stays dark with readable text", !!scripted && scripted.darkBg && scripted.contrast >= 4.5, JSON.stringify(scripted));
  const info = await page.eval(`({ mode: document.documentElement.getAttribute("data-oled-night-mode"), row: document.getElementById("row5").getElementsByTagName("*").length + 1,
    hovered: [...document.querySelectorAll("tr.zA")].find(row => row.matches(":hover"))?.id || null })`);
  check("row hover: the extension themes the dark inbox", info.mode === "crush", info.mode);
  // A crossing changes hover on two rows: the one left and the one entered.
  const budget = 2.4 * info.row;
  check("row hover: moving across rows rechecks each changed row once", sweep / 20 <= budget, `${(sweep / 20).toFixed(1)} decides per crossing, ${info.row} elements per row`);
  check("row hover: scrolling under a resting pointer rechecks each changed row once", scroll / 20 <= budget, `${(scroll / 20).toFixed(1)} decides per wheel tick`);
  check("row hover: the pointer still hovers a row after scrolling", !!info.hovered, info.hovered);
  const revealCrossings = async variant => {
    const tab = await browser.open(), T = tab.sessionId;
    await browser.send("Fetch.enable", { patterns: [{ urlPattern: "https://reveal.example/*" }] }, T);
    await browser.send("Target.activateTarget", { targetId: tab.targetId });
    await browser.send("Profiler.enable", {}, T);
    await tab.go(`https://reveal.example/?${variant}`); await wait(3000);
    await browser.send("Profiler.startPreciseCoverage", { callCount: true, detailed: false }, T);
    await browser.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y: 20 }, T); await wait(400); await decides(T);
    for (let i = 1; i <= 12; i++) { await browser.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y: 20 + i * 40 }, T); await wait(60); }
    await wait(400); const count = await decides(T);
    const paint = await tab.eval(`(() => { const icon = document.querySelector("tr:hover .tools .ic"); return icon && getComputedStyle(icon).backgroundColor; })()`);
    await browser.send("Target.closeTarget", { targetId: tab.targetId });
    return { perCrossing: +(count / 12).toFixed(1), paint };
  };
  const shown = await revealCrossings("open"), inserted = await revealCrossings("late"), parsing = await revealCrossings("held");
  check("hidden hover reveal: content inserted while hidden is decided once when a hover reveals it", inserted.perCrossing <= shown.perCrossing,
    `${inserted.perCrossing} vs ${shown.perCrossing} decides per crossing`);
  check("hidden hover reveal: content measured while parsing is decided once when a hover reveals it", parsing.perCrossing <= shown.perCrossing,
    `${parsing.perCrossing} vs ${shown.perCrossing} decides per crossing`);
  check("hidden hover reveal: revealed content is painted the same however it was first seen", !!shown.paint && inserted.paint === shown.paint && parsing.paint === shown.paint,
    [shown.paint, inserted.paint, parsing.paint].join(" / "));
} finally { await browser.close(); }
console.log(`${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
