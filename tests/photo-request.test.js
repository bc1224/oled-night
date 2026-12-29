"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
require("../settings.js");
const handlers = [], requests = [];
const types = { "https://cdn.test/page.html": "text/html", "https://cdn.test/art.svg": "image/svg+xml", "https://cdn.test/huge.jpg": "image/jpeg" };
const context = vm.createContext({
  OledNightSettings: global.OledNightSettings, URL, console, AbortController, setTimeout, clearTimeout,
  async fetch(href, init) {
    requests.push({ href, init });
    return { ok: true, headers: { get: name => name === "content-type" ? types[href] || "image/png" : name === "content-length" && href.includes("huge") ? "90000000" : null }, async blob() { throw new Error("not a real picture"); } };
  },
  chrome: {
    commands: { onCommand: { addListener() {} } },
    storage: { onChanged: { addListener() {} }, sync: { async get(defaults) { return defaults; }, async set() {} } },
    tabs: { async query() { return []; } },
    runtime: { id: "self", onInstalled: { addListener() {} }, onStartup: { addListener() {} }, onMessage: { addListener(fn) { handlers.push(fn); } } }
  }
});
vm.runInContext(fs.readFileSync(require.resolve("../background.js"), "utf8"), context);
const page = { id: "self", tab: { id: 7 }, frameId: 0, url: "https://news.test/" }, places = [[.1, .1, .2, .2]];
const ask = (src, sender = page, where = places) => new Promise(resolve => { for (const handler of handlers) if (handler({ type: "oled-night-photo-map", src, places: where }, sender, resolve) === true) return; });
(async () => {
  assert.equal(await ask("https://cdn.test/a.png"), null);
  const sent = requests.at(-1).init;
  assert.deepEqual([sent.credentials, sent.redirect, sent.referrerPolicy], ["omit", "error", "no-referrer"]);
  for (const src of Object.keys(types)) assert.equal(await ask(src), null, src);
  const before = requests.length;
  for (const src of ["file:///c:/a.png", "chrome-extension://x/a.png", "blob:https://news.test/1", "https://user:pw@cdn.test/a.png", "nonsense",
    "http://192.168.1.1/a.png", "http://10.0.0.4/a.png", "http://172.20.1.1/a.png", "http://127.0.0.1:8080/a.png", "http://localhost/a.png", "http://router/a.png", "http://nas.local/a.png", "http://[::1]/a.png", "http://2130706433/a.png"])
    assert.equal(await ask(src), null, src);
  assert.equal(await ask("https://cdn.test/a.png", { ...page, id: "other" }), null);
  assert.equal(await ask("https://cdn.test/a.png", { id: "self", url: "chrome-extension://self/popup.html" }), null);
  for (const where of ["all", [[1, 2]], [[1, 2, 3, NaN]], Array(41).fill(places[0])]) assert.equal(await ask("https://cdn.test/a.png", page, where), null);
  assert.equal(requests.length, before, "unsafe, local and malformed requests are never fetched");
  await ask("http://127.0.0.1:8080/a.png", { ...page, url: "http://127.0.0.1:8080/index.html" });
  assert.equal(requests.length, before + 1, "a local page may use its own photos");
  const frame = { ...page, url: "https://budget.test/" };
  for (let i = 0; i < 40; i++) await ask("https://cdn.test/a.png", frame);
  assert.equal(requests.length, before + 33, "each page has a limit");
  console.log("photo request tests passed");
})().catch(error => { console.error(error); process.exit(1); });
