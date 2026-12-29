import { resolve } from "node:path";
import { launchChrome, wait } from "../lab/browser.mjs";
import { ENGINE, readCounts } from "../lab/engine.mjs";

const icon = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><rect width="16" height="16" fill="#e0e0e0"/></svg>');
const html = Buffer.from(`<!doctype html><html><head><style>
body{margin:0;font:14px system-ui;background:#fff;color:#222}
header{position:sticky;top:0;background:#fff;border-bottom:1px solid #ddd;padding:8px}
.nest{padding:1px}.nest span{color:#555}
input{font:inherit;padding:4px;border:1px solid #888;background:#fff;color:#111}
#results{background:#fff;border:1px solid #ccc;margin:4px 8px}
.row{display:flex;gap:8px;align-items:center;padding:4px 8px;background:#fff;color:#111}
.row:nth-child(odd){background:#f6f6f6}
.row .mark::before{content:"";display:inline-block;width:10px;height:10px;border-radius:50%;background:#9a9a9a}
.row b{color:#0f1111}.row .hint{color:#565959}
.row[aria-selected=true]{background:#e7f4f5}.row[aria-selected=true]:hover{background:#d4ecee}
.row.fade{transition:background-color .3s}
.row img{width:16px;height:16px}
#probe{width:1px;height:1px}
</style></head><body><header>${"<div class=nest>".repeat(8)}<span>Search</span> <input id="search" type="search">${"</div>".repeat(8)}</header><div id="probe"></div><div id="results"></div>
<script>
const results = document.getElementById("results"), search = document.getElementById("search");
const row = (q, i) => '<div class="row' + (i === 5 ? ' fade' : '') + '"' + (i === 2 ? ' aria-selected="true"' : '') + (i === 7 ? ' style="background:#fff3cd"' : '') +
  '><span class="mark"></span><img src="${icon}" alt=""><div class="text"><b>' + q + ' suggestion ' + i + '</b> <span class="hint">in Everything</span></div></div>';
const render = q => { results.innerHTML = Array.from({ length: 100 }, (_, i) => row(q, i)).join(""); };
render(new URLSearchParams(location.search).get("q") || "");
const lum = v => { const c = v.match(/[0-9.]+/g).slice(0, 3).map(x => { x /= 255; return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }); return c[0] * .2126 + c[1] * .7152 + c[2] * .0722; };
const watched = () => [0, 1, 2, 5, 7].map(i => results.children[i]);
let probeWidth = 1, probeWaiter = null;
new ResizeObserver(() => { const done = probeWaiter; probeWaiter = null; done?.(); }).observe(document.getElementById("probe"));
const endOfFrame = () => new Promise(done => { probeWaiter = () => done(Math.max(...watched().map(el => lum(getComputedStyle(el).backgroundColor))));
  document.getElementById("probe").style.width = (probeWidth = probeWidth === 1 ? 2 : 1) + "px"; });
window.frames = [];
search.addEventListener("input", () => { render(search.value); endOfFrame().then(first => { frames.push(first);
  requestAnimationFrame(() => endOfFrame().then(next => frames.push(next))); }); });
window.outsideWrites = 0;
new MutationObserver(records => { for (const r of records) if (r.target.closest?.("header") && /measure|noanim/.test(r.attributeName)) outsideWrites++; })
  .observe(document.documentElement, { subtree: true, attributes: true });
window.snapshot = () => [...results.children].map(el => { const s = getComputedStyle(el), b = el.querySelector("b"), m = el.querySelector(".mark");
  return [s.backgroundColor, s.color, getComputedStyle(b).color, getComputedStyle(el.querySelector(".hint")).color, getComputedStyle(m, "::before").backgroundColor, getComputedStyle(el.querySelector("img")).filter].join("|"); });
</script></body></html>`).toString("base64");

const art = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200"><rect width="400" height="200" fill="#1d3557"/></svg>').toString("base64");
const hero = Buffer.from(`<!doctype html><html><head><style>body{margin:0;background:#fff;color:#222;font:16px system-ui}.hero{position:relative;width:400px;height:200px}
.hero img{position:absolute;left:0;top:0}.copy{position:absolute;left:20px;top:20px;color:#fff;font-weight:700}</style></head>
<body><div class="hero"><img id="late" alt=""><div class="copy" id="copy">Big sale today</div></div><p>Plain text</p>
<script>setTimeout(() => { late.src = "https://suggest.example/art.img"; }, 100)</script></body></html>`).toString("base64");

const browser = await launchChrome({ onEvent(event) {
  if (event.method !== "Fetch.requestPaused") return;
  const url = event.params.request.url, image = url.endsWith(".img");
  const fulfill = () => browser.send("Fetch.fulfillRequest", { requestId: event.params.requestId, responseCode: 200,
    responseHeaders: [{ name: "Content-Type", value: image ? "image/svg+xml" : "text/html" }], body: image ? art : url.endsWith("/hero") ? hero : html }, event.sessionId);
  if (image) setTimeout(fulfill, 3000); else fulfill();
} });
let failures = 0, passes = 0;
const check = (name, ok, detail = "") => { ok ? passes++ : failures++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`); };
const text = "noise cancelling";
try {
  await browser.send("Extensions.loadUnpacked", { path: resolve(process.env.EXT_PATH || resolve(import.meta.dirname, "../..")) });
  const page = await browser.open(), S = page.sessionId;
  await page.size(1280, 900);
  await browser.send("Fetch.enable", { patterns: [{ urlPattern: "https://suggest.example/*" }] }, S);
  await browser.send("Target.activateTarget", { targetId: page.targetId });
  await browser.send("Profiler.enable", {}, S);
  await browser.send("Performance.enable", {}, S);
  await page.go("https://suggest.example/"); await wait(2500);
  await page.eval("search.focus()"); await wait(300);
  const metrics = async () => Object.fromEntries((await browser.send("Performance.getMetrics", {}, S)).metrics.map(m => [m.name, m.value]));
  const calls = async name => { const { result } = await browser.send("Profiler.takePreciseCoverage", {}, S); return readCounts(result)[name] || 0; };
  await browser.send("Profiler.startPreciseCoverage", { callCount: true, detailed: false }, S);
  await calls("decide"); await page.eval("outsideWrites = 0");
  const before = await metrics();
  for (const key of text) {
    await browser.send("Input.dispatchKeyEvent", { type: "keyDown", key, text: key }, S);
    await browser.send("Input.dispatchKeyEvent", { type: "keyUp", key }, S);
    await wait(120);
  }
  await wait(1500);
  const after = await metrics(), decisions = await calls("decide"), outside = await page.eval("outsideWrites");
  const keys = text.length, frames = await page.eval("frames");
  const lightest = Math.max(...frames);
  console.log(JSON.stringify({ decisionsPerKey: +(decisions / keys).toFixed(1), recalcsPerKey: +((after.RecalcStyleCount - before.RecalcStyleCount) / keys).toFixed(1),
    styleMsPerKey: +((after.RecalcStyleDuration - before.RecalcStyleDuration) * 1000 / keys).toFixed(1), scriptMsPerKey: +((after.ScriptDuration - before.ScriptDuration) * 1000 / keys).toFixed(1), outsideWritesPerKey: +(outside / keys).toFixed(1) }));
  check("typing churn: every rebuilt row is dark in the frame it first paints and the next", frames.length === keys * 2 && lightest < 0.15, `${frames.length} frames, lightest ${lightest.toFixed(3)}`);
  // Recoloring never decides an image. Inverting reads each one, once.
  const rebuilt = await page.eval(`results.querySelectorAll('*').length - ${ENGINE.lightInvert ? 0 : "results.querySelectorAll('img').length"}`);
  check("typing churn: each rebuild decides its new elements once, not again after their images load", decisions / keys <= rebuilt * 1.1, `${(decisions / keys).toFixed(1)} decisions per key for ${rebuilt} elements per rebuild`);
  check("typing churn: typing does not toggle measurement on the header around the input", outside === 0, `${outside} header measurement writes`);
  const typed = await page.eval("snapshot()");
  await page.go("https://suggest.example/?q=" + encodeURIComponent(text)); await wait(2500);
  const fresh = await page.eval("snapshot()");
  const differ = typed.map((value, i) => value === fresh[i] ? null : `row ${i}: typed ${value} fresh ${fresh[i]}`).filter(Boolean);
  check("typing churn: colors after typing match a fresh load of the same list", differ.length === 0, differ.slice(0, 3).join("; "));
  const kinds = await page.eval("(() => { const bg = i => getComputedStyle(results.children[i]).backgroundColor; return [bg(0), bg(1), bg(2), bg(7)]; })()");
  check("typing churn: striped, plain, selected and inline-colored rows keep distinct colors", new Set(kinds).size === 4, kinds.join(" / "));

  await page.go("https://suggest.example/hero"); await wait(600);
  const unloaded = await page.eval("getComputedStyle(copy).color");
  await wait(4500);
  const loaded = await page.eval("getComputedStyle(copy).color");
  // An inverted page is already black behind this text, so it is white from the start.
  check("typing churn: text over artwork that loads late is rechecked once the artwork has a size", (ENGINE.lightInvert || unloaded !== loaded) && loaded === "rgb(255, 255, 255)", `${unloaded} then ${loaded}`);
} finally { await browser.close(); }
console.log(`${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
