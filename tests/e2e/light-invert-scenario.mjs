import { contrast, mode, pixels, readPng, strongestInk } from "../audit/checks.mjs";

const PHOTO = { r: 60, g: 90, b: 140 }, black = { r: 0, g: 0, b: 0 };
const show = c => c ? `rgb(${c.r} ${c.g} ${c.b})` : "none";
const sleep = ms => new Promise(done => setTimeout(done, ms));
const near = (a, b, by) => !!a && ["r", "g", "b"].every(channel => Math.abs(a[channel] - b[channel]) <= by);

export async function lightInvertScenario({ send, page, site, check, setSettings }) {
  const shot = async () => readPng(Buffer.from((await send("Page.captureScreenshot", { format: "png" }, page.sessionId)).result.data, "base64"));
  const rect = (id, host) => page.eval(`(() => { const scope = ${host ? `document.getElementById(${JSON.stringify(host)}).shadowRoot` : "document"}, r = scope.getElementById(${JSON.stringify(id)}).getBoundingClientRect(), d = devicePixelRatio; return { x: r.x * d, y: r.y * d, width: r.width * d, height: r.height * d }; })()`);
  const reveal = async (id, host) => { await page.eval(`(${host ? `document.getElementById(${JSON.stringify(host)}).shadowRoot` : "document"}).getElementById(${JSON.stringify(id)}).scrollIntoView({ block: "center" })`); await sleep(120); };
  const look = async (id, host) => {
    await reveal(id, host);
    const png = await shot(), box = await rect(id, host), r = { x: box.x + 4, y: box.y + 4, width: box.width - 8, height: box.height - 8 };
    const face = mode(pixels(png, r))?.c;
    return { face, ink: strongestInk(png, r, face) || { ratio: 0 }, png };
  };
  const isPhoto = async (label, id, host) => { const { face } = await look(id, host); check(`light invert: ${label} keeps its real colors`, near(face, PHOTO, 3), show(face)); };
  const reads = async (label, id, dark, host) => {
    const { face, ink } = await look(id, host);
    check(`light invert: ${label}`, ink.ratio >= 4.5 && (dark === undefined || (contrast(face, black) < 1.6) === dark), `${ink.ratio.toFixed(2)}:1, ${show(ink.ink)} on ${show(face)}`);
  };
  const keeps = async (label, id, color, by = 8) => { const { face } = await look(id); check(`light invert: ${label}`, near(face, color, by), show(face)); };
  const state = () => page.eval("({ mode: document.documentElement.getAttribute('data-oled-night-mode'), light: document.documentElement.hasAttribute('data-oled-night-light-invert') })");
  const url = file => site("127.0.0.1", file);

  await setSettings({ lightInvert: true, siteRules: {} });
  await page.go(url("light-invert.html"));
  check("light invert: a light page on Automatic is inverted", (await state()).light, JSON.stringify(await state()));
  await reads("plain copy is light on black", "copy", true);
  await isPhoto("a photo", "photo");
  await reads("a dark hero stays dark with light text", "darkText", true);
  await reads("a light panel inside a dark hero turns dark", "panelText", true);
  await isPhoto("a photo inside a dark hero", "darkPhoto");
  await reads("a white field inside a dark hero turns dark", "field", true);
  await keeps("a white button inside a dark hero stays white", "plain", { r: 255, g: 255, b: 255 });
  await reads("white text on a photo background stays readable", "heroText");
  await isPhoto("a photo background behind text", "heroText");
  await isPhoto("a photo inside a photo background", "heroPhoto");
  await reads("white text over a sibling photo stays readable", "stackText");
  await isPhoto("a sibling photo under text", "stackText");
  await reads("white text on a separate dark layer stays readable", "stripText", undefined);
  await keeps("a separate dark layer stays dark", "stripText", { r: 40, g: 40, b: 40 });
  for (const [section, text, what] of [["strip", "stripText", "a dark layer"], ["deep", "deepText", "a photo"]]) {
    await page.eval(`(() => { const rest = document.createElement("div"); rest.hidden = true; rest.innerHTML = "<i></i>".repeat(200); document.getElementById("${section}").append(rest); return 1; })()`);
    await sleep(400);
    await page.eval(`(() => { document.getElementById("${text}").innerHTML = "<span>Changed text</span>"; return 1; })()`);
    await sleep(400);
    await reads(`text over ${what} stays readable after it changes`, text);
  }
  await reads("white text over a deeply nested photo stays readable", "deepText");
  await isPhoto("a deeply nested photo under text", "deepText");
  await reads("text near an invisible photo is light on black", "ghostText", true);
  await reads("a card over a dark banner stays above it", "loginText", true);
  await keeps("a badge placed before its photo stays above it", "badge", { r: 255, g: 255, b: 255 }, 2);
  await reads("a violet link stays readable", "violet", true);
  await keeps("a colorful vector illustration keeps its colors", "art", { r: 242, g: 163, b: 107 }, 3);
  await keeps("a brand button keeps its color", "brand", { r: 226, g: 0, b: 116 }, 3);
  await keeps("a yellow button keeps its color", "gold", { r: 255, g: 216, b: 20 }, 3);
  await keeps("a small dark button stands out on the black page", "ink", { r: 238, g: 238, b: 238 });
  const logo = (await look("mark")).face;
  check("light invert: a dark vector logo turns light", contrast(logo, black) > 9, show(logo));
  await isPhoto("a photo inside a web component", "shadowPhoto", "card");
  await reads("text inside a web component is light on black", "shadowText", true, "card");

  await page.eval("scrollTo(0, 0)");
  const moved = await page.eval("(() => { const r = document.getElementById('dock').getBoundingClientRect(); return { right: Math.round(innerWidth - r.right), bottom: Math.round(innerHeight - r.bottom), wide: document.documentElement.clientWidth - innerWidth } })()");
  check("light invert: a fixed child of a dark bar stays at the window corner", moved.bottom === 0 && moved.right <= Math.abs(moved.wide), JSON.stringify(moved));
  await sleep(150);
  const menu = await rect("barMenu"), menuFace = mode(pixels(await shot(), { x: menu.x + 100, y: menu.y + 20, width: 60, height: 30 }))?.c;
  check("light invert: a dark bar's menu stays above the page and dark", near(menuFace, { r: 38, g: 38, b: 38 }, 8), show(menuFace));

  await page.eval("document.body.classList.add('touched')");
  await sleep(400);
  const again = await rect("barMenu"), againFace = mode(pixels(await shot(), { x: again.x + 100, y: again.y + 20, width: 60, height: 30 }))?.c;
  check("light invert: the menu stays above the page after a recheck", near(againFace, { r: 38, g: 38, b: 38 }, 8), show(againFace));

  await page.eval("addLate()");
  await sleep(400);
  await reads("a dark section added later stays dark with light text", "lateText", true);
  await isPhoto("a photo added later", "latePhoto");

  await page.eval("document.getElementById('slow').classList.add('dim')");
  await sleep(1000);
  await keeps("a panel that fades to dark stays dark", "slow", { r: 16, g: 20, b: 24 });
  await page.eval("document.getElementById('slow').classList.remove('dim')");
  await sleep(1000);
  const slow = (await look("slow")).face;
  check("light invert: a panel that fades back to light turns dark", contrast(slow, black) < 1.6 && slow.b >= slow.r, show(slow));
  await reveal("photo");
  await page.eval("document.documentElement.classList.add('veiled')");
  await sleep(500);
  const veiled = await look("photo");
  check("light invert: a dimming layer darkens the page instead of whitening it", near(veiled.face, { r: 35, g: 52, b: 81 }, 10), show(veiled.face));
  await page.eval("document.documentElement.classList.remove('veiled')");
  await sleep(400);

  await page.eval("document.getElementById('dialog').showModal()");
  await sleep(300);
  await reads("a dialog above the page turns dark", "dialogText", true);
  await isPhoto("a photo inside a dialog", "dialogPhoto");
  await page.eval("document.getElementById('dialog').close()");

  await page.eval("document.documentElement.classList.add('night')");
  await sleep(700);
  await reads("a page that switches to its own dark theme stays dark", "copy", true);
  check("light invert: the switched page uses the dark page engine", !(await state()).light, JSON.stringify(await state()));
  await page.eval("document.documentElement.classList.remove('night')");
  await sleep(900);
  await reads("switching back to the light theme inverts again", "copy", true);
  check("light invert: the light theme uses invert again", (await state()).light, JSON.stringify(await state()));

  await page.go(url("light-invert-dark.html"));
  check("light invert: a dark page keeps the current engine", !(await state()).light, JSON.stringify(await state()));
  await reads("a dark page stays dark", "copy", true);
  await isPhoto("a photo on a dark page", "photo");

  await setSettings({ siteRules: { "127.0.0.1": "recolor" } });
  await page.go(url("light-invert.html"));
  check("light invert: full recolor on a site still wins", !(await state()).light, JSON.stringify(await state()));
  await setSettings({ siteRules: {}, lightInvert: false });
  await sleep(500);
  check("light invert: it is off unless chosen", !(await state()).light && (await state()).mode === "oled", JSON.stringify(await state()));
  await setSettings({ lightInvert: true });
  await sleep(500);
  check("light invert: turning it on applies without a reload", (await state()).light, JSON.stringify(await state()));
  await setSettings({ extensionEnabled: false });
  await sleep(500);
  const left = await page.eval(`(() => { const marked = '[data-oled-night-turn],[data-oled-night-raise],[data-oled-night-scrim]'; return { marks: document.querySelectorAll(marked).length + document.getElementById('card').shadowRoot.querySelectorAll(marked).length, styled: [...document.querySelectorAll('[style]')].filter(n => /--ol/.test(n.getAttribute('style'))).length, filter: getComputedStyle(document.documentElement).filter, helpers: document.querySelectorAll('[id^="oled-night"]').length }; })()`);
  check("light invert: turning OLED Night off restores the page", !left.marks && !left.styled && left.filter === "none" && !left.helpers, JSON.stringify(left));
  await setSettings({ extensionEnabled: true, lightInvert: false });
}
