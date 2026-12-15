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
window.nextTask = () => new Promise(done => setTimeout(() => { const el = card(); setTimeout(() => done(+lum(getComputedStyle(el).backgroundColor).toFixed(3)), 0); }, 0));
window.inFrame = () => new Promise(done => requestAnimationFrame(() => endOfFrame(card()).then(done)));
window.afterMarker = () => new Promise(done => setTimeout(() => requestAnimationFrame(() => endOfFrame(card()).then(done)), 0));
let armed = null;
window.startLoop = () => { const loop = () => { if (armed) { const done = armed; armed = null; endOfFrame(card()).then(done); } requestAnimationFrame(loop); }; requestAnimationFrame(loop); };
window.beforeMarker = () => new Promise(done => { armed = done; });
</script></body></html>`).toString("base64");

const rows = Array.from({ length: 1000 }, (_, i) => `<div class="row"><span>Message ${i}</span><b>Subject</b><span>Preview</span></div>`).join("");
const longHtml = Buffer.from(`<!doctype html><html><head><style>
body{margin:0;font:14px system-ui;background:#fff;color:#222}.row{height:24px}#pulse{width:20px;height:4px;background:#fff}
body.alt .row{background:#f4f4f4}body.state-1 .row b{color:#333}
</style></head><body><input id="search" type="search"><div id="pulse"></div><div id="history">${rows}</div>
<script>
window.typeBurst = (keys, gap) => new Promise(done => { let left = keys; const id = setInterval(() => { document.body.classList.toggle("state-" + (left % 2)); if (!--left) { clearInterval(id); done(); } }, gap); });
window.pulse = () => { const step = () => { document.getElementById("pulse").classList.toggle("on"); requestAnimationFrame(step); }; requestAnimationFrame(step); };
const lum = v => { const c = v.match(/[0-9.]+/g).slice(0, 3).map(x => { x /= 255; return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }); return c[0] * .2126 + c[1] * .7152 + c[2] * .0722; };
window.lastRowLum = () => lum(getComputedStyle(document.querySelector(".row:last-child")).backgroundColor);
</script></body></html>`).toString("base64");

const browser = await launchChrome({ onEvent(event) {
  if (event.method !== "Fetch.requestPaused") return;
  browser.send("Fetch.fulfillRequest", { requestId: event.params.requestId, responseCode: 200,
    responseHeaders: [{ name: "Content-Type", value: "text/html" }], body: event.params.request.url.endsWith("/long") ? longHtml : html }, event.sessionId);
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
  const calls = async name => { const { result } = await browser.send("Profiler.takePreciseCoverage", {}, S); let n = 0;
    for (const script of result) if (script.url.endsWith("/content.js")) for (const fn of script.functions) if (fn.functionName === name) n += fn.ranges[0].count;
    return n; };
  const flushes = () => calls("flush");
  await browser.send("Profiler.startPreciseCoverage", { callCount: true, detailed: false }, S);

  check("task batching: an update made in an idle page's frame callback is dark in that frame", await page.eval("inFrame()") < 0.05);
  check("task batching: an update made in an ordinary task is dark when it first paints", await page.eval("inTask()") < 0.05);

  await page.eval("burst(10)"); await wait(150); await flushes();
  const rounds = 6, tasks = 10;
  for (let round = 0; round < rounds; round++) { await page.eval(`burst(${tasks})`); await wait(150); }
  const perRound = await flushes() / rounds;
  check("task batching: updates from many tasks take at most one pass per task", perRound <= tasks + 2, `${perRound.toFixed(1)} passes per ${tasks} task updates`);
  await page.eval("burst(3)"); await wait(40);
  const between = [];
  for (let i = 0; i < 6; i++) between.push(await page.eval("nextTask()"));
  check("task batching: an update made in a task while the page keeps changing is dark before the next task runs", between.every(value => value < 0.05), JSON.stringify(between));
  const painted = await page.eval(`[...document.querySelectorAll(".card")].every(el => lum(getComputedStyle(el).backgroundColor) < 0.05)`);
  check("task batching: every batched card is dark", painted);

  check("task batching: a frame callback that runs after the batching marker is dark in that frame", await page.eval("afterMarker()") < 0.05);
  await wait(2500);
  await page.eval("startLoop()"); await wait(100);
  await page.eval("burst(3)"); await wait(300);
  check("task batching: a frame callback that runs before the batching marker is dark in that frame", await page.eval("beforeMarker()") < 0.05);
  await page.eval("burst(3)"); await wait(300);
  check("task batching: a task update while a page animation runs is dark when it first paints", await page.eval("inTask()") < 0.05);

  await page.go("https://shop.example/long"); await wait(2500);
  const elements = await page.eval("document.querySelectorAll('#history *').length");
  await calls("decide");
  await page.eval("typeBurst(26, 30)"); await wait(150);
  const typing = await calls("decide");
  check("task batching: fast typing does not repeat background recoloring of a large section", typing <= elements, `${typing} decisions for ${elements} elements`);
  await page.eval("pulse()"); await wait(300);
  await page.eval("document.body.classList.add('alt')");
  await wait(2500);
  check("task batching: background recoloring finishes while the page updates every frame", await page.eval("lastRowLum()") < 0.05);
} finally { await browser.close(); }
console.log(`${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
