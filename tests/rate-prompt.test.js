const assert = require("node:assert/strict");
const DAY = 24 * 60 * 60 * 1000;
const CHROME_REVIEWS = "https://chromewebstore.google.com/detail/oled-night/afffgalhockmjmknnaljghdneaeichbl/reviews";
const FIREFOX_REVIEWS = "https://addons.mozilla.org/firefox/addon/oled-night/reviews/";

async function openPopup(local, extensionUrl = "chrome-extension://self/") {
  for (const file of ["../settings.js", "../report-utils.js", "../popup.js"]) delete require.cache[require.resolve(file)];
  const elements = new Map();
  const element = id => {
    if (!elements.has(id)) elements.set(id, { id, value: "", hidden: true, checked: false, disabled: false, textContent: "", href: "", style: {}, listeners: {}, addEventListener(type, fn) { this.listeners[type] = fn; }, querySelectorAll() { return []; } });
    return elements.get(id);
  };
  global.document = { getElementById: element, querySelector: () => null, querySelectorAll: () => [] };
  global.matchMedia = () => ({ matches: true });
  const stored = { ...local };
  global.chrome = {
    storage: {
      sync: { async get(defaults) { return defaults; }, async set() {} },
      local: { async get(defaults) { return { ...defaults, ...stored }; }, async set(patch) { Object.assign(stored, patch); } },
      onChanged: { addListener() {} }
    },
    tabs: { async query() { return [{ id: 7, url: "https://example.com/" }]; }, sendMessage() { return Promise.resolve({ active: true, mode: "oled" }); } },
    runtime: { getURL: () => extensionUrl, getManifest: () => ({ version: "test" }), openOptionsPage() {} },
    commands: { async getAll() { return []; } }
  };
  require("../settings.js");
  require("../report-utils.js");
  require("../popup.js");
  await new Promise(resolve => setTimeout(resolve, 30));
  return { shown: !element("ratePrompt").hidden, href: element("rateLink").href, stored, element };
}

(async () => {
  const now = Date.now();
  let checks = 0;
  const expect = (actual, expected, message) => { assert.equal(actual, expected, message); checks++; };

  expect((await openPopup({ installedAt: now - 3 * DAY, popupOpens: 2 })).shown, true, "third open three days after install shows the prompt");
  expect((await openPopup({ installedAt: now - 3 * DAY, popupOpens: 1 })).shown, false, "second open stays quiet");
  expect((await openPopup({ installedAt: now - 2 * DAY, popupOpens: 9 })).shown, false, "many opens in the first two days stay quiet");

  const firstOpen = await openPopup({});
  expect(firstOpen.shown, false, "first ever open stays quiet");
  expect(firstOpen.stored.popupOpens, 1, "opens are counted");

  const shown = await openPopup({ installedAt: now - 30 * DAY, popupOpens: 20 });
  expect(shown.href, CHROME_REVIEWS, "Chrome links to the Chrome Web Store reviews");
  shown.element("rateDismiss").listeners.click();
  expect(shown.stored.rateDone, true, "dismiss is remembered");
  expect((await openPopup(shown.stored)).shown, false, "dismissed prompt never returns");

  const followed = await openPopup({ installedAt: now - 30 * DAY, popupOpens: 20 });
  followed.element("rateLink").listeners.click();
  expect((await openPopup(followed.stored)).shown, false, "followed link never returns");

  expect((await openPopup({ installedAt: now - 30 * DAY, popupOpens: 20 }, "moz-extension://self/")).href, FIREFOX_REVIEWS, "Firefox links to Mozilla Add-ons reviews");

  console.log(`rate-prompt: ${checks} assertions passed`);
})().catch(error => { console.error(error); process.exit(1); });
