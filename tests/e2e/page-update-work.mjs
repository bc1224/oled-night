// Ordinary page updates must not make the extension read unrelated elements
// again: late style sheets, scripted animations, lazy images beside text, and
// small changes while a long page is still being read. Work is counted exactly
// by V8 coverage, and every case also checks that the update itself is painted.
import { resolve } from "node:path";
import { launchChrome, wait } from "../lab/browser.mjs";

const rowList = n => Array.from({ length: n }, (_, i) => `<div class="row"><span>Item ${i}</span><b>Name</b></div>`).join("");
const rows = rowList(600);
const head = `<!doctype html><html><head><meta charset="utf-8"><style>
body{margin:0;font:14px system-ui;background:#fff;color:#222}.row{height:24px;background:#fff}
.panel{background:#fff;color:#222;padding:8px}#stage{position:relative;width:600px;height:200px}
#layer{position:absolute;inset:0;background:#fff;clip-path:inset(0 var(--stop,10%) 0 0)}
#far{height:200px;background:linear-gradient(90deg,#fff var(--stop,10%),#eee)}#stage p{position:relative;margin:0;padding:20px}
.media{position:relative;width:600px;height:60px}.media img{position:absolute;left:0;top:0;width:24px;height:24px}.media.cover img{width:600px;height:60px}
.media p{position:relative;margin:0;padding:20px 0 0 40px}
</style>`;
const script = `<script>
const $ = id => document.getElementById(id);
const lum = v => { const c = v.match(/[0-9.]+/g).slice(0, 3).map(x => { x /= 255; return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }); return c[0] * .2126 + c[1] * .7152 + c[2] * .0722; };
window.paint = selector => { const s = getComputedStyle(document.querySelector(selector)); return { bg: +lum(s.backgroundColor).toFixed(3), ink: +lum(s.color).toFixed(3) }; };
window.sheet = css => { const style = document.createElement("style"); style.textContent = css; document.head.append(style); };
window.nest = depth => { let parent = $("mount"); for (let i = 0; i < depth; i++) { const box = document.createElement("div"); box.className = "panel";
  const style = document.createElement("style"); style.textContent = ".nest-" + i + "{padding:1px}"; box.append(style); parent.append(box); parent = box; } parent.append("Nested text"); parent.id = "deepest"; };
window.animate = (id, ms) => new Promise(done => { const end = performance.now() + ms; let n = 0; const step = () => { $(id).style.setProperty("--stop", (n++ % 90) + "%");
  performance.now() < end ? requestAnimationFrame(step) : done(n); }; requestAnimationFrame(step); });
window.walkClasses = async times => { for (let i = 0; i < times; i++) { for (const img of document.querySelectorAll(".media img")) img.className = "state-" + i; await new Promise(done => setTimeout(done, 30)); } };
</script>`;
const icon = `<img alt="" src="https://shop.example/icon.svg">`;
const page = `${head}</head><body><div id="mount"></div>
<div id="promo" class="promo panel"><span class="tag">Offer</span></div>
<div id="stage"><div id="layer"></div><p id="caption">Caption beside an animated layer</p></div>
${Array.from({ length: 10 }, (_, i) => `<div class="media" id="m${i}">${icon}<p><span>Team ${i}</span></p></div>`).join("")}
<div id="list">${rows}</div><div id="far"></div>${script}</body></html>`;
const longPage = `${head}</head><body><div id="list"><section id="part">${rowList(200)}</section>${rows.repeat(8)}</div>${script}</body></html>`;

const browser = await launchChrome({ onEvent(event) {
  if (event.method !== "Fetch.requestPaused") return;
  const url = event.params.request.url;
  const [type, body] = url.endsWith(".svg") ? ["image/svg+xml", `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><rect width="24" height="24" fill="#c33"/></svg>`] :
    ["text/html", url.endsWith("/long") ? longPage : page];
  browser.send("Fetch.fulfillRequest", { requestId: event.params.requestId, responseCode: 200,
    responseHeaders: [{ name: "Content-Type", value: type }], body: Buffer.from(body).toString("base64") }, event.sessionId);
} });
let failures = 0, passes = 0;
const check = (name, ok, detail = "") => { ok ? passes++ : failures++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`); };
try {
  await browser.send("Extensions.loadUnpacked", { path: resolve(process.env.EXT_PATH || resolve(import.meta.dirname, "../..")) });
  const tab = await browser.open(), S = tab.sessionId;
  await tab.size(1280, 900);
  await browser.send("Fetch.enable", { patterns: [{ urlPattern: "https://shop.example/*" }] }, S);
  await browser.send("Target.activateTarget", { targetId: tab.targetId });
  await browser.send("Profiler.enable", {}, S);
  await browser.send("Profiler.startPreciseCoverage", { callCount: true, detailed: false }, S);
  const counts = async () => { const { result } = await browser.send("Profiler.takePreciseCoverage", {}, S), n = {};
    for (const script of result) if (script.url.endsWith("/content.js")) for (const fn of script.functions) n[fn.functionName] = (n[fn.functionName] || 0) + fn.ranges[0].count;
    return n; };
  // Waits until no element has been read for a while, then measures one action.
  const settle = async () => { for (let quiet = 0, i = 0; quiet < 3 && i < 60; i++) { await wait(200); quiet = (await counts()).decide ? 0 : quiet + 1; } };
  const work = async (action, pause = 1200) => { await settle(); await tab.eval(action); await wait(pause); return counts(); };
  const dark = async selector => { const p = await tab.eval(`paint(${JSON.stringify(selector)})`); return { ok: p.bg < 0.05 && p.ink > 0.3, detail: JSON.stringify(p) }; };

  await tab.go("https://shop.example/"); await wait(1500);
  const elements = await tab.eval("document.querySelectorAll('body *').length");

  const nested = await work("nest(12)");
  check("page updates: nested inserts look at each new sheet a bounded number of times", nested.pageSheetFingerprint <= 12 * 3, `${nested.pageSheetFingerprint} looks at 12 sheets`);
  const deepest = await dark("#deepest"); check("page updates: nested inserts are dark", deepest.ok, deepest.detail);

  const nestedCss = await work(`sheet(".promo{background:#fafafa;& .tag{color:#333}&:hover{color:#111}}")`);
  check("page updates: a sheet with nested rules reads only what it matches", (nestedCss.decide || 0) < elements / 10, `${nestedCss.decide || 0} reads, ${elements} elements`);
  const promo = await dark("#promo"); check("page updates: a sheet with nested rules is painted dark", promo.ok, promo.detail);

  const large = await work(`sheet(Array.from({length:700},(_,i)=>".unused-"+i+"{color:#333}").join("")+".promo{background:#f0f0f0}")`);
  check("page updates: a large sheet reads only what it matches", (large.decide || 0) < elements / 10, `${large.decide || 0} reads, ${elements} elements`);
  const promoLarge = await dark("#promo"); check("page updates: a large sheet is painted dark", promoLarge.ok, promoLarge.detail);

  for (const [id, name] of [["layer", "a layer behind text that a script moves"], ["far", "an off-screen gradient that a script animates"]]) {
    await settle();
    const frames = await tab.eval(`animate("${id}", 1500)`); await wait(400);
    const reads = (await counts()).decide || 0;
    check(`page updates: ${name} is not read again every frame`, frames > 60 && reads < frames / 2, `${reads} reads in ${frames} frames`);
  }
  await tab.eval(`$("layer").style.background = "#fff"`); await wait(300);
  const layer = await tab.eval(`paint("#layer")`); check("page updates: a color written to that layer is still painted dark", layer.bg < 0.05, JSON.stringify(layer));

  const small = await work("walkClasses(10)");
  check("page updates: a small image changing class does not read the text beside it", (small.decide || 0) <= 10 * 10 * 2, `${small.decide || 0} reads for 100 class changes`);
  const ink = async () => (await tab.eval(`paint("#m0 span")`)).ink;
  const inkBefore = await ink();
  const covered = await work(`$("m0").classList.add("cover"); document.querySelector("#m0 img").className = "big"`);
  check("page updates: an image grown behind its text reads the text again", (covered.decide || 0) >= 2, `${covered.decide || 0} reads, ink ${inkBefore} then ${await ink()}`);
  const uncovered = await work(`$("m0").classList.remove("cover"); document.querySelector("#m0 img").className = "small"`);
  check("page updates: text stays readable after the image shrinks again", (uncovered.decide || 0) >= 2 && await ink() > 0.3, `${uncovered.decide || 0} reads, ink ${await ink()}`);

  await tab.go("https://shop.example/long"); await settle();
  const total = await tab.eval("document.querySelectorAll('body *').length");
  const section = await tab.eval("$('part').querySelectorAll('*').length");
  await work(`sheet("#list.b .row{color:#333}#part.hot .row{background:#fafafa}")`, 4000);
  const repeated = await work(`new Promise(done => { $("list").className = "b"; let n = 0; const id = setInterval(() => { $("part").classList.toggle("hot"); if (++n === 3) { clearInterval(id); done(); } }, 200); })`, 6000);
  check("page updates: a section changing during a long read does not repeat the long read", repeated.decide > 0 && repeated.decide < total + 4 * section, `${repeated.decide || 0} reads, ${total} elements, ${section} in the section`);
  const last = await dark(".row:last-child"); check("page updates: the end of the long page is still reached", last.ok, last.detail);
  const part = await dark("#part .row"); check("page updates: the section that changed is painted dark", part.ok, part.detail);
} finally { await browser.close(); }
console.log(`${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
