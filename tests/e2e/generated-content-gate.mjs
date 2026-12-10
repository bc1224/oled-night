import http from "node:http";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { launchChrome, wait } from "../lab/browser.mjs";

const extPath = resolve(process.env.EXT_PATH || resolve(import.meta.dirname, "../.."));
const source = readFileSync(resolve(extPath, "content.js"), "utf8");
const readOffset = source.indexOf("const pseudoStyle = getComputedStyle(element, `::${pseudo}`)");
if (readOffset < 0) throw new Error("pseudo read not found in content.js");

const swatch = color => `content:"";display:inline-block;width:10px;height:10px;background:${color}`;
const filler = Array.from({ length: 320 }, (_, i) => `.filler-${i}{color:#111;margin:${i % 4}px}`).join("\n");
const opaqueCss = `.badge::before{${swatch("#e2e2e2")}}\n.unused-${"x".repeat(4)}::after{content:"x"}`;
const page = port => `<!doctype html><html><head>
<link rel="stylesheet" href="http://localhost:${port}/opaque.css">
<style>
${filler}
body{margin:0;background:#fff;color:#222;font:14px system-ui}
.tip::after{content:" i";color:#444}
.card{background:#fff;padding:4px;&::before{${swatch("#e8e8e8")}}}
.a + .b::before{${swatch("#e4e4e4")}}
.hov:hover::before{${swatch("#eaeaea")}}
.row{padding:2px 6px;background:#fafafa;color:#333;border-bottom:1px solid #eee}
.row span{color:#555}
</style></head><body>
<div class="badge" id="badge">Badge</div><div class="tip" id="tip">Tip</div><div class="card" id="card">Card</div>
<span class="a">A</span><span class="b" id="b">B</span><div class="hov" id="hov">Hover me</div>
<div id="list"></div>
</body></html>`;

const server = http.createServer((req, res) => {
  const { pathname } = new URL(req.url, "http://localhost");
  if (pathname === "/opaque.css") { res.writeHead(200, { "content-type": "text/css" }); res.end(opaqueCss); return; }
  if (pathname === "/gen.html") { res.writeHead(200, { "content-type": "text/html" }); res.end(page(server.address().port)); return; }
  res.writeHead(404); res.end();
});
await new Promise(done => server.listen(0, "127.0.0.1", done));
const url = `http://127.0.0.1:${server.address().port}/gen.html`;

const browser = await launchChrome({});
let failures = 0, passes = 0;
const check = (name, ok, detail = "") => { ok ? passes++ : failures++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`); };
try {
  await browser.send("Extensions.loadUnpacked", { path: extPath });
  const tab = await browser.open(), S = tab.sessionId;
  await tab.size(1280, 900);
  await browser.send("Profiler.enable", {}, S);
  await browser.send("Profiler.startPreciseCoverage", { callCount: true, detailed: true }, S);
  await tab.go(url); await wait(2500);
  const pseudoReads = async () => {
    const { result } = await browser.send("Profiler.takePreciseCoverage", {}, S);
    let best = null;
    for (const script of result) if (script.url.endsWith("/content.js")) for (const fn of script.functions) for (const range of fn.ranges)
      if (range.startOffset <= readOffset && range.endOffset > readOffset && (!best || range.endOffset - range.startOffset < best.endOffset - best.startOffset)) best = range;
    return best?.count ?? 0;
  };
  const lum = value => { const c = value.match(/[0-9.]+/g).slice(0, 3).map(x => { x /= 255; return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }); return c[0] * .2126 + c[1] * .7152 + c[2] * .0722; };
  const pseudo = (id, which, property = "backgroundColor") => tab.eval(`getComputedStyle(document.getElementById(${JSON.stringify(id)}), "::${which}").${property}`);

  check("generated content: a rule from an unreadable cross-origin sheet is still recolored", lum(await pseudo("badge", "before")) < .15, await pseudo("badge", "before"));
  check("generated content: a nested &::before rule is recolored", lum(await pseudo("card", "before")) < .15, await pseudo("card", "before"));
  check("generated content: a sibling-combinator ::before rule is recolored", lum(await pseudo("b", "before")) < .15, await pseudo("b", "before"));
  check("generated content: generated label ink is lightened", lum(await pseudo("tip", "after", "color")) > .5, await pseudo("tip", "after", "color"));

  await pseudoReads();
  await tab.eval(`document.getElementById("list").innerHTML = Array.from({ length: 300 }, (_, i) => '<div class="row">Result ' + i + ' <span>detail</span></div>').join("")`);
  await wait(1500);
  const reads = await pseudoReads();
  check("generated content: 300 new rows that no ::before/::after rule matches are not read for generated paint", reads <= 30, `${reads} pseudo reads`);
  check("generated content: the new rows are still recolored", lum(await tab.eval(`getComputedStyle(document.querySelector(".row:last-child")).backgroundColor`)) < .15);

  await tab.eval(`document.body.insertAdjacentHTML("beforeend", '<div class="badge" id="badge2">Late badge</div>')`);
  await wait(800);
  check("generated content: a later element matching the cross-origin rule is recolored", lum(await pseudo("badge2", "before")) < .15, await pseudo("badge2", "before"));

  await tab.eval(`(() => { const sheet = [...document.styleSheets].find(s => s.ownerNode?.localName === "style" && !s.ownerNode.id); sheet.insertRule('.late::before{${swatch("#ededed")}}', sheet.cssRules.length);
    document.body.insertAdjacentHTML("beforeend", '<div class="late" id="late">Late rule</div>'); })()`);
  await wait(800);
  check("generated content: a rule added with insertRule applies to a later element", lum(await pseudo("late", "before")) < .15, await pseudo("late", "before"));

  const box = await tab.eval(`(() => { const r = document.getElementById("hov").getBoundingClientRect(); return { x: r.left + 20, y: r.top + r.height / 2 }; })()`);
  await browser.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: box.x, y: box.y }, S);
  await wait(800);
  check("generated content: a :hover::before rule is recolored while hovered", lum(await pseudo("hov", "before")) < .15, await pseudo("hov", "before"));
} finally {
  await browser.close();
  server.close();
}
console.log(`\n${passes} passed, ${failures} failed`);
process.exitCode = failures ? 1 : 0;
