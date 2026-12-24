if (typeof importScripts === "function") importScripts("settings.js", "photo-map.js");
const chrome = globalThis.browser || globalThis.chrome;

const Settings = globalThis.OledNightSettings;
const OPEN_SHADOWS_ID = "oled-night-open-shadows";

async function load() {
  return Settings.normalize(await chrome.storage.sync.get(Settings.DEFAULTS));
}

// The master command works from any tab, including browser-owned pages.
async function handleCommand(command) {
  if (command === "toggle-extension" || command === "toggle-extension-backup") {
    const config = await load();
    await chrome.storage.sync.set({ extensionEnabled: !config.extensionEnabled });
    return;
  }
  if (command !== "toggle-site" && command !== "toggle-site-backup") return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  let host = "";
  // Websites only: browser pages (chrome://extensions) are not sites and can't be changed.
  try { const url = new URL(tab?.url || ""); if (/^https?:$/.test(url.protocol)) host = url.hostname; } catch {}
  if (!host) return;
  const config = await load();
  // A site command must not silently rewrite saved rules while paused everywhere.
  if (!config.extensionEnabled) return;
  const siteRules = { ...config.siteRules };
  if (Settings.isEnabled(config, host)) siteRules[host] = "off";
  else if (siteRules[host] === "off" && Settings.isEnabled({ ...config, siteRules: { ...siteRules, [host]: "global" } }, host)) delete siteRules[host];
  else siteRules[host] = "on";
  await chrome.storage.sync.set({ siteRules });
}

// Serialize rapid shortcut presses so each one sees the previous saved state.
let commandQueue = Promise.resolve();
function queueCommand(command) {
  commandQueue = commandQueue.then(() => handleCommand(command)).catch(() => {
    console.warn("OLED Night could not save the keyboard shortcut change.");
  });
  return commandQueue;
}
chrome.commands.onCommand.addListener(queueCommand);

// Advertise the last confirmed dark chat color before the next document
// paints. The registration passes the color into our isolated content script.
const chatStartupId = "oled-night-chat-startup";
let chatStartupUpdates = Promise.resolve();
async function updateChatStartup() {
  const [config, saved, [existing]] = await Promise.all([
    load(), chrome.storage.local.get("oledChatDark"),
    chrome.scripting.getRegisteredContentScripts({ids: [chatStartupId]})
  ]);
  // A schedule can expire with the worker asleep. Scheduled pages use the
  // content script's current-time check before applying any startup color.
  const hosts = ["chatgpt.com", "www.chatgpt.com", "chat.openai.com"];
  const matches = saved.oledChatDark && !config.schedule.enabled ? hosts
    .filter(host => Settings.isEnabled(config, host) && Settings.siteMode(config, host) !== "invert")
    .map(host => `https://${host}/*`) : [];
  if (!matches.length) {
    if (existing) await chrome.scripting.unregisterContentScripts({ids: [chatStartupId]});
    return;
  }
  const js = [`chat-startup-${config.appearance}.js`];
  const registration = {id:chatStartupId, matches, js, runAt:"document_start"};
  if (!existing) await chrome.scripting.registerContentScripts([registration]);
  else if (existing.js?.[0] !== js[0] || existing.matches?.slice().sort().join() !== matches.slice().sort().join())
    await chrome.scripting.updateContentScripts([registration]);
}
function queueChatStartup() {
  chatStartupUpdates = chatStartupUpdates.then(updateChatStartup).catch(() => {
    console.warn("OLED Night could not update the saved ChatGPT startup color.");
  });
  return chatStartupUpdates;
}
chrome.storage.onChanged.addListener((changes, area) => {
  if ((area === "local" && changes.oledChatDark) || (area === "sync" &&
      ["extensionEnabled","globalEnabled","appearance","schedule","siteRules"].some(key => changes[key]))) return queueChatStartup();
});
chrome.runtime.onInstalled.addListener(queueChatStartup);
chrome.runtime.onStartup.addListener(queueChatStartup);

// Up to 0.6.14 the experimental closed-component option registered a page-world
// script that replaced Element.prototype.attachShadow. Bot checks such as
// Cloudflare Turnstile treat that as tampering, so content.js now reads closed
// roots through the extension API instead; remove any leftover registration.
async function removeOpenShadowsScript() {
  try {
    const existing = await chrome.scripting.getRegisteredContentScripts({ ids: [OPEN_SHADOWS_ID] });
    if (existing.length) await chrome.scripting.unregisterContentScripts({ ids: [OPEN_SHADOWS_ID] });
  } catch {}
}

// First install opens a short welcome page. Unpacked development copies skip it so
// test browsers and local reloads don't gain an extra tab. installedAt (local only,
// never synced or sent) lets the popup wait before its one optional rating link;
// existing users start counting from their first update to this version.
async function handleInstalled(details) {
  removeOpenShadowsScript();
  try {
    const { installedAt } = await chrome.storage.local.get("installedAt");
    if (!installedAt) await chrome.storage.local.set({ installedAt: Date.now() });
  } catch {}
  if (details?.reason !== "install") return;
  try {
    const self = await chrome.management.getSelf();
    if (self.installType === "development") return;
  } catch {}
  try { await chrome.tabs.create({ url: chrome.runtime.getURL("welcome.html") }); } catch {}
}

// Chrome gives a new, updated or re-enabled copy no access to the tabs that are
// already open, so they would keep the old copy's paint or none at all. Session
// storage is empty exactly when a copy has just started. Firefox does this itself.
async function adoptOpenTabs() {
  if (typeof importScripts !== "function" || !chrome.storage.session) return;
  if ((await chrome.storage.session.get("adopted")).adopted) return;
  await chrome.storage.session.set({ adopted: true });
  const [{ js, exclude_matches }] = chrome.runtime.getManifest().content_scripts;
  const excluded = exclude_matches.map(pattern => { const [, host, path] = /^\*:\/\/([^/]+)(\/.*)$/.exec(pattern); return { host: host.replace(/^\*\./, ""), any: host.startsWith("*."), path: path.replace(/\*$/, "") }; });
  const barred = ({ host, path }) => excluded.some(rule => (host === rule.host || rule.any && host.endsWith(`.${rule.host}`)) && path.startsWith(rule.path));
  const tabs = (await chrome.tabs.query({ url: ["http://*/*", "https://*/*", "file:///*"] })).filter(tab => !tab.discarded && tab.status !== "unloaded");
  // One tab after another, the visible ones first, so many tabs cause no jam.
  for (const tab of tabs.sort((a, b) => b.active - a.active)) {
    try {
      const frames = await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, func: () => ({ host: location.hostname, path: location.pathname, here: !!globalThis.OledNightSettings }) });
      const frameIds = frames.filter(({ result }) => result && !result.here && !barred(result)).map(({ frameId }) => frameId);
      if (frameIds.length) await chrome.scripting.executeScript({ target: { tabId: tab.id, frameIds }, files: js });
    } catch {}
  }
}
adoptOpenTabs().catch(() => {});

chrome.runtime.onInstalled.addListener(handleInstalled);
chrome.runtime.onStartup.addListener(removeOpenShadowsScript);

const SHEET_TEXT_LIMIT = 1048576, SHEET_PAGE_BYTES = 2097152;
const sheetTextBudgets = new Map();
async function fetchSheetText(href) {
  let url;
  try { url = new URL(href); } catch { return null; }
  if (!/^https?:$/.test(url.protocol) || url.username || url.password) return null;
  const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 4000);
  try {
    const response = await fetch(url.href, {credentials: "omit", redirect: "error", cache: "force-cache", referrerPolicy: "no-referrer", signal: controller.signal});
    if (!response.ok || !/^text\/css\s*(?:;|$)/i.test(response.headers.get("content-type") || "")) return null;
    if (Number(response.headers.get("content-length")) > SHEET_TEXT_LIMIT) return null;
    const text = await response.text();
    return text.length > SHEET_TEXT_LIMIT ? null : text;
  } catch { return null; }
  finally { clearTimeout(timer); }
}
// Inverted light pages: finds the pale backdrop of a photo that has page text on
// it. The page gets the outline of that backdrop and never the photo's pixels,
// and a public page cannot use it to look at pictures on the local network.
const PHOTO_LIMIT = 8388608, PHOTO_PAGE_BYTES = 33554432, PHOTO_CELLS = 700000;
const photoBudgets = new Map();
const isLocalHost = host => /^(?:localhost|.*\.(?:localhost|local|internal|lan|home|arpa)|[^.:]+|\[.*\]|0\..*|10\..*|127\..*|169\.254\..*|192\.168\..*|172\.(?:1[6-9]|2\d|3[01])\..*|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\..*)$/i.test(host);
async function mapPhoto(src, places, from, budget, side = 640) {
  let url, page;
  try { url = new URL(src); page = new URL(from); } catch { return null; }
  if (!/^(?:https?|data):$/.test(url.protocol) || url.username || url.password) return null;
  if (url.protocol !== "data:" && isLocalHost(url.hostname) && url.origin !== page.origin) return null;
  const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(url.href, {credentials: "omit", redirect: "error", cache: "force-cache", referrerPolicy: "no-referrer", signal: controller.signal});
    if (!response.ok || !/^image\/(?!svg)/i.test(response.headers.get("content-type") || "")) return null;
    if (Number(response.headers.get("content-length")) > PHOTO_LIMIT) return null;
    const blob = await response.blob();
    budget.bytes += blob.size;
    if (blob.size > PHOTO_LIMIT) return null;
    const photo = await createImageBitmap(blob), scale = Math.min(1, side / Math.max(photo.width, photo.height), Math.sqrt(PHOTO_CELLS / (photo.width * photo.height)));
    const width = Math.max(1, Math.round(photo.width * scale)), height = Math.max(1, Math.round(photo.height * scale));
    const canvas = new OffscreenCanvas(width, height), context = canvas.getContext("2d", {willReadFrequently: true});
    context.imageSmoothingQuality = "high";
    context.fillStyle = "#fff";
    context.fillRect(0, 0, width, height);
    context.drawImage(photo, 0, 0, width, height);
    photo.close();
    const image = context.getImageData(0, 0, width, height), map = globalThis.OledNightPhotoMap.findBackdrop(image, places);
    if (!map) return null;
    for (let i = 0; i < map.backdrop.length; i++) image.data.set([map.backdrop[i], 0, 0, 255 - (map.plates?.[i] || 0)], i * 4);
    context.putImageData(image, 0, 0);
    const bytes = new Uint8Array(await (await canvas.convertToBlob({type: "image/png"})).arrayBuffer());
    let text = "";
    for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return `data:image/png;base64,${btoa(text)}`;
  } catch { return null; }
  finally { clearTimeout(timer); }
}
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type !== "oled-night-photo-map") return;
  const places = Array.isArray(message.places) && message.places.length <= 40 && message.places.every(place => Array.isArray(place) && place.length === 4 && place.every(Number.isFinite)) ? message.places : null;
  if (sender.id !== chrome.runtime.id || !sender.tab || typeof message.src !== "string" || !places) { sendResponse(null); return; }
  const key = `${sender.tab.id}:${sender.frameId}:${sender.url}`;
  const budget = photoBudgets.get(key) || {count: 0, bytes: 0};
  if (budget.count >= 32 || budget.bytes >= PHOTO_PAGE_BYTES) { sendResponse(null); return; }
  if (photoBudgets.size > 256) photoBudgets.clear();
  budget.count++;
  photoBudgets.set(key, budget);
  mapPhoto(message.src, places, sender.url, budget, Math.min(1600, Math.max(320, Number(message.side) || 640))).then(sendResponse, () => sendResponse(null));
  return true;
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type !== "oled-night-sheet-text") return;
  if (sender.id !== chrome.runtime.id || !sender.tab || typeof message.href !== "string") { sendResponse(null); return; }
  const key = `${sender.tab.id}:${sender.frameId}:${sender.url}`;
  const budget = sheetTextBudgets.get(key) || {count: 0, bytes: 0};
  if (budget.count >= 16 || budget.bytes >= SHEET_PAGE_BYTES) { sendResponse(null); return; }
  if (sheetTextBudgets.size > 256) sheetTextBudgets.clear();
  budget.count++;
  sheetTextBudgets.set(key, budget);
  fetchSheetText(message.href).then(text => { budget.bytes += text?.length || 0; sendResponse(text); }, () => sendResponse(null));
  return true;
});
