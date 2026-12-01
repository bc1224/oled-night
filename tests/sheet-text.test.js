const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
require("../settings.js");
let handler;
const requests = [];
const responses = {
  "https://cdn.test/site.css": { status: 200, type: "text/css; charset=utf-8", body: ".a{color:red}" },
  "https://cdn.test/script.js": { status: 200, type: "application/javascript", body: "alert(1)" },
  "https://cdn.test/huge.css": { status: 200, type: "text/css", length: 2000000, body: "" },
  "https://cdn.test/big.css": { status: 200, type: "text/css", body: "a{}".padEnd(900000, " ") },
  "https://cdn.test/missing.css": { status: 404, type: "text/css", body: "" }
};
const context = vm.createContext({
  OledNightSettings: global.OledNightSettings, URL, console, AbortController, setTimeout, clearTimeout,
  async fetch(href, init) {
    requests.push({ href, init });
    const entry = responses[href];
    if (!entry) throw new TypeError("network");
    return {
      ok: entry.status === 200,
      headers: { get: name => name === "content-type" ? entry.type : name === "content-length" ? String(entry.length ?? entry.body.length) : null },
      async text() { return entry.body; }
    };
  },
  chrome: {
    commands: { onCommand: { addListener() {} } },
    storage: { onChanged: { addListener() {} }, sync: { async get(defaults) { return defaults; }, async set() {} } },
    tabs: { async query() { return []; } },
    runtime: { id: "self", onInstalled: { addListener() {} }, onStartup: { addListener() {} }, onMessage: { addListener(fn) { handler = fn; } } }
  }
});
vm.runInContext(fs.readFileSync(require.resolve("../background.js"), "utf8"), context);
const page = { id: "self", tab: { id: 7 }, frameId: 0, url: "https://news.test/" };
const ask = (href, sender = page) => new Promise(resolve => {
  const async = handler({ type: "oled-night-sheet-text", href }, sender, resolve);
  if (async !== true) resolve(undefined);
});
(async () => {
  assert.equal(handler({ type: "other" }, page, () => assert.fail("unrelated message answered")), undefined);
  assert.equal(await ask("https://cdn.test/site.css"), ".a{color:red}");
  const sent = requests.at(-1).init;
  assert.equal(sent.credentials, "omit");
  assert.equal(sent.redirect, "error");
  assert.equal(sent.referrerPolicy, "no-referrer");
  assert.equal(await ask("https://cdn.test/script.js"), null, "non-CSS responses are refused");
  assert.equal(await ask("https://cdn.test/huge.css"), null, "oversized sheets are refused");
  assert.equal(await ask("https://cdn.test/missing.css"), null, "failed responses are refused");
  assert.equal(await ask("https://cdn.test/offline.css"), null, "network errors are refused");
  const before = requests.length;
  for (const href of ["file:///etc/passwd", "chrome-extension://x/a.css", "https://user:pw@cdn.test/site.css", "not a url"]) assert.equal(await ask(href), null, href);
  assert.equal(requests.length, before, "unsafe URLs are never fetched");
  const blocked = [];
  await new Promise(resolve => handler({ type: "oled-night-sheet-text", href: "https://cdn.test/site.css" }, { ...page, id: "other" }, value => { blocked.push(value); resolve(); }));
  await new Promise(resolve => handler({ type: "oled-night-sheet-text", href: "https://cdn.test/site.css" }, { id: "self", url: "chrome-extension://self/popup.html" }, value => { blocked.push(value); resolve(); }));
  assert.deepEqual(blocked, [null, null], "only this extension's content scripts may ask");
  assert.equal(requests.length, before);
  const frame = { ...page, url: "https://budget.test/" };
  for (let i = 0; i < 16; i++) await ask("https://cdn.test/site.css", frame);
  const spent = requests.length;
  assert.equal(await ask("https://cdn.test/site.css", frame), null, "per-page budget stops further requests");
  assert.equal(requests.length, spent);
  assert.equal(await ask("https://cdn.test/site.css", { ...frame, url: "https://budget.test/next" }), ".a{color:red}", "a new page gets a fresh budget");
  const heavy = { ...page, url: "https://heavy.test/" };
  for (let i = 0; i < 3; i++) assert.equal((await ask("https://cdn.test/big.css", heavy)).length, 900000);
  const heavySpent = requests.length;
  assert.equal(await ask("https://cdn.test/site.css", heavy), null, "per-page byte budget stops further requests");
  assert.equal(requests.length, heavySpent);
  console.log("sheet text tests passed");
})().catch(error => { console.error(error); process.exitCode = 1; });
