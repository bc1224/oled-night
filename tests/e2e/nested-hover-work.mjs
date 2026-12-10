import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { launchChrome, wait } from "../lab/browser.mjs";

const html = readFileSync(join(import.meta.dirname, "site", "nested-hover-cards.html")).toString("base64");
const browser = await launchChrome({ onEvent(event) {
  if (event.method !== "Fetch.requestPaused") return;
  browser.send("Fetch.fulfillRequest", { requestId: event.params.requestId, responseCode: 200,
    responseHeaders: [{ name: "Content-Type", value: "text/html" }], body: html }, event.sessionId);
} });
let failures = 0, passes = 0;
const check = (name, ok, detail = "") => { ok ? passes++ : failures++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`); };
const inkOf = `((selector, pseudo = null, property = "color") => { const el = document.querySelector(selector);
  const ch = value => value.match(/[0-9.]+/g).map(Number), lum = rgb => { const [r, g, b] = rgb.slice(0, 3).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  let back = [0, 0, 0];
  for (let node = el; node; node = node.parentElement) { const value = ch(getComputedStyle(node).backgroundColor); if (value.length < 4 || value[3] > 0) { back = value; break; } }
  const ink = ch(getComputedStyle(el, pseudo)[property]).slice(0, 3), [hi, lo] = [lum(ink), lum(back)].sort((a, b) => b - a);
  return { r: ink[0], g: ink[1], b: ink[2], back: back.slice(0, 3).join(","), contrast: +((hi + 0.05) / (lo + 0.05)).toFixed(2) }; })`;
const show = value => JSON.stringify(value);
try {
  await browser.send("Extensions.loadUnpacked", { path: resolve(process.env.EXT_PATH || resolve(import.meta.dirname, "../..")) });
  const page = await browser.open(), S = page.sessionId;
  await page.size(1280, 900);
  await browser.send("Fetch.enable", { patterns: [{ urlPattern: "https://shop.example/*" }] }, S);
  await browser.send("Target.activateTarget", { targetId: page.targetId });
  await browser.send("Profiler.enable", {}, S);
  await page.go("https://shop.example/"); await wait(2500);
  const decides = async () => { const { result } = await browser.send("Profiler.takePreciseCoverage", {}, S); let n = 0;
    for (const script of result) if (script.url.endsWith("/content.js")) for (const fn of script.functions) if (fn.functionName === "decide") n += fn.ranges[0].count;
    return n; };
  const move = (x, y) => browser.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y }, S);
  const point = async (selector, dy = 0) => page.eval(`(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return [Math.round(r.x + Math.min(8, r.width / 2)), Math.round(r.y + r.height / 2 + ${dy})]; })()`);
  const ink = (selector, pseudo = null, property = "color") => page.eval(`${inkOf}(${JSON.stringify(selector)}, ${JSON.stringify(pseudo)}, ${JSON.stringify(property)})`);
  const centers = await page.eval(`[...document.querySelectorAll(".card")].slice(0, 24).map(card => { const r = card.getBoundingClientRect(); return [Math.round(r.x + r.width / 2), Math.round(r.y + 4)]; })`);
  await browser.send("Profiler.startPreciseCoverage", { callCount: true, detailed: false }, S);
  await move(5, 5); await wait(400); await decides();
  for (const [x, y] of centers) { await move(x, y); await wait(40); }
  await wait(600); const sweep = await decides();
  const card = await page.eval(`document.getElementById("card0").getElementsByTagName("*").length + 1`);
  const resting = await ink("#card3 .title");
  check("nested hover: the extension darkens the light page", resting.contrast >= 4.5 && Math.max(...resting.back.split(",").map(Number)) < 80, show(resting));
  const perCrossing = sweep / centers.length;
  check("nested hover: moving between cards rechecks only what their hover rules repaint", perCrossing <= card / 2, `${perCrossing.toFixed(1)} decides per crossing, ${card} elements per card`);

  await move(...await point("#card7 .row", 0)); await wait(200);
  await move(...await point("#card7 .title")); await wait(900);
  check("nested hover: the pointer hovers the card link", await page.eval(`document.querySelector("#card7 a").matches(":hover")`));
  const title = await ink("#card7 .title"), price = await ink("#card7 .price"), badge = await ink("#card7 .badge"), star = await ink("#card7 .row", "::after");
  check("nested hover: a nested &:hover title color stays readable and blue", title.contrast >= 4.5 && title.b > title.r + 30, show(title));
  check("nested hover: a :has(a:hover) price color stays readable and red", price.contrast >= 4.5 && price.r > price.g + 40, show(price));
  check("nested hover: a :not(:has(a:hover)) badge returns to its own color", badge.contrast >= 4.5 && badge.r > badge.b + 40, show(badge));
  check("nested hover: a :has(a:hover) ::after mark stays readable and red", star.contrast >= 4.5 && star.r > star.g + 40, show(star));
  await move(...await point("#card7 .media")); await wait(900);
  const media = await ink("#card7 .media", null, "backgroundColor");
  const mediaLight = [media.r, media.g, media.b].map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  check("nested hover: an &:hover background on the parent stays dark", mediaLight < 0.08, show(media));
  await move(...await point("#card7 .tag")); await wait(900);
  const tag = await ink("#card7 .tag");
  check("nested hover: a hover color inside @media under a :hover parent stays readable and red", tag.contrast >= 4.5 && tag.r > tag.g + 40, show(tag));

  await move(...await point("#card7 .meta", 0)); await wait(900);
  const leftPrice = await ink("#card7 .price"), leftBadge = await ink("#card7 .badge");
  check("nested hover: leaving the link returns the price to its resting color", leftPrice.contrast >= 4.5 && Math.abs(leftPrice.r - leftPrice.g) < 30, show(leftPrice));
  check("nested hover: leaving the link returns the badge to green", leftBadge.contrast >= 4.5 && leftBadge.g > leftBadge.r + 30, show(leftBadge));
  await move(5, 5); await wait(900);
  const leftTitle = await ink("#card7 .title");
  check("nested hover: leaving the card returns the title to its resting color", leftTitle.contrast >= 4.5 && Math.abs(leftTitle.b - leftTitle.r) < 30, show(leftTitle));
} finally { await browser.close(); }
console.log(`${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
