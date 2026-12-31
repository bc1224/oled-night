// End-to-end regression suite: loads the real unpacked extension into a
// throwaway headless Chrome profile and checks every site behavior we rely on.
//   node tests/e2e/run.mjs            (set CHROME_PATH if Chrome isn't found)
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { churnWorkload, judgeChurn } from './churn-benchmark.mjs';
import { navigationFrames } from './navigation-scenario.mjs';
import { reportAttachmentsScenario } from './report-attachments-scenario.mjs';
import { spriteAssetsScenario } from './sprite-assets-scenario.mjs';
import { colorPaletteScenario, colorPaletteRestored } from './color-palette-scenario.mjs';
import { chromeTestArgs } from '../lab/chrome-launch.mjs';
import { rowPerformanceDiagnostic, startColdChurnDiagnostic, finishColdChurnDiagnostic } from './row-performance-diagnostic.mjs';
import { youtubeMusicScenario } from './youtube-music-scenario.mjs';
import { previewTuningScenario } from './preview-tuning-scenario.mjs';
import { lightSurfaceProbe } from './light-surface-scenario.mjs';
import { classChurnScenario } from './class-churn-scenario.mjs';
import { invertParityProbe, judgeInvertParity } from './invert-parity-scenario.mjs';
import { invertSafetyProbe, judgeInvertSafety } from './invert-safety-scenario.mjs';
import { surfaceDepthProbe, judgeSurfaceDepth } from './surface-depth-scenario.mjs';
import { paintedInkContrast, paintedSample } from '../lab/painted-contrast.mjs';
import { readPng, ringBackdrop, strongestInk } from '../audit/checks.mjs';
import { readablePatternsScenario } from './readable-patterns-scenario.mjs';
import { lightInvertScenario } from './light-invert-scenario.mjs';
import { handoverScenario } from './handover-scenario.mjs';
import { ENGINE } from '../lab/engine.mjs';

const here = dirname(fileURLToPath(import.meta.url));
// EXT_PATH lets the suite run against an unzipped release instead of the source tree.
const EXT = process.env.EXT_PATH ? resolve(process.env.EXT_PATH) : resolve(here, "..", "..");
const SITE = join(here, "site");
mkdirSync(join(EXT,"dist"),{recursive:true});
const CHROME = process.env.CHROME_PATH || [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome", "/usr/bin/chromium"
].find(existsSync);
if (!CHROME) { console.error("Chrome not found; set CHROME_PATH"); process.exit(2); }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const lum = (rgb) => {
  const [r, g, b] = (rgb.match(/[\d.]+/g) || []).slice(0, 3).map((v) => { const c = +v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return (0.2126 * r) + (0.7152 * g) + (0.0722 * b);
};

// Test site; /slow.js stalls so a page can be observed mid-load.
const server = http.createServer((req, res) => {
  const path = req.url.split("?")[0];
  if (path === "/slow.js") { setTimeout(() => { res.writeHead(200, { "content-type": "text/javascript" }); res.end("1"); }, 3000); return; }
  if (path === "/rows.html") {
    let rows = "";
    for (let i = 0; i < 2500; i++) rows += `<div class="row"><span class="c"><b>Sender ${i}</b></span><span class="c">Subject ${i}</span><span class="c">snippet</span></div>`;
    res.writeHead(200, { "content-type": "text/html" });
    res.end(`<!doctype html><html><head><style>body{background:#fff;color:#202124}.row{display:flex;background:#fff;border-bottom:1px solid #eee}.row.hl{background:#f2f6fc}.c{padding:2px 6px;color:#5f6368}</style></head><body><div id="list">${rows}</div></body></html>`);
    return;
  }
  if (path === "/late-logo.svg") { setTimeout(() => { res.writeHead(200, { "content-type": "image/svg+xml" }); res.end('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="60"><rect width="160" height="60" fill="#3c5a8c"/></svg>'); }, 900); return; }
  try { const body = readFileSync(join(SITE, path)); res.writeHead(200, { "content-type": path.endsWith('.svg') ? "image/svg+xml" : path.endsWith('.css') ? "text/css" : path.endsWith('.png') ? "image/png" : "text/html" }); res.end(body); }
  catch { res.writeHead(404); res.end(); }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;
const site = (host, file) => `http://${host}:${port}/${file}`;

const profile = mkdtempSync(join(tmpdir(), "oled-night-e2e-"));
const softwareGL = process.env.GITHUB_ACTIONS === "true" && process.platform === "linux"
  ? ["--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl"] : [];
const chrome = spawn(CHROME, chromeTestArgs(["--headless=new", ...softwareGL, "--remote-debugging-pipe", "--enable-unsafe-extension-debugging", `--user-data-dir=${profile}`,
  "--no-first-run", "--no-default-browser-check", "--window-size=1000,800",
  "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows", "about:blank"]), { windowsHide:true, stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
const toChrome = chrome.stdio[3], fromChrome = chrome.stdio[4];
let nextId = 0, buffer = "";
const pending = new Map();
const exceptions = [];
const protocolEvents = new Map();
fromChrome.on("data", (chunk) => {
  buffer += chunk;
  let end;
  while ((end = buffer.indexOf("\0")) >= 0) {
    const message = JSON.parse(buffer.slice(0, end));
    buffer = buffer.slice(end + 1);
    if (message.id) pending.get(message.id)?.(message);
    else if (protocolEvents.has(message.method)) {protocolEvents.get(message.method)(message.params);protocolEvents.delete(message.method);}
    else if (message.method === "Runtime.exceptionThrown") exceptions.push(message.params.exceptionDetails?.exception?.description || message.params.exceptionDetails?.text);
  }
});
const send = (method, params = {}, sessionId) => new Promise((r) => { const id = ++nextId; pending.set(id, r); toChrome.write(JSON.stringify({ id, method, params, sessionId }) + "\0"); });
send.nextEvent=method=>new Promise(resolve=>protocolEvents.set(method,resolve));

async function openTab(url, background = false) {
  const { result: { targetId } } = await send("Target.createTarget", { url: "about:blank", background });
  const { result: { sessionId } } = await send("Target.attachToTarget", { targetId, flatten: true });
  await send("Page.enable", {}, sessionId);
  await send("Runtime.enable", {}, sessionId);
  const tab = {
    sessionId, targetId,
    eval: async (expression) => {
      const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, sessionId);
      if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || "evaluation failed");
      return r.result?.result?.value;
    },
    go: async (to, wait = 1500) => { await send("Page.navigate", { url: to }, sessionId); await sleep(wait); }
  };
  if (url) await tab.go(url);
  return tab;
}

let failures = 0, passes = 0;
function check(name, ok, detail = "") {
  if (ok) passes++; else failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
}

try {
  suite: {
  const loaded = await send("Extensions.loadUnpacked", { path: EXT });
  const extId = loaded.result?.id;
  check("extension loads", !!extId, loaded.error?.message || "");
  if (!extId) throw new Error("cannot continue without the extension");

  const ext = await openTab(`chrome-extension://${extId}/options.html`);
  const setSettings = (patch) => ext.eval(`chrome.storage.sync.set(${JSON.stringify(patch)}).then(() => true)`);
  const resetSettings = () => ext.eval(`chrome.storage.sync.clear().then(() => chrome.storage.sync.set(${JSON.stringify(ENGINE)})).then(() => true)`);
  await resetSettings();
  check("options page renders", (await ext.eval("document.querySelectorAll('#newMode option').length")) === 5);

  check("Chrome options retain theme controls", await ext.eval("!document.getElementById('getTheme').closest('section').hidden && document.getElementById('shortcutHelp').hidden"));

  await spriteAssetsScenario({openTab,closeTab:tab=>tab?send('Target.closeTarget',{targetId:tab.targetId}):Promise.resolve(),setSettings,check});
  await resetSettings();

  const page = await openTab();
  const generatedBackdrop = async () => {
    await page.go(site("127.0.0.1", "pattern-generated-backdrop.html"));
    const panels = () => page.eval(`['::before','::after'].map(p => getComputedStyle(document.querySelector('article'), p).backgroundColor)`);
    const sample = async (checkGlyph = false) => {
      const [w,h] = await page.eval("[innerWidth * devicePixelRatio, innerHeight * devicePixelRatio]");
      const shot = await send("Page.captureScreenshot", {format:"png"}, page.sessionId);
      const bytes = Buffer.from(shot.result.data, "base64");
      if (checkGlyph) {
        const rect = await page.eval(`(() => {
          const {x,y,width,height} = document.querySelector('.tool-icon').getBoundingClientRect();
          return {x:x * devicePixelRatio, y:y * devicePixelRatio, width:width * devicePixelRatio, height:height * devicePixelRatio};
        })()`);
        const png = readPng(bytes), ink = strongestInk(png, rect, ringBackdrop(png, rect));
        check("fine strokes of a remote glyph have visible painted contrast", ink?.ratio >= 3, JSON.stringify(ink));
      }
      return [.12,.88].map(x => paintedSample(bytes, w * x, h * .75));
    };
    const pixels = await sample(true);
    check("fixed and absolute generated panels on a dark page paint black", pixels.every(p => p && Math.max(...p) < 15), JSON.stringify(pixels));
    const row = await page.eval(`(() => {
      const style = tag => getComputedStyle(document.querySelector(tag));
      return {canvas:style('header').backgroundColor, ring:style('i').boxShadow, glyph:style('.tool-icon').filter, badge:style('span img').filter};
    })()`);
    check("a flat column matching the canvas stays black", lum(row.canvas) === 0, row.canvas);
    check("the same canvas paint stays black in a nested heading", lum(await page.eval("getComputedStyle(document.querySelector('h2')).backgroundColor")) === 0);
    const graphic = await page.eval(`(() => {
      const doc = document.querySelector('iframe').contentDocument;
      return [doc.documentElement.hasAttribute('data-oled-night-root'),getComputedStyle(doc.querySelector('button')).backgroundColor,getComputedStyle(doc.querySelector('path')).fill];
    })()`);
    check("the graphic and face of an embedded image button keep their contrast", graphic[0] && lum(graphic[1]) < .02 && lum(graphic[2]) > .8, JSON.stringify(graphic));
    const lateFace = await page.eval(`(async () => {
      const doc = document.querySelectorAll('iframe')[1].contentDocument;
      const image = doc.querySelector('img');
      image.src = 'glyph-7f3a9c.svg';
      await image.decode();
      await new Promise(resolve => setTimeout(resolve, 350));
      return getComputedStyle(doc.querySelector('div > div')).backgroundColor;
    })()`);
    check("a late-loading graphic keeps its original button color", lateFace === "rgb(255, 216, 20)", lateFace);
    check("small inset choice rings contrast with their darkened face", /rgb\(160, 160, 168\)/.test(row.ring), row.ring);
    check("a labelled row glyph stays visible next to a group of untouched badges", row.glyph !== "none" && row.badge === "none", JSON.stringify(row));
    check("groups of compact wrapped glyphs stay visible", await page.eval("[...document.querySelectorAll('nav img')].every(img => getComputedStyle(img).filter !== 'none')"));
    const protectedLayers = await page.eval(`[getComputedStyle(document.querySelector('header'),'::before').backgroundColor, getComputedStyle(document.querySelector('aside'),'::after').backgroundColor]`);
    check("small markers and masked artwork keep their ink", protectedLayers.every(c => lum(c) > .95), JSON.stringify(protectedLayers));
    await setSettings({siteRules:{"127.0.0.1":"deepen"}});
    await sleep(500);
    check("deepen only preserves light generated surfaces", (await panels()).every(c => lum(c) > .85));
    await resetSettings();
    await sleep(650);
    check("automatic mode restores black generated surfaces", (await panels()).every(c => lum(c) < .02));
    await setSettings({extensionEnabled:false});
    await sleep(400);
    check("disabling restores both original generated backgrounds", (await sample()).every(p => p && Math.min(...p) > 240));
    await resetSettings();
    await page.go(site("127.0.0.1", "media-underlay-decor.html"));
    const fade = opacity => page.eval(`(async () => {
      const title = document.getElementById('photoTitle'), layer = title.parentElement.previousElementSibling;
      layer.style.transition = 'opacity 450ms linear';
      getComputedStyle(layer).opacity;
      layer.style.opacity = ${opacity};
      await new Promise(resolve => setTimeout(resolve, 100));
      const during = Number(getComputedStyle(layer).opacity);
      await new Promise(resolve => setTimeout(resolve, 700));
      return {during, after:Number(getComputedStyle(layer).opacity), ink:getComputedStyle(title).color};
    })()`);
    const hidden = await fade(0);
    check("text follows a backdrop that fades away after measurement", hidden.during > 0 && hidden.after === 0 && lum(hidden.ink) > .3, JSON.stringify(hidden));
    const visible = await fade(1);
    check("the same label gets its original ink back when the image returns", visible.after === 1 && lum(visible.ink) < .05, JSON.stringify(visible));
  };
  if (process.env.OLED_TEST_SCOPE === "backdrop") { await generatedBackdrop(); break suite; }
  const renderFeedback = async () => {
    await page.go(site("127.0.0.1", "pattern-render-feedback.html"));
    await page.eval("document.querySelector('button').click()");
    await sleep(350);
    const first = await page.eval("state()");
    await sleep(150);
    const last = await page.eval("state()");
    check("a style-owning component settles without starving frames", first.frames === 5 && first.deliveries > 0 &&
      first.deliveries < 10 && first.deliveries === last.deliveries, JSON.stringify({first,last}));
    const paint = await page.eval("[...document.querySelectorAll('article')].map(row => [getComputedStyle(row).backgroundColor, getComputedStyle(row).color])");
    check("the list stays readable after a style conflict", paint.length === 2 &&
      paint.every(([bg, ink]) => lum(bg) < .05 && lum(ink) > .5), JSON.stringify(paint));
    await setSettings({extensionEnabled: false});
    await sleep(250);
    check("disabling removes fallback paint and preserves the component's own style", await page.eval(`(() => {
      const row = document.querySelector("article");
      return !row.hasAttribute("data-oled-night") && !row.hasAttribute("data-oled-night-paint") &&
        getComputedStyle(row).backgroundColor === "rgb(255, 255, 255)" && row.style.transform === "translateY(2px)";
    })()`));
    await resetSettings();
    await sleep(300);
    const count = await page.eval("rebuild()");
    check("replacing the entire row yields and settles", count.first > 0 && count.first < 32 && count.first === count.renders, JSON.stringify(count));
    await sleep(100);
    check("the final replacement is still themed", lum(await page.eval("getComputedStyle(document.querySelector('article')).backgroundColor")) < .05);
    const retained = async () => {
      await send("HeapProfiler.collectGarbage", {}, page.sessionId);
      return (await send("Memory.getDOMCounters", {}, page.sessionId)).result.nodes;
    };
    const before = await retained();
    await page.eval(`(async () => {
      const item = document.querySelector("article"), payload = "x".repeat(32768);
      for (let i = 0; i < 128; i++) {
        item.style.setProperty("--thumbnail", '"' + i + payload + '"');
        await Promise.resolve();
        await Promise.resolve();
      }
      item.style.removeProperty("--thumbnail");
    })()`);
    await sleep(100);
    const after = await retained();
    check("old oversized style declarations release their parsing nodes", after - before < 32, JSON.stringify({before, after}));
    const burst = await page.eval("rebuild(true)");
    check("repeated subtree replacements yield to painting even without a stable row", burst > 0 && burst < 32, burst);
    await page.eval("showScreen('First')");
    await sleep(450);
    const switches = await page.eval(`(async () => {
      const list = document.querySelector("main"), tail = document.querySelector("footer");
      const old = getComputedStyle(tail).color;
      const repeated = new Set();
      const watch = new MutationObserver(records => {
        for (const {target} of records) if (target.localName === "article" && target.isConnected) repeated.add(target);
      });
      watch.observe(list, {subtree:true, attributes:true, attributeFilter:["data-oled-night-measure", "data-oled-night-measure-self"]});
      document.documentElement.classList.add("alternate");
      showScreen("Next");
      const caption = document.createElement("span");
      caption.textContent = "Updated caption";
      list.lastChild.appendChild(caption);
      await new Promise(done => requestAnimationFrame(done));
      document.querySelector("style:not([id])").sheet.insertRule("main article span { color: rgb(160, 0, 0) }");
      await new Promise(done => setTimeout(done, 1600));
      watch.disconnect();
      return {repeated:repeated.size, old, current:getComputedStyle(tail).color, last:getComputedStyle(list.lastChild).backgroundColor,
        caption:getComputedStyle(caption).color};
    })()`);
    const [r, g] = switches.caption.match(/\d+/g).map(Number);
    check("navigation still measures transparent labels after late style changes", r > 180 && r > g + 40, switches.caption);
    check("navigation rechecks old content without remeasuring the newly painted list",
      switches.repeated < 64 && switches.current !== switches.old && lum(switches.last) < .05, JSON.stringify(switches));
  };
  if (process.env.OLED_TEST_SCOPE === "render-feedback") { await renderFeedback(); break suite; }
  const ratio = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
  const toolbarInk = async () => {
    await page.go(site("127.0.0.1", "pattern-toolbar-ink.html"));
    const capture = async () => {
      const points = await page.eval(`['tint','lit','brand','dim','masked','white','mark','reuse','badge','client','proxy','heading','painted','action','cutout','line','row','signal','bookmark','stat','navyLogo'].map(id=>{
        const r=document.getElementById(id).getBoundingClientRect();
        return [id,(r.x+r.width/2)*devicePixelRatio,(r.y+r.height/2)*devicePixelRatio];
      })`);
      const shot = await send("Page.captureScreenshot", {format:"png"}, page.sessionId);
      const bytes = Buffer.from(shot.result.data,"base64");
      return Object.fromEntries(points.map(([id,x,y]) => [id,paintedSample(bytes,x,y)]));
    };
    const pixels = await capture();
    for (const id of ["tint","lit","dim","masked","mark","reuse","badge","client","proxy","heading","painted","cutout","line","row"]) {
      check("toolbar: readable " + id, lum(pixels[id].join()) > .23, JSON.stringify(pixels[id]));
    }
    check("toolbar: muted blue logo lettering stays legible", lum(pixels.navyLogo.join()) > .3 && pixels.navyLogo[2] > pixels.navyLogo[0], JSON.stringify(pixels.navyLogo));
    const [pointer, live, layer] = await page.eval(`['pointer','live','layerInk'].map((id,i)=>getComputedStyle(document.getElementById(id))[['borderTopColor','backgroundColor','fill'][i]])`);
    check("toolbar: a dropdown arrow is painted as ink", lum(pointer) > .3 && !pointer.startsWith("rgba"), pointer);
    check("toolbar: a colored live indicator stays visible", lum(live) > .12, live);
    check("toolbar: dark strokes on a separate bright SVG layer keep their contrast", ratio(layer, "107,177,255") >= 3, layer);
    const art = await page.eval("['download','fine'].map(id=>getComputedStyle(document.getElementById(id)).filter)");
    check("toolbar: a faded action uses glyph contrast and a wide inscription keeps colored ink", art[0].includes("oled-night-glyph-ink") && art[1].includes("oled-night-logo-ink"), JSON.stringify(art));
    const tiles = await page.eval("['author','square'].map(id=>getComputedStyle(document.getElementById(id)).backgroundColor)");
    check("toolbar: small round bylines and square partner marks retain a light backing", tiles.every(c=>lum(c) > .55), JSON.stringify(tiles));
    check("toolbar: inherited symbol paint stays readable", lum(pixels.bookmark.join()) > .23, JSON.stringify(pixels.bookmark));
    check("toolbar: small glyph on a darkened patterned panel stays readable", lum(pixels.stat.join()) > .23, JSON.stringify(pixels.stat));
    check("toolbar: saturated red stays red when lettering brightens", pixels.signal.join() === "255,0,0", JSON.stringify(pixels.signal));
    const arrow = await page.eval("getComputedStyle(document.getElementById('arrow'),'::before').backgroundColor");
    check("toolbar: generated diagonal strokes stay visible", lum(arrow) > .25, arrow);
    check("toolbar: accent stays blue", pixels.brand[2] > pixels.brand[0] + 60, JSON.stringify(pixels.brand));
    const link = await page.eval("getComputedStyle(document.getElementById('action').parentElement).backgroundColor");
    check("toolbar: white glyph stays readable when a dark action turns light", ratio(link, pixels.action.join()) >= 3, JSON.stringify([link,pixels.action]));
    const face = await page.eval("getComputedStyle(document.getElementById('white')).backgroundColor");
    check("toolbar: glyph contrasts with mapped button face", ratio(face, pixels.white.join()) >= 3, JSON.stringify([face,pixels.white]));
    await page.eval("document.getElementById('tint').style.filter = 'invert(1)'");
    await sleep(350);
    check("toolbar: live light filter is not doubled", await page.eval("getComputedStyle(document.getElementById('tint')).filter") === "invert(1)");
    await page.eval("document.getElementById('line').parentElement.classList.add('ready')");
    await sleep(500);
    const updated = await capture();
    check("toolbar: refreshing a link keeps its icon readable", lum(updated.line.join()) > .23, JSON.stringify(updated.line));
    await page.go(site("127.0.0.1", "dark.html"));
    await page.eval(`(() => {
      const button = document.createElement("button");
      button.style.cssText = "background:#f0ad05;color:#131214;border:none";
      button.innerHTML = '<i style="display:block;width:20px;height:20px;background:currentColor;mask:url(dark-ui-icon.svg)"></i>';
      document.body.append(button);
    })()`);
    await sleep(400);
    const gold = await page.eval("[document.querySelector('button'), document.querySelector('button i')].map(el=>getComputedStyle(el).backgroundColor)");
    check("toolbar: a mask keeps dark ink on an unchanged gold button", lum(gold[0]) > .3 && ratio(...gold) >= 3, JSON.stringify(gold));
  };
  if (process.env.OLED_TEST_SCOPE === "toolbar") { await toolbarInk(); break suite; }
  const scoreGlyphs = async () => {
    await page.go(site("127.0.0.1", "pattern-score.html"));
    const samples = async () => {
      const rows = await page.eval(`[...document.querySelectorAll('section')].map(row => {
        const glyphs = [...row.querySelectorAll('path,span')].slice(0, 5);
        return [row.querySelector('b').textContent, glyphs.map(e => {
          const r = e.getBoundingClientRect();
          return [(r.x + r.width / 2) * devicePixelRatio, (r.y + r.height / 2) * devicePixelRatio];
        })];
      })`);
      const shot = await send("Page.captureScreenshot", {format:"png"}, page.sessionId);
      const png = readPng(Buffer.from(shot.result.data, "base64"));
      return rows.map(([label, points]) => [label, points.map(([x,y]) => png.data[4 * (Math.floor(y) * png.width + Math.floor(x))])]);
    };
    const rows = await samples();
    check("score patterns rendered", rows.length === 6);
    for (const [label, pixels] of rows)
      check(label + ": four bright marks and a distinct empty mark", pixels.slice(0,4).every(p => p > 160 && p - pixels[4] >= 80) && pixels[4] >= 48, JSON.stringify(pixels));
    await setSettings({globalEnabled:false});
    await sleep(500);
    for (const [label, pixels] of await samples())
      check(label + ": disabling restores the native score", pixels.slice(0,4).every(p => p < 64) && pixels[4] > 200, JSON.stringify(pixels));
    await setSettings({globalEnabled:true});
    await sleep(400);
    await page.eval(`(() => {
      const shelf = document.createElement("div");
      shelf.innerHTML = '<article style="height:90px;background:white"><b style="color:#111">Review</b><svg width="20" height="20"><path fill="#111" d="M2 2h16v16H2Z"/></svg></article>'.repeat(480);
      document.body.append(shelf);
    })()`);
    await sleep(650);
    const tileInk = () => page.eval(`[...document.querySelectorAll("article path")].map(n => getComputedStyle(n).fill)`);
    const tiles = await tileInk();
    check("large lists paint nearby icons without restyling hundreds of distant ones", tiles.length === 480 && lum(tiles[0]) > .5 && tiles.filter(c => lum(c) > .5).length < 100);
    const cardPaint = () => page.eval(`[...document.querySelectorAll("article b")].map(n => [getComputedStyle(n).color, getComputedStyle(n.parentElement).backgroundColor])`);
    const cards = await cardPaint();
    check("large feeds defer distant card text along with their icons", cards.filter(([fg]) => lum(fg) > .5).length < 100 && ratio(...cards[0]) > 4.5 && lum(cards[0][1]) < .2);
    await page.eval("document.querySelector('article:last-child').scrollIntoView()");
    await sleep(550);
    const last = (await cardPaint()).at(-1);
    check("jumping to the end restores readable card text and surfaces", ratio(...last) > 4.5 && lum(last[1]) < .2, JSON.stringify(last));
    check("jumping to the end restores readable icons", lum((await tileInk()).at(-1)) > .5);
  };
  if (process.env.OLED_TEST_SCOPE === "scores") { await scoreGlyphs(); break suite; }
  const wrappedWordmarks = async () => {
    await page.go(site("127.0.0.1", "pattern-header-art.html"));
    const header = await page.eval(`['nested','titled','large','accent','art'].map(id => getComputedStyle(document.getElementById(id)).fill)`);
    check("home artwork behind wrappers and titles stays visible", header.slice(0,2).every(v => lum(v) > .3), JSON.stringify(header));
    check("wide wordmark ink lifts while accents and ordinary artwork stay native", lum(header[2]) > .3 && header[3] === "rgb(255, 119, 0)" && lum(header[4]) < .05, JSON.stringify(header));
    check("a home link containing separate emblem and lettering retains readable lettering", lum(await page.eval("getComputedStyle(document.getElementById('paired')).fill")) > .3);
    const [blue, photo] = await page.eval(`[...document.images].map(e => {
      const r = e.getBoundingClientRect();
      return [(r.x + 9) * devicePixelRatio, (r.y + 20) * devicePixelRatio];
    })`);
    const capture = await send("Page.captureScreenshot", {format:"png"}, page.sessionId);
    const bitmap = Buffer.from(capture.result.data, "base64");
    const remote = await page.eval(`(() => {
      const {x,y,width,height} = document.getElementById('external').getBoundingClientRect();
      return {x:(x+46)*devicePixelRatio, y:y*devicePixelRatio, width:(width-46)*devicePixelRatio, height:height*devicePixelRatio};
    })()`);
    const word = paintedInkContrast(bitmap, remote, [0,0,0]);
    check("a linked whole SVG has readable letters and keeps its orange accent", word.ok &&
      paintedSample(bitmap, remote.x - 26 * remote.height / 48, remote.y + remote.height / 2).join() === "255,158,0", JSON.stringify(word));
    check("a home wordmark alongside hidden text keeps its light ink", await page.eval("getComputedStyle(document.getElementById('sibling')).fill") === "rgb(255, 255, 255)");
    for (const id of ["solo", "layers"]) {
      const point = await page.eval(`(() => {
        const r = document.getElementById("${id}").getBoundingClientRect();
        return [(r.x+13)*devicePixelRatio, (r.y+13)*devicePixelRatio];
      })()`);
      const pixel = paintedSample(bitmap, ...point);
      check(id + ": compact menu strokes contrast with the dark button", lum(pixel.join()) >= .25, JSON.stringify(pixel));
    }
    check("an image brightened by its button is not inverted again", await page.eval("getComputedStyle(document.getElementById('filtered')).filter") === "none");
    const ink = paintedSample(bitmap, ...blue), original = paintedSample(bitmap, ...photo);
    check("dark blue lettering lifts without changing the same pixels in a product image", lum(ink.join()) >= .1 && ink[2] > ink[1] && original.join() === "0,53,128", JSON.stringify({ink,original}));
    await page.go(site("127.0.0.1", "pattern-wrapped-wordmark.html"));
    const bounds = await page.eval(`['wide','compact','encoded'].map(id => {
      const img = document.getElementById(id);
      const {x, y, width, height} = img.getBoundingClientRect();
      return {id, x:x*devicePixelRatio, y:y*devicePixelRatio, width:width*devicePixelRatio, height:height*devicePixelRatio};
    })`);
    const checkPaint = async mode => {
      const shot = await send("Page.captureScreenshot", {format:"png"}, page.sessionId);
      const bytes = Buffer.from(shot.result.data, "base64");
      for (const rect of bounds) {
        const bg = paintedSample(bytes, rect.x + 2, rect.y + 2);
        const ink = paintedInkContrast(bytes, {...rect, x:rect.x + rect.width * .2, width:rect.width * .7}, bg);
        check(`${mode}: ${rect.id} wrapped wordmark has readable lettering on dark`, Math.max(...bg) < 60 && ink.ok, JSON.stringify(ink));
        if (mode === "auto") {
          const accent = paintedSample(bytes, rect.x + rect.width / 12, rect.y + rect.height / 2);
          check(rect.id + " wrapped wordmark preserves its orange accent", accent.join() === "255,158,0", JSON.stringify(accent));
        }
      }
    };
    await checkPaint("auto");
    check("a small picture identified as the link icon has visible ink", await page.eval(
      "getComputedStyle(document.getElementById('linked')).filter.includes('oled-night-logo-ink')"));
    check("wide illustrations and product photos stay unfiltered", await page.eval(
      "['banner','merchandise'].every(id => getComputedStyle(document.getElementById(id)).filter === 'none')"));
    await setSettings({siteRules:{"127.0.0.1":"invert"}});
    await sleep(600);
    check("wordmark page switched to Invert", await page.eval("getComputedStyle(document.documentElement).filter.includes('invert(1)')"));
    await checkPaint("invert");
    await setSettings({siteRules:{}});
  };
  if (process.env.OLED_TEST_SCOPE === "wordmarks") { await wrappedWordmarks(); break suite; }
  const toggleChecks = async () => {
    await setSettings({extensionEnabled:false,globalEnabled:true});
    await page.go(site("127.0.0.1", "toggle-large.html"), 2500);
    await page.eval("(() => { window.__longest = 0; let last = performance.now(); const gap = () => { const now = performance.now(); window.__longest = Math.max(window.__longest, now - last - 20); last = now; setTimeout(gap, 20); }; setTimeout(gap, 20); return true; })()");
    await setSettings({extensionEnabled:true,globalEnabled:true});
    const first = await page.eval("new Promise(done => { const lum = v => { const c = v.match(/[\\d.]+/g).slice(0,3).map(x => { x /= 255; return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }); return c[0]*.2126 + c[1]*.7152 + c[2]*.0722; }; const start = performance.now(); const tick = () => { const card = getComputedStyle(document.getElementById('card-0')).backgroundColor; if (lum(card) < .05 || performance.now() - start > 8000) done({ card, ms: Math.round(performance.now() - start), page: getComputedStyle(document.body).backgroundColor }); else requestAnimationFrame(tick); }; tick(); })");
    const scrolled = await page.eval("(async () => { const frame = () => new Promise(r => requestAnimationFrame(r)); const target = document.getElementById('card-2300'); scrollTo(0, target.getBoundingClientRect().top + scrollY - 100); await frame(); await frame(); return getComputedStyle(target).backgroundColor; })()");
    const converged = await page.eval("new Promise(done => { const start = performance.now(); const tick = () => { if (getComputedStyle(document.getElementById('card-2399')).backgroundColor === 'rgb(0, 0, 0)' || performance.now() - start > 20000) done(Math.round(performance.now() - start)); else setTimeout(tick, 100); }; tick(); })");
    const settled = await page.eval("({ longest: Math.round(window.__longest), last: getComputedStyle(document.getElementById('card-2399')).backgroundColor, middle: getComputedStyle(document.getElementById('card-1200')).backgroundColor })");
    check("turning on over a large loaded page never blocks the page for long", settled.longest < 600, JSON.stringify(settled));
    check("turning on over a large loaded page paints the screen at once and the rest before it scrolls into view", lum(first.page) < .01 && lum(first.card) < .05 && first.ms < 1500 && converged < 20000 && lum(scrolled) < .05 && lum(settled.last) < .05 && lum(settled.middle) < .05, JSON.stringify({first, scrolled, converged, settled}));
  };
  if (process.env.OLED_TEST_SCOPE === "toggle") { await toggleChecks(); break suite; }
  const earlyWrapperChecks = async () => {
    const frameLog = await send("Page.addScriptToEvaluateOnNewDocument", {source: `(()=>{const log=window.__earlyFrames=[];const step=()=>{const w=document.getElementById('wrapper');if(w){let o=1;for(let n=w;n;n=n.parentElement)o*=+getComputedStyle(n).opacity;log.push({bg:getComputedStyle(w).backgroundColor,o:+o.toFixed(2),root:document.documentElement.hasAttribute('data-oled-night-root')})}if(log.length<40)requestAnimationFrame(step)};requestAnimationFrame(step)})()`}, page.sessionId);
    const earlyRuns = [];
    for (let run = 0; run < 3; run++) {
      await send("Emulation.setCPUThrottlingRate", {rate: 6}, page.sessionId);
      await page.go(site("127.0.0.1", `pattern-early-wrapper.html?run=${run}`), 1500);
      await send("Emulation.setCPUThrottlingRate", {rate: 1}, page.sessionId);
      earlyRuns.push(await page.eval("window.__earlyFrames || []"));
    }
    await send("Page.removeScriptToEvaluateOnNewDocument", {identifier: frameLog.result.identifier}, page.sessionId);
    const earlyLight = earlyRuns.flat().filter(f => f.o > .05 && lum(f.bg) > .5);
    check("full-page light wrapper never paints before the theme applies", earlyRuns.every(frames => frames.length) && !earlyLight.length, JSON.stringify(earlyLight.slice(0, 3)));
  };
  if (process.env.OLED_TEST_SCOPE === "early") { await earlyWrapperChecks(); break suite; }
  if (process.env.OLED_TEST_SCOPE === "preview") { await setSettings({extensionEnabled:true,globalEnabled:true}); await page.go(site('127.0.0.1','rows.html'),2500); await page.eval("(()=>{const list=document.getElementById('list');for(let i=0;i<121;i++){const token=document.createElement('p');token.textContent='token '+i;list.prepend(token)}})()"); await sleep(500); await previewTuningScenario({page,ext,url:site('127.0.0.1','rows.html'),check,sleep}); break suite; }
  const themeContrast = (a,b) => (Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05);
  const themeChecks = async () => {
    await page.go(site("127.0.0.1", "nested-theme-attribute.html"), 1200);
    const nestedTheme = await page.eval("new Promise(done => { const wrap = document.getElementById('wrap'), panel = document.getElementById('panel'), seen = new Set(); wrap.removeAttribute('data-demo-dark'); const start = performance.now(); const tick = () => { seen.add(getComputedStyle(wrap).backgroundColor + ' / ' + getComputedStyle(panel).backgroundColor); if (performance.now() - start < 1200) requestAnimationFrame(tick); else done({ seen: [...seen], heading: getComputedStyle(document.getElementById('heading')).color, panel: getComputedStyle(panel).backgroundColor }); }; requestAnimationFrame(tick); })");
    check("section switched light by a wrapper attribute never flashes white",nestedTheme.seen.every(pair => pair.split(' / ').every(c => c === 'rgba(0, 0, 0, 0)' || lum(c) < .05)) && themeContrast(nestedTheme.heading, nestedTheme.panel === 'rgba(0, 0, 0, 0)' ? 'rgb(0, 0, 0)' : nestedTheme.panel) >= 4.5, JSON.stringify(nestedTheme));
    await page.go(site("127.0.0.1", "nested-theme-large.html"), 1500);
    const largeTheme = await page.eval("(async () => { const wrap = document.getElementById('wrap'), panel = document.getElementById('panel'), seen = new Set(); const frame = () => new Promise(r => requestAnimationFrame(r)); const wait = ms => new Promise(r => setTimeout(r, ms)); wrap.setAttribute('data-demo-dark', ''); await wait(400); const top = panel.getBoundingClientRect().top + scrollY; scrollTo(0, top - innerHeight * 1.2); await wait(600); wrap.removeAttribute('data-demo-dark'); await frame(); await frame(); scrollTo(0, top); const start = performance.now(); while (performance.now() - start < 1200) { await frame(); seen.add(getComputedStyle(panel).backgroundColor); } return { seen: [...seen] }; })()");
    check("large wrapper switching its theme during a scroll: no white section", largeTheme.seen.length > 0 && largeTheme.seen.every(c => c === 'rgba(0, 0, 0, 0)' || lum(c) < .05), JSON.stringify(largeTheme));
  };
  if (process.env.OLED_TEST_SCOPE === "theme") { await themeChecks(); break suite; }
  for(const mode of ['auto','recolor']){
    await setSettings({extensionEnabled:true,globalEnabled:true,siteRules:{'127.0.0.1':mode}});
    await page.go(site('127.0.0.1','google-sheets-colors.html'));
    const palette=await page.eval(`(${colorPaletteScenario.toString()})()`);
    check(`Google palette: ${mode} preserves exact static and updated colors with working dark menu`,palette.ok,JSON.stringify(palette));
  }
  await setSettings({extensionEnabled:false});await sleep(350);
  check('Google palette: disabling restores authored menu and sample colors',await page.eval(`(${colorPaletteRestored.toString()})()`));
  await resetSettings();
  const css = (id, prop, pseudo) => page.eval(`getComputedStyle(document.getElementById(${JSON.stringify(id)})${pseudo ? `, ${JSON.stringify(pseudo)}` : ""})[${JSON.stringify(prop)}]`);

  // Light surface guard: text is lightened only where the paint behind it is
  // proven dark. Each surface below is light in a form a per-syntax mapper
  // does not know; the painted ink must still reach 4.5:1 on every stop.
  const probe = targets => page.eval(`(${lightSurfaceProbe.toString()})(${JSON.stringify(targets)})`);
  await page.go(site("127.0.0.1", "light-surface-guard.html"));
  for (const [target, name] of [["imageSetText", "a gradient wrapped in image-set()"], ["pseudoText", "a generated face painted by image-set()"],
    ["amzGuardText", "Amazon's prefixed -webkit- gradient button"], ["matteText", "a kept darken-blended white matte"]]) {
    const [result] = await probe([target]);
    check(`light surface guard: text on ${name} reaches 4.5:1`, result.ratio >= 4.5, JSON.stringify(result));
  }
  // Control: mid-tone brand surfaces (buttons, a vivid darken-blended matte)
  // are not light surfaces, so their authored white labels stay light.
  for (const result of await probe(["brandOrange", "brandPurple", "brandTeal", "brandRed", "matteVividText"]))
    check(`light surface guard: authored white label on ${result.target} stays light`, result.themed && lum(result.ink) > .5, JSON.stringify(result));
  await page.go(site("127.0.0.1", "light-surface-frames.html"));
  const hosts = ["colorHost", "gradientHost", "wrappedHost", "lateHost", "clearHost"];
  for (let i = 0; i < 40 && !(await page.eval(`${JSON.stringify(hosts)}.every(id => document.getElementById(id).contentDocument?.documentElement.hasAttribute("data-oled-night-mode"))`)); i++) await sleep(125);
  await sleep(300);
  await page.eval(`document.getElementById("lateHost").classList.add("card")`); await sleep(700);
  const framed = await probe(hosts.map(id => `${id}/title`));
  for (const [result, name] of framed.slice(0, 4).map((result, i) => [result, ["a white iframe element (Google Travel survey)", "a gradient-painted iframe element", "a media-named embed wrapper", "a host that turns white after the frame starts"][i]]))
    check(`light surface guard: frame text on ${name} reaches 4.5:1`, result.themed && result.ratio >= 4.5, JSON.stringify(result));
  check("light surface guard: a frame over a dark-mapped page stays transparent with light ink", framed[4].themed && framed[4].transparentFrame && lum(framed[4].ink) > .5 && framed[4].ratio >= 4.5, JSON.stringify(framed[4]));
  if (process.env.OLED_TEST_SCOPE === "guard") break suite;

  if (process.env.OLED_TEST_SCOPE === "light-invert") { await lightInvertScenario({ send, page, site, check, setSettings }); break suite; }
  if (process.env.OLED_TEST_SCOPE === "handover") { await handoverScenario({ send, openTab, site, check, extId, path: EXT }); break suite; }
  if (process.env.OLED_TEST_SCOPE === "readable") { await readablePatternsScenario({ send, page, site, check }); break suite; }
  await generatedBackdrop();
  await renderFeedback();
  await readablePatternsScenario({ send, page, site, check });
  await lightInvertScenario({ send, page, site, check, setSettings });
  await resetSettings();

  await page.go(site("127.0.0.1", "pattern-text-clipped-field.html"));
  const pairRatio = (a, b) => (Math.max(lum(a), lum(b)) + .05) / (Math.min(lum(a), lum(b)) + .05);
  for (const id of ["clipped", "clippedSearch"]) {
    const shadow = await css(id, "boxShadow"), ink = await css(id, "color");
    const fill = (shadow.match(/rgba?\([^)]*\)/) || [])[0];
    check(`text-clipped field: ${id} paints its inset-shadow box dark under light ink`, !!fill && lum(fill) < .05 && pairRatio(ink, fill) >= 4.5, `${shadow} / ${ink}`);
  }
  check("text-clipped field: a plain light field still darkens", lum(await css("plain", "backgroundColor")) < .05);
  await page.go(site("127.0.0.1", "pattern-pale-chart-tint.html"));
  check("pale chart tint: a neutral area barely off the plot stays a faint tint", lum(await css("tint", "fill")) < .05, await css("tint", "fill"));
  check("pale chart tint: dark and mid neutral series stay light", lum(await css("bar", "fill")) > .2 && lum(await css("midBar", "fill")) > .2, `${await css("bar", "fill")} / ${await css("midBar", "fill")}`);
  check("pale chart tint: the colored line keeps its color", (await css("line", "stroke")) === "rgb(27, 194, 69)");
  await page.go(site("127.0.0.1", "pattern-unnamed-control-glyph.html"), 1200);
  const glyphMarks = id => page.eval(`(e => ({ invert: e.hasAttribute('data-oled-night-logo'), ink: e.hasAttribute('data-oled-night-logo-ink'), filter: getComputedStyle(e).filter }))(document.getElementById(${JSON.stringify(id)}))`);
  const crossGlyph = await glyphMarks("crossGlyph"), localGlyph = await glyphMarks("localGlyph");
  check("unnamed control glyph: a dark cross-origin line icon in a labelled link is lifted", crossGlyph.ink || crossGlyph.invert, JSON.stringify(crossGlyph));
  check("unnamed control glyph: a dark same-origin line icon in a labelled link is lifted", localGlyph.invert || localGlyph.ink, JSON.stringify(localGlyph));
  const emojiGlyph = await glyphMarks("emojiGlyph"), colorGlyph = await glyphMarks("colorGlyph"), rasterAvatar = await glyphMarks("rasterAvatar");
  check("unnamed control glyph: emoji, raster avatars and colored glyphs are never inverted",
    !emojiGlyph.invert && !emojiGlyph.ink && !rasterAvatar.invert && !rasterAvatar.ink && !colorGlyph.invert, JSON.stringify({ emojiGlyph, rasterAvatar, colorGlyph }));
  await page.go(site("127.0.0.1", "pattern-clipped-sprites.html"));
  const centers = await page.eval("[...document.querySelectorAll('.tile')].map(e => { const r = e.getBoundingClientRect(); return [(r.left + 10) * devicePixelRatio, (r.top + 10) * devicePixelRatio] })");
  const stripShot = await send("Page.captureScreenshot", {format:"png"}, page.sessionId);
  const [addInk, accentInk, mutedInk] = centers.slice(0, 3).map(point => paintedSample(Buffer.from(stripShot.result.data, "base64"), ...point));
  check("clipped sprites: dark glyphs paint near-white on a dark toolbar", addInk.every(c => c >= 220), JSON.stringify(addInk));
  check("clipped sprites: the colored cell keeps its pixels", accentInk.join() === "245,38,73", JSON.stringify(accentInk));
  check("clipped sprites: translucent strokes stay lighter than the bar and dimmer than solid strokes",
    mutedInk.every(c => c >= 120 && c < 175), JSON.stringify(mutedInk));
  check("clipped sprites: authored filters, opaque faces and large artwork are left alone",
    (await css("authored", "filter")) === "grayscale(1)" && (await css("light", "filter")) === "none" && (await css("wide", "filter")) === "none");
  await page.go(site("127.0.0.1", "pattern-blended-photo.html"));
  const photoPoint = await page.eval("(() => { const r = document.images[0].getBoundingClientRect(); return [(r.x + r.width / 2) * devicePixelRatio, (r.y + r.height / 2) * devicePixelRatio] })()");
  const photoShot = await send("Page.captureScreenshot", {format:"png"}, page.sessionId);
  const photoInk = paintedSample(Buffer.from(photoShot.result.data, "base64"), ...photoPoint);
  check("blended photo: a wrapper cannot multiply the subject into the black page",
    photoInk.every((c, i) => Math.abs(c - [120, 80, 64][i]) <= 5), JSON.stringify(photoInk));
  const reportedPatterns = async () => {
    await page.go(site("127.0.0.1", "pattern-late-slot.html"));
    await sleep(2200);
    const waited = await page.eval("document.documentElement.hasAttribute('data-slotted')");
    const [face, card, words, icon] = [await css("face", "backgroundColor"), await css("card", "backgroundColor"), await css("words", "color"), await css("mark", "fill")];
    check("late slot: content turns dark when its component shows it", waited && lum(face) < .05 && lum(card) < .05, `${face} ${card}`);
    check("late slot: its text and icons are readable", pairRatio(words, card) >= 7 && pairRatio(icon, card) >= 4.5, `${words} ${icon} on ${card}`);
    // Labels drawn over a chart carry an outline in the page color. It has to
    // follow the page, or light text sits on a light blob.
    await page.go(site("127.0.0.1", "pattern-chart-labels.html"), 900);
    const paint = async (id, prop) => css(id, prop);
    for (const id of ["label", "namedLabel"])
      check(`chart label outline follows the page (${id})`, pairRatio(await paint(id, "fill"), await paint(id, "stroke")) >= 7, `${await paint(id, "fill")} outlined ${await paint(id, "stroke")}`);
    for (const id of ["ink", "faded", "forest"])
      check(`dark chart point is visible on black (${id})`, lum(await paint(id, "fill")) > .3, await paint(id, "fill"));
    check("dark chart line is visible on black", lum(await paint("trend", "stroke")) > .3, await paint("trend", "stroke"));
    check("colored chart point keeps its color", await paint("blue", "fill") === "rgb(0, 137, 244)", await paint("blue", "fill"));
    check("text on a dark chart tile stays readable", pairRatio(await paint("tileText", "fill"), await paint("tile", "fill")) >= 4.5, `${await paint("tileText", "fill")} on ${await paint("tile", "fill")}`);
    // A small solid mark is ink: slider dots, the square beside the current
    // section. It keeps its contrast with what is behind it, not a panel face.
    await page.go(site("127.0.0.1", "pattern-small-marks.html"), 900);
    for (const id of ["photoNow", "photoOther", "scrimNow", "scrimOther"])
      check(`light slider dot stays light over a dark picture (${id})`, lum(await paint(id, "backgroundColor")) > .7, await paint(id, "backgroundColor"));
    const [now, other] = [await paint("navNow", "backgroundColor"), await paint("navOther", "backgroundColor")];
    check("dark menu marks are visible on black", lum(now) > .5 && lum(other) > .1, `${now} ${other}`);
    check("the current menu mark still stands out from the others", pairRatio(now, other) >= 1.8, `${now} ${other}`);
    check("a pale decorative square is not turned into a mark", lum(await paint("pale", "backgroundColor")) < .1, await paint("pale", "backgroundColor"));
    const badge = (await paint("badge", "backgroundColor")).match(/\d+/g).map(Number);
    check("a colored badge keeps its hue", badge[0] > badge[1] + 80 && badge[0] > badge[2] + 80, badge.join());
    check("white button outline over a photo stays white", (await paint("more", "borderTopColor")) === "rgb(255, 255, 255)", await paint("more", "borderTopColor"));
    // A picture layer written with a line break inside is still an empty layer.
    check("white button outline over a slide photo stays white", (await paint("slideMore", "borderTopColor")) === "rgb(255, 255, 255)", await paint("slideMore", "borderTopColor"));
    check("text over a slide photo keeps its white", lum(await paint("slideText", "color")) > .95, await paint("slideText", "color"));
    check("ordinary panel outline stays quiet", /, 0\.\d+\)$/.test(await paint("box", "borderTopColor")), await paint("box", "borderTopColor"));
    // A pale blended sheet leaves the picture under it alone. Turned black, it
    // hides the picture; kept over nothing, it would be a white box.
    await page.go(site("127.0.0.1", "pattern-covered-video.html"), 900);
    const sample = async id => {
      const [x, y] = await page.eval(`(() => { const r = document.getElementById("${id}").getBoundingClientRect(); return [(r.x + r.width / 2) * devicePixelRatio, (r.y + r.height / 2) * devicePixelRatio] })()`);
      const shot = await send("Page.captureScreenshot", { format: "png" }, page.sessionId);
      return paintedSample(Buffer.from(shot.result.data, "base64"), x, y);
    };
    for (const id of ["picture", "picture2"]) {
      const seen = await sample(id);
      check(`moving picture shows through a blended sheet (${id})`, seen.every((c, i) => Math.abs(c - [220, 60, 40][i]) <= 8), seen.join());
    }
    const bare = await sample("bareSheet");
    check("a blended sheet over nothing turns dark", Math.max(...bare) < 40, bare.join());
    // Filtering a copy-protected player can leave it black. Dim the rest only.
    check("protected video: the test player holds media keys", (await page.eval("document.documentElement.dataset.keys")) === "set");
    await setSettings({ siteTuning: { "127.0.0.1": { dimImages: true } } });
    await sleep(400);
    check("protected video: dim images leaves it unfiltered", (await css("protected", "filter")) === "none", await css("protected", "filter"));
    check("protected video: a video that has not asked for keys is still dimmed", (await css("announced", "filter")) === "brightness(0.78)");
    await page.eval('document.getElementById("announced").dispatchEvent(new Event("encrypted"))');
    await sleep(100);
    check("protected video: asking for keys lifts the dimming at once", (await css("announced", "filter")) === "none", await css("announced", "filter"));
    check("protected video: ordinary video and photos are still dimmed", (await css("ordinary", "filter")) === "brightness(0.78)" && (await css("photo", "filter")) === "brightness(0.78)");
    await setSettings({ siteTuning: {} });
    await sleep(300);
    // Pages round a shape by painting their own color over its corners. That
    // cover is page, so it must turn into whatever the page turned into.
    for (const theme of ["dark", "light"]) {
      await page.go(site("127.0.0.1", `pattern-corner-covers.html?${theme}`), 900);
      const covers = await page.eval(`(() => {
        const css = (id, pseudo) => getComputedStyle(document.getElementById(id), pseudo);
        return { border: css("borderCover").borderTopColor, shadow: css("shadowCover").boxShadow, outline: css("outlineCover").outlineColor,
          gradient: css("gradientCover").backgroundImage, block: css("blockCover").backgroundColor,
          "text-height block": css("fittedCover").backgroundColor, "small block": css("smallCover").backgroundColor, tail: css("tail", "::after").backgroundColor,
          edge: css("edge", "::after").borderTopColor, wrapper: css("wrapCover").backgroundColor, shell: css("shell").backgroundColor, ring: css("ring").borderTopColor };
      })()`);
      // A ring that separates two overlapping faces on a light page stays a line.
      if (theme === "light") delete covers.ring;
      for (const [kind, value] of Object.entries(covers))
        check(`${theme} page: ${kind} cover matches the black page`, /rgb\(0, 0, 0\)/.test(value), value);
      const card = await paint("card", "borderTopColor");
      check(`${theme} page: a card outline is not mistaken for a cover`, card !== "rgb(0, 0, 0)", card);
      if (theme === "light") {
        const fill = await paint("fill", "backgroundColor");
        check("light page: a bar in the page's color stays visible in its track", lum(fill) > .4, fill);
      }
    }
    // Dark pages often leave inherited text in the page's own color. The text is
    // lightened, so marks drawn in that color must follow it, not the page.
    await page.go(site("127.0.0.1", "pattern-inherited-marks.html"), 900);
    const inherited = await page.eval(`(() => {
      const css = (id, pseudo) => getComputedStyle(document.getElementById(id), pseudo);
      return { "block outline": css("flow", "::before").borderTopColor, tick: css("tick", "::before").borderBottomColor,
        bar: css("bar", "::after").backgroundColor, "box outline": css("box").borderTopColor };
    })()`);
    for (const [kind, value] of Object.entries(inherited))
      check(`inherited ink: a ${kind} follows its lightened text`, lum(value) > .4, value);
    const bubbleCover = await paint("cover", "borderTopColor");
    check("inherited ink: a cover over a pale bubble still matches the black page", bubbleCover === "rgb(0, 0, 0)", bubbleCover);
  };
  await reportedPatterns();
  if (process.env.OLED_TEST_SCOPE === "reported") break suite;
  await page.go(site("127.0.0.1", "pattern-layered-actions.html"));
  for (const [id, label, layer] of [["primary", "primary", "::before"], ["alternate", "caption", "::after"]]) {
    const surface = await css(id, "backgroundColor", layer), ink = await css(label, "color");
    check(`layered actions: ${id} text contrasts with its visible face`, pairRatio(surface, ink) >= 7, `${ink} on ${surface}`);
  }
  check("layered actions: small accents and colored actions retain their own paint",
    lum(await css("small", "backgroundColor", "::before")) < .1 && (await css("accent", "backgroundColor", "::before")) === "rgb(18, 101, 80)");
  await page.go(site("127.0.0.1", "pattern-floating-label.html"));
  for (const id of ["street", "town"]) {
    const fill = await css(id, "webkitTextFillColor", "::placeholder");
    check(`floating label: ${id} keeps the duplicate placeholder hidden`, fill === "rgba(0, 0, 0, 0)", fill);
  }
  check("floating label: ordinary hint is readable", lum(await css("hint", "webkitTextFillColor", "::placeholder")) > .4);
  await page.eval("document.getElementById('street').focus()");
  await sleep(450);
  check("floating label: focused hint appears once the label moves", lum(await css("street", "webkitTextFillColor", "::placeholder")) > .4);
  await page.eval("document.getElementById('street').blur()");
  await sleep(450);
  check("floating label: leaving an empty field hides its hint again", (await css("street", "webkitTextFillColor", "::placeholder")) === "rgba(0, 0, 0, 0)");
  await page.go(site("127.0.0.1", "pattern-inset-choices.html"));
  const checkChoices = async (state, selected) => {
    const marks = await page.eval(`Array.from(document.querySelectorAll('span'), node => {
      const s = getComputedStyle(node, '::before');
      return [s.backgroundColor, s.borderTopColor, s.outlineColor];
    })`);
    check(`inset choices: distinguish every selected and empty marker ${state}`, marks.length === selected.length &&
      marks.every(([dot, gap, edge], i) => pairRatio(edge, gap) >= 3 && lum(gap) < .05 &&
        (selected[i] ? pairRatio(dot, gap) >= 4.5 : lum(dot) < .05)), JSON.stringify(marks));
  };
  await checkChoices("initially", [true, true, false]);
  await page.eval("document.querySelector('input').click(); document.querySelectorAll('input')[2].click()");
  await sleep(450);
  await checkChoices("after toggling", [false, false, true]);
  await page.go(site("127.0.0.1", "pattern-control-ink.html"));
  check("sponsor: a compact mark in a sponsor link is readable while the product image is unchanged",
    /invert|oled-night-logo-ink/.test(await css("partner", "filter")) && (await css("catalog", "filter")) === "none");
  for (const state of ["off", "on"]) {
    const track = await css("track", "backgroundColor"), knob = await css("thumb", "backgroundColor");
    check(`nested switch: ${state} track and knob stay distinct`, pairRatio(track, knob) >= 3 &&
      (state === "on" || pairRatio(track, "rgb(0,0,0)") >= 3), JSON.stringify({ track, knob }));
    await page.eval("document.getElementById('track').click()");
    await sleep(250);
  }
  for (const [id, pseudo] of [["first", "::after"], ["second", "::before"]]) {
    const edge = await css(id, "borderRightColor", pseudo);
    check(`checkbox: ${id} painted tick contrasts with the face`, pairRatio(edge, await css(id, "backgroundColor")) >= 4.5, edge);
  }
  const tickPoint = await page.eval("(() => { const r = document.querySelector('#drawing').getBoundingClientRect(); return [(r.x+8)*devicePixelRatio,(r.y+13)*devicePixelRatio] })()");
  const tickShot = await send("Page.captureScreenshot", {format:"png"}, page.sessionId);
  const tickPaint = paintedSample(Buffer.from(tickShot.result.data, "base64"), ...tickPoint);
  check("checkbox: embedded dark vector checkmark is legible", tickPaint.every(c => c >= 160), JSON.stringify(tickPaint));
  await page.eval("document.querySelectorAll('label input').forEach(e => e.click())");
  await sleep(250);
  check("checkbox: empty controls stay empty", (await css("first", "content", "::after")) === "none" &&
    (await css("second", "content", "::before")) === "none" && (await css("drawing", "backgroundImage")) === "none");
  for (const id of ["copy", "note"]) {
    await page.eval(id === "copy" ? "getSelection().selectAllChildren(document.getElementById('copy'))" : "document.getElementById('note').select()");
    await sleep(150);
    const highlight = await css(id, "backgroundColor", "::selection"), letters = await css(id, "color", "::selection");
    check(`selection: ${id} is distinct on black with readable ink`, pairRatio(highlight, "rgb(0,0,0)") >= 3 &&
      pairRatio(highlight, letters) >= 4.5 && pairRatio(highlight, await css(id, "webkitTextFillColor", "::selection")) >= 4.5, JSON.stringify({highlight, letters}));
  }
  await page.go(site("127.0.0.1", "pattern-svg-tooltip.html"));
  await page.eval("document.querySelector('#chart').dispatchEvent(new MouseEvent('mousemove', {clientX:180,clientY:160}))");
  await sleep(250);
  const tooltipInk = await page.eval("getComputedStyle(document.querySelector('#tip text')).fill");
  check("chart: dark text on a recolored tooltip stays legible", pairRatio(tooltipInk, "rgb(0,0,0)") >= 4.5, tooltipInk);
  await page.go(site("127.0.0.1", "dark-checkboxes.html"));
  check("grouped vector: an unpainted container cannot invert white ink to black", (await css("grouped", "filter")) === "none" &&
    lum(await page.eval("getComputedStyle(document.querySelector('#grouped path')).fill")) > .6);
  if (process.env.OLED_TEST_SCOPE === "paint-patterns") break suite;

  await page.go(site("127.0.0.1", "indicators.html"));
  const contrast = (a,b) => (Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05);
  check("ratings: neutral fill contrasts with track", contrast(await css("fill","backgroundColor"),await css("track","backgroundColor")) >= 3);
  check("generic nested bars preserve data contrast", contrast(await css("generic-fill","backgroundColor"),await css("generic-track","backgroundColor")) >= 3);
  check("ratings remain visible in narrow layouts", contrast(await css("narrow-fill","backgroundColor"),await css("narrow-track","backgroundColor")) >= 3);
  check("progress: generated fill contrasts with track", contrast(await css("pseudo","backgroundColor","::before"),await css("pseudo","backgroundColor")) >= 3);
  check("vertical chart fill remains visible", contrast(await css("vertical-fill","backgroundColor"),await css("vertical-track","backgroundColor")) >= 3);
  check("SVG neutral bars and lines remain visible", lum(await css("svg-bar","fill")) > .2 && lum(await css("svg-line","stroke")) > .2);
  check("SVG chart labels stay readable and plot background stays dark", lum(await css("chart-label","fill")) > .2 && lum(await css("plot-bg","fill")) < .05);
  check("native progress and meter retain values and geometry", await page.eval("['native','meter'].every(id=>{const e=document.getElementById(id);return e.value===40 && e.max===100 && e.getBoundingClientRect().height>0})"));
  check("ratings: zero fill stays zero and values keep widths", await page.eval("document.getElementById('zero').getBoundingClientRect().width===0 && Math.abs(document.getElementById('fill').getBoundingClientRect().width-100)<1"));
  check("non-data decorations and tiles stay dark", lum(await css("decoration","backgroundColor")) < .05 && lum(await css("tile","backgroundColor")) < .05);
  await page.eval("document.getElementById('fill').style.width='70%'"); await sleep(250);
  check("dynamic ratings keep contrast and new value", contrast(await css("fill","backgroundColor"),await css("track","backgroundColor")) >= 3 && await page.eval("document.getElementById('fill').getBoundingClientRect().width===210"));
  const healthyGraphics = await ext.eval(`(async()=>{const [t]=await chrome.tabs.query({url:${JSON.stringify(site("127.0.0.1","indicators.html"))}});return chrome.tabs.sendMessage(t.id,{type:'oled-night-report'});})()`);
  check("diagnostics accept visible data marks", healthyGraphics.lowContrastGraphics.length===0,JSON.stringify(healthyGraphics.lowContrastGraphics));
  await page.eval("document.getElementById('fill').style.setProperty('background-color','#000','important')");
  const graphicReport = await ext.eval(`(async()=>{const [t]=await chrome.tabs.query({url:${JSON.stringify(site("127.0.0.1","indicators.html"))}});return chrome.tabs.sendMessage(t.id,{type:'oled-night-report'});})()`);
  check("diagnostics detect invisible data marks without capturing their labels", graphicReport.lowContrastGraphics.some(g=>g.element.includes('#fill') && g.ratio<3 && !('text' in g)));
  await setSettings({extensionEnabled:false}); await sleep(250);
  check("indicators restore original colors when disabled", (await css("fill","backgroundColor"))==='rgb(0, 0, 0)' && (await css("svg-bar","fill"))==='rgb(17, 17, 17)');
  await resetSettings();

  // Select the real safe-mode branch on a local fixture (YouTube enforces HTTPS).
  // Host matching itself is covered by the unit tests. This hook is test-only,
  // lives in the extension's isolated world, and disappears on navigation.
  await setSettings({extensionEnabled:false});
  await page.go(site("127.0.0.1", "youtube.html"));
  await ext.eval(`(async () => { const [t] = await chrome.tabs.query({url:${JSON.stringify(site("127.0.0.1", "youtube.html"))}}); await chrome.scripting.executeScript({target:{tabId:t.id},func:() => { globalThis.OledNightColors.usesNativeSafeMode = () => true; }}); })()`);
  await setSettings({extensionEnabled:true}); await sleep(250);
  check("YouTube safe mode activates without changing native theme", await page.eval("document.documentElement.hasAttribute('data-oled-night-youtube') && !document.documentElement.hasAttribute('dark') && !document.querySelector('[data-oled-night]')"));
  check("YouTube light masthead and chips become OLED black", (await css("background", "backgroundColor")) === "rgb(0, 0, 0)" && (await css("chips-wrapper", "backgroundColor")) === "rgb(0, 0, 0)");
  check("YouTube renamed and legacy text tokens stay readable", lum(await css("title", "color")) > 0.5 && lum(await css("secondary", "color")) > 0.25 && lum(await css("legacy", "color")) > 0.5);
  check("YouTube standalone Polymer input ink is readable", lum(await css("verify-input","color")) > 0.5 && lum(await css("verify-label","color")) > 0.25, JSON.stringify([await css("verify-input","color"), await css("verify-label","color")]));
  check("YouTube inverse button retains contrast", lum(await css("subscribe", "backgroundColor")) > 0.5 && lum(await css("subscribe", "color")) < 0.05);
  check("YouTube search button stays dark with a readable label", contrast(await css("search-submit","color"),await css("search-submit","backgroundColor")) >= 4.5 && lum(await css("search-submit","backgroundColor")) < .1);
  check("YouTube collapsed inline description is readable", contrast(await css("snippet","color"),await css("description","backgroundColor")) >= 4.5);
  await page.eval("document.getElementById('description-details').open=true");
  check("YouTube expanded inline description is readable", contrast(await css("description-text","color"),await css("description","backgroundColor")) >= 4.5);
  check("YouTube timestamps use readable native dark blue and colored annotations stay native", (await css("timestamp","color")) === "rgb(62, 166, 255)" && (await css("colored-text","color")) === "rgb(220, 80, 120)");
  check("YouTube highlighted text retains its contrasting ink", (await css("highlighted-text","color")) === "rgb(19, 19, 19)" && (await css("nested-highlight","color")) === "rgb(19, 19, 19)");
  check("YouTube animated like paint is visible while masks and accents stay native", contrast(await css("like-paint","fill"),await css("like","backgroundColor")) >= 3 && (await css("mask-paint","fill")) === "rgb(0, 0, 0)" && (await css("like-accent","fill")) === "rgb(26, 115, 232)");
  await page.eval("document.getElementById('like').setAttribute('aria-pressed','true')");
  check("YouTube pressed inverse button keeps its dark icon", contrast(await css("like-paint","fill"),await css("like","backgroundColor")) >= 3 && (await css("like-paint","fill")) === "rgb(0, 0, 0)");
  await page.eval("document.getElementById('like').setAttribute('aria-pressed','false')");
  await page.eval("document.getElementById('description-text').textContent='Hydrated description';document.getElementById('description-text').style.color='rgb(15,15,15)'");
  check("YouTube hydrated inline description stays readable", contrast(await css("description-text","color"),await css("description","backgroundColor")) >= 4.5);
  await page.eval("document.getElementById('watch').setAttribute('theater','')");
  check("YouTube theater player geometry and media remain native", (await css("player-container", "height")) === "300px" && (await css("player", "filter")) === "none" && (await css("player", "backgroundColor")) === "rgb(10, 90, 180)" && (await css("caption", "color")) === "rgb(255, 255, 255)");
  check("YouTube theater comments and recommendations remain visible", lum(await css("comments", "color")) > 0.5 && (await css("recommendations", "display")) !== "none");
  await page.eval("const late=document.createElement('style');late.id='late-palette';late.textContent=':root{--t111aaa:#0f0f0f;--t222aaa:#fff}[dark]{--t111aaa:#f1f1f1;--t222aaa:#0f0f0f}';document.head.append(late)");
  await sleep(200);
  check("YouTube delayed native palette is applied", lum(await css("late", "color")) > 0.5 && (await css("late", "backgroundColor")) === "rgb(0, 0, 0)");
  await setSettings({brightness:70}); await sleep(250);
  check("YouTube renamed text tokens follow brightness", (await css("title", "color")) === "rgb(179, 179, 179)");
  check("YouTube inline description follows brightness", (await css("description-text","color")) === "rgb(179, 179, 179)");
  await setSettings({extensionEnabled:false}); await sleep(250);
  check("YouTube pause restores native light palette", (await css("background", "backgroundColor")) === "rgb(255, 255, 255)" && (await css("title", "color")) === "rgb(15, 15, 15)" && !(await page.eval("document.getElementById('oled-night-youtube-sheet')")));
  check("YouTube pause restores original inline text and icon paint", (await css("description-text","color")) === "rgb(15, 15, 15)" && (await css("like-paint","fill")) === "rgb(0, 0, 0)");
  await page.eval("document.documentElement.setAttribute('dark','')");
  await resetSettings();
  // Storage change delivery and the native palette rebuild are asynchronous.
  // Wait for the asserted paint state rather than assuming a 250 ms window.
  let youtubeDark;
  for (let i = 0; i < 40; i++) {
    youtubeDark = { bg: await css("background", "backgroundColor"), text: await css("title", "color") };
    if (youtubeDark.bg === "rgb(0, 0, 0)" && lum(youtubeDark.text) > 0.5) break;
    await sleep(50);
  }
  check("YouTube native dark theme also uses OLED surfaces", youtubeDark.bg === "rgb(0, 0, 0)" && lum(youtubeDark.text) > 0.5, JSON.stringify(youtubeDark));
  await setSettings({extensionEnabled:false}); await sleep(250);
  check("YouTube pause preserves native dark selection", (await css("background", "backgroundColor")) === "rgb(15, 15, 15)" && await page.eval("document.documentElement.hasAttribute('dark')"));
  await resetSettings();

  // Light page: recolor, text emphasis, icons, borders, tints, frames, streaming.
  await youtubeMusicScenario({page,ext,site,send,setSettings,resetSettings,check,sleep});
  if (process.env.OLED_TEST_SCOPE === "youtube") break suite;

  await page.go(site("127.0.0.1", "ad-overlays.html"));
  check('nested bright ad heading retains dark ink', (await css('brightInk','color')) === 'rgb(17, 17, 17)');
  check('nested bright ad subtitle and link retain dark ink', (await css('brightSub','color')) === 'rgb(17, 17, 17)' && (await css('brightLink','color')) === 'rgb(17, 17, 17)');
  check('nested dark ad retains white text and link', (await css('darkInk','color')) === 'rgb(255, 255, 255)' && (await css('darkLink','color')) === 'rgb(255, 255, 255)');
  check('ad artwork colors remain unfiltered', (await css('brightArt','filter')) === 'none' && (await css('darkArt','filter')) === 'none');
  check('ad CTA icons share original contrasting text ink', (await css('brightArrow','fill')) === 'rgb(17, 17, 17)' && (await css('darkArrow','fill')) === 'rgb(255, 255, 255)');
  check('caption below media still recolors', lum(await css('captionInk','color')) > .5);
  check('opaque panel above media still recolors', lum(await css('opaqueInk','color')) > .5);
  await page.eval("document.getElementById('brightInk').style.color='#001e60'"); await sleep(250);
  check('hydrated ad text keeps its new original color', (await css('brightInk','color')) === 'rgb(0, 30, 96)');
  if (process.env.OLED_TEST_SCOPE === "overlays") break suite;

  await page.go(site('127.0.0.1','media-navigation.html'));
  check('hero over following media retains dark authored ink',await css('heroInk','color')==='rgb(17, 17, 17)'&&await css('heroSub','color')==='rgb(17, 17, 17)');
  check('logo over media retains native dark pixels',await css('heroLogo','filter')==='none');
  check('following dark creative retains white ink',await css('darkHeroInk','color')==='rgb(255, 255, 255)');
  check('solid child panel still recolors',lum(await css('solidInk','color'))>.5);
  check('caption outside image still recolors',lum(await css('captionInk','color'))>.5);
  check('unloaded hero copy initially recolors',lum(await css('lateInk','color'))>.4);
  await page.eval("document.getElementById('lateMedia').classList.add('ready')");await sleep(250);
  check('late media repairs inherited native copy without page rescan',await css('lateInk','color')==='rgb(29, 29, 31)');
  check('neutral navigation is OLED black',await css('nav','backgroundColor')==='rgb(0, 0, 0)');
  const frames=await page.eval('(' + navigationFrames.toString() + ')()');

  check('opening menu has no white frame',frames.every(f=>lum(f.bg)<.05));
  check('expanded menu is OLED black',await css('flyout','backgroundColor')==='rgb(0, 0, 0)');
  const motionEvidence=JSON.stringify({frames:frames.length,first:frames[0],last:frames.at(-1),intermediateHeight:frames.filter(f=>f.h>0&&f.h<239).length,intermediateOpacity:frames.filter(f=>f.opacity>.4&&f.opacity<1).length});
  check('menu retains height animation',frames.some(f=>f.h>0&&f.h<239)&&frames.at(-1).h>239,motionEvidence);
  check('all transitions preserve opacity and width without white paint',frames.every(f=>lum(f.motionBg)<.05)&&frames.some(f=>f.opacity>.4&&f.opacity<1)&&frames.at(-1).opacity===.4&&frames.at(-1).width===180,motionEvidence);
  check('menu text stays readable',lum(await css('menuText','color'))>.4);
  await page.eval("document.getElementById('trigger').click()");await sleep(300);
  const busyFrames=await page.eval('(' + navigationFrames.toString() + ')({eventWorkMs:250})');
  check('busy event menu never flashes white',busyFrames.every(f=>lum(f.bg)<.05&&lum(f.motionBg)<.05));
  check('busy event retains intermediate and completed layout motion',busyFrames.some(f=>f.h>0&&f.h<239)&&busyFrames.at(-1).h>239&&busyFrames.some(f=>f.opacity>.4&&f.opacity<1)&&busyFrames.at(-1).opacity===.4&&busyFrames.at(-1).width===180,JSON.stringify({first:busyFrames[0],last:busyFrames.at(-1)}));
  check('temporary motion guards are cleaned up',await page.eval("!document.querySelector('[data-oled-night-motion], [data-oled-night-noanim], [data-oled-night-noanim-self]')"));
  await setSettings({extensionEnabled:false});await sleep(400);
  check('disable restores native surfaces and ink',await css('flyout','backgroundColor')==='rgb(250, 250, 250)'&&await css('heroInk','color')==='rgb(17, 17, 17)');
  if (process.env.OLED_TEST_SCOPE === 'navigation') break suite;

  await setSettings({extensionEnabled:true});
  await page.go(site('127.0.0.1','shadow-stability.html'));
  const shadowFrames=await page.eval(`(async()=>{const thread=document.getElementById('thread'),root=document.getElementById('controls').shadowRoot,items=['votes','search','sort'].map(id=>root.getElementById(id)),out=[];for(let cycle=0;cycle<6;cycle++){thread.classList.toggle('hydrated');for(let frame=0;frame<4;frame++){await new Promise(requestAnimationFrame);out.push(items.map(e=>getComputedStyle(e).backgroundColor))}}return out})()`);
  check('dark comment controls stay black across large ancestor updates',shadowFrames.every(row=>row.every(bg=>bg==='rgb(0, 0, 0)')),JSON.stringify([...new Set(shadowFrames.map(row=>row.join(';')))]));
  await page.go(site('127.0.0.1','shadow-hover.html'));
  const shadowLink = id => `document.getElementById('header').shadowRoot.getElementById('links').shadowRoot.getElementById('${id}')`;
  await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:5,y:5},page.sessionId);
  const shadowHoverSamples=[];
  for(const id of ['first','second','third','first']){
    const point=await page.eval(`(()=>{const r=${shadowLink(id)}.getBoundingClientRect();return {x:r.x+10,y:r.y+10}})()`);
    await send('Input.dispatchMouseEvent',{type:'mouseMoved',...point},page.sessionId);await sleep(100);
    shadowHoverSamples.push(await page.eval(`(()=>{const e=${shadowLink(id)},s=getComputedStyle(e);return {hover:e.matches(':hover'),bg:s.backgroundColor,fg:s.color}})()`));
  }
  check('hover between nested shadow links stays dark with readable ink',shadowHoverSamples.every(s=>s.hover&&lum(s.bg)<.05&&lum(s.fg)>.4),JSON.stringify(shadowHoverSamples));
  await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:5,y:5},page.sessionId);
  const shadowFocusSamples=[];
  for(const id of ['first','second','third']){
    await page.eval(`${shadowLink(id)}.focus()`);await sleep(100);
    shadowFocusSamples.push(await page.eval(`(()=>{const e=${shadowLink(id)},s=getComputedStyle(e);return {focus:e.matches(':focus'),bg:s.backgroundColor,fg:s.color}})()`));
  }
  check('focus between nested shadow links stays dark with readable ink',shadowFocusSamples.every(s=>s.focus&&lum(s.bg)<.05&&lum(s.fg)>.4),JSON.stringify(shadowFocusSamples));
  await setSettings({extensionEnabled:false});await sleep(250);
  await page.eval(`${shadowLink('second')}.focus()`);await sleep(100);
  check('disable restores nested shadow focus colors',await page.eval(`getComputedStyle(${shadowLink('second')}).backgroundColor`)==='rgb(227, 241, 255)');
  await setSettings({extensionEnabled:true});await sleep(250);
  await page.eval(`${shadowLink('first')}.focus()`);await sleep(100);
  check('reenable restores internal shadow interaction handling',lum(await page.eval(`getComputedStyle(${shadowLink('first')}).backgroundColor`))<.05);
  if (['navigation','shadow'].includes(process.env.OLED_TEST_SCOPE)) break suite;
  await page.go(site('127.0.0.1','state-surfaces.html'));
  const stateRect=await page.eval("(()=>{const r=document.getElementById('target').getBoundingClientRect();return {x:r.x+5,y:r.y+5}})()");
  await send('Input.dispatchMouseEvent',{type:'mouseMoved',...stateRect},page.sessionId);
  const rowFrames=await page.eval("(async()=>{const cells=[...document.getElementById('row').children],out=[],until=performance.now()+450;do{await new Promise(requestAnimationFrame);out.push(cells.map(e=>getComputedStyle(e).backgroundColor))}while(performance.now()<until);return out})()");
  check('hover recolors all sibling table cells without white frames',rowFrames.every(row=>row.every(bg=>lum(bg)<.05)),JSON.stringify([...new Set(rowFrames.map(row=>row.join(';')))]));
  await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:990,y:790},page.sessionId);
  await page.go(site('127.0.0.1','state-surfaces.html?dark'));
  const darkStateRect=await page.eval("(()=>{const r=document.getElementById('target').getBoundingClientRect();return {x:r.x+5,y:r.y+5}})()");
  await send('Input.dispatchMouseEvent',{type:'mouseMoved',...darkStateRect},page.sessionId);await sleep(160);
  const darkCells=await page.eval("[...document.getElementById('row').children].map(e=>({bg:getComputedStyle(e).backgroundColor,fg:getComputedStyle(e).color}))");
  check('bright hover islands on native dark pages recolor with contrasting ink',darkCells.every(c=>lum(c.bg)<.05&&lum(c.fg)>.4),JSON.stringify(darkCells));
  if(process.env.OLED_TEST_SCOPE==='states') break suite;
  await page.go(site("127.0.0.1", "light.html"), 1800);
  check("version stamped", (await page.eval("document.documentElement.dataset.oledNightVersion")) === JSON.parse(readFileSync(join(EXT, "manifest.json"), "utf8")).version);
  check("page background black", (await page.eval("getComputedStyle(document.body).backgroundColor")) === "rgb(0, 0, 0)");
  const [primary, secondary, muted] = await Promise.all(["primary", "secondary", "muted"].map((id) => css(id, "color")));
  check("text keeps primary > secondary > muted", lum(primary) > lum(secondary) && lum(secondary) > lum(muted) && lum(muted) > 0.1, `${primary} / ${secondary} / ${muted}`);
  const underline = await css("tab", "borderBottomColor");
  check("colored border keeps its hue", /rgb\((\d+), (\d+), (\d+)\)/.test(underline) && +underline.match(/\d+/g)[2] > +underline.match(/\d+/g)[0] + 60, underline);
  check("dark icon becomes light", lum(await css("iconpath", "fill")) > 0.5);
  check("colored icon unchanged", (await css("bluecircle", "fill")) === "rgb(26, 115, 232)");
  check("pale tints become dark", lum(await css("info", "backgroundColor")) < 0.03 && lum(await css("alert", "backgroundColor")) < 0.03);
  check("button label is primary", lum(await css("btn", "color")) > 0.6);
  check("streamed text matches existing text", (await css("streamed", "color")) === (await css("first", "color")));
  const frame = await page.eval("(() => { const d = document.getElementById('frame').contentDocument; return { bg: getComputedStyle(d.body).backgroundColor, text: getComputedStyle(d.getElementById('w')).color }; })()");
  check("iframe content darkened", frame.bg === "rgb(0, 0, 0)" && lum(frame.text) > 0.5, JSON.stringify(frame));
  const report = await ext.eval(`(async () => { const [t] = await chrome.tabs.query({ url: "${site("127.0.0.1", "light.html")}" }); return chrome.tabs.sendMessage(t.id, { type: "oled-night-report" }); })()`);
  check("diagnostic report", report?.active === true && Array.isArray(report.lowContrast) && report.counts.styled > 10, `styled=${report?.counts?.styled} lowContrast=${report?.lowContrast?.length}`);
  check("report lists frames", Array.isArray(report?.frames) && report.frames.length === 1 && report.frames[0].darkened === true, JSON.stringify(report?.frames));
  check("report finds no unreadable text", report?.lowContrast?.length === 0, JSON.stringify(report?.lowContrast?.slice(0, 3)));

  // Run the registered command's handler in the real extension service worker.
  const workerTarget = (await send("Target.getTargets")).result.targetInfos.find(t => t.type === "service_worker" && t.url === `chrome-extension://${extId}/background.js`);
  const workerSession = (await send("Target.attachToTarget", { targetId: workerTarget.targetId, flatten: true })).result.sessionId;
  const masterShortcut = async () => {
    const result = await send("Runtime.evaluate", { expression: "queueCommand('toggle-extension').then(() => true)", awaitPromise: true, returnByValue: true }, workerSession);
    if (result.error || result.result.exceptionDetails) throw Error("master shortcut handler failed");
    await sleep(500);
  };
  check("master shortcut registered in Chrome", await ext.eval("chrome.commands.getAll().then(commands => commands.some(c => c.name === 'toggle-extension' && c.shortcut))"));
  const secondSite = await openTab(site("localhost", "light.html"));
  await setSettings({ siteRules: { "127.0.0.1": "recolor" }, siteTuning: { "127.0.0.1": { brightness: 65 } } });
  await masterShortcut();
  check("master shortcut pauses forced site, other tab and iframe", !(await page.eval("document.documentElement.hasAttribute('data-oled-night-root') || document.getElementById('frame').contentDocument.documentElement.hasAttribute('data-oled-night-root')")) && !(await secondSite.eval("document.documentElement.hasAttribute('data-oled-night-root')")));
  await secondSite.go(site("localhost", "light.html"));
  check("new navigations stay native while master is off", !(await secondSite.eval("document.documentElement.hasAttribute('data-oled-night-root')")));
  await masterShortcut();
  check("master shortcut resumes both tabs and keeps tuning", await page.eval("document.documentElement.hasAttribute('data-oled-night-root') && document.documentElement.style.getPropertyValue('--oln-light') === '65%' ") && await secondSite.eval("document.documentElement.hasAttribute('data-oled-night-root')"));
  check("master shortcut preserves site rules", await ext.eval("chrome.storage.sync.get('siteRules').then(s => s.siteRules['127.0.0.1'] === 'recolor')"));
  await send("Target.closeTarget", { targetId: secondSite.targetId });
  await resetSettings();

  await page.go(site("127.0.0.1", "report-fields.html"));
  const fieldReport=await ext.eval(`(async()=>{const [t]=await chrome.tabs.query({url:"${site("127.0.0.1", "report-fields.html")}"});return chrome.tabs.sendMessage(t.id,{type:'oled-night-report'});})()`);
  check('reports diagnose field text-fill contrast without field contents', fieldReport.lowContrast.filter(e=>e.element.includes('private')).length===4 && !JSON.stringify(fieldReport).includes('SENTINEL') && !fieldReport.lowContrast.some(e=>e.element.includes('transparentIcon')));

  // Gmail profile: unread vs read rows stay distinguishable on black.
  await page.go(site("127.0.0.1", "gmail.html"), 1800);
  const unreadText = await css("unreadSubject", "color"), readText = await css("readSubject", "color");
  check("gmail: unread text brighter than read", lum(unreadText) > lum(readText) * 1.8 && lum(readText) > 0.1, `${unreadText} vs ${readText}`);
  check("gmail: unread rows get an accent bar", (await css("unread", "boxShadow")).includes("inset") && (await css("read", "boxShadow")) === "none");
  const mailInk = await css("mailWindowText", "color"), explicitInk = await css("mailExplicitText", "color");
  check("gmail: dark shell still recolors the white reading pane and mail tables", lum(await css("mailReader", "backgroundColor")) < 0.03 && lum(await css("mailTable", "backgroundColor")) < 0.03);
  check("gmail: WindowText and explicit dark mail text remain visible", lum(mailInk) > 0.5 && lum(explicitInk) > 0.5 && (await css("mailWindowText", "colorScheme")) === "light", `${mailInk} / ${explicitInk}`);
  check("gmail: search field and suggestion surfaces are dark", lum(await css("mailSearch", "backgroundColor")) < 0.03 && lum(await css("mailSuggestionOuter", "backgroundColor")) < 0.03 && lum(await css("mailSuggestions", "backgroundColor")) < 0.03);
  await page.eval("document.getElementById('mailSearchRenamedInput').focus()"); await sleep(400);
  const renamedSearch = [await css("mailSearchRenamed", "backgroundColor"), await css("mailSearchRenamedInput", "color")];
  await page.eval("document.getElementById('mailSearchRenamedInput').blur()"); await sleep(200);
  check("gmail: focused search with renamed classes keeps readable typed text", lum(renamedSearch[0]) < 0.03 && lum(renamedSearch[1]) > 0.5, JSON.stringify(renamedSearch));
  const suggestionInk = await css("suggestionText", "color"), suggestionHint = await css("suggestionHint", "color"), searchInk = await css("mailSearchInput", "color");
  check("gmail: primary and secondary suggestions are readable", lum(suggestionInk) > 0.5 && lum(suggestionHint) > 0.3 && lum(searchInk) > 0.25, `${suggestionInk} / ${suggestionHint} / ${searchInk}`);

  const noticeBg = await css("mailNotice", "backgroundColor");
  const noticeInk = [await css("mailNotice", "color"), await css("mailNoticeShow", "color"), await css("mailNoticeIgnore", "color")];
  check("gmail: tinted notice bar text and links stay readable", noticeInk.every(ink => ratio(ink, noticeBg) >= 4.5), `${noticeBg}: ${noticeInk.join(" / ")}`);

  // Site CSS reproduced from Apple's auth widget and RES on dark Reddit.
  check("gmail: trimmed-content ellipsis visible", (await css("ellipsis", "filter")).includes("invert(1)") && (await css("ellipsis", "opacity")) === "0.85");
  check("gmail: native-dark shell leaves cross-origin logo uninverted", !(await css("mailLogo", "filter")).includes("invert"), await css("mailLogo", "filter"));
  check("gmail: other remote images untouched", (await css("mailPhoto", "filter")) === "none");
  await setSettings({globalEnabled:false}); await sleep(400);
  check("gmail: disabling restores mail colors and images", (await css("mailLogo", "filter")) === "none" && (await css("ellipsis", "filter")) === "none" && lum(await css("mailReader", "backgroundColor")) > 0.9 && lum(await css("mailWindowText", "color")) < 0.1);
  await resetSettings();

  await page.go(site("127.0.0.1", "apple-auth.html"), 1800);
  check("Apple: text-fill and password dots readable", lum(await css("email", "webkitTextFillColor")) > 0.5 && lum(await css("password", "webkitTextFillColor")) > 0.5);
  check("Apple: pale autofill shadow replaced with black", (await css("email", "boxShadow")).startsWith("rgb(0, 0, 0)") && (await css("email", "backgroundColor")) === "rgb(0, 0, 0)");
  await page.eval("document.getElementById('password').focus()");
  check("Apple: focus keeps black fill and visible outline", (await css("password", "boxShadow")).startsWith("rgb(0, 0, 0)") && (await css("password", "outlineStyle")) === "solid");
  await page.eval("document.getElementById('email').disabled=true");
  check("Apple: disabled field stays readable", lum(await css("email", "webkitTextFillColor")) > 0.5);
  await setSettings({ globalEnabled: false });
  await sleep(400);
  check("Apple: disabling restores original text fill", (await css("password", "webkitTextFillColor")) === "rgb(29, 29, 31)");
  await resetSettings();
  await page.go(site("127.0.0.1", "reddit-res.html"), 1800);
  check("RES: white floater black in deepen mode", (await css("floater", "backgroundColor")) === "rgb(0, 0, 0)");
  check("RES: icon and text visible", (await css("RESAccountSwitcherIcon", "filter")) === "invert(1)" && lum(await css("gear", "color")) > 0.5);
  check("RES: unrelated white content unchanged", (await css("unrelated", "backgroundColor")) === "rgb(255, 255, 255)");
  await setSettings({ globalEnabled: false });
  await sleep(400);
  check("RES: disabling restores toolbar and icon", (await css("floater", "backgroundColor")) === "rgb(255, 255, 255)" && (await css("RESAccountSwitcherIcon", "filter")) === "none");
  await resetSettings();

  // Selected dropdown CSS loaded after our sheet must not win the cascade.
  await page.go(site("127.0.0.1", "dropdowns.html"), 1800);
  const overlayIsolation = await page.eval(`(async () => {
    const hosts = [document.createElement('password-menu-test'), document.createElement('div')];
    let foreignWrites = 0;
    for (const host of hosts) {
      host.setAttribute('popover', 'manual');
      Object.assign(host.style, { all: 'initial', position: 'fixed', display: 'block', zIndex: '2147483647' });
      host.attachShadow({ mode: 'closed' }).append(document.createElement('iframe'));
      new MutationObserver(records => { foreignWrites += records.filter(record => record.attributeName?.startsWith('data-oled-night') || record.attributeName === 'style').length; })
        .observe(host, { attributes: true });
    }
    const sitePopover = document.createElement('div');
    sitePopover.setAttribute('popover', 'manual');
    sitePopover.style.cssText = 'position:fixed;z-index:500;background:white;color:#222';
    sitePopover.textContent = 'Site menu';
    document.body.append(...hosts, sitePopover);
    await new Promise(resolve => setTimeout(resolve, 350));
    return {
      foreignWrites,
      hostsUntouched: hosts.every(host => !host.hasAttribute('data-oled-night') &&
        [...host.attributes].every(attribute => ['popover', 'style'].includes(attribute.name))),
      sitePopoverStyled: sitePopover.hasAttribute('data-oled-night')
    };
  })()`);
  check('password-manager top-layer hosts receive no OLED Night mutations', overlayIsolation.foreignWrites === 0 && overlayIsolation.hostsUntouched, JSON.stringify(overlayIsolation));
  check('ordinary site popovers remain recolored', overlayIsolation.sitePopoverStyled, JSON.stringify(overlayIsolation));
  let dropdown = await page.eval("dropdownResult('promotion')");
  check("dropdown: late important selection readable", dropdown.dark && dropdown.contrast >= 4.5, JSON.stringify(dropdown));
  check("dropdown: selection distinct from unselected", (await css("promotion", "backgroundColor")) !== (await css("traffic", "backgroundColor")));
  await page.eval("document.getElementById('dynamicOption').setAttribute('aria-selected','true')");
  await sleep(400);
  dropdown = await page.eval("dropdownResult('dynamicOption')");
  check("dropdown: aria-only selection recolored", dropdown.dark && dropdown.contrast >= 4.5 && dropdown.marked.includes('bg'), JSON.stringify(dropdown));
  await page.eval("document.getElementById('dynamicOption').setAttribute('aria-selected','false'); document.getElementById('dynamicOption').setAttribute('data-highlighted','')");
  await sleep(400);
  dropdown = await page.eval("dropdownResult('dynamicOption')");
  check("dropdown: highlighted state readable", dropdown.dark && dropdown.contrast >= 4.5);
  await page.eval("document.getElementById('promotion').focus()");
  check("dropdown: keyboard focus retained", (await css("promotion", "outlineStyle")) === "solid");
  const hoverRect = await page.eval("(() => { const r=document.getElementById('hoverOption').getBoundingClientRect(); return {x:r.x+10,y:r.y+10}; })()");
  await send("Input.dispatchMouseEvent", {type:"mouseMoved", ...hoverRect}, page.sessionId);
  await sleep(80);
  dropdown = await page.eval("dropdownResult('hoverOption')");
  check("dropdown: hovered option readable", dropdown.dark && dropdown.contrast >= 4.5);
  dropdown = await page.eval("dropdownResult('nativeOption')");
  check("dropdown: native option readable", dropdown.dark && dropdown.contrast >= 4.5);
  await page.eval("document.getElementById('megaFixture').setAttribute('open','true'); document.getElementById('megaTrigger').setAttribute('aria-expanded','true')");
  await sleep(120);
  dropdown = await page.eval("dropdownResult('megaLabel')");
  check("dropdown: expanded sibling menu tile readable", dropdown.dark && dropdown.contrast >= 4.5 && dropdown.marked.includes('bg'), JSON.stringify(dropdown));
  const generatedInk = await css("inkIcon", "color", "::after");
  check("generated icon font stays visible on mapped dark surface", (lum(generatedInk) + 0.05) / 0.05 >= 4.5, `${generatedInk} / ${await page.eval("document.getElementById('inkIcon').getAttribute('data-oled-night')")}`);
  check("original text color retained over sibling photo", (await css("photoText", "color")) === "rgb(0, 30, 96)");
  check("original text color retained over relative hero media", (await css("heroText", "color")) === "rgb(32, 33, 36)");
  await page.eval(`window.sortAncestorSwitches=0; new MutationObserver(records => { window.sortAncestorSwitches += records.length; }).observe(document.getElementById('sortPath'), {attributes:true,attributeFilter:['data-oled-night-measure','data-oled-night-measure-self','data-oled-night-noanim','data-oled-night-noanim-self']}); document.getElementById('sortFixture').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));`);
  await sleep(80);
  check('native select opens without immediate ancestor restyle', (await page.eval('window.sortAncestorSwitches')) === 0 && lum(await css('sortFixture','backgroundColor')) < .05);
  await page.eval(`window.sortSelectWrites=0; new MutationObserver(records => { window.sortSelectWrites += records.length; }).observe(document.getElementById('sortFixture'), {attributes:true,attributeFilter:['data-oled-night','data-oled-night-measure','data-oled-night-measure-self','data-oled-night-noanim','data-oled-night-noanim-self']}); for (const type of ['pointerdown','pointerup','focusin','keydown','keyup']) document.getElementById('sortFixture').dispatchEvent(type.startsWith('pointer') ? new PointerEvent(type,{bubbles:true}) : new Event(type,{bubbles:true}));`);
  await sleep(80);
  check('native select interactions skip extension recolor writes', (await page.eval('window.sortSelectWrites')) === 0);
  check('color picker and swatch retain original data colors',await page.eval("!document.getElementById('colorPicker').hasAttribute('data-oled-night') && getComputedStyle(document.getElementById('swatch')).backgroundColor === 'rgb(251, 235, 156)' && !document.getElementById('nativeColor').hasAttribute('data-oled-night')"));
  check('Amazon disclosure and close sprites visible', (await css('amazonArrow','filter')) === 'brightness(0) invert(1)' && (await css('amazonClose','filter')) === 'brightness(0) invert(1)');
  check('Amazon border chevron readable; other sprites unchanged', lum(await css('amazonMore','borderRightColor')) > .5 && (await css('amazonOther','filter')) === 'none');
  check('Amazon collapsed Compare icon dimmed', (await css('amazonCompare','filter')) === 'brightness(0.72)');
  await page.eval("document.getElementById('amazonArrow').className='a-icon a-icon-section-collapse sprite-icon'"); await sleep(80);
  check('Amazon expanded arrow remains visible', (await css('amazonArrow','filter')) === 'brightness(0) invert(1)');
  const amazonHeader=await page.eval("dropdownResult('amazonHeader')");
  check('Amazon expanded header important background readable',amazonHeader.dark && amazonHeader.contrast>=4.5,JSON.stringify(amazonHeader));
  const importantRow = await page.eval("dropdownResult('importantRow')");
  check("highlight: multi-class and tag important rule stays readable", importantRow.contrast >= 4.5 && (await css('importantRow','backgroundColor')) !== 'rgb(251, 235, 156)', JSON.stringify(importantRow));
  const transparentRect = await page.eval("(() => { const r=document.getElementById('transparentLink').getBoundingClientRect(); return {x:r.x+5,y:r.y+5}; })()");
  await send("Input.dispatchMouseEvent", {type:"mouseMoved", ...transparentRect}, page.sessionId); await sleep(80);
  dropdown = await page.eval("dropdownResult('transparentRow')");
  check("dropdown: transparent ancestor becomes readable on real hover", dropdown.dark && dropdown.contrast >= 4.5 && dropdown.marked.includes('bg'), JSON.stringify(dropdown));
  const hoverBackground = await css("transparentRow", "backgroundColor");
  await send("Input.dispatchMouseEvent", {type:"mousePressed", button:"left", clickCount:1, ...transparentRect}, page.sessionId); await sleep(80);
  const activeBackground = await css("transparentRow", "backgroundColor");
  const activeContrast = await page.eval("dropdownResult('transparentRow').contrast");
  check("dropdown: active state updated", activeBackground !== hoverBackground && activeContrast >= 4.5, JSON.stringify({hoverBackground,activeBackground,activeContrast,active:await page.eval("document.getElementById('transparentRow').matches(':active')")}));
  await send("Input.dispatchMouseEvent", {type:"mouseReleased", button:"left", clickCount:1, ...transparentRect}, page.sessionId);
  await page.eval("document.activeElement.blur()");
  await send("Input.dispatchMouseEvent", {type:"mouseMoved", x:990,y:790}, page.sessionId); await sleep(80);
  check("dropdown: pointer exit restores transparent row", (await css("transparentRow", "backgroundColor")) === "rgba(0, 0, 0, 0)");
  await page.eval("document.getElementById('transparentLink').focus()"); await sleep(80);
  dropdown = await page.eval("dropdownResult('transparentRow')");
  check("dropdown: keyboard focus-within readable", dropdown.dark && dropdown.marked.includes('bg'));
  await page.eval("document.getElementById('genericField').focus()"); await sleep(80);
  check("fields: focus background, text-fill and caret readable", lum(await css("genericField", "backgroundColor")) < .05 && lum(await css("genericField", "webkitTextFillColor")) > .5 && lum(await css("genericField", "caretColor")) > .5);
  check("fields: placeholder and focus indicator retained", await page.eval("getComputedStyle(document.getElementById('genericField'),'::placeholder').color !== 'rgb(68, 68, 68)' && getComputedStyle(document.getElementById('genericField')).outlineStyle === 'solid'"));
  check("fields: focus-within wrapper darkened", lum(await css("fieldWrap", "backgroundColor")) < .05);
  await page.eval("document.getElementById('genericField').setAttribute('style','width:100%'); document.getElementById('genericField').removeAttribute('data-oled-night')"); await sleep(400);
  check("fields: framework attribute reset repaired", lum(await css("genericField", "webkitTextFillColor")) > .5 && await page.eval("document.getElementById('genericField').getAttribute('data-oled-night')?.includes('field')"));
  await page.eval("document.getElementById('genericField').blur(); document.getElementById('genericField').focus()"); await sleep(100);
  check("fields: cached decision does not skip missing overrides", lum(await css("genericField", "webkitTextFillColor")) > .5);
  await send("DOM.enable", {}, page.sessionId); await send("CSS.enable", {}, page.sessionId);
  const doc = await send("DOM.getDocument", {}, page.sessionId);
  const fieldNode = await send("DOM.querySelector", {nodeId:doc.result.root.nodeId,selector:'#genericField'}, page.sessionId);
  const forcedAutofill = await send("CSS.forcePseudoState", {nodeId:fieldNode.result.nodeId,forcedPseudoClasses:['autofill']}, page.sessionId);
  check("fields: native autofill paint covered with dark inset", !forcedAutofill.error && await page.eval("document.getElementById('genericField').matches(':autofill') && getComputedStyle(document.getElementById('genericField')).boxShadow.includes('1000px')") && lum(await css("genericField", "webkitTextFillColor")) > .5);
  await send("CSS.forcePseudoState", {nodeId:fieldNode.result.nodeId,forcedPseudoClasses:[]}, page.sessionId);
  await send('CSS.disable',{},page.sessionId);await send('DOM.disable',{},page.sessionId);
  await page.eval("document.getElementById('shadowInteraction').shadowRoot.querySelector('button').focus()"); await sleep(80);
  check("dropdown: shadow focus-only surface darkened", await page.eval("getComputedStyle(document.getElementById('shadowInteraction').shadowRoot.querySelector('button')).backgroundColor !== 'rgb(238, 238, 238)'"));
  await setSettings({globalEnabled:false}); await sleep(400);
  check("Amazon off restores icons", (await css("amazonArrow","filter")) === "none" && (await css("amazonMore","borderRightColor")) === "rgb(17, 17, 17)");
  check('Amazon off restores Compare icon', (await css('amazonCompare','filter')) === 'none');
  check("dropdown: off restores original selection", (await css("promotion", "backgroundColor")) === "rgb(229, 235, 238)");
  await page.eval("document.getElementById('genericField').focus()"); await sleep(80);
  check("fields: off restores focus and text-fill", (await css("genericField", "backgroundColor")) === "rgb(245, 245, 245)" && (await css("genericField", "webkitTextFillColor")) === "rgb(34, 34, 34)");
  await resetSettings();

  // Shopping-site patterns: multiply-blended product photos and dark logos.
  await page.go(site("127.0.0.1", "shop.html"), 1800);
  check("multiply-blended product photos stay visible", (await css("product", "mixBlendMode")) === "normal" && (await css("promo", "mixBlendMode")) === "normal");
  check("picture product photos stay visible", (await css("pictureProduct", "mixBlendMode")) === "normal" && await page.eval("document.getElementById('pictureProduct').hasAttribute('data-oled-night')"));
  check("darken-blended picture wrapper keeps its product photo visible", (await css("blendPicture", "mixBlendMode")) === "normal");
  check('image matte preserves product photo', (await css('groceryMatte','backgroundColor')) === 'rgb(248, 247, 245)' && (await css('groceryMatte','mixBlendMode')) === 'darken' && await page.eval("document.getElementById('groceryPhoto').naturalWidth > 0"));
  await page.eval("const tile = document.querySelector('.tile:has(picture)').cloneNode(true); tile.querySelector('img').id = 'latePictureProduct'; document.body.append(tile)"); await sleep(100);
  check("late picture product photos stay visible", (await css("latePictureProduct", "mixBlendMode")) === "normal");
  check("dark transparent logo is flipped light", (await page.eval("document.getElementById('logo').hasAttribute('data-oled-night-logo')")) && /invert/.test(await css("logo", "filter")));
  check("colored logo and photos are left alone", (await css("colorLogo", "filter")) === "none" && (await css("photo", "filter")) === "none");
  check("dark square app icon keeps its original colors", (await css("darkAppIcon", "filter")) === "none" && !(await page.eval("document.getElementById('darkAppIcon').hasAttribute('data-oled-night-logo')")));
  await setSettings({globalEnabled:false}); await sleep(300);
  check("off restores darken blend on picture wrapper", (await css("blendPicture", "mixBlendMode")) === "darken");
  await resetSettings();

  await page.go(site("127.0.0.1", "checkbox-switches.html"), 1200);
  const knobRatios = () => page.eval(`(() => {
    const luminance = color => { const [r, g, b] = color.match(/[0-9.]+/g).map(Number).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
    const bg = (el, pseudo) => luminance(getComputedStyle(el, pseudo).backgroundColor);
    const ratio = (a, b) => Math.round((Math.max(a, b) + .05) / (Math.min(a, b) + .05) * 100) / 100;
    const slider = document.getElementById("slider"), knob = document.getElementById("knob"), appearance = document.getElementById("appearanceSwitch");
    return [ratio(bg(slider), bg(slider, "::before")), ratio(bg(knob.parentElement), bg(knob)), ratio(bg(appearance), bg(appearance, "::before"))];
  })()`);
  const uncheckedRatios = await knobRatios();
  check("checkbox switches: unchecked knob stands out from its track", uncheckedRatios.every(ratio => ratio >= 3), JSON.stringify(uncheckedRatios));
  const offTrack = await page.eval(`(() => {
    const luminance = color => { const [r, g, b] = color.match(/[0-9.]+/g).map(Number).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
    const bg = (el, pseudo) => luminance(getComputedStyle(el, pseudo).backgroundColor);
    const ratio = (a, b) => Math.round((Math.max(a, b) + .05) / (Math.min(a, b) + .05) * 100) / 100;
    const track = document.getElementById("stripeTrack");
    return {track: ratio(bg(track), bg(document.getElementById("stripePanel"))), knob: ratio(bg(track), bg(track, "::before"))};
  })()`);
  check("checkbox switches: a light off track stays visible on its dark panel", offTrack.track >= 2 && offTrack.knob >= 3, JSON.stringify(offTrack));
  const ringRadio = await page.eval(`(() => {
    const luminance = color => { const [r, g, b] = color.match(/[0-9.]+/g).map(Number).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
    const ratio = (a, b) => Math.round((Math.max(a, b) + .05) / (Math.min(a, b) + .05) * 100) / 100;
    const on = getComputedStyle(document.getElementById("ringRadioOn"));
    const ring = on.boxShadow.match(/rgba?[^)]*/)[0];
    return {ring, ratio: ratio(luminance(ring), luminance(getComputedStyle(document.getElementById("ringPanel")).backgroundColor)), center: on.backgroundColor};
  })()`);
  check("checkbox switches: a selected radio drawn by a thick dark ring stays visible", ringRadio.ratio >= 3, JSON.stringify(ringRadio));
  const muiThumb = await page.eval(`(() => {
    const luminance = color => { const [r, g, b] = color.match(/[0-9.]+/g).map(Number).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
    const ratio = (a, b) => Math.round((Math.max(a, b) + .05) / (Math.min(a, b) + .05) * 100) / 100;
    const thumb = getComputedStyle(document.getElementById("muiThumb")).backgroundColor, panel = getComputedStyle(document.getElementById("muiPanel")).backgroundColor;
    return {thumb, panel, ratio: ratio(luminance(thumb), luminance(panel))};
  })()`);
  check("checkbox switches: a knob beside its hidden role=switch input stays visible", muiThumb.ratio >= 3, JSON.stringify(muiThumb));
  const squareSwitch = await page.eval(`(() => {
    const luminance = color => { const [r, g, b] = color.match(/[0-9.]+/g).map(Number).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
    const bg = (el, pseudo) => luminance(getComputedStyle(el, pseudo).backgroundColor);
    const ratio = (a, b) => Math.round((Math.max(a, b) + .05) / (Math.min(a, b) + .05) * 100) / 100;
    const track = document.getElementById("squareSlider");
    return {track: ratio(bg(track), bg(document.getElementById("squarePanel"))), knob: ratio(bg(track), bg(track, "::before"))};
  })()`);
  check("checkbox switches: a square off switch keeps a visible track and knob", squareSwitch.track >= 2 && squareSwitch.knob >= 3, JSON.stringify(squareSwitch));
  const pmIcons = await page.eval(`JSON.stringify(['pmCard', 'pmColor'].map(id => { const e = document.getElementById(id); return { id, logo: e.hasAttribute('data-oled-night-logo'), filter: getComputedStyle(e).filter }; }))`).then(JSON.parse);
  check("checkbox switches: a black payment glyph beside its label turns light", pmIcons[0].logo && /invert/.test(pmIcons[0].filter) && !pmIcons[1].logo && pmIcons[1].filter === "none", JSON.stringify(pmIcons));
  await page.eval("for (const input of document.querySelectorAll('input')) input.click()"); await sleep(400);
  const checkedRatios = await knobRatios();
  check("checkbox switches: checked knob stands out from its track", checkedRatios.every(ratio => ratio >= 3), JSON.stringify(checkedRatios));
  await setSettings({globalEnabled:false}); await sleep(300);
  check("checkbox switches: off restores authored knobs", (await css("slider", "backgroundColor", "::before")) === "rgb(255, 255, 255)" && (await css("knob", "backgroundColor")) === "rgb(255, 255, 255)");
  await resetSettings();

  await page.go(site("127.0.0.1", "dark-checkboxes.html"), 1200);
  const plateCheck = await page.eval(`JSON.stringify({filter: getComputedStyle(document.getElementById("plateMark")).filter, fill: getComputedStyle(document.querySelector("#plateMark path")).fill, plate: getComputedStyle(document.querySelector("#plateOn+.box"), "::before").borderTopColor})`).then(JSON.parse);
  check("dark checkboxes: a dark check on a light pseudo plate stays dark", plateCheck.filter === "none" && lum(plateCheck.fill) < .1 && lum(plateCheck.plate) > .5, JSON.stringify(plateCheck));

  await page.go(site("127.0.0.1", "progress-tracker.html"), 1200);
  const trackerRatios = await page.eval(`(() => {
    const luminance = color => { const [r, g, b] = color.match(/[0-9.]+/g).map(Number).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
    const bg = id => luminance(getComputedStyle(document.getElementById(id)).backgroundColor);
    const ratio = (a, b) => Math.round((Math.max(a, b) + .05) / (Math.min(a, b) + .05) * 100) / 100;
    const card = luminance(getComputedStyle(document.querySelector(".card")).backgroundColor);
    return { fill: ratio(bg("doneFill"), card), partFill: ratio(bg("partFill"), bg("partTrack")), track: ratio(bg("emptyTrack"), card) };
  })()`);
  check("progress tracker: thick fill on a thin track stands out from the card", trackerRatios.fill >= 3 && trackerRatios.partFill >= 1.5, JSON.stringify(trackerRatios));
  check("progress tracker: the unfinished track stays visible on the card", trackerRatios.track >= 1.8, JSON.stringify(trackerRatios));
  await setSettings({globalEnabled:false}); await sleep(300);
  check("progress tracker: off restores authored bar colors", (await css("doneFill", "backgroundColor")) === "rgb(0, 61, 50)" && (await css("emptyTrack", "backgroundColor")) === "rgb(151, 148, 149)");
  await resetSettings();

  await page.go(site("127.0.0.1", "slotted-badge.html"), 1500);
  const badgeRatio = await page.eval(`(() => {
    const luminance = color => { const [r, g, b] = color.match(/[0-9.]+/g).map(Number).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
    const ink = luminance(getComputedStyle(document.getElementById("price")).color);
    const pill = luminance(getComputedStyle(document.querySelector("price-pill").shadowRoot.querySelector(".pill")).backgroundColor);
    return Math.round((Math.max(ink, pill) + .05) / (Math.min(ink, pill) + .05) * 100) / 100;
  })()`);
  check("slotted price text over a photo reads against its darkened shadow pill", badgeRatio >= 4.5, String(badgeRatio));

  // Icons drawn through masks, text-clipped backgrounds, and charts that add shapes later.
  await page.go(site("127.0.0.1", "ink.html"), 2600);
  check("masked icons turn light, not invisible", lum(await css("maskIcon", "backgroundColor")) > 0.5);
  check("text-clipped headings stay readable", lum(await css("clipText", "backgroundColor")) > 0.5);
  check("chart shapes added later are darkened", lum(await css("early", "fill")) < 0.05 && lum(await css("late", "fill")) < 0.05, `${await css("early", "fill")} / ${await css("late", "fill")}`);

  // Already-dark page: only the darkest greys go black.
  await page.go(site("127.0.0.1", "dark.html"));
  check("dark site: page crushed to black", (await page.eval("getComputedStyle(document.body).backgroundColor")) === "rgb(0, 0, 0)");
  check("dark site: cards keep their shade", (await css("card", "backgroundColor")) === "rgb(43, 45, 49)");
  check("dark site: brand color and text untouched", (await css("accent", "backgroundColor")) === "rgb(88, 101, 242)" && (await css("card", "color")) === "rgb(219, 222, 225)");

  // Native option popups need opaque dark rows even when the site's option
  // backgrounds are transparent; custom menus need their text recolored too.
  await page.go(site("127.0.0.1", "dark-dropdowns.html"));
  check("dark dropdown: native option and group have dark surfaces", lum(await css("first", "backgroundColor")) < .05 && lum(await css("group", "backgroundColor")) < .05 && lum(await css("second", "backgroundColor")) < .05);
  check("dark dropdown: native selected row remains distinct", (await css("first", "backgroundColor")) !== (await css("second", "backgroundColor")));
  check("dark dropdown: native option and group text readable", lum(await css("first", "color")) > .5 && lum(await css("group", "color")) > .5 && lum(await css("second", "color")) > .5);
  check("dark dropdown: option text fill follows readable color", lum(await css("first", "webkitTextFillColor")) > .5);
  check("dark dropdown: custom listbox and option readable", lum(await css("list", "backgroundColor")) < .05 && lum(await css("customOption", "color")) > .5);
  await page.eval("document.getElementById('open').click()"); await sleep(150);
  check("dark dropdown: late menu and item readable", lum(await css("lateMenu", "backgroundColor")) < .05 && lum(await css("lateItem", "color")) > .5);
  await setSettings({globalEnabled:false}); await sleep(300);
  check("dark dropdown: off restores native and custom colors", (await css("first", "backgroundColor")) === "rgba(0, 0, 0, 0)" && (await css("list", "backgroundColor")) === "rgb(255, 255, 255)");
  await resetSettings();

  await page.go(site("127.0.0.1", "dark-status-colors.html"));
  for (const [id, native] of [["orangeDot", "rgb(245, 181, 127)"], ["yellowDot", "rgb(232, 210, 122)"], ["greenDot", "rgb(159, 220, 176)"], ["currentStage", "rgb(142, 203, 232)"]])
    check(`dark page status colors: ${id} inside a link or button keeps its color in Automatic`, (await css(id, "backgroundColor")) === native, await css(id, "backgroundColor"));
  check("dark page status colors: a light pill with text inside the same link is still darkened", lum(await css("lightPill", "backgroundColor")) < .05 && lum(await css("lightPill", "color")) > .5, `${await css("lightPill", "color")} on ${await css("lightPill", "backgroundColor")}`);

  await page.go(site("127.0.0.1", "dark-current-nav.html"));
  const selectedNav = await css("today", "backgroundColor");
  await page.eval(`(async () => { const wait = (ms) => new Promise(r => setTimeout(r, ms)); const $ = (id) => document.getElementById(id);
    $('today').removeAttribute('aria-current'); $('deals').setAttribute('aria-current', 'page'); await wait(300);
    $('deals').removeAttribute('aria-current'); $('leads').setAttribute('aria-current', 'page'); $('toggle').setAttribute('aria-pressed', 'false'); await wait(500); })()`);
  check("current page nav: the item that lost aria-current drops its selected background", (await css("today", "backgroundColor")) === "rgba(0, 0, 0, 0)" && (await css("deals", "backgroundColor")) === "rgba(0, 0, 0, 0)", `today ${await css("today", "backgroundColor")}, deals ${await css("deals", "backgroundColor")}`);
  check("current page nav: the new current item gets the same selected background", (await css("leads", "backgroundColor")) === selectedNav, `${await css("leads", "backgroundColor")} vs ${selectedNav}`);
  check("current page nav: a button that lost aria-pressed drops its pressed background", (await css("toggle", "backgroundColor")) === "rgba(0, 0, 0, 0)", await css("toggle", "backgroundColor"));

  await page.go(site("127.0.0.1", "phone-illustration.html"), 900);
  const phone = await page.eval("(() => { const f = id => getComputedStyle(document.getElementById(id)).fill; return { screen: f('phoneScreen'), plate: f('qrPlate'), shade: f('ticketShade'), body: f('phoneBody'), brand: f('brandCircle'), qr: f('qr'), card: getComputedStyle(document.querySelector('.card')).backgroundColor }; })()");
  check("colored illustration: Automatic keeps its native light, dark and brand paints", phone.screen === "rgb(247, 247, 247)" && phone.plate === "rgb(255, 255, 255)" && phone.shade === "rgb(229, 229, 229)" && phone.body === "rgb(30, 36, 38)" && phone.brand === "rgb(0, 174, 199)", JSON.stringify(phone));
  check("colored illustration: inherited currentColor ink stays dark on its white plate", lum(phone.qr) < .05, JSON.stringify(phone));
  check("colored illustration: the card around it is still darkened", lum(phone.card) < .05, phone.card);

  await page.go(site("127.0.0.1", "svg-art-cases.html"), 900);
  const art = await page.eval("(() => { const f = id => getComputedStyle(document.getElementById(id)).fill; return { horizon: f('horizon'), blob: f('tintBlob'), gown: f('gown'), face: f('face'), plate: f('badgePlate'), glyph: f('badgeGlyph'), plot: f('plotArea'), series: getComputedStyle(document.getElementById('series')).stroke, backdrop: f('artBackdrop'), ink: f('artInk'), pale: f('artPale'), navyCase: f('navyCase'), navyScreen: f('navyScreen') }; })()");
  check("svg art: a gauge with only tiny dark dots still darkens its pale strip", lum(art.horizon) < .05, art.horizon);
  check("svg art: a pale-tinted drawing with a dark figure keeps its native colors", art.blob === "rgb(235, 247, 239)" && art.face === "rgb(255, 255, 255)" && art.gown === "rgb(38, 50, 56)", JSON.stringify(art));
  check("svg art: a dark store badge keeps its white glyphs", art.glyph === "rgb(255, 255, 255)" && lum(art.plate) < .01, JSON.stringify(art));
  check("svg art: an unlabeled chart with dark axes still darkens its plot area", lum(art.plot) < .05 && art.series === "rgb(0, 112, 201)", JSON.stringify(art));
  check("svg art: a drawing keeps its own colors but its full-size white backdrop darkens", lum(art.backdrop) < .05 && art.pale === "rgb(240, 240, 240)" && art.ink === "rgb(30, 36, 38)", JSON.stringify(art));
  check("svg art: a drawing outlined in dark navy keeps its white screen", art.navyScreen === "rgb(255, 255, 255)" && art.navyCase === "rgb(9, 63, 104)", JSON.stringify(art));

  await page.go(site("127.0.0.1", "tinted-icon-outline-text.html"), 900);
  const tint = await page.eval("(() => { const s = id => getComputedStyle(document.getElementById(id)); return { glyph: s('tintGlyph').fill, plate: getComputedStyle(document.querySelector('.plate')).backgroundColor, day: s('outlinedDay').color, dayShadow: s('outlinedDay').textShadow, plain: s('plainDay').color }; })()");
  const firstShadow = (tint.dayShadow.match(/rgba?\([^)]*\)/) || ["none"])[0];
  check("tinted icon plate: a dark green glyph stays readable on its darkened green circle", lum(tint.plate) < .15 && contrast(tint.glyph, tint.plate) >= 3, JSON.stringify(tint));
  check("outlined text: a white text-shadow outline turns dark when its text is lightened", lum(tint.day) > .3 && (firstShadow === "none" || lum(firstShadow) < .05), JSON.stringify(tint));
  check("outlined text: the same text without an outline is lightened as before", lum(tint.plain) > .3, tint.plain);

  await page.go(site("127.0.0.1", "hidden-spinner.html"), 900);
  const hiddenWrites = await page.eval(`new Promise(done => {
    let writes = 0;
    const watch = new MutationObserver(records => { for (const record of records) {
      const now = record.target.getAttribute(record.attributeName) || "";
      if (record.attributeName.startsWith("data-oled-night") || (record.attributeName === "style" && now.includes("--oln") && !(record.oldValue || "").includes("--oln"))) writes++;
    } });
    watch.observe(document.documentElement, { attributes: true, subtree: true, attributeOldValue: true });
    setTimeout(() => { watch.disconnect(); done(writes); }, 1500);
  })`);
  check("hidden loader: an animated spinner inside a display:none panel causes no repaint work", hiddenWrites < 4, `${hiddenWrites} extension writes in 1.5s`);
  const revealed = await page.eval(`new Promise(done => {
    stopSpin();
    const dot = document.getElementById("dotA"), native = dot.style.backgroundColor;
    document.getElementById("outer").style.display = "block";
    document.getElementById("inner").style.display = "block";
    requestAnimationFrame(() => requestAnimationFrame(() => done({ native, painted: getComputedStyle(dot).backgroundColor, panel: getComputedStyle(document.getElementById("inner")).backgroundColor, label: getComputedStyle(document.getElementById("label")).color })));
  })`);
  check("hidden loader: revealing the panel repaints its latest colors within one frame", revealed.painted !== revealed.native && lum(revealed.panel) < .1 && lum(revealed.label) > .3, JSON.stringify(revealed));
  const hoverPoint = await page.eval("(() => { const r = document.getElementById('hoverHost').getBoundingClientRect(); return { x: r.x + 20, y: r.y + 10 }; })()");
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", ...hoverPoint }, page.sessionId);
  const hoverMenu = await page.eval("new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(getComputedStyle(document.getElementById('hoverItem')).backgroundColor))))");
  check("hidden loader: a menu shown only by CSS :hover is dark in its first frame", lum(hoverMenu) < .1, hoverMenu);
  const zeroPoint = await page.eval("(() => { const r = document.getElementById('zeroHost').getBoundingClientRect(); return { x: r.x + 20, y: r.y + 10 }; })()");
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", ...zeroPoint }, page.sessionId);
  await sleep(250);
  const zeroItem = await page.eval("getComputedStyle(document.getElementById('zeroItem')).backgroundColor");
  check("hidden loader: content added inside a zero-size hidden menu is dark once shown", lum(zeroItem) < .1, zeroItem);
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 5, y: 5 }, page.sessionId);

  // Charts and color transitions.
  await page.go(site("127.0.0.1", "chart.html"), 700);
  const samples = [];
  for (let i = 0; i < 12; i++) { samples.push(await css("search", "backgroundColor")); await sleep(100); }
  check("color transitions never flash light", samples.every((c) => lum(c) < 0.05), [...new Set(samples)].join(" | "));
  check("chart fills darkened", lum(await css("s1", "stopColor")) < 0.1 && lum(await css("s2", "stopColor")) < 0.01 && lum(await css("solid", "fill")) < 0.05);
  check("chart line keeps color", (await css("line", "stroke")) === "rgb(0, 112, 201)");

  await page.go(site("127.0.0.1", "svg-outline.html"));
  const outlineIcon = await page.eval("(() => { const svg = document.getElementById('outlineIcon'), use = document.getElementById('outlineUse'), style = getComputedStyle(svg); return { bg: style.backgroundColor, ink: style.color, svgMark: svg.getAttribute('data-oled-night') || '', useMark: use.getAttribute('data-oled-night') || '' }; })()");
  check("outline SVG keeps a dark tile and visible currentColor stroke", lum(outlineIcon.bg) < .05 && lum(outlineIcon.ink) > .5 && !outlineIcon.svgMark.includes('fill') && !outlineIcon.useMark.includes('fill'), JSON.stringify(outlineIcon));

  // Weather.com regression: white artwork on an authored dark card is ink,
  // not a pale surface. A white panel on a light card still darkens.
  await page.go(site("127.0.0.1", "dark-card-artwork.html"), 900);
  const artwork = await page.eval("(() => { const f = id => getComputedStyle(document.getElementById(id)).fill; return { moon: f('moonPath'), star: f('star'), panel: f('cloudPanel') }; })()");
  check("white artwork on a dark card stays light", lum(artwork.moon) > .6 && lum(artwork.star) > .6, JSON.stringify(artwork));
  check("white artwork panel on a light card still darkens", lum(artwork.panel) < .05, JSON.stringify(artwork));

  // Stack Overflow/OneTrust regression: chained-ID !important page colors
  // must not keep dark button text on the darkened consent banner.
  await page.go(site("127.0.0.1", "consent-banner.html"), 900);
  const consent = await page.eval("(() => { const c = id => getComputedStyle(document.getElementById(id)); return { settings: c('cb-settings').color, text: c('cb-text').color, banner: c('cb-banner').backgroundColor }; })()");
  check("consent button text beats chained-ID important colors", contrast(consent.settings, consent.banner) >= 4.5 && contrast(consent.text, consent.banner) >= 4.5, JSON.stringify(consent));

  // Stack Overflow collectives: a compact background-image logo keeps the
  // light plate its dark ink was drawn for; a plain light swatch still darkens.
  await page.go(site("127.0.0.1", "logo-tiles.html"), 900);
  const tiles = await page.eval("(() => { const c = id => getComputedStyle(document.getElementById(id)).backgroundColor; return { logo: c('logoTile'), plain: c('plainTile') }; })()");
  check("compact background-image logo keeps its light plate", lum(tiles.logo) > .6 && lum(tiles.plain) < .05, JSON.stringify(tiles));

  // BBC/Sourcepoint regression: a consent frame created at zero size and
  // resized later is still themed once it has real dimensions.
  await page.go(site("127.0.0.1", "growing-frame.html"), 3000);
  const grown = await page.eval("(() => { const d = document.getElementById('consent').contentDocument; const c = id => getComputedStyle(d.getElementById(id)); return { bg: c('dialog').backgroundColor, fg: c('body').color }; })()");
  check("collapsed consent frame is themed after it grows", lum(grown.bg) < .05 && contrast(grown.fg, grown.bg) >= 4.5, JSON.stringify(grown));

  await page.go(site("127.0.0.1", "promo-message-frame.html"), 1800);
  const promo = await page.eval("(() => { const f = id => document.getElementById(id).contentDocument; const d = f('promo'), c = (doc, id, p) => getComputedStyle(doc.getElementById(id))[p]; return { page: getComputedStyle(document.body).backgroundColor, line: c(d, 'line', 'color'), plans: c(d, 'plans', 'color'), frameBody: getComputedStyle(d.body).backgroundColor, badge: c(d, 'badge', 'backgroundColor'), badgeInk: c(d, 'badge', 'color'), themed: d.documentElement.hasAttribute('data-oled-night-root'), pixel: f('pixel').documentElement.hasAttribute('data-oled-night-root') }; })()");
  check("short payment message frame: its text is readable on the dark page", lum(promo.page) < .01 && contrast(promo.line, promo.page) >= 4.5 && contrast(promo.plans, promo.page) >= 4.5, JSON.stringify(promo));
  check("short payment message frame: stays see-through and keeps its badge readable", promo.themed && promo.frameBody === "rgba(0, 0, 0, 0)" && contrast(promo.badgeInk, promo.badge) >= 4.5, JSON.stringify(promo));
  check("1px tracking frame is still left alone", !promo.pixel, JSON.stringify(promo));
  const formFrame = await page.eval("(() => { const d = document.getElementById('form').contentDocument, s = id => getComputedStyle(d.getElementById(id)); return { page: getComputedStyle(document.body).backgroundColor, plain: s('plain').color, label: s('saveLabel').color, field: s('field').backgroundColor, fieldInk: s('field').color, pick: s('pick').backgroundColor, pickInk: s('pick').color, boxScheme: s('save').colorScheme, fieldScheme: s('field').colorScheme, transparent: d.documentElement.hasAttribute('data-oled-night-transparent-frame'), strip: document.getElementById('strip').contentDocument.documentElement.hasAttribute('data-oled-night-root') }; })()");
  check("light-only see-through frame: plain text and labels are readable", formFrame.transparent && contrast(formFrame.plain, formFrame.page) >= 4.5 && contrast(formFrame.label, formFrame.page) >= 4.5, JSON.stringify(formFrame));
  check("light-only see-through frame: fields, selects and checkboxes stay dark", lum(formFrame.field) < .1 && contrast(formFrame.fieldInk, formFrame.field) >= 4.5 && lum(formFrame.pick) < .1 && contrast(formFrame.pickInk, formFrame.pick) >= 4.5 && formFrame.boxScheme === "dark" && formFrame.fieldScheme === "dark", JSON.stringify(formFrame));
  check("a wide frame under 16px tall is still left alone", !formFrame.strip, JSON.stringify(formFrame));

  await themeChecks();

  // A white card over a pale page must remain distinguishable after both are
  // darkened. Keep authored outlines and gradient depth, and let a transparent
  // canvas iframe show the host's colored surface instead of a black rectangle.
  await page.go(site("127.0.0.1", "surfaces.html"), 1800);
  const surfaces = await page.eval("(() => { const style = id => getComputedStyle(document.getElementById(id)); const frame = document.getElementById('transparentFrame').contentDocument; return { page: getComputedStyle(document.body).backgroundColor, card: style('card').backgroundColor, shadow: style('card').boxShadow, outline: style('outlined').outlineColor, outlineStyle: style('outlined').outlineStyle, brand: style('brand').backgroundImage, brandText: style('brand').color, frameBody: getComputedStyle(frame.body).backgroundColor, frameRoot: frame.documentElement.hasAttribute('data-oled-night-transparent-frame'), canvasMarked: frame.getElementById('scene').hasAttribute('data-oled-night') }; })()");
  check("raised card remains visible against black page", lum(surfaces.page) < .001 && lum(surfaces.card) < .025 && (lum(surfaces.card) > .005 || /rgba\(255, 255, 255, 0\.[1-9]/.test(surfaces.shadow)), JSON.stringify(surfaces));
  check("authored container outline stays visible", surfaces.outlineStyle === "solid" && lum(surfaces.outline) > .1, surfaces.outline);
  const gradientStops = [...surfaces.brand.matchAll(/rgb\(\d+, \d+, \d+\)/g)].map(m => m[0]);
  check("colored panel gradient retains depth and readable text", gradientStops.length >= 2 && Math.abs(lum(gradientStops[0]) - lum(gradientStops[1])) > .02 && lum(surfaces.brandText) > .5, JSON.stringify(gradientStops));
  check("transparent canvas iframe keeps host backdrop", surfaces.frameRoot && surfaces.frameBody === "rgba(0, 0, 0, 0)" && !surfaces.canvasMarked, JSON.stringify(surfaces));
  await page.eval("document.getElementById('transparentFrame').contentDocument.body.style.backgroundColor='#fff'");
  await sleep(400);
  const opaqueFrame = await page.eval("(() => { const d=document.getElementById('transparentFrame').contentDocument; return { bg:getComputedStyle(d.body).backgroundColor, transparent:d.documentElement.hasAttribute('data-oled-night-transparent-frame') }; })()");
  check("frame becoming opaque is recolored again", opaqueFrame.bg !== "rgba(0, 0, 0, 0)" && !opaqueFrame.transparent && lum(opaqueFrame.bg) < .025, JSON.stringify(opaqueFrame));

  // Web components, modern color syntax, gradients, shadows.
  await page.go(site("127.0.0.1", "components.html"), 1800);
  check("modern color syntax text readable", lum(await css("pill", "color")) > 0.5 && lum(await css("title", "color")) > 0.5);
  check("white fade gradient darkened", lum((await css("chat", "backgroundImage", "::after")).match(/rgb\(\d+, \d+, \d+\)(?=\)$)/)?.[0] || "rgb(255, 255, 255)") < .025);
  check("white glow shadow darkened", lum((await css("composer", "boxShadow")).match(/rgb\(\d+, \d+, \d+\)/)?.[0] || "rgb(255, 255, 255)") < .025);
  const shadow = await page.eval("(() => { const r = document.getElementById('grid').shadowRoot; const s = (el, p) => getComputedStyle(el)[p]; return { table: s(r.querySelector('table'), 'backgroundColor'), cell: s(r.getElementById('cell'), 'color'), late: s(r.getElementById('late'), 'color') }; })()");
  check("web component table darkened", lum(shadow.table) < 0.01 && lum(shadow.cell) > 0.3 && lum(shadow.late) > 0.3, JSON.stringify(shadow));
  const replaced = await page.eval("(() => { const r = document.getElementById('replacing').shadowRoot; const card = r.getElementById('card'); return { bg: getComputedStyle(card).backgroundColor, fg: getComputedStyle(card).color, sheets: r.adoptedStyleSheets.length }; })()");
  check("replaced shadow stylesheets regain paired text and background overrides", lum(replaced.bg) < 0.01 && lum(replaced.fg) > 0.3 && replaced.sheets === 2, JSON.stringify(replaced));
  check("faded icon on recolored light surface remains visible", Number(await css("fadedIcon", "opacity")) >= 0.6 && (await css("fadedIcon", "filter")).includes("drop-shadow"));
  check("normal icon opacity stays intact", (await css("regularIcon", "opacity")) === "1");
  check("images untouched by default", (await css("img", "filter")) === "none");

  // Per-site settings apply live, without reload.
  await setSettings({ siteTuning: { "127.0.0.1": { dimImages: true, brightness: 50 } } });
  await sleep(400);
  check("dim images per site", (await css("img", "filter")) === "brightness(0.78)");
  check("per-site brightness", (await page.eval("document.documentElement.style.getPropertyValue('--oln-light')")) === "50%");
  const other = await openTab(site("localhost", "components.html"));
  check("other sites keep global brightness", (await other.eval("document.documentElement.style.getPropertyValue('--oln-light')")) === "88%");
  check("closed components stay closed by default", (await other.eval("window.closedWasOpened")) === false);
  check("bot check: page attachShadow native by default", (await other.eval("window.nativeAttachShadow()")) === true);
  check("bot check: hCaptcha-style widget untouched", (await other.eval("getComputedStyle(document.getElementById('hcapInner')).backgroundColor")) === "rgb(255, 255, 255)" && (await other.eval("document.querySelectorAll('#hcap [data-oled-night], #hcap[data-oled-night]').length")) === 0);
  check("bot check: PerimeterX-style widget untouched", (await other.eval("getComputedStyle(document.getElementById('pxInner')).backgroundColor")) === "rgb(255, 255, 255)");
  check("bot check: reCAPTCHA button untouched", (await other.eval("getComputedStyle(document.getElementById('recapButton')).backgroundColor")) === "rgb(255, 255, 255)");
  check("bot check: site form with captcha in its class still darkened", lum(await other.eval("getComputedStyle(document.getElementById('siteCaptcha')).backgroundColor")) < 0.05);
  check("bot check: frame mentioning a challenge only in its query still darkened", lum(await other.eval("getComputedStyle(document.getElementById('challengeQueryFrame').contentDocument.body).backgroundColor")) < 0.01);
  check("bot check: rest of the page still darkened", lum(await other.eval("getComputedStyle(document.body).backgroundColor")) < 0.01);
  const challenge = await openTab(site("localhost", "challenge.html"));
  await sleep(600);
  check("bot check: full-page challenge left alone", (await challenge.eval("getComputedStyle(document.body).backgroundColor")) === "rgb(255, 255, 255)" && (await challenge.eval("document.querySelectorAll('[data-oled-night], #oled-night-sheet, #oled-night-early').length")) === 0);
  await challenge.go(site("localhost", "challenge-inline.html"), 600);
  check("bot check: challenge marked only by a late body script left alone", (await challenge.eval("getComputedStyle(document.body).backgroundColor")) === "rgb(255, 255, 255)" && (await challenge.eval("document.querySelectorAll('[data-oled-night], #oled-night-sheet, #oled-night-early').length")) === 0);
  await challenge.go(site("localhost", "protected.html"), 600);
  check("bot check: ordinary page mentioning captchas still darkened", lum(await challenge.eval("getComputedStyle(document.body).backgroundColor")) < 0.01);
  await challenge.go(site("localhost", "account/login"), 600);
  const auth = await challenge.eval("(() => ({ body: getComputedStyle(document.body).backgroundColor, form: getComputedStyle(document.querySelector('form')).backgroundColor, marks: document.querySelectorAll('[data-oled-night], #oled-night-sheet, #oled-night-early, [data-oled-night-root]').length }))()");
  check("CAPTCHA-protected sign-in page remains completely native", auth.body === "rgb(255, 255, 255)" && auth.form === "rgb(255, 255, 255)" && auth.marks === 0, JSON.stringify(auth));

  // Experimental: reach closed web components through the extension API only.
  await setSettings({ openClosedShadows: true });
  await sleep(800);
  await other.go(site("localhost", "components.html"), 1800);
  check("experimental: closed components stay closed to the page", (await other.eval("window.closedWasOpened")) === false);
  check("experimental: page attachShadow stays native (Turnstile)", (await other.eval("window.nativeAttachShadow()")) === true);
  check("experimental: closed component darkened", lum(await other.eval("getComputedStyle(window.closedRoot.querySelector('div')).backgroundColor")) < 0.01);
  check("experimental: Turnstile-style closed <div> untouched", (await other.eval("getComputedStyle(window.turnstileRoot.querySelector('div')).backgroundColor")) === "rgb(255, 255, 255)" && (await other.eval("window.turnstileRoot.adoptedStyleSheets.length")) === 0);
  check("experimental: closed root with challenge frame untouched", (await other.eval("getComputedStyle(window.challengeRoot.querySelector('div')).backgroundColor")) === "rgb(255, 255, 255)" && (await other.eval("window.challengeRoot.adoptedStyleSheets.length")) === 0);
  await setSettings({ openClosedShadows: false });
  await sleep(500);

  // Site modes.
  await setSettings({ siteRules: { localhost: "invert" } });
  await other.go(site("localhost", "canvas.html"));
  check("invert mode flips page, flips images back", /invert\(1\)/.test(await other.eval("getComputedStyle(document.documentElement).filter")) && /invert\(1\)/.test(await other.eval("getComputedStyle(document.getElementById('photo')).filter")));
  await other.go(site("localhost", "invert-safety.html"), 1800);
  for (const [name, ok, detail] of judgeInvertSafety(await other.eval(`(${invertSafetyProbe.toString()})()`))) check(name, ok, detail);
  await other.go(site("localhost", "known-gaps.html"));
  check("invert: dark raster wordmark in a home link stays readable",
    await other.eval("(/oled-night-logo-ink.*invert/.test(getComputedStyle(document.getElementById('homeImg')).filter))"));
  await other.go(site("localhost", "invert-dark-page.html"), 1200);
  const darkInvert = await other.eval("({root:getComputedStyle(document.documentElement).filter,header:getComputedStyle(document.getElementById('header')).backgroundColor,fade:getComputedStyle(document.getElementById('mockFade')).backgroundImage,marked:document.querySelectorAll('[data-oled-night-scrim]').length})");
  check("invert on a dark page: its frosted header and fades invert with the page", /invert\(1\)/.test(darkInvert.root) && darkInvert.header === "rgba(8, 9, 10, 0.8)" && !/255, 255, 255/.test(darkInvert.fade) && darkInvert.marked === 0, JSON.stringify(darkInvert));
  await setSettings({ siteRules: { localhost: "deepen" } });
  await other.go(site("localhost", "light.html"));
  check("deepen-only leaves light page content alone", (await other.eval("getComputedStyle(document.getElementById('info')).backgroundColor")) === "rgb(232, 240, 254)");
  check("deepen-only keeps a light page's own background behind its dark text", (await other.eval("getComputedStyle(document.body).backgroundColor")) === "rgb(255, 255, 255)" && (await other.eval("getComputedStyle(document.documentElement).colorScheme")) !== "dark");
  await setSettings({ siteRules: { localhost: "off" } });
  await other.go(site("localhost", "light.html"));
  check("off mode leaves site untouched", (await other.eval("document.documentElement.hasAttribute('data-oled-night-root') || !!document.getElementById('oled-night-early')")) === false);
  await setSettings({ siteRules: { localhost: "recolor" } });
  await other.go(site("localhost", "dark.html"));
  check("full recolor forces recolor on a dark site", (await other.eval("document.getElementById('accent').getAttribute('data-oled-night') || ''")).includes("bg"));
  await resetSettings();
  await sleep(300);

  // Schedule outside the window turns it off.
  const now = new Date();
  const hhmm = (d) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  await setSettings({ schedule: { enabled: true, start: hhmm(new Date(now.getTime() + 2 * 3600e3)), end: hhmm(new Date(now.getTime() + 3 * 3600e3)) } });
  await other.go(site("localhost", "light.html"));
  check("schedule: off outside the window", (await other.eval("document.documentElement.hasAttribute('data-oled-night-root')")) === false);
  // These fixtures have finished. Their storage-driven enable/disable work
  // must not compete with later measurements in another, background tab.
  await send('Target.closeTarget', {targetId: other.targetId});
  await send('Target.closeTarget', {targetId: challenge.targetId});
  await send('Target.activateTarget', {targetId: page.targetId});
  await resetSettings();
  await sleep(300);

  // No white flash while a page is still loading.
  await page.go(site("127.0.0.1", "slow.html"), 400);
  const loading = await page.eval("({ state: document.readyState, bg: getComputedStyle(document.documentElement).backgroundColor })");
  check("black before the page finishes loading", loading.state === "loading" && loading.bg === "rgb(0, 0, 0)", JSON.stringify(loading));
  await earlyWrapperChecks();

  await page.go(site("127.0.0.1", "light.html"));
  await send("Target.activateTarget",{targetId:page.targetId});
  const newPanel=await page.eval(`new Promise(resolve=>setTimeout(()=>{
    const panel=document.createElement('section');panel.style.background='#fff';panel.style.color='#222';panel.textContent='New dynamic section';document.body.append(panel);
    queueMicrotask(()=>requestAnimationFrame(()=>resolve(getComputedStyle(panel).backgroundColor)));
  },0))`);
  check('new sections recolored in the next pre-paint batch',lum(newPanel)<.025,newPanel);

  await page.go(site("127.0.0.1", "interaction-layout.html"),2500);
  check('broad flat results layout uses black canvas', (await css('largeLayout','backgroundColor')) === 'rgb(0, 0, 0)');
  check('raised card keeps its border on the black canvas', lum(await css('raisedCard','backgroundColor')) < .025 && (await css('raisedCard','borderTopStyle')) === 'solid');
  check('Amazon Business bell and hamburger assets visible', (await css('businessBell','filter')) === 'brightness(0) invert(1)' && (await css('businessMenu','filter')) === 'brightness(0) invert(1)');
  await setSettings({siteRules:{'127.0.0.1':'invert'}}); await sleep(300);
  await page.go(site("127.0.0.1", "interaction-layout.html"),1500);
  check('invert mode: the Amazon Business bell inverts with the page instead of staying dark', (await page.eval("document.documentElement.hasAttribute('data-oled-night-invert')")) && (await css('businessBell','filter')) === 'none', await css('businessBell','filter'));
  check('invert mode: ordinary content photos are still flipped back', (await css('contentPhoto','filter')).startsWith('invert(1)'), await css('contentPhoto','filter'));
  await setSettings({siteRules:{}}); await sleep(300);
  await page.go(site("127.0.0.1", "interaction-layout.html"),2500);
  check('generic external UI image and background sprite gain a light edge', (await css('genericIcon','filter')).includes('drop-shadow') && (await css('genericSprite','filter')).includes('drop-shadow'));
  check('ordinary small content image remains unfiltered', (await css('contentPhoto','filter')) === 'none');
  const largeInteraction = await page.eval(`(async()=>{
    const layout=document.getElementById('largeLayout'); let deepSwitches=0;
    const watch=new MutationObserver(records=>{deepSwitches+=records.filter(r=>r.attributeName==='data-oled-night-measure'||r.attributeName==='data-oled-night-noanim').length});
    watch.observe(layout,{attributes:true});
    const start=performance.now();document.getElementById('trigger').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    const firstPaintMs=performance.now()-start;await new Promise(r=>setTimeout(r,500));watch.disconnect();
    return {deepSwitches,firstPaintMs,menuBackground:getComputedStyle(document.getElementById('menu')).backgroundColor};
  })()`);
  check('large-page custom dropdown never switches ancestor subtree overrides', largeInteraction.deepSwitches === 0, JSON.stringify(largeInteraction));
  check('large-page custom dropdown first frames stay responsive', largeInteraction.firstPaintMs < 150, JSON.stringify(largeInteraction));
  check('large-page inserted dropdown recolored', lum(largeInteraction.menuBackground) < .05, JSON.stringify(largeInteraction));

  await page.go(site("127.0.0.1", "efficiency.html"));
  const efficiency = await page.eval("(async () => {\n const wait = () => new Promise(r=>setTimeout(r,150));\n const p=document.getElementById('parent'), c=document.getElementById('child'), v=document.getElementById('variable');\n const dark = node => { const c=getComputedStyle(node); return c.backgroundColor.match(/[0-9.]+/g).slice(0,3).every(n=>+n<40) && +c.color.match(/[0-9.]+/)[0]>180; };\n const results={}; let batches=0;\n const watch=new MutationObserver(records=>{batches+=records.some(r=>r.oldValue===null)?1:0});\n watch.observe(p,{attributes:true,subtree:true,attributeOldValue:true,attributeFilter:['data-oled-night-measure','data-oled-night-measure-self']});\n p.style.transform='translateX(1px)'; await wait(); batches=0;\n for(let i=0;i<20;i++)p.style.transform='translateX('+i+'px)';\n await wait(); results.transformSkips=batches===0;\n batches=0; c.classList.add('changed');p.classList.add('changed');c.dispatchEvent(new Event('focusin',{bubbles:true,composed:true}));\n await wait();results.coalesced=batches===1;\n p.style.setProperty('--surface','#eee'); await wait();results.variableDark=dark(v);\n p.setAttribute('style','--surface:#ddd;background:white');await wait();results.resetInheritance=dark(v);\n const sheet=document.createElement('style');sheet.textContent='#late{background:#eee!important;color:#222}';document.head.append(sheet);await wait();results.lateSheet=dark(document.getElementById('late'));\n sheet.firstChild.data='#late{background:rgb(230,230,230)!important;color:#111}';await wait();results.editedSheet=dark(document.getElementById('late'));\n batches=0;await wait();results.noFeedback=batches===0;watch.disconnect();return results;\n})()");
  for (const [name,ok] of Object.entries(efficiency)) check('efficiency: '+name,ok,JSON.stringify(efficiency));
  await classChurnScenario({open:url=>openTab(url),close:tab=>send('Target.closeTarget',{targetId:tab.targetId}),url:site,check});

  // Input-modality classes on <html> (Discord's mouse-mode) must not switch overrides off for the whole
  // document, yet real theme classes must still land on their final colors despite page transitions.
  // Low-contrast audit 2026-11-09: each root cause found on live sites has a
  // synthetic page here that failed on the 0.6.82 runtime.
  const shadowCss = (host, id, prop) => page.eval(`getComputedStyle(document.getElementById(${JSON.stringify(host)}).shadowRoot.getElementById(${JSON.stringify(id)}))[${JSON.stringify(prop)}]`);
  for (const variant of ["", "?dark"]) {
    await page.go(site("127.0.0.1", "masked-surfaces.html" + variant));
    const [ctaBg, ctaInk, fadeBg, fadeInk, iconInk] = [await css("maskedCta", "backgroundColor"), await css("maskedCtaLabel", "color"), await css("fadeRow", "backgroundColor"), await css("fadeLabel", "color"), await css("maskIcon", "backgroundColor")];
    check(`masks${variant}: a gradient-masked button maps its surface with its label`, ratio(ctaBg, ctaInk) >= 4.5, `${ctaInk} on ${ctaBg}`);
    check(`masks${variant}: a fade-masked row maps its surface with its text`, ratio(fadeBg, fadeInk) >= 4.5, `${fadeInk} on ${fadeBg}`);
    if (!variant) check("masks: a shaped url() mask still paints its background as ink", lum(iconInk) > 0.5, iconInk);
    if (!variant) check("masks: an empty loading skeleton behind an opaque gradient mask is darkened, not kept as light ink", lum(await css("skeleton", "backgroundColor")) < .05, await css("skeleton", "backgroundColor"));
    if (!variant) check("masks: a spinner ring cut by a transparent gradient mask still paints its background as ink", lum(await css("ring", "backgroundColor")) > .5, await css("ring", "backgroundColor"));
  }
  // Email "bulletproof" buttons use a thick same-color border as padding.
  await page.go(site("127.0.0.1", "email-button.html"));
  const [frameBg, frameEdge, frameInk, outlineEdge] = [await css("borderButton", "backgroundColor"), await css("borderButton", "borderTopColor"), await css("borderButton", "color"), await css("outlinedButton", "borderTopColor")];
  check("email button: a border used as padding matches the button surface", frameEdge === frameBg && ratio(frameBg, frameInk) >= 4.5, `${frameInk} on ${frameBg}, border ${frameEdge}`);
  check("email button: a thin accent outline stays visible", lum(outlineEdge) > 0.08, outlineEdge);
  // Inline !important label ink outranks every stylesheet rule; the painted text fill must still be light.
  const [panelBg, importantFill, mixedFill, childInk, childFill] = [await css("importantPanel", "backgroundColor"), await css("importantButton", "webkitTextFillColor"), await css("importantMixed", "webkitTextFillColor"), await css("importantMixedChild", "color"), await css("importantMixedChild", "webkitTextFillColor")];
  check("email button: an inline !important black label on a transparent button is readable", ratio(panelBg, importantFill) >= 4.5, `${importantFill} on ${panelBg}`);
  check("email button: an inline !important link with a colored child is readable", ratio(panelBg, mixedFill) >= 4.5, `${mixedFill} on ${panelBg}`);
  check("email button: a colored child of an inline !important link keeps its own ink", childFill === childInk && ratio(panelBg, childFill) >= 3, `${childFill} vs ${childInk} on ${panelBg}`);
  // A white card on a white page keeps its outline once both turn black.
  await page.go(site("127.0.0.1", "shadow-card.html"));
  const shadowInk = value => (String(value).match(/rgba?\([^)]*\)/g) || []).map(token => {
    const [r, g, b, a = "1"] = token.match(/[\d.]+/g);
    return { lum: lum(`rgb(${r}, ${g}, ${b})`), a: Number(a) };
  });
  const [cardBg, cardShadow, flatShadow, ctaShadow] = [await css("shadowCard", "backgroundColor"), await css("shadowCard", "boxShadow"), await css("flatCard", "boxShadow"), await css("shadowCta", "boxShadow")];
  check("shadow card: the card fill stays near black", lum(cardBg) < 0.03, cardBg);
  check("shadow card: an invisible dark drop shadow becomes a faint light edge", shadowInk(cardShadow).some(({ lum: l, a }) => l > 0.5 && a >= 0.05 && a <= 0.15), cardShadow);
  check("shadow card: a card without a shadow gains no edge", flatShadow === "none", flatShadow);
  check("shadow card: a small control's shadow becomes a faint glow", shadowInk(ctaShadow).every(({ lum: l, a }) => l > 0.5 && a <= 0.2), ctaShadow);
  // Navy brand ink on an off-white store (DeLonghi cart).
  await page.go(site("127.0.0.1", "navy-brand-cart.html"));
  const [logoFill, searchFill, checkoutBg, checkoutInk, noticeShadow] = [await css("logoPath", "fill"), await css("searchPath", "fill"), await css("checkout", "backgroundColor"), await css("checkout", "color"), await css("notice", "boxShadow")];
  const navyMode = await page.eval("document.documentElement.getAttribute('data-oled-night-mode')");
  check("navy cart: a light page with a background fade is not read as dark", navyMode === "oled", navyMode);
  check("navy cart: a navy symbol wordmark is lightened",lum(logoFill) > 0.2, logoFill);
  check("navy cart: a navy icon in a colored button is lightened", lum(searchFill) > 0.2, searchFill);
  check("navy cart: a royal navy checkout button keeps its hue", (() => { const [r, g, b] = checkoutBg.match(/\d+/g).map(Number); return b - r > 40 && ratio(checkoutBg, checkoutInk) >= 4.5; })(), `${checkoutInk} on ${checkoutBg}`);
  check("navy cart: a notice panel a shade darker than its page keeps an edge", shadowInk(noticeShadow).some(({ lum: l, a }) => l > 0.5 && a >= 0.05), noticeShadow);
  for (const [how, flip] of [["a data-theme attribute on <html>", "document.documentElement.setAttribute('data-theme','dark')"], ["a class on <body>", "document.body.classList.add('dark')"]]) {
    await page.go(site("127.0.0.1", "late-dark-theme.html"));
    const before = await page.eval("document.documentElement.getAttribute('data-oled-night-mode')");
    await page.eval(flip); await sleep(700);
    const [lateMode, lateMain, lateInk] = [await page.eval("document.documentElement.getAttribute('data-oled-night-mode')"), await css("main", "backgroundColor"), await css("answer", "color")];
    check(`late dark theme via ${how}: switches to native-dark crush`, before === "oled" && lateMode === "crush", `${before} -> ${lateMode}`);
    if (how.includes("body")) check("dark reader: an active page carries Dark Reader's documented lock", await page.eval("document.head.querySelectorAll('meta[name=\"darkreader-lock\"]').length === 1"));
    check(`late dark theme via ${how}: the native dark canvas is pure black`, lateMain === "rgb(0, 0, 0)" && lum(lateInk) > 0.5, `${lateInk} on ${lateMain}`);
  }
  // Contrast floors: pale gradient buttons and dark colored icon paint.
  await page.go(site("127.0.0.1", "contrast-floors.html"));
  const stops = value => String(value).match(/rgba?\([^)]*\)/g) || [];
  for (const id of ["paleYellowWhite", "paleYellowDark", "paleLimeWhite", "blueGradient"]) {
    const [image, ink] = [await css(id, "backgroundImage"), await css(id, "color")];
    const worst = Math.min(...stops(image).map(stop => ratio(stop, ink)));
    check(`contrast floors: ${id} label reaches 4.5:1 on every mapped stop`, stops(image).length >= 2 && worst >= 4.5, `${ink} on ${image} (${worst.toFixed(2)})`);
  }
  for (const [id, prop] of [["greenIcon", "fill"], ["maroonIcon", "stroke"], ["redIcon", "fill"]]) {
    const [paint, plate] = [await css(id, prop), await css(`${id}Button`, "backgroundColor")];
    check(`contrast floors: ${id} reaches 3:1 on its dark button`, ratio(paint, plate) >= 3, `${paint} on ${plate}`);
  }
  const [fillImage, trackBg] = [await css("gradFill", "backgroundImage"), await css("gradTrack", "backgroundColor")];
  check("contrast floors: an empty yellow gradient bar keeps 3:1 on its dark track", stops(fillImage).length >= 2 && Math.min(...stops(fillImage).map(stop => ratio(stop, trackBg))) >= 3, `${fillImage} on ${trackBg}`);
  const [amzImage, amzInk] = [await css("amzInner", "backgroundImage"), await css("amzText", "color")];
  const amzWorst = Math.min(...stops(amzImage).map(stop => ratio(stop, amzInk)));
  check("contrast floors: a prefixed -webkit- gradient button is mapped and its label reaches 4.5:1", stops(amzImage).length >= 2 && amzWorst >= 4.5, `${amzInk} on ${amzImage} (${amzWorst.toFixed(2)})`);
  const fadeStops = stops(await css("amzDivider", "backgroundImage", "::after")).filter(stop => !/^rgba\(.*,\s*0\)$/.test(stop));
  check("contrast floors: a prefixed white divider fade is darkened", fadeStops.length >= 2 && fadeStops.every(stop => lum(stop) < .05), fadeStops.join(" "));
  check("contrast floors: a mid-tone red icon keeps its own paint", (await css("redIcon", "fill")) === "rgb(204, 0, 0)", await css("redIcon", "fill"));
  // Survey frame: an iframe element painting a white card around a
  // transparent document must not end up with light text on that white.
  await page.go(site("127.0.0.1", "survey-frame.html"));
  for (let i = 0; i < 40 && !(await page.eval(`["cardFrame", "clearFrame"].every(id => document.getElementById(id).contentDocument?.documentElement.hasAttribute("data-oled-night-mode"))`)); i++) await sleep(125);
  await sleep(300);
  const frameRead = id => page.eval(`(() => { const frame = document.getElementById(${JSON.stringify(id)}), doc = frame.contentDocument;
    const own = getComputedStyle(doc.body).backgroundColor, rootBg = getComputedStyle(doc.documentElement).backgroundColor;
    const opaque = value => !/rgba\\(.*, 0\\)$|transparent/.test(value);
    return { ink: getComputedStyle(doc.getElementById("title")).color, backdrop: opaque(own) ? own : opaque(rootBg) ? rootBg : getComputedStyle(frame).backgroundColor,
      transparent: doc.documentElement.hasAttribute("data-oled-night-transparent-frame") }; })()`);
  const card = await frameRead("cardFrame"), clear = await frameRead("clearFrame");
  check("survey frame: text inside a white iframe card stays readable", /^rgb/.test(card.backdrop) && ratio(card.ink, card.backdrop) >= 4.5, JSON.stringify(card));
  check("survey frame: a frame with no background of its own stays transparent", clear.transparent && lum(clear.ink) > .5, JSON.stringify(clear));
  await scoreGlyphs();
  await wrappedWordmarks();
  await toolbarInk();
  // Late logos: a placeholder swapped for a dark wordmark is sampled again.
  await page.go(site("127.0.0.1", "late-logos.html"));
  const hasLogoMark = id => page.eval(`(e => e.hasAttribute('data-oled-night-logo') || e.hasAttribute('data-oled-night-logo-ink'))(document.getElementById(${JSON.stringify(id)}))`);
  check("late logos: a named dark logo present at load is lightened", await hasLogoMark("namedLogo"));
  await page.eval("swapLazyLogo()"); await sleep(900);
  check("late logos: a lazy logo swapped in after its placeholder is lightened", await hasLogoMark("lazyLogo"), await css("lazyLogo", "filter"));
  check("late logos: a logo named only by its loaded file is lightened", await hasLogoMark("urlLogo"), await css("urlLogo", "filter"));
  check("late logos: a logo that loads after a 1px placeholder is lightened", await hasLogoMark("tinyLogo"), await css("tinyLogo", "filter"));
  check("late logos: a lazy logo inside a shadow root is lightened", await page.eval("(e => e.hasAttribute('data-oled-night-logo') || e.hasAttribute('data-oled-night-logo-ink'))(document.getElementById('shadowLogos').shadowRoot.getElementById('shadowLogo'))"));
  // Logo budget: an in-app navigation gets a fresh sampling budget.
  await page.go(site("127.0.0.1", "logo-budget.html"));
  check("logo budget: the first wall of logos is sampled", await hasLogoMark("logo-0"));
  check("logo budget: repeated images stay readable beyond the sampling limit", await hasLogoMark("logo-84"));
  await page.eval("navigateApp()"); await sleep(900);
  check("logo budget: a logo after single-page navigation is still sampled", await hasLogoMark("afterNav"), await css("afterNav", "filter"));
  await page.go(site("127.0.0.1", "known-gaps.html"));
  check("home links: compact vector, raster and background wordmarks have visible ink",
    lum(await page.eval("getComputedStyle(document.querySelector('#homeSvg path')).fill")) > .4 &&
    await hasLogoMark("homeImg") && (await css("bgLogo", "filter")).includes("oled-night-logo-ink"));
  // Brand wall (contentrewards.com): dark SVG files named only by brand.
  await page.go(site("127.0.0.1", "brand-wall.html"), 1200);
  const wallInverted = async id => (await page.eval(`document.getElementById(${JSON.stringify(id)}).hasAttribute('data-oled-night-logo')`)) && /invert/.test(await css(id, "filter"));
  for (const id of ["wallSparse", "wallDense", "wrappedLogo"])
    check(`brand wall: dark ${id} in a row of brand SVGs is flipped light`, await wallInverted(id), await css(id, "filter"));
  for (const id of ["colorWall", "cutout", "lonely", "glyph"])
    check(`brand wall: ${id} keeps its original pixels`, (await css(id, "filter")) === "none" && !(await hasLogoMark(id)), await css(id, "filter"));
  check("brand wall: a wordmark alone in the home link is lightened", lum(await css("homePath", "fill")) > .4, await css("homePath", "fill"));
  check("brand wall: a wide drawing outside the home link keeps its paint", lum(await css("artPath", "fill")) < .05, await css("artPath", "fill"));
  for (const id of ["wallBlackPath", "wallNavyPath", "wallInkPath"])
    check(`brand wall: dark ${id} in a row of inline logo SVGs is lightened`, lum(await css(id, "fill")) > .4, await css(id, "fill"));
  check("brand wall: a bright accent inside an inline wall logo keeps its paint", await css("wallOrangePath", "fill") === "rgb(255, 98, 1)", await css("wallOrangePath", "fill"));
  check("brand wall: a white knockout inside an inline wall logo turns dark", lum(await css("wallKnockPath", "fill")) < .05, await css("wallKnockPath", "fill"));
  check("brand wall: a row of sparklines keeps its pale area fill darkened", lum(await css("sparkArea0", "fill")) < .05, await css("sparkArea0", "fill"));
  check("brand wall: a drawing in an in-page anchor link keeps its paint", lum(await css("anchorPath", "fill")) < .05, await css("anchorPath", "fill"));
  // Brand band (sofi.com): a full-width teal section keeps its color like Invert.
  await page.go(site("127.0.0.1", "brand-band.html"), 1200);
  {
    const band = await css("band", "backgroundColor"), [r, g, b] = band.match(/\d+/g).map(Number);
    check("brand band: a full-width brand-color section stays vivid", lum(band) > .15 && b > r + 80 && g > r + 60, band);
    check("brand band: a heading directly on the band reaches 4.5:1", contrast(await css("bandHeading", "color"), band) >= 4.5, [await css("bandHeading", "color"), band]);
    check("brand band: a white card inside the band still turns black", lum(await css("bandCard", "backgroundColor")) < .025, await css("bandCard", "backgroundColor"));
    check("brand band: card text stays light on the black card", lum(await css("bandCardText", "color")) > .6, await css("bandCardText", "color"));
    check("brand band: a saturated button maps as before", await css("bandButton", "backgroundColor") === "rgb(11, 49, 108)" && await css("bandButton", "color") === "rgb(224, 224, 224)", [await css("bandButton", "backgroundColor"), await css("bandButton", "color")]);
    check("brand band: a yellow chip maps as before", await css("bandChip", "backgroundColor") === "rgb(84, 72, 8)" && await css("bandChip", "color") === "rgb(224, 224, 224)", [await css("bandChip", "backgroundColor"), await css("bandChip", "color")]);
    check("brand band: a small colored tile maps as before", await css("tile", "backgroundColor") === "rgb(11, 90, 108)", await css("tile", "backgroundColor"));
  }
  // SVG masks (Facebook profile photos): mask shapes set visibility, not paint.
  await page.go(site("127.0.0.1", "svg-mask-avatar.html"), 1200);
  for (const id of ["bigMaskCircle", "smallMaskCircle"])
    check(`svg mask: the white ${id} keeps the photo fully visible`, await css(id, "fill") === "rgb(255, 255, 255)", await css(id, "fill"));
  check("svg mask: a black cutout in a small avatar mask stays black", await css("smallMaskHole", "fill") === "rgb(0, 0, 0)", await css("smallMaskHole", "fill"));
  check("svg mask: pale artwork outside a mask is still darkened", lum(await css("paleArtCircle", "fill")) < .05, await css("paleArtCircle", "fill"));
  await page.go(site("127.0.0.1", "slotted-important.html"));
  for (const id of ["slottedCta", "slottedButton"]) {
    const [bg, ink] = [await css(id, "backgroundColor"), await css(id, "color")];
    check(`slotted: ${id} outranks the component's important slotted color`, ratio(bg, ink) >= 4.5, `${ink} on ${bg}`);
  }
  await page.go(site("127.0.0.1", "media-underlay-decor.html"));
  check("media: a hidden fallback image does not pin dark heading ink", lum(await css("hiddenFallbackTitle", "color")) > 0.3, await css("hiddenFallbackTitle", "color"));
  check("media: transparent vector art does not pin dark heading ink", lum(await css("vectorArtTitle", "color")) > 0.3, await css("vectorArtTitle", "color"));
  check("media: a visible photo still keeps the heading's original ink", await css("photoTitle", "color") === "rgb(6, 27, 49)", await css("photoTitle", "color"));
  await page.go(site("127.0.0.1", "layered-card-media.html"), 1800);
  check("layered card: a photo in a non-adjacent layer keeps the title's original ink", await css("photoCardTitle", "color") === "rgb(6, 27, 49)", await css("photoCardTitle", "color"));
  check("layered card: an opaque painted canvas keeps the title's original ink", await css("paintedCanvasTitle", "color") === "rgb(6, 27, 49)", await css("paintedCanvasTitle", "color"));
  await sleep(1500);
  check("layered card: artwork inserted after the title was themed restores the title's original ink", await css("lateCanvasTitle", "color") === "rgb(6, 27, 49)", await css("lateCanvasTitle", "color"));
  check("layered card: an empty cover-image layer keeps the coupon text's original ink", await css("couponLine", "color") === "rgb(77, 77, 77)", await css("couponLine", "color"));
  check("layered card: an empty vector-image layer does not pin dark text", lum(await css("vectorCouponLine", "color")) > 0.3, await css("vectorCouponLine", "color"));
  check("layered card: a see-through canvas does not pin dark title ink", lum(await css("clearCanvasTitle", "color")) > 0.3, await css("clearCanvasTitle", "color"));
  check("layered card: an opaque painted canvas is not dimmed", !(await page.eval("document.getElementById('paintedCanvas').hasAttribute('data-oled-night-veil')")));
  await page.go(site("127.0.0.1", "webgl-hero.html"), 1800);
  check("webgl hero: both scenes have working WebGL contexts", await page.eval("['lightScene','darkScene'].every(id => { const gl = document.getElementById(id).getContext('webgl'); return gl && !gl.isContextLost(); })"));
  const webgl = await page.eval("(() => { const read = id => { const c = document.createElement('canvas'); c.width = c.height = 2; const x = c.getContext('2d'); x.drawImage(document.getElementById(id), 0, 0, 2, 2); return x.getImageData(0, 0, 1, 1).data[3]; }; return { unread: read('lightScene'), light: getComputedStyle(document.getElementById('lightScene')).filter, dark: getComputedStyle(document.getElementById('darkScene')).filter }; })()");
  check("webgl hero: a light unreadable scene behind dark ink is dimmed under the lifted title", webgl.unread === 0 && /brightness\(0\.3\)/.test(webgl.light) && lum(await css("lightHeroTitle", "color")) > 0.3, JSON.stringify(webgl));
  check("webgl hero: a dark scene behind white ink is not dimmed", webgl.dark === "none" && lum(await css("darkHeroTitle", "color")) > 0.5, JSON.stringify(webgl));
  await setSettings({ globalEnabled: false });
  await sleep(500);
  check("webgl hero: turning off removes the dimming", (await page.eval("getComputedStyle(document.getElementById('lightScene')).filter")) === "none" && !(await page.eval("document.getElementById('lightScene').hasAttribute('data-oled-night-veil')")));
  await resetSettings();
  await sleep(300);
  await page.go(site("127.0.0.1", "large-code-rerender.html"), 1200);
  const largeCodeUrl = JSON.stringify(site("127.0.0.1", "large-code-rerender.html"));
  const inExtensionWorld = func => ext.eval(`(async () => { const [t] = await chrome.tabs.query({url:${largeCodeUrl}}); const [r] = await chrome.scripting.executeScript({target:{tabId:t.id},func:${func}}); return r.result; })()`);
  await inExtensionWorld(`() => { const count = Object.getOwnPropertyDescriptor(Element.prototype, "childElementCount").get, query = Element.prototype.querySelector; globalThis.__wideReads = 0; Object.defineProperty(Element.prototype, "childElementCount", {configurable: true, get() { const n = count.call(this); if (n > 256) globalThis.__wideReads++; return n; }}); Element.prototype.querySelector = function (selector) { if (count.call(this) > 256) globalThis.__wideReads++; return query.call(this, selector); }; globalThis.__restoreWideReads = () => { Object.defineProperty(Element.prototype, "childElementCount", {configurable: true, get: count}); Element.prototype.querySelector = query; }; }`);
  const largeCode = await page.eval("(async () => { const colors = ['#F97583', '#79B8FF', '#9ECBFF', '#E1E4E8', '#B392F0', '#6A737D']; const line = i => '<span class=\"line\">' + colors.map((c, j) => '<span style=\"color:' + colors[(i + j) % 6] + '\">tok' + i + '_' + j + ' </span>').join('') + '</span>\\n'; const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0))); for (let turn = 0; turn < 3; turn++) { document.getElementById('reply').innerHTML = '<pre><code>' + Array.from({length: 1200}, (_, i) => line(i)).join('') + '</code></pre>'; await frame(); } await new Promise(r => setTimeout(r, 300)); return { comment: getComputedStyle(document.querySelector('code > span:first-child > span:nth-child(6)')).color, lines: document.querySelectorAll('code > span').length }; })()");
  const wideReads = await inExtensionWorld(`() => { globalThis.__restoreWideReads(); return globalThis.__wideReads; }`);
  check("re-rendered 1200-line code block does not rescan its wide parent for every line", largeCode.lines === 1200 && wideReads < 120 && lum(largeCode.comment) > lum("rgb(106, 115, 125)"), JSON.stringify({ wideReads, ...largeCode }));
  await page.go(site("127.0.0.1", "large-code-rerender.html"), 1200);
  await inExtensionWorld(`() => { const contains = Node.prototype.contains; globalThis.__containsCalls = 0; Node.prototype.contains = function (node) { globalThis.__containsCalls++; return contains.call(this, node); }; globalThis.__restoreContains = () => { Node.prototype.contains = contains; }; }`);
  const iconThread = await page.eval("(async () => { const message = i => '<div class=\\\"msg\\\"><button class=\\\"copy\\\"><svg viewBox=\\\"0 0 24 24\\\" width=\\\"16\\\" height=\\\"16\\\"><path d=\\\"M4 4h12v12H4z\\\" fill=\\\"currentColor\\\"/></svg> Copy</button><p style=\\\"color:#6A737D\\\">Reply ' + i + '</p><pre><code>' + Array.from({length: 12}, (_, j) => '<span style=\\\"color:#6A737D\\\">line ' + j + '</span>').join('\\n') + '</code></pre></div>'; document.getElementById('reply').innerHTML = Array.from({length: 150}, (_, i) => message(i)).join(''); await new Promise(r => setTimeout(r, 800)); return { messages: document.querySelectorAll('.msg').length, reply: getComputedStyle(document.querySelector('.msg:last-child p')).color }; })()");
  const containsCalls = await inExtensionWorld(`() => { globalThis.__restoreContains(); return globalThis.__containsCalls; }`);
  check("a thread mounted with an icon in every message is guarded without pairing every change against every icon", iconThread.messages === 150 && containsCalls < 3000 && lum(iconThread.reply) > lum("rgb(106, 115, 125)"), JSON.stringify({ containsCalls, ...iconThread }));
  await page.go(site("127.0.0.1", "component-names.html"));
  const [tileBg, tileInk, actionInk] = [await page.eval("getComputedStyle(document.querySelector('.tile')).backgroundColor"), await css("tileTitle", "color"), await shadowCss("tileAction", "inner", "color")];
  check("components: a text tile named like media is themed", lum(tileBg) < 0.05 && lum(tileInk) > 0.5, `${tileInk} on ${tileBg}`);
  check("components: its shadow button is themed too", lum(actionInk) > 0.5, actionInk);
  await page.go(site("127.0.0.1", "bright-surfaces.html"));
  for (const band of ["yellow", "lime", "sand", "blue"]) {
    const [bg, ink] = [await page.eval(`getComputedStyle(document.querySelector('.${band}')).backgroundColor`), await css(band + "Text", "color")];
    check(`bright surfaces: text on the ${band} band clears body contrast`, ratio(bg, ink) >= 4.5, `${ink} on ${bg} = ${ratio(bg, ink).toFixed(2)}`);
  }
  await page.go(site("127.0.0.1", "invert-parity.html"));
  for (const [name, ok, detail] of judgeInvertParity(await page.eval(`(${invertParityProbe.toString()})()`))) check(name, ok, detail);
  await page.go(site("127.0.0.1", "surface-depth.html"));
  for (const [name, ok, detail] of judgeSurfaceDepth(await page.eval(`(${surfaceDepthProbe.toString()})()`))) check(name, ok, detail);
  await page.go(site("127.0.0.1", "native-button.html"));
  check("button lift: a browser-default button is not turned into a light pill", lum(await css("native", "backgroundColor")) < 0.1, await css("native", "backgroundColor"));
  check("button lift: a site's own dark button is lifted", lum(await css("authored", "backgroundColor")) > 0.5, await css("authored", "backgroundColor"));
  await page.go(site("127.0.0.1", "negative-z-media.html"));
  const [rootBg, bodyBg] = [await page.eval("getComputedStyle(document.documentElement).backgroundColor"), await page.eval("getComputedStyle(document.body).isolation")];
  check("negative z-index: body stacks its own content so a section photo behind it stays visible", rootBg === "rgb(0, 0, 0)" && bodyBg === "isolate", `html ${rootBg}, body ${bodyBg}`);
  check("negative z-index: ordinary text stays readable", lum(await css("plainText", "color")) > 0.5, await css("plainText", "color"));
  await page.go(site("127.0.0.1", "scope-dark.html"));
  const scopeDark = await page.eval(`(async () => { const wait = (ms) => new Promise(r => setTimeout(r, ms)); const h = document.documentElement; let rootSwitches = 0;
    const watch = new MutationObserver(r => { rootSwitches += r.filter(x => x.oldValue === null).length; }); watch.observe(h, { attributes: true, attributeOldValue: true, attributeFilter: ['data-oled-night-measure', 'data-oled-night-noanim'] });
    for (let i = 0; i < 4; i++) { h.classList.toggle('mouse-mode'); await wait(60); } watch.disconnect();
    h.classList.add('accent'); await wait(700);
    return { rootSwitches, panel: getComputedStyle(document.getElementById('panel')).backgroundColor }; })()`);
  check("modality class on html: no whole-document switch", scopeDark.rootSwitches === 0, JSON.stringify(scopeDark));
  check("theme class with page transition: final color applied", scopeDark.panel === "rgb(0, 0, 0)", JSON.stringify(scopeDark));
  // Chrome restyles whole subtrees for attributes named in pseudo-element rules; keep the element switch out of them.
  const pseudoRules = await page.eval("document.getElementById('oled-night-sheet').textContent.split('}').filter(rule => rule.includes('::') && rule.includes('data-oled-night-measure-self')).length");
  check("element switch never named in pseudo-element rules", pseudoRules === 0, `${pseudoRules} rules`);
  // A root background that follows color-scheme keeps its original polarity (no flip-flop or re-enable).
  await page.go(site("127.0.0.1", "scope-scheme.html"));
  const scheme = await page.eval(`(async () => { const wait = (ms) => new Promise(r => setTimeout(r, ms)); const h = document.documentElement; let reenabled = 0;
    const watch = new MutationObserver(r => { reenabled += r.filter(x => x.oldValue !== null).length; }); watch.observe(h, { attributes: true, attributeOldValue: true, attributeFilter: ['data-oled-night-root'] });
    for (let i = 0; i < 4; i++) { h.classList.toggle('mouse-mode'); await wait(80); } watch.disconnect();
    return { reenabled, card: getComputedStyle(document.getElementById('card')).backgroundColor, mark: document.getElementById('card').getAttribute('data-oled-night') }; })()`);
  check("color-scheme-dependent page keeps polarity across html class changes", scheme.reenabled === 0 && /bg/.test(scheme.mark || "") && scheme.card !== "rgb(241, 243, 244)", JSON.stringify(scheme));
  await page.go(site("127.0.0.1", "explicit-light.html"));
  const explicitLight = await page.eval("({mode:document.documentElement.getAttribute('data-oled-night-page'),title:getComputedStyle(document.getElementById('title')).color,body:getComputedStyle(document.body).backgroundColor})");
  check("late explicit light theme keeps product text readable", explicitLight.mode !== "none" && lum(explicitLight.title) > 0.45 && lum(explicitLight.body) < 0.1, JSON.stringify(explicitLight));
  // Moving between rows or typing rechecks only elements whose state changed right away; unchanged
  // ancestors are rechecked once interaction pauses (e.g. a :has() rule on an outer wrapper).
  await page.go(site("127.0.0.1", "scope-light.html"));
  const scopeLight = await page.eval(`(async () => { const wait = (ms) => new Promise(r => setTimeout(r, ms)); const $ = (id) => document.getElementById(id); let outerSwitches = 0;
    const watch = new MutationObserver(r => { outerSwitches += r.filter(x => x.oldValue === null).length; }); const names = ['data-oled-night-measure', 'data-oled-night-measure-self', 'data-oled-night-noanim', 'data-oled-night-noanim-self'];
    for (const id of ['main', 'sec']) watch.observe($(id), { attributes: true, attributeOldValue: true, attributeFilter: names });
    $('s1').dispatchEvent(new PointerEvent('pointerout', { bubbles: true, relatedTarget: $('s2') })); $('s2').dispatchEvent(new PointerEvent('pointerover', { bubbles: true, relatedTarget: $('s1') }));
    await wait(100); const moveSwitches = outerSwitches; watch.disconnect();
    $('field').focus(); $('field').value = 'typed'; $('field').dispatchEvent(new InputEvent('input', { bubbles: true })); await wait(800);
    const bg = getComputedStyle($('outer')).backgroundColor.match(/[0-9.]+/g).slice(0, 3).map(Number);
    return { moveSwitches, outer: bg, outerDark: bg.every(n => n < 40) }; })()`);
  check("pointer move between rows leaves unchanged ancestors alone", scopeLight.moveSwitches === 0, JSON.stringify(scopeLight));
  check("typing: ancestor :has() rule rechecked after pause", scopeLight.outerDark, JSON.stringify(scopeLight));

  // Performance under constant page churn and slider drags.
  const pairs = [];
  const stylePasses = [];
  const ancestorReads = [];
  await send('Performance.enable', {}, page.sessionId);
  // Three fresh paired trials, with order counterbalanced. Keep every result;
  // use median throughput but fail on any active stall at the original budget.
  for (const order of [[true, false], [false, true], [true, false]]) {
    const pair = {};
    for (const active of order) {
      await setSettings({globalEnabled: active}); await sleep(400);
      await page.go(site("127.0.0.1", "rows.html"), 2500);
      const state = await page.eval("({enabled:document.documentElement.hasAttribute('data-oled-night-root'),visible:!document.hidden})");
      const webPages = (await send('Target.getTargets')).result.targetInfos.filter(target => target.type === 'page' && /^https?:/.test(target.url));
      pair.pageOnly = (pair.pageOnly ?? true) && state.visible && webPages.length === 1 &&
        webPages[0].targetId === page.targetId && (active ? state.enabled : !state.enabled);
      await page.eval(`(()=>{window.rowAncestorReads=0;window.rowAncestorWatch=new MutationObserver(records=>{window.rowAncestorReads+=records.filter(record=>record.oldValue===null).length});for(const node of [document.documentElement,document.body,document.getElementById('list')])window.rowAncestorWatch.observe(node,{attributes:true,attributeOldValue:true,attributeFilter:['data-oled-night-measure','data-oled-night-measure-self']})})()`);
      const before = (await send('Performance.getMetrics', {}, page.sessionId)).result.metrics.find(m => m.name === 'RecalcStyleCount').value;
      const cold = process.env.OLED_TRACE_CHURN && pairs.length === 0 && active ? await startColdChurnDiagnostic({send,page}) : null;
      pair[active ? 'active' : 'native'] = await page.eval(`(${churnWorkload.toString()})()`);
      if(cold)await finishColdChurnDiagnostic({send,page,root:EXT,before:cold,work:pair.active});
      const after = (await send('Performance.getMetrics', {}, page.sessionId)).result.metrics.find(m => m.name === 'RecalcStyleCount').value;
      ancestorReads.push({active,switches:await page.eval("window.rowAncestorReads+=window.rowAncestorWatch.takeRecords().filter(record=>record.oldValue===null).length;window.rowAncestorWatch.disconnect();window.rowAncestorReads")});
      if (active) stylePasses.push({frames: pair.active.frames, recalculations: after - before});
    }
    pairs.push(pair);
  }
  const churn = judgeChurn(pairs);
  check("churn avoids long stalls and retains page-only tick rate", churn.ok, JSON.stringify(churn));
  check('background-only rows and native secondary ink leave page ancestors alone',ancestorReads.every(result=>result.switches===0),JSON.stringify(ancestorReads));
  check('transition-free churn avoids an extra style measurement per update', stylePasses.every(p => p.recalculations <= 2.25 * p.frames + 3), JSON.stringify(stylePasses));
  await resetSettings(); await sleep(400);
  await sleep(500);
  await page.eval("new Promise(done=>{let last=performance.now();const quiet=new MutationObserver(()=>{last=performance.now()});quiet.observe(document.documentElement,{attributes:true,subtree:true,attributeFilter:['data-oled-night-measure','data-oled-night-measure-self']});const start=performance.now();const tick=()=>{if(performance.now()-last>500||performance.now()-start>30000){quiet.disconnect();done(true)}else setTimeout(tick,100)};tick()})");
  await page.eval("window.tuningPasses=0;window.tuningWatch=new MutationObserver(r=>{window.tuningPasses+=r.length});window.tuningWatch.observe(document.documentElement,{attributes:true,subtree:true,attributeFilter:['data-oled-night-measure','data-oled-night-measure-self']})");
  const slider = await ext.eval(`(async () => { const [t] = await chrome.tabs.query({ url: "${site("127.0.0.1", "rows.html")}" }); const start = performance.now();
    for (const b of [60, 70, 80, 90]) await chrome.tabs.sendMessage(t.id, { type: "oled-night-preview", patch: { brightness: b } }); return Math.round((performance.now() - start) / 4); })()`);
  await sleep(100);
  check('slider changes do not rescan the document',await page.eval("window.tuningWatch.disconnect();window.tuningPasses===0"));
  check("slider step is cheap", slider < 120, `${slider} ms per step`);
  if (!churn.ok || slider >= 120 || process.env.OLED_PROFILE_ROWS) await rowPerformanceDiagnostic({send,page,extension:ext,url:site('127.0.0.1','rows.html'),workload:churnWorkload,root:EXT});
  await page.go(site("127.0.0.1", "rows.html"), 2500);
  await previewTuningScenario({page,ext,url:site('127.0.0.1','rows.html'),check,sleep});
  await resetSettings(); await sleep(400);
  await page.go(site("127.0.0.1", "pattern-strict-style-csp.html"), 1500);
  const cspRows = await page.eval(`(()=>{const row=document.querySelector('.row');return {blocked:getComputedStyle(document.querySelector('.row:last-child')).paddingTop,bg:getComputedStyle(row).backgroundColor,ink:getComputedStyle(row.firstElementChild).color,vars:/--oln-bg/.test(row.getAttribute('style')||'')}})()`);
  check("rows under a strict style CSP are still recolored inline", cspRows.vars && lum(cspRows.bg) < 0.02 && lum(cspRows.ink) > 0.3 && cspRows.blocked === "4px", JSON.stringify(cspRows));

  await resetSettings();
  await page.go(site("127.0.0.1", "light.html"));
  await ext.eval(`(async()=>{const [t]=await chrome.tabs.query({url:"${site("127.0.0.1", "light.html")}"});await chrome.tabs.update(t.id,{active:true});})()`);
  const popup = await openTab(`chrome-extension://${extId}/popup.html`, true);
  check("popup renders site before defaults", await popup.eval("document.querySelector('section').className === 'site-panel' && !document.querySelector('#siteOnly') && document.getElementById('hostname').textContent === '127.0.0.1'"));
  const move = (id,value) => popup.eval(`(()=>{const e=document.getElementById('${id}');e.value=${value};e.dispatchEvent(new Event('input'));e.dispatchEvent(new Event('change'));})()`);
  const beforeText=await css('primary','color'), beforePanel=await css('info','backgroundColor');
  await move('brightness',60); await move('contrast',0); await sleep(400);
  check('site sliders visibly change text and panels', (await css('primary','color'))!==beforeText && (await css('info','backgroundColor'))!==beforePanel);
  let saved=await ext.eval('chrome.storage.sync.get(null)');
  check('site sliders preserve global defaults', saved.siteTuning['127.0.0.1'].brightness===60 && saved.siteTuning['127.0.0.1'].contrast===0 && saved.brightness===undefined);
  const moveDefault = (id, value) => ext.eval(`(()=>{const e=document.getElementById('${id}');e.value=${value};e.dispatchEvent(new Event('input'));e.dispatchEvent(new Event('change'));})()`);
  await moveDefault('defaultBrightness',95); await sleep(600);
  check('default slider preserves site override', await page.eval("document.documentElement.style.getPropertyValue('--oln-light') === '60%'"));
  await popup.eval("document.getElementById('siteEnabled').click()"); await sleep(400);
  check('site switch restores original page', await page.eval("!document.documentElement.hasAttribute('data-oled-night-root')"));
  await popup.eval("document.getElementById('siteEnabled').click()"); await sleep(400);
  check('site switch reapplies',await page.eval("document.documentElement.hasAttribute('data-oled-night-root')"));
  await popup.eval("document.getElementById('resetSite').click()"); await sleep(400);
  saved=await ext.eval('chrome.storage.sync.get(null)');
  check('use defaults clears only current site overrides', !saved.siteTuning['127.0.0.1'] && !saved.siteRules['127.0.0.1'] && saved.brightness===95 && await page.eval("document.documentElement.style.getPropertyValue('--oln-light') === '95%'"));
  // Every popup control, and a status line that matches what the page is actually doing.
  const popupFor = async (file, tab = page, pop = popup) => {
    await tab.go(site("127.0.0.1", file));
    await ext.eval(`(async()=>{const [t]=await chrome.tabs.query({url:"${site("127.0.0.1", file)}"});await chrome.tabs.update(t.id,{active:true});})()`);
    await pop.go(`chrome-extension://${extId}/popup.html`, 1200);
  };
  const ui = (pop = popup) => pop.eval("(() => { const $ = (id) => document.getElementById(id); return { status: $('status').textContent, controls: !$('siteControls').hidden, sliders: !$('siteControls').hidden && !$('siteTuning').hidden, recolor: !$('useRecolor').hidden, reload: !$('reloadTab').hidden, reset: !$('resetSite').hidden, site: $('siteEnabled').checked, mode: $('siteRule').value }; })()");
  const click = async (id) => { await popup.eval(`document.getElementById('${id}').click()`); await sleep(500); };
  const choose = async (id, value) => { await popup.eval(`(()=>{const e=document.getElementById('${id}');e.value='${value}';e.dispatchEvent(new Event('change'));})()`); await sleep(500); };
  const rootHas = (name) => page.eval(`document.documentElement.hasAttribute('${name}')`);
  await popupFor("light.html");
  let state = await ui();
  check("popup: recolored page reports recoloring with sliders", state.status === "On · recoloring this page" && state.sliders && !state.reset && state.mode === "auto", JSON.stringify(state));
  const popupSize = await popup.eval("({ height: document.body.getBoundingClientRect().height, width: document.body.scrollWidth })");
  check("popup fits browser height with master switch", popupSize.height <= 600 && popupSize.width <= 360, JSON.stringify(popupSize));
  await page.eval("document.body.append(Object.assign(document.createElement('span'),{id:'PRIVATE_ID',textContent:'PRIVATE_PAGE_TEXT'}))");
  const beforeReportTabs=await ext.eval("chrome.tabs.query({}).then(t=>t.length)");
  await click("report");
  const reportPreview=await popup.eval("({open:document.getElementById('reportPreview').open,text:document.getElementById('reportDiagnostics').textContent,policy:document.getElementById('reportPreview').textContent})");
  check("report preview opens locally without sending data",reportPreview.open && await ext.eval("chrome.tabs.query({}).then(t=>t.length)")===beforeReportTabs);
  check("report preview excludes private page text and selectors",!/PRIVATE|SENTINEL|element|userAgent|origins/.test(reportPreview.text) && reportPreview.policy.includes('stored privately')&&reportPreview.policy.includes('No browsing-history log'),reportPreview.text);
  await click("reportCancel");
  check("report cancel sends nothing",await popup.eval("!document.getElementById('reportPreview').open") && await ext.eval("chrome.tabs.query({}).then(t=>t.length)")===beforeReportTabs);
  await popup.eval("window.__originalFetch=window.fetch;window.__submissions=[];window.fetch=async (url,options)=>{window.__submissions.push({url,body:options.body});return Response.json({url:'https://github.com/bc1224/oled-night/issues/123'},{status:201})};");
  await click('report');
  for(const result of await popup.eval(`(${reportAttachmentsScenario.toString()})()`)) check(result.name,result.ok);
  const pastedScreenshot=await popup.eval("document.getElementById('reportScreenshotImage').src");
  await click('reportScreenshotCapture');
  check('explicit screenshot button captures the real active fixture viewport',await popup.eval(`document.getElementById('reportScreenshotImage').src!==${JSON.stringify(pastedScreenshot)}&&!document.getElementById('reportSubmit').disabled&&document.getElementById('reportScreenshotStatus').textContent.startsWith('Click the image')`));
  await popup.eval("document.getElementById('reportDescription').value='The verification field is unreadable';document.getElementById('reportSubmit').click();document.getElementById('reportSubmit').click()");await sleep(100);
  check('popup explicit Submit creates one scrubbed issue and closes report with success feedback',await popup.eval("window.__submissions.length===1&&!/PRIVATE|SENTINEL/.test(window.__submissions[0].body)&&document.getElementById('reportIssueLink').href==='https://github.com/bc1224/oled-night/issues/123'&&!document.getElementById('reportIssueLink').hidden&&!document.getElementById('reportPreview').open&&document.getElementById('reportSuccess').open")&&await ext.eval("chrome.tabs.query({}).then(t=>t.length)")===beforeReportTabs);
  check('report submits only to the hosted reporter with user description',await popup.eval("window.__submissions[0].url==='https://oled-night-reporter.bcf1224.workers.dev/v1/issues'&&JSON.parse(window.__submissions[0].body).description==='The verification field is unreadable'"));
  check('explicit confirmation submits the previewed screenshot without its filename',await popup.eval("JSON.parse(window.__submissions[0].body).screenshot.type==='image/png'&&!window.__submissions[0].body.includes('private-filename')"));
  await popup.eval("window.fetch=window.__originalFetch;delete window.__originalFetch;delete window.__submissions");
  await click('reportSuccessClose');
  await click("extensionEnabled");
  state = await ui();
  check("popup master switch pauses and explains disabled site controls", !(await rootHas("data-oled-night-root")) && /Paused everywhere/.test(state.status) && !state.controls && await popup.eval("document.getElementById('siteEnabled').disabled"));
  await masterShortcut();
  check("open popup reflects master shortcut resume", await rootHas("data-oled-night-root") && await popup.eval("document.getElementById('extensionEnabled').checked && !document.getElementById('siteEnabled').disabled"));
  await click("dimImages");
  const dimmed = await rootHas("data-oled-night-dim");
  state = await ui();
  await click("dimImages");
  check("popup: dim images toggles this site and offers reset", dimmed && !(await rootHas("data-oled-night-dim")) && state.reset, JSON.stringify(state));
  await click("resetSite");
  await choose("siteRule", "invert");
  const inverted = await rootHas("data-oled-night-invert");
  await popupFor("light.html");
  state = await ui();
  check("popup: invert mode applies and hides sliders", inverted && state.status === "On · page inverted" && !state.sliders && !state.recolor && state.mode === "invert", JSON.stringify(state));
  await choose("siteRule", "auto");
  saved = await ext.eval("chrome.storage.sync.get(null)");
  check("popup: automatic mode returns the site to the default", !(await rootHas("data-oled-night-invert")) && !("127.0.0.1" in (saved.siteRules || {})));
  await popupFor("dark.html");
  state = await ui();
  const darkState = state;
  await click("useRecolor");
  state = await ui();
  saved = await ext.eval("chrome.storage.sync.get(null)");
  check("popup: already-dark page explains sliders and offers full recolor", /already dark/.test(darkState.status) && !darkState.sliders && darkState.recolor, JSON.stringify(darkState));
  check("popup: full recolor button recolors and shows sliders", saved.siteRules["127.0.0.1"] === "recolor" && state.status === "On · recoloring this page" && state.sliders, JSON.stringify(state));
  await click("resetSite");
  await popupFor("light.html");
  await click("globalEnabled");
  state = await ui();
  check("popup: all-sites off is explained on the site", !(await rootHas("data-oled-night-root")) && state.status === "Off · All sites is off below" && !state.site && !state.controls, JSON.stringify(state));
  await click("siteEnabled");
  check("popup: site switch turns this site on while the default is off", await rootHas("data-oled-night-root"));
  await click("resetSite");
  await click("globalEnabled");
  if (!(await page.eval("matchMedia('(prefers-color-scheme: dark)').matches"))) {
    await ext.eval("document.querySelector('input[name=appearance][value=auto]').click()"); await sleep(600);
    await popup.go(`chrome-extension://${extId}/popup.html`, 1200);
    state = await ui();
    check("popup: follow system explains light-mode off", !(await rootHas("data-oled-night-root")) && state.status === "Off while your system is in light mode", JSON.stringify(state));
    await ext.eval("document.querySelector('input[name=appearance][value=oled]').click()"); await sleep(600);
  }
  // Settings: defaults first, site list collapsed, same mode names as the popup.
  await setSettings({ siteRules: { "a.example": "on", "b.example": "deepen" }, siteTuning: { "c.example": { dimImages: false } } });
  await ext.go(`chrome-extension://${extId}/options.html`, 800);
  const opts = await ext.eval("(() => ({ collapsed: !document.getElementById('sitesPanel').open, count: document.getElementById('siteCount').textContent, labels: [...document.querySelector('[data-host=\"a.example\"] select').options].map(o => o.text), a: document.querySelector('[data-host=\"a.example\"] select').selectedOptions[0].text, b: document.querySelector('[data-host=\"b.example\"] select').selectedOptions[0].text, c: document.querySelector('[data-host=\"c.example\"] small').textContent, reset: document.querySelector('[data-host=\"a.example\"] .remove').textContent, popupHasDefaults: false }))()");
  check("settings: site list collapsed with count and popup mode names", opts.collapsed && opts.count === "(3)" && opts.labels.join("|") === "Automatic|Full recolor|Deepen blacks only|Invert (canvas apps)|Off" && opts.a === "Automatic" && opts.b === "Deepen blacks only" && opts.c === "images not dimmed" && opts.reset === "Reset", JSON.stringify(opts));
  await ext.eval("document.querySelector('[data-host=\"c.example\"] .remove').click()"); await sleep(300);
  check("settings: reset removes a site", !(await ext.eval("!!document.querySelector('[data-host=\"c.example\"]')")));
  await resetSettings();
  await page.go(site("127.0.0.1", "light.html"));
  const before = await css("primary", "color");
  await moveDefault("defaultBrightness", 50); await sleep(700);
  check("settings: default brightness changes sites without their own values", (await css("primary", "color")) !== before && await page.eval("document.documentElement.style.getPropertyValue('--oln-light') === '50%'"));
  check("popup: defaults live in Settings, not the popup", await popup.eval("!document.getElementById('globalBrightness') && !document.querySelector('input[name=appearance]')"));
  await resetSettings();
  await send('Target.activateTarget',{targetId:popup.targetId});
  const capture=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true},popup.sessionId);
  writeFileSync(join(EXT,'dist','popup-audit.png'),Buffer.from(capture.result.data,'base64'));


  await handoverScenario({ send, openTab, site, check, extId, path: EXT });
  }
  check("no uncaught errors in extension pages or test pages", exceptions.length === 0, exceptions.slice(0, 3).join(" | "));
} catch (error) {
  failures++;
  console.log(`FAIL  suite aborted: ${error.message}`);
} finally {
  chrome.kill();
  server.close();
  await sleep(500);
  try { rmSync(profile, { recursive: true, force: true }); } catch {}
}
console.log(`\n${passes} passed, ${failures} failed`);
if(process.env.OLED_TRACE_CHURN)console.log('Diagnostic-only profiling cannot authorize a release.');
process.exit(failures || process.env.OLED_TRACE_CHURN ? 1 : 0);
