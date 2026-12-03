// Submit an already packaged release without a browser file picker.
// Credentials come only from the process environment; never put them in this repo.
//   node tools/submit-stores.mjs --status
//   node tools/submit-stores.mjs --amo | --chrome | --both
import { createHmac, randomUUID, randomBytes, createCipheriv, publicEncrypt } from "node:crypto";
import { readFileSync, statSync, writeFileSync, mkdirSync, appendFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const version = JSON.parse(readFileSync(join(root, "manifest.json"), "utf8")).version;
const files = {
  chrome: join(root, "dist", `oled-night-${version}.zip`),
  firefox: join(root, "dist", `oled-night-firefox-${version}.zip`),
  source: join(root, "dist", `oled-night-source-${version}.zip`)
};
const AMO_BASE = "https://addons.mozilla.org/api/v5";
const CWS_BASE = "https://chromewebstore.googleapis.com";
const CWS_ITEM_ID = "afffgalhockmjmknnaljghdneaeichbl";
const CWS_THEME_ID = "pkdklfocgpcnijiggfddneadmhacbpmf";
const AMO_ADDON = "oled-night";

function requireFiles(...names) {
  for (const name of names) {
    if (!statSync(files[name], { throwIfNoEntry: false })?.isFile())
      throw new Error(`Missing ${files[name]}; run node tools/package.mjs and git archive first.`);
  }
}

function requireEnv(...names) {
  const missing = names.filter(name => !process.env[name]);
  if (missing.length) throw new Error(`Missing credentials: ${missing.join(", ")}. See maintenance/STORE_SUBMISSION.md.`);
}

function saveEncryptedDiagnostic(result, label) {
  const store = label.startsWith("Chrome Web Store") ? "cws" : label.startsWith("AMO ") ? "amo" : "";
  if (!store || !process.env.CWS_DIAGNOSTIC_PUBLIC_KEY) return;
  const key = randomBytes(32);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(result), "utf8"), cipher.final()]);
  const encryptedKey = publicEncrypt({
    key: Buffer.from(process.env.CWS_DIAGNOSTIC_PUBLIC_KEY, "base64"), oaepHash: "sha256"
  }, key);
  const path = join(root, "dist", `${store}-error.encrypted.json`);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify({
    algorithm: "RSA-OAEP-SHA256/AES-256-GCM", key: encryptedKey.toString("base64"),
    iv: iv.toString("base64"), tag: cipher.getAuthTag().toString("base64"), data: ciphertext.toString("base64")
  }));
  console.log(`${store === "cws" ? "Chrome Web Store" : "AMO"} diagnostic saved encrypted for the supplied public key.`);
}

async function json(response, label) {
  let result;
  let notJson = false;
  const text = typeof response.text === "function" ? await response.text().catch(() => "") : "";
  try { result = typeof response.text === "function" ? JSON.parse(text) : await response.json(); } catch { result = {}; notJson = true; }
  if (!response.ok) {
    saveEncryptedDiagnostic(label.startsWith("AMO ")
      ? { label, status: response.status, body: notJson ? text.slice(0, 20000) : result } : result, label);
    // API error messages can contain user data. Keep stdout free of secrets.
    const oauthError = label === "Google OAuth refresh" && typeof result?.error === "string"
      ? ` (${result.error.replace(/[^a-z_]/g, "").slice(0, 40)})` : "";
    const apiStatus = typeof result?.error?.status === "string"
      ? result.error.status.replace(/[^A-Z_]/g, "").slice(0, 40) : "";
    const reasons = Array.isArray(result?.error?.details)
      ? result.error.details.map(detail => typeof detail?.reason === "string"
        ? detail.reason.replace(/[^A-Z_]/g, "").slice(0, 60) : "").filter(Boolean).slice(0, 3) : [];
    const amoDetail = label.startsWith("AMO ") && typeof result?.detail === "string"
      && /^[A-Za-z0-9 .,;:'()-]{1,600}$/.test(result.detail) && !/[A-Za-z0-9]{16}/.test(result.detail)
      ? ` (${result.detail})`
      : label.startsWith("AMO ") && notJson
        ? ` (${String(response.headers?.get?.("content-type") || "unknown").split(";")[0].replace(/[^a-z0-9/+.-]/g, "").slice(0, 40)} response, not JSON)` : "";
    throw new Error(`${label}: HTTP ${response.status}${oauthError}${apiStatus ? ` (${apiStatus})` : ""}${reasons.length ? ` [${reasons.join(", ")}]` : ""}${amoDetail}`);
  }
  return result;
}

function amoToken() {
  const now = Math.floor(Date.now() / 1000);
  const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");
  const first = `${encode({ alg: "HS256", typ: "JWT" })}.${encode({ iss: process.env.AMO_API_KEY, jti: randomUUID(), iat: now, exp: now + 120 })}`;
  return `${first}.${createHmac("sha256", process.env.AMO_API_SECRET).update(first).digest("base64url")}`;
}

const utcMinute = ms => `${new Date(Math.ceil(ms / 60000) * 60000).toISOString().slice(0, 16).replace('T', ' ')} UTC`;
const span = ms => { const m = Math.ceil(ms / 60000); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };

// Mozilla limits writes per account to 3/minute, 10/hour and 24/day, shared by version creation,
// listing edits and screenshots (addons-server api/throttling.py). A refused write still counts
// against the limits that did not refuse it, so resending before Retry-After has passed extends the block.
export class AmoThrottled extends Error {
  constructor(label, retryAt, waitMs) {
    super(`${label}: Mozilla's write limit is used up. It accepts the next write at ${utcMinute(retryAt)} (in ${span(waitMs)}). `
      + 'Do not rerun before then: every earlier attempt counts against the limits (3/minute, 10/hour, 24/day across version, listing and screenshot edits).');
    this.name = 'AmoThrottled';
    this.retryAt = retryAt;
  }
}

// One request function per run. budgetMs is the total time the run may spend waiting out refusals.
export function createAmoRequest({ fetchImpl = fetch, wait = delay, now = Date.now, budgetMs = 0, token = amoToken, log = console.log } = {}) {
  let allowance = budgetMs, lastWrite = null;
  return async function request(path, options = {}) {
    const write = (options.method || 'GET') !== 'GET';
    for (;;) {
      // Three writes a minute is the tightest limit; 21 s apart never trips it.
      if (write && lastWrite !== null && now() - lastWrite < 21000) await wait(21000 - (now() - lastWrite));
      if (write) lastWrite = now();
      const response = await fetchImpl(`${AMO_BASE}${path}`, {
        ...options,
        headers: { Authorization: `JWT ${token()}`, ...options.headers }
      });
      if (response.status !== 429) return json(response, `AMO ${path}`);
      const seconds = Number(response.headers?.get?.('retry-after'));
      const waitMs = (Number.isFinite(seconds) && seconds > 0 ? seconds : 60) * 1000;
      if (waitMs > allowance) throw new AmoThrottled(`AMO ${path}`, now() + waitMs, waitMs);
      allowance -= waitMs;
      log(`AMO write limit reached; waiting ${span(waitMs)} until ${utcMinute(now() + waitMs)}, as Mozilla instructs, before one resend.`);
      await wait(waitMs + 2000);
    }
  };
}

let amoRun;
// The run's single AMO client. AMO_MAX_WAIT_MINUTES caps the time spent waiting out refusals (default 15).
function amoRequest(path, options) {
  const minutes = Number(process.env.AMO_MAX_WAIT_MINUTES ?? 15);
  amoRun ||= createAmoRequest({ budgetMs: (Number.isFinite(minutes) && minutes > 0 ? Math.min(minutes, 300) : 0) * 60000 });
  return amoRun(path, options);
}

// AMO renders plain links as HTML in readback. Compare visible text only.
export function storeText(text) {
  return String(text).replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#(?:39|x27);/g, "'")
    .replace(/\s+/g, ' ').trim();
}

// Repository listing language -> AMO locale code.
export const AMO_LOCALES = { de: 'de', es: 'es-ES', ro: 'ro', ru: 'ru' };

// The shared store translations end with a Chrome theme sentence; Firefox gets its requirements instead.
const FIREFOX_THEME_SWAP = {
  de: ['Das separate OLED Night Chrome-Design färbt das Chrome-Fenster selbst dunkel; es ist optional.',
    'OLED Night benötigt Firefox für Desktop ab Version 142; Firefox für Android wird nicht unterstützt.'],
  es: ['El tema independiente OLED Night para Chrome oscurece la propia ventana de Chrome; es opcional.',
    'OLED Night requiere Firefox para escritorio 142 o posterior; Firefox para Android no es compatible.'],
  ro: ['Tema separată OLED Night pentru Chrome întunecă fereastra Chrome; este opțională.',
    'OLED Night necesită Firefox pentru desktop 142 sau o versiune ulterioară; Firefox pentru Android nu este acceptat.'],
  ru: ['Отдельная тема OLED Night для Chrome затемняет само окно Chrome; она необязательна.',
    'Для OLED Night нужен Firefox для компьютера версии 142 или новее; Firefox для Android не поддерживается.']
};

export function firefoxListingTranslation(text, lang) {
  const [chrome, firefox] = FIREFOX_THEME_SWAP[lang] || [];
  if (!chrome || !text.includes(chrome)) throw new Error(`Chrome theme sentence not found in the ${lang} listing; update FIREFOX_THEME_SWAP.`);
  return text.replace(chrome, firefox).trim();
}

// AMO previews are matched by caption, so a changed image needs a changed caption to be re-uploaded.
const AMO_SCREENSHOTS = [
  ['screenshot-1-before-after.png', 'An article before and after: the page goes true black, the photo keeps its colors'],
  ['screenshot-2-popup.png', 'The popup: turn OLED Night on or off everywhere or for this site'],
  ['screenshot-3-dashboard.png', 'A dashboard before and after: charts and photos keep their colors'],
  ['screenshot-4-welcome.png', 'The welcome page: pin OLED Night and pick a mode'],
  ['screenshot-5-settings.png', 'Per-site modes in Settings']
];

export function amoListingAssets(base) {
  const read = path => readFileSync(join(base, ...path), 'utf8');
  const summary = { 'en-US': JSON.parse(read(['_locales', 'en', 'messages.json'])).extDescription.message };
  const translations = {};
  for (const [lang, locale] of Object.entries(AMO_LOCALES)) {
    summary[locale] = JSON.parse(read(['_locales', lang, 'messages.json'])).extDescription.message;
    translations[locale] = firefoxListingTranslation(read(['store', 'listing-i18n', `${lang}.txt`]), lang);
  }
  return {
    description: read(['store', 'FIREFOX-LISTING.txt']).trim(),
    privacy: amoPrivacyText(read(['store', 'PRIVACY.md'])),
    summary, translations,
    screenshots: AMO_SCREENSHOTS.map(([file, caption]) => {
      const path = join(base, 'store', 'images', file);
      return { path, caption, read: () => readFileSync(path) };
    })
  };
}

export async function updateAmoListing(request, description, privacy, { summary, translations } = {}) {
  if (!description.trim() || !privacy.trim()) throw new Error('Empty AMO listing or privacy policy.');
  const path = `/addons/addon/${AMO_ADDON}/`;
  const listing = { description: { 'en-US': description, ...translations } };
  if (summary) listing.summary = summary;
  const mismatch = (saved, fields) => {
    for (const [field, values] of Object.entries(fields)) for (const [locale, value] of Object.entries(values))
      if (typeof saved?.[field]?.[locale] !== 'string' || storeText(saved[field][locale]) !== storeText(value))
        return locale === 'en-US' ? field : `${field} (${locale})`;
    return null;
  };
  let changed = false;
  for (const [endpoint, fields] of [[path, listing], [`${path}eula_policy/`, { privacy_policy: { 'en-US': privacy } }]]) {
    // Reads are free; each write uses Mozilla's shared write limit. Send only what differs.
    if (!mismatch(await request(endpoint), fields)) continue;
    changed = true;
    await request(endpoint, {method:'PATCH', headers:{'Content-Type':'application/json'}, body:JSON.stringify(fields)});
    const label = mismatch(await request(endpoint), fields);
    if (label) throw new Error(`AMO ${label} readback did not match the requested copy.`);
  }
  return changed ? 'updated' : 'unchanged';
}

// Make AMO screenshots match the repository set, in order. Resumable: previews that already carry a
// wanted caption are kept, only missing ones upload, and leftovers are deleted after uploads finish.
export async function syncAmoPreviews(request, shots) {
  const path = `/addons/addon/${AMO_ADDON}/`;
  const caption = preview => preview.caption?.['en-US'] ?? null;
  const ordered = list => [...list].sort((a, b) => a.position - b.position);
  const current = ordered((await request(path)).previews || []);
  const kept = new Set();
  let changed = false;
  for (const [position, shot] of shots.entries()) {
    const existing = current.find(p => !kept.has(p.id) && caption(p) === shot.caption);
    if (existing) {
      kept.add(existing.id);
      if (existing.position !== position) {
        changed = true;
        await request(`${path}previews/${existing.id}/`, { method: 'PATCH', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ position }) });
      }
      continue;
    }
    changed = true;
    const form = new FormData();
    form.append('image', new Blob([shot.read()], { type: 'image/png' }), shot.path.split(/[\\/]/).pop());
    form.append('position', String(position));
    const preview = await request(`${path}previews/`, { method: 'POST', body: form });
    if (!preview?.id) throw new Error('AMO did not confirm a screenshot upload.');
    kept.add(preview.id);
    await request(`${path}previews/${preview.id}/`, { method: 'PATCH', headers: {'Content-Type':'application/json'},
      body: JSON.stringify({ caption: { 'en-US': shot.caption }, position }) });
  }
  for (const old of current) if (!kept.has(old.id)) {
    changed = true;
    await request(`${path}previews/${old.id}/`, { method: 'DELETE' });
  }
  if (!changed) return 'unchanged';
  const saved = ordered((await request(path)).previews || []).map(caption);
  if (JSON.stringify(saved) !== JSON.stringify(shots.map(s => s.caption))) throw new Error('AMO screenshot readback did not match the requested set.');
  return 'updated';
}

export function amoPrivacyText(markdown) {
  return markdown.replace(/^#.*\r?\n/, '').replace(/\*\*/g, '').replace(/^_(.*)_$/m, '$1')
    .replace(/`([^`\r\n]+)`/g, '$1').trim();
}

export async function syncAmoListing(request, assets, log = console.log) {
  const listing = await updateAmoListing(request, assets.description, assets.privacy, assets);
  log(`AMO listing and privacy policy: ${listing === 'updated' ? 'saved and read back successfully' : 'already match the repository; nothing written'} (${Object.keys(assets.summary).join(', ')}). No browsing-history log; optional current-domain reports only.`);
  log(`AMO screenshots: ${await syncAmoPreviews(request, assets.screenshots)} (${assets.screenshots.length}).`);
}

// Submit a version unless Mozilla already has it, so a rerun after a partial run uploads nothing twice.
export async function submitAmoVersion(request, { version, firefox, source }, wait = delay) {
  const known = await request(`/addons/addon/${AMO_ADDON}/versions/?filter=all_with_unlisted`);
  if ((known.results || []).some(entry => entry.version === version)) return 'exists';
  const upload = new FormData();
  upload.set("channel", "listed");
  upload.set("upload", new Blob([firefox()], { type: "application/zip" }), `oled-night-firefox-${version}.zip`);
  const uploaded = await request("/addons/upload/", { method: "POST", body: upload });
  if (!uploaded.uuid) throw new Error("AMO upload did not return a UUID.");
  let detail = uploaded;
  for (let i = 0; !detail.processed && i < 30; i++) {
    await wait(2000);
    detail = await request(`/addons/upload/${encodeURIComponent(uploaded.uuid)}/`);
  }
  if (!detail.processed) throw new Error("AMO validation did not finish within 60 seconds; inspect the upload in Developer Hub.");
  if (!detail.valid || detail.version !== version) throw new Error("AMO rejected the package or found the wrong version; inspect validation in Developer Hub.");
  const submission = new FormData();
  submission.set("upload", uploaded.uuid);
  submission.set("source", new Blob([source()], { type: "application/zip" }), `oled-night-source-${version}.zip`);
  const created = await request(`/addons/addon/${AMO_ADDON}/versions/`, { method: "POST", body: submission });
  if (created.version !== version) throw new Error("AMO did not confirm the submitted version.");
  return 'submitted';
}

// The version goes first: it is the write that matters most when Mozilla's limit is nearly used up.
export async function submitAmoRelease(request, pkg, assets, log = console.log) {
  log(await submitAmoVersion(request, pkg) === 'exists'
    ? `AMO ${pkg.version}: already submitted; nothing uploaded.` : `AMO ${pkg.version}: submitted for review.`);
  await syncAmoListing(request, assets, log);
}

// Listing copy and images may come from main (OLED_LISTING_ROOT) so listing-only fixes need no new package.
const amoAssets = () => amoListingAssets(process.env.OLED_LISTING_ROOT || root);

async function submitAmoListing() {
  requireEnv('AMO_API_KEY', 'AMO_API_SECRET');
  await syncAmoListing(amoRequest, amoAssets());
}

async function submitAmo() {
  requireEnv("AMO_API_KEY", "AMO_API_SECRET");
  requireFiles("firefox", "source");
  await submitAmoRelease(amoRequest,
    { version, firefox: () => readFileSync(files.firefox), source: () => readFileSync(files.source) }, amoAssets());
}

async function cwsRequest(path, token, options = {}) {
  const response = await fetch(`${CWS_BASE}${path}`, {
    ...options,
    headers: { Authorization: `Bearer ${token}`, ...options.headers }
  });
  return json(response, `Chrome Web Store ${path}`);
}

// Opt-in only: replace one explicitly named older review, after the workflow's
// exact-source release gate. Ordinary releases preserve all pending reviews.
export async function replacePendingChromeRevision(request, before, expected, target) {
  if (!expected) return false;
  const parse = value => /^\d{1,5}(?:\.\d{1,5}){0,3}$/.test(value) && value.split('.').every(n => +n <= 65535)
    ? [...value.split('.').map(Number), 0, 0, 0].slice(0, 4) : null;
  const previous = parse(expected), next = parse(target);
  if (!previous || !next) throw new Error('Invalid Chrome replacement version.');
  const differing = next.findIndex((n, i) => n !== previous[i]);
  if (differing < 0 || next[differing] <= previous[differing]) throw new Error('Replacement must be a newer version.');
  const submitted = before.submittedItemRevisionStatus;
  if (!submitted || submitted.state === 'CANCELLED') return false;
  if (submitted.state !== 'PENDING_REVIEW') throw new Error('Named Chrome revision is not pending review; preserved.');
  if (!submitted.distributionChannels?.length || submitted.distributionChannels.some(channel => channel.crxVersion !== expected))
    throw new Error('A different or unknown Chrome revision is pending; preserved.');
  await request('cancelSubmission', {method:'POST'});
  const after = await request('fetchStatus');
  if (after.submittedItemRevisionStatus && after.submittedItemRevisionStatus.state !== 'CANCELLED')
    throw new Error('Could not confirm Chrome cancellation; replacement upload stopped.');
  return true;
}

async function submitChrome(theme = false) {
  requireEnv("CWS_CLIENT_ID", "CWS_CLIENT_SECRET", "CWS_REFRESH_TOKEN", "CWS_PUBLISHER_ID");
  const uploadVersion = theme ? JSON.parse(readFileSync(join(root, "theme", "manifest.json"), "utf8")).version : version;
  const uploadFile = theme ? join(root, "dist", `oled-night-theme-${uploadVersion}.zip`) : files.chrome;
  if (!statSync(uploadFile, { throwIfNoEntry: false })?.isFile()) throw new Error("Missing Chrome upload package; run node tools/package.mjs first.");
  const params = new URLSearchParams({
    client_id: process.env.CWS_CLIENT_ID,
    client_secret: process.env.CWS_CLIENT_SECRET,
    refresh_token: process.env.CWS_REFRESH_TOKEN,
    grant_type: "refresh_token"
  });
  const token = (await json(await fetch("https://oauth2.googleapis.com/token", { method: "POST", body: params }), "Google OAuth refresh")).access_token;
  if (!token) throw new Error("Google OAuth did not return an access token.");
  const item = `publishers/${encodeURIComponent(process.env.CWS_PUBLISHER_ID)}/items/${theme ? CWS_THEME_ID : CWS_ITEM_ID}`;
  const before = await cwsRequest(`/v2/${item}:fetchStatus`, token);
  const revision = status => `${status?.state || "NONE"}${status?.distributionChannels?.[0]?.crxVersion ? ` ${status.distributionChannels[0].crxVersion}` : ""}`;
  console.log(`Chrome Web Store before upload: published ${revision(before.publishedItemRevisionStatus)}, submitted ${revision(before.submittedItemRevisionStatus)}.`);
  if (await replacePendingChromeRevision((action, options) => cwsRequest(`/v2/${item}:${action}`, token, options), before,
      process.env.CWS_REPLACE_PENDING_VERSION || '', uploadVersion))
    console.log(`Chrome Web Store: cancelled pending ${process.env.CWS_REPLACE_PENDING_VERSION}; confirmed before replacement upload.`);
  const uploaded = await cwsRequest(`/upload/v2/${item}:upload`, token, {
    method: "POST", headers: { "Content-Type": "application/zip" }, body: readFileSync(uploadFile)
  });
  let state = uploaded.uploadState;
  if (uploaded.crxVersion && uploaded.crxVersion !== uploadVersion) throw new Error("Chrome Web Store received a different version.");
  for (let i = 0; ["IN_PROGRESS", "UPLOAD_IN_PROGRESS"].includes(state) && i < 30; i++) {
    await delay(2000);
    state = (await cwsRequest(`/v2/${item}:fetchStatus`, token)).lastAsyncUploadState;
  }
  if (state !== "SUCCEEDED") throw new Error(`Chrome Web Store upload not confirmed (${state || "unknown"}).`);
  const published = await cwsRequest(`/v2/${item}:publish`, token, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ blockOnWarnings: true })
  });
  if (!published.state) throw new Error("Chrome Web Store did not confirm review submission.");
  console.log(`Chrome Web Store ${theme ? "theme " : ""}${uploadVersion}: ${published.state}.`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
const command = process.argv[2];
try {
  if (command === "--status") {
    console.log(`OLED Night ${version}`);
    for (const [name, path] of Object.entries(files)) console.log(`${name}: ${statSync(path, { throwIfNoEntry: false })?.size ?? "missing"} bytes`);
    for (const name of ["AMO_API_KEY", "AMO_API_SECRET", "CWS_CLIENT_ID", "CWS_CLIENT_SECRET", "CWS_REFRESH_TOKEN", "CWS_PUBLISHER_ID"])
      console.log(`${name}: ${process.env[name] ? "configured" : "missing"}`);
  } else if (command === "--amo") await submitAmo();
  else if (command === "--amo-listing") await submitAmoListing();
  else if (command === "--chrome") await submitChrome();
  else if (command === "--chrome-theme") await submitChrome(true);
  else if (command === "--both") { await submitAmo(); await submitChrome(); }
  else throw new Error("Use --status, --amo, --amo-listing, --chrome, --chrome-theme, or --both.");
} catch (error) {
  console.error(error.message);
  if (error instanceof AmoThrottled && process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Mozilla Add-ons: write limit used up, nothing further sent\n\n${error.message}\n`);
  process.exitCode = 1;
}
}
