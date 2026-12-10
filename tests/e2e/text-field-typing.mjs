import { resolve } from "node:path";
import { launchChrome, wait } from "../lab/browser.mjs";

const html = Buffer.from(`<!doctype html><html><head><style>
body{margin:0;font:14px system-ui;background:#fff;color:#222}
.nest{padding:1px;color:#333}
input{font:inherit;padding:4px;border:1px solid #888;background:#fff;color:#111}
#plain:placeholder-shown{background:#dfe8ff}
#code:invalid{background:#ffd0d0}
#age:out-of-range{background:#ffe2b0}
</style></head><body>${"<div class=nest>".repeat(8)}<span>Search</span>
<input id="plain" placeholder="Type here"> <input id="code" pattern="[a-z]*"> <input id="age" type="number" min="1" max="9">${"</div>".repeat(8)}
<script>
window.outsideWrites = 0;
new MutationObserver(records => { for (const r of records) if (r.target.localName !== "input" && /measure|noanim/.test(r.attributeName)) outsideWrites++; })
  .observe(document.documentElement, { subtree: true, attributes: true });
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
  await browser.send("Fetch.enable", { patterns: [{ urlPattern: "https://field.example/*" }] }, S);
  await browser.send("Target.activateTarget", { targetId: page.targetId });
  await browser.send("Profiler.enable", {}, S);
  await page.go("https://field.example/"); await wait(2000);
  const calls = async name => { const { result } = await browser.send("Profiler.takePreciseCoverage", {}, S); let n = 0;
    for (const script of result) if (script.url.endsWith("/content.js")) for (const fn of script.functions) if (fn.functionName === name) n += fn.ranges[0].count;
    return n; };
  const type = async (text, gap = 80) => { for (const key of text) {
    await browser.send("Input.dispatchKeyEvent", { type: "keyDown", key, text: key }, S);
    await browser.send("Input.dispatchKeyEvent", { type: "keyUp", key }, S);
    await wait(gap); } };
  const erase = async count => { for (let i = 0; i < count; i++) {
    await browser.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Backspace", code: "Backspace", windowsVirtualKeyCode: 8 }, S);
    await browser.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Backspace", code: "Backspace", windowsVirtualKeyCode: 8 }, S);
    await wait(80); } };
  const bg = id => page.eval(`getComputedStyle(document.getElementById(${JSON.stringify(id)})).backgroundColor`);
  await browser.send("Profiler.startPreciseCoverage", { callCount: true, detailed: false }, S);

  await page.eval("plain.focus()"); await wait(300);
  const empty = await bg("plain");
  await type("w"); await wait(400);
  const typed = await bg("plain");
  check("typing: the first character repaints a field whose :placeholder-shown rule changes its background", typed !== empty, `${empty} -> ${typed}`);
  await calls("decide"); await page.eval("outsideWrites = 0");
  await type("ireless headphones");
  await wait(600);
  const decisions = await calls("decide"), writes = await page.eval("outsideWrites");
  check("typing: keys that leave the field's state unchanged do not re-decide it", decisions <= 3, `${decisions} decisions for 18 keys`);
  check("typing: keys that leave the field's state unchanged do not toggle measurement on its ancestors", writes === 0, `${writes} ancestor writes`);
  await erase(19); await wait(400);
  check("typing: erasing back to empty restores the :placeholder-shown paint", await bg("plain") === empty, `${await bg("plain")} vs ${empty}`);

  await page.eval("code.focus()"); await wait(300);
  await type("abc"); await wait(400);
  const valid = await bg("code");
  await type("1"); await wait(400);
  const invalid = await bg("code");
  check("typing: a character that makes the value :invalid repaints the field", invalid !== valid, `${valid} -> ${invalid}`);
  await erase(1); await wait(400);
  check("typing: removing it repaints the field back", await bg("code") === valid, `${await bg("code")} vs ${valid}`);

  await page.eval("age.focus()"); await wait(300);
  await type("5"); await wait(400);
  const inRange = await bg("age");
  await type("0"); await wait(400);
  check("typing: a value that goes :out-of-range repaints the field", await bg("age") !== inRange, `${inRange} -> ${await bg("age")}`);
  await page.eval("document.activeElement.blur(); plain.value = ''"); await wait(400);
  await page.eval("plain.focus(); plain.blur()"); await wait(400);
  const blank = await bg("plain");
  await page.eval("plain.focus()"); await wait(300);
  await page.eval("plain.value = 'set by script'");
  await wait(300);
  await browser.send("Input.dispatchKeyEvent", { type: "keyDown", key: "ArrowLeft", code: "ArrowLeft", windowsVirtualKeyCode: 37 }, S);
  await browser.send("Input.dispatchKeyEvent", { type: "keyUp", key: "ArrowLeft", code: "ArrowLeft", windowsVirtualKeyCode: 37 }, S);
  await wait(400);
  check("typing: a value set by script after focus repaints the field on the next key", await bg("plain") === typed && typed !== blank, `${blank} -> ${await bg("plain")}, typed ${typed}`);
  for (const id of ["plain", "code", "age"]) {
    const color = await bg(id), lum = color.match(/[0-9.]+/g).slice(0, 3).reduce((a, x) => a + +x, 0) / 3;
    check(`typing: #${id} stays dark after typing`, lum < 90, color);
  }
} finally {
  await browser.close();
}
console.log(`\n${passes} passed, ${failures} failed`);
process.exitCode = failures ? 1 : 0;
