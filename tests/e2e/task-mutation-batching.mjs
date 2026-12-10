import { resolve } from "node:path";
import { launchChrome, wait } from "../lab/browser.mjs";

const html = Buffer.from(`<!doctype html><html><head><style>
body{margin:0;font:15px system-ui;background:#fff;color:#222}
#list{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;padding:12px}
.card{background:#fff;border:1px solid #ddd;border-radius:8px;padding:10px}
.card h3{margin:0 0 4px;font-size:15px}.card p{margin:0;color:#555}.card span{color:#0a58ca}
#probe{width:1px;height:1px}
</style></head><body><header><h1>Results</h1><input id="search" type="search"></header><div id="probe"></div><div id="list"></div>
<script>
let serial = 0;
const card = () => { const el = document.createElement("div"); el.className = "card"; el.id = "c" + serial++;
  el.innerHTML = "<h3>Item " + serial + "</h3><p>Muted line</p><span>Link</span>"; document.getElementById("list").append(el); return el; };
const lum = v => { const c = v.match(/[0-9.]+/g).slice(0, 3).map(x => { x /= 255; return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }); return c[0] * .2126 + c[1] * .7152 + c[2] * .0722; };
let probeWidth = 1, probeWaiter = null;
new ResizeObserver(() => { const done = probeWaiter; probeWaiter = null; done?.(); }).observe(document.getElementById("probe"));
window.endOfFrame = el => new Promise(done => { probeWaiter = () => done(+lum(getComputedStyle(el).backgroundColor).toFixed(3));
  document.getElementById("probe").style.width = (probeWidth = probeWidth === 1 ? 2 : 1) + "px"; });
window.burst = tasks => new Promise(done => { let left = tasks; for (let i = 0; i < tasks; i++) setTimeout(() => { card(); if (!--left) done(); }, 0); });
window.inTask = () => new Promise(done => setTimeout(() => endOfFrame(card()).then(done), 0));
window.inFrame = () => new Promise(done => requestAnimationFrame(() => endOfFrame(card()).then(done)));
window.afterMarker = () => new Promise(done => setTimeout(() => requestAnimationFrame(() => endOfFrame(card()).then(done)), 0));
let armed = null;
window.startLoop = () => { const loop = () => { if (armed) { const done = armed; armed = null; endOfFrame(card()).then(done); } requestAnimationFrame(loop); }; requestAnimationFrame(loop); };
window.beforeMarker = () => new Promise(done => { armed = done; });
</script></body></html>`).toString("base64");

const browser = await launchChrome({ onEvent(event) {
  if (event.method !== "Fetch.requestPaused") return;
  browser.send("Fetch.fulfillRequest", { requestId: event.params.requestId, responseCode: 200,
    responseHeaders: [{ name: "Content-Type", value: "text/html" }], body: html }, event.sessionId);
} });
let failures = 0, passes = 0;
const check = (name, ok, detail = "") => { ok ? passes++ : failures++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`); };
try {
  await browser.send("Extensions.loadUnpacked", { path: resolve(process.env.EXT_PATH || resolve(import.meta.dirname, "../..")) });
  const page = await browser.open(), S = page.sessionId;
  await page.size(1280, 900);
  await browser.send("Fetch.enable", { patterns: [{ urlPattern: "https://shop.example/*" }] }, S);
  await browser.send("Target.activateTarget", { targetId: page.targetId });
  await browser.send("Profiler.enable", {}, S);
  await page.go("https://shop.example/"); await wait(2500);
  const flushes = async () => { const { result } = await browser.send("Profiler.takePreciseCoverage", {}, S); let n = 0;
    for (const script of result) if (script.url.endsWith("/content.js")) for (const fn of script.functions) if (fn.functionName === "flush") n += fn.ranges[0].count;
    return n; };
  await browser.send("Profiler.startPreciseCoverage", { callCount: true, detailed: false }, S);

  check("task batching: an update made in an idle page's frame callback is dark in that frame", await page.eval("inFrame()") < 0.05);
  check("task batching: an update made in an ordinary task is dark when it first paints", await page.eval("inTask()") < 0.05);

  await page.eval("burst(10)"); await wait(150); await flushes();
  const rounds = 6, tasks = 10;
  for (let round = 0; round < rounds; round++) { await page.eval(`burst(${tasks})`); await wait(150); }
  const perRound = await flushes() / rounds;
  check("task batching: updates from many tasks between two frames share one pre-paint pass", perRound <= 3, `${perRound.toFixed(1)} passes per ${tasks} task updates`);
  const painted = await page.eval(`[...document.querySelectorAll(".card")].every(el => lum(getComputedStyle(el).backgroundColor) < 0.05)`);
  check("task batching: every batched card is dark", painted);

  check("task batching: a frame callback that runs after the batching marker is dark in that frame", await page.eval("afterMarker()") < 0.05);
  await wait(2500);
  await page.eval("startLoop()"); await wait(100);
  await page.eval("burst(3)"); await wait(300);
  check("task batching: a frame callback that runs before the batching marker is dark in that frame", await page.eval("beforeMarker()") < 0.05);
  await page.eval("burst(3)"); await wait(300);
  check("task batching: a task update while a page animation runs is dark when it first paints", await page.eval("inTask()") < 0.05);
} finally { await browser.close(); }
console.log(`${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
