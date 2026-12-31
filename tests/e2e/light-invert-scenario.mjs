import { contrast, mode, pixels, readPng, strongestInk } from "../audit/checks.mjs";

const PHOTO = { r: 60, g: 90, b: 140 }, black = { r: 0, g: 0, b: 0 };
const show = c => c ? `rgb(${c.r} ${c.g} ${c.b})` : "none";
const sleep = ms => new Promise(done => setTimeout(done, ms));
const hue = ({ r, g, b }) => { const max = Math.max(r, g, b), d = max - Math.min(r, g, b); if (!d) return -999; const h = max === r ? (g - b) / d : max === g ? 2 + (b - r) / d : 4 + (r - g) / d; return (h * 60 + 360) % 360; };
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
  const checkCodes = async engine => {
    await page.go(url("pattern-qr-code.html"));
    const image = await shot();
    for (const id of ["vector", "picture", "drawn"]) {
      const box = await rect(id);
      const cell = n => mode(pixels(image, { x: box.x + box.width * (n + .25) / 41, y: box.y + box.height * 3.25 / 41, width: box.width / 82, height: box.height / 82 })).c;
      const ink = cell(3), gap = cell(1);
      check(`${engine}: ${id} code has dark modules on a light face`, gap.r > ink.r && contrast(ink, gap) >= 7, `${show(ink)} on ${show(gap)}`);
    }
  };

  await setSettings({ lightInvert: true, siteRules: {} });
  await checkCodes("light invert");
  await page.go(url("pattern-header-art.html"));
  const lettering = await look("blue"), product = await look("photo");
  check("light invert: dark colored lettering is visible on black", lettering.ink.ratio >= 3 && lettering.ink.ink.b > lettering.ink.ink.r, JSON.stringify(lettering.ink));
  check("light invert: matching product pixels stay native", near(product.ink.ink, { r: 0, g: 53, b: 128 }, 3), JSON.stringify(product.ink));
  await reads("dense black lines in a transparent link icon stay visible", "dense");
  await page.go(url("oled-components.html"));
  const swatch = await look("black-swatch");
  check("light invert: a black product keeps its own color and a visible silhouette", swatch.ink.ratio >= 3 && near(swatch.ink.ink, { r: 32, g: 32, b: 32 }, 4), JSON.stringify(swatch.ink));
  await page.go(url("vivid-band-page.html"));
  await reads("text on an inherited vivid page background stays readable", "plainHeading");
  await keeps("a distinct vivid panel keeps its own color", "cardAddress", { r: 241, g: 160, b: 105 });
  await page.go(url("chatgpt-controls.html"));
  await reads("a fixed dark symbol remains legible on its own dark tile", "darkTile", true);
  await keeps("a symbol's blue tile retains its color", "blueTile", { r: 20, g: 99, b: 199 });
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
  await keeps("a button drawn over a photo that comes before it stays above it", "photoTool", { r: 255, g: 255, b: 255 }, 2);
  await reads("a card pulled up over a hero with a high inner layer stays above it", "overCard", true);
  await reads("the text of a hero that a card overlaps stays readable", "tallText", undefined);
  await keeps("a hero that a card overlaps keeps its color", "tallText", { r: 0, g: 102, b: 66 }, 3);
  check("light invert: the page is one steady layer, and fixed parts still hold to the window", await page.eval(`(() => { const box = document.createElement("div"); box.style.cssText = "position:fixed;top:7px;left:0;width:9px;height:9px"; document.body.append(box); scrollTo(0, 300); const top = box.getBoundingClientRect().top; box.remove(); return top === 7 && getComputedStyle(document.body).backfaceVisibility === "hidden"; })()`));
  await keeps("an icon that the page itself turns white stays white on a brand button", "whiteIcon", { r: 255, g: 255, b: 255 }, 3);
  await keeps("a button painted by a pseudo element keeps its brand color", "coated", { r: 36, g: 84, b: 143 }, 4);
  await reads("the label of a button painted by a pseudo element is readable", "coated");
  await reads("a dark label on a mid green badge stays readable", "coupon");
  await reads("a dark label over a yellow drawn shape stays readable", "burst");
  await keeps("a yellow drawn shape keeps its color", "burst", { r: 255, g: 220, b: 35 }, 6);
  await reads("a header with a white pseudo element over a photo turns dark", "coatText", true);
  await keeps("a black color choice stays black", "dotDark", { r: 34, g: 34, b: 34 }, 3);
  await keeps("a white color choice stays white", "dotPale", { r: 250, g: 250, b: 250 }, 3);
  await keeps("a brand plate drawn by a pseudo element is not covered by the menu beside it", "plateMark", { r: 221, g: 0, b: 0 }, 4);
  await reads("the menu beside a brand plate stays readable", "plateNav");
  await keeps("a brand plate wider than its white label keeps its color", "wideLabel", { r: 0, g: 75, b: 135 }, 4);
  await reads("a white label on a wider brand plate stays readable", "wideLabel");
  await keeps("a low bar in a deep brand color keeps its color", "darkBar", { r: 74, g: 10, b: 43 }, 4);
  await reads("text over a veil that lies behind the page stays visible", "veiled", true);
  await page.eval("(async () => { document.body.append(Object.assign(document.createElement('style'), { textContent: '#burst{letter-spacing:0}' })); await new Promise(done => setTimeout(done, 1500)); })()");
  await reads("a dark label over a yellow drawn shape stays readable after the page changes", "burst");
  await reads("a violet link stays readable", "violet", true);
  await keeps("a colorful vector illustration keeps its colors", "art", { r: 242, g: 163, b: 107 }, 3);
  await keeps("a brand button keeps its color", "brand", { r: 226, g: 0, b: 116 }, 3);
  await keeps("a yellow button keeps its color", "gold", { r: 255, g: 216, b: 20 }, 3);
  await keeps("a small dark button stands out on the black page", "ink", { r: 238, g: 238, b: 238 });
  const logo = (await look("mark")).face;
  check("light invert: a dark vector logo turns light", contrast(logo, black) > 9, show(logo));
  const blue = { r: 10, g: 102, b: 194 };
  await keeps("a brand icon keeps its real color", "brandIcon", blue, 4);
  await keeps("a brand icon drawn from a shared symbol keeps its real color", "usedIcon", blue, 4);
  await keeps("a colored logo image keeps its real color", "colorLogo", blue, 4);
  await keeps("the colored part of a two-tone logo keeps its real color", "wordColor", { r: 255, g: 153, b: 0 }, 4);
  for (const [label, id] of [["the black part of a two-tone logo", "wordInk"], ["a black icon", "plainIcon"]]) {
    const { face } = await look(id);
    check(`light invert: ${label} turns light`, contrast(face, black) > 9, show(face));
  }
  const navy = (await look("navyIcon")).face;
  check("light invert: a brand icon too dark for black is lightened in its own hue", contrast(navy, black) >= 3 && Math.abs(hue(navy) - 219) <= 6, `${show(navy)} hue ${hue(navy).toFixed(0)}`);
  const outline = (await look("outline")).ink.ink;
  check("light invert: a blue link stays the same blue hue", Math.abs(hue(outline) - 210) <= 6, `${show(outline)} hue ${outline ? hue(outline).toFixed(0) : "none"}`);
  const tint = (await look("tinted")).face;
  check("light invert: an off-white section turns neutral, not brown", Math.max(tint.r, tint.g, tint.b) - Math.min(tint.r, tint.g, tint.b) <= 3 && contrast(tint, black) < 1.3, show(tint));
  const inks = async id => { await reveal(id); const png = await shot(); return strongestInk(png, await rect(id), black) || { ratio: 0 }; };
  // Rounded corners are see-through, but the picture between them is a photo.
  await reveal("roundPhoto");
  const course = await rect("roundPhoto"), courseShot = await shot();
  const cell = (x, y) => mode(pixels(courseShot, { x: course.x + course.width * x - 5, y: course.y + course.height * y - 5, width: 10, height: 10 }))?.c;
  const [dusk, night] = [cell(3.5 / 8, 1.5 / 4), cell(4.5 / 8, 1.5 / 4)];
  check("light invert: a dark photo with rounded corners and logo in its name keeps its real colors", near(dusk, { r: 96, g: 12, b: 16 }, 9) && near(night, { r: 24, g: 36, b: 70 }, 9), `${show(dusk)} ${show(night)}`);
  for (const [label, id, least] of [["a black block logo", "blockLogo", 9], ["a navy logo image", "navyLogo", 3]]) {
    const { ink, ratio } = await inks(id);
    check(`light invert: ${label} can be seen on black`, ratio >= least, `${ratio.toFixed(2)}:1 ${show(ink)}`);
  }
  await reveal("lineIcon");
  const icon = await rect("lineIcon"), line = mode(pixels(await shot(), { x: icon.x + icon.width * .06, y: icon.y + icon.height * .2, width: icon.width * .05, height: icon.height * .4 }))?.c;
  check("light invert: the navy lines of a small picture icon can be seen on black", contrast(line, black) >= 4.5, show(line));
  for (const [id, where] of [["farIcon", ""], ["farHostIcon", " in a custom link element"]]) {
    await reveal(id);
    const far = await rect(id), farLine = mode(pixels(await shot(), { x: far.x + far.width * .08, y: far.y + far.height * .2, width: far.width * .04, height: far.height * .5 }))?.c;
    check(`light invert: a dark line icon from another site${where} can be seen on black`, contrast(farLine, black) >= 4.5, show(farLine));
  }
  for (const [id, label] of [["farPhoto", "a small rounded photo from another site"], ["farFace", "a small round photo from another site"]]) {
    await reveal(id);
    const box = await rect(id), face = mode(pixels(await shot(), { x: box.x + box.width * .3, y: box.y + box.height * .3, width: box.width * .4, height: box.height * .4 }))?.c;
    check(`light invert: ${label} in a link keeps its real colors`, near(face, PHOTO, 9), show(face));
  }
  await reads("a white link over a dark hero stays readable", "overLink", true);
  await keeps("a white icon over a dark hero stays white", "overIcon", { r: 255, g: 255, b: 255 });
  await reveal("chevron");
  const label = await rect("chevron"), arrow = mode(pixels(await shot(), { x: label.x + label.width - 16, y: label.y + 12, width: 10, height: 20 }))?.c;
  check("light invert: an arrow drawn after a white label over a dark hero stays white", near(arrow, { r: 255, g: 255, b: 255 }, 8), show(arrow));
  await keeps("a white button in a see-through header over a dark hero stays white", "overPill", { r: 255, g: 255, b: 255 });
  for (const [where, id] of [[" over another photo", "photoCard"], ["", "lonePhotoCard"]]) {
    await reads(`white text on a photo card${where} stays readable`, `${id}Text`);
    await isPhoto(`a photo card${where}`, id);
    await keeps(`a dark fade on a photo card${where} stays dark`, `${id}Fade`, black);
  }
  const wash = (await look("wash")).face;
  check("light invert: an off-white wash drawn by a pseudo element turns neutral", Math.max(wash.r, wash.g, wash.b) - Math.min(wash.r, wash.g, wash.b) <= 3, show(wash));
  await keeps("a small color swatch keeps its real color", "swatch", { r: 221, g: 160, b: 221 }, 4);
  await reads("dark text on a pale photo turns light on a dark photo", "paleText", true);
  await keeps("the colored part of a pale photo backdrop keeps its color", "paleRed", { r: 180, g: 50, b: 32 }, 6);
  await keeps("a brand button on a pale photo backdrop keeps its color", "paleButton", { r: 0, g: 103, b: 184 }, 4);
  await reads("text on a card filled by a pale photo turns light", "paleCardText", true);
  await reads("text on a pale background picture turns light", "paleBackText", true);
  await reads("text set straight on a pale background picture turns light", "paleOwn", true);
  const backIcon = (await look("paleBackIcon")).face;
  check("light invert: a black icon on a pale background picture turns light", contrast(backIcon, black) > 9, show(backIcon));
  await keeps("a brand button on a pale background picture keeps its color", "paleBackButton", { r: 0, g: 103, b: 184 }, 4);
  await keeps("a pale photo without text on it stays as it is", "palePlain", { r: 244, g: 241, b: 238 }, 3);
  // Tracing the backdrop needs the photo's pixels, so the exact colors arrive a moment after the page.
  await reveal("studioText");
  await sleep(1200);
  await reads("a strip that animates from blue to white turns dark", "animated", true);
  await reads("a dark title beside a long soft paragraph on a pale photo turns light", "paleMixText", true);
  await reads("dark text on a studio photo turns light", "studioText", true);
  await keeps("the backdrop of a studio photo turns black", "studioWall", black, 24);
  await keeps("a dark product on a pale backdrop keeps its color", "studioCard", { r: 24, g: 34, b: 92 }, 6);
  await keeps("white lettering on a dark product stays white", "studioLetter", { r: 250, g: 250, b: 252 }, 6);
  await keeps("a bright cheek on a pale backdrop keeps its color", "studioCheek", { r: 238, g: 196, b: 172 }, 6);
  await reads("dark text on a cropped photo turns light", "coverText", true);
  await keeps("white lettering in a cropped photo stays white", "coverLetter", { r: 250, g: 250, b: 252 }, 6);
  await keeps("a bright cheek in a cropped photo keeps its color", "coverCheek", { r: 238, g: 196, b: 172 }, 6);
  await page.eval(`(() => { document.getElementById("studioCover").parentElement.style.width = "560px"; return 1; })()`);
  await sleep(500);
  const resized = (await look("studioCover")).png, cover = await rect("studioCover");
  const letter = mode(pixels(resized, { x: cover.x + 192, y: cover.y + 156, width: 9, height: 48 }))?.c;
  check("light invert: lettering in a cropped photo stays white after a resize", near(letter, { r: 250, g: 250, b: 252 }, 6), show(letter));
  await reads("dark text on a busy light photo turns light", "busyText");
  const cheek = (await look("busyCheek")).face, jaw = (await look("busyJaw")).face, light = c => c.r + c.g + c.b;
  check("light invert: a face in a busy photo keeps its bright side brighter", light(cheek) > light(jaw) && cheek.r > cheek.b && contrast(cheek, { r: 255, g: 255, b: 255 }) >= 4.5, `${show(cheek)} beside ${show(jaw)}`);
  await page.eval(`(() => { document.getElementById("paleText").innerHTML = "<span>Changed savings text</span>"; document.getElementById("paleBackText").innerHTML = "<span>Changed card text</span>"; return 1; })()`);
  await sleep(500);
  await reads("changed text on a pale photo stays light", "paleText", true);
  await reads("changed text on a pale background picture stays light", "paleBackText", true);
  const promo = (await look("promo")).face, promoIcon = (await look("promoIcon")).face;
  check("light invert: an icon beside its label can be seen like the label", contrast(promoIcon, promo) >= 3, `${show(promoIcon)} on ${show(promo)}`);
  const promoText = strongestInk(await shot(), (box => ({ ...box, x: box.x + 60, width: 120 }))(await rect("promo")), promo);
  check("light invert: a colored label on a pale colored band stays readable", promoText?.ratio >= 4, `${promoText?.ratio.toFixed(2)}:1 ${show(promoText?.ink)} on ${show(promo)}`);
  const cream = (await look("cream")).face;
  check("light invert: a cream section does not turn brown", Math.max(cream.r, cream.g, cream.b) - Math.min(cream.r, cream.g, cream.b) <= 16, show(cream));
  await reads("a wide black button stands out on the black page", "wideButton", false);
  await keeps("a brand button that cannot take a filter keeps its color", "pinned", { r: 0, g: 103, b: 184 }, 4);
  await reads("its label stays readable", "pinned", false);
  await reads("text on an off-white section is light on black", "tintedText", true);
  await page.eval("document.getElementById('marks').classList.add('touched')");
  await sleep(400);
  await keeps("a brand icon keeps its real color after a recheck", "brandIcon", blue, 4);
  await page.eval("document.querySelector('#brandIcon path').setAttribute('style', 'fill: #c2410a')");
  await page.eval("document.getElementById('marks').classList.remove('touched')");
  await sleep(400);
  await keeps("a brand icon that changes color shows its new color", "brandIcon", { r: 194, g: 65, b: 10 }, 4);
  const edge = await shot(), bar = mode(pixels(edge, { x: edge.width - 8, y: 40, width: 6, height: edge.height - 80 }))?.c;
  check("light invert: the page scrollbar is dark", contrast(bar, black) < 3, show(bar));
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

  // The same rows must cost the same in one long list as in many short ones:
  // reading a row may not depend on how many rows stand beside it.
  await send("Performance.enable", {}, page.sessionId);
  const scriptTime = async () => (await send("Performance.getMetrics", {}, page.sessionId)).result.metrics.find(metric => metric.name === "ScriptDuration").value * 1000;
  const addRows = async lists => {
    await page.eval("(() => { const list = document.createElement('div'); list.id = 'list'; document.body.append(list); })()");
    await sleep(500);
    const before = await scriptTime();
    await page.eval(`(() => { const rows = "<div><p><b>x</b></p></div>".repeat(6000 / ${lists}); document.getElementById("list").innerHTML = ${lists} > 1 ? ("<section>" + rows + "</section>").repeat(${lists}) : rows; })()`);
    await sleep(800);
    const spent = await scriptTime() - before;
    await page.eval("document.getElementById('list').remove(); 1");
    await sleep(200);
    return spent;
  };
  const oneList = [], manyLists = [];
  for (let round = 0; round < 4; round++) { oneList.push(await addRows(1)); manyLists.push(await addRows(100)); }
  check("light invert: a long list costs no more to read than the same rows in short lists", Math.min(...oneList) < Math.min(...manyLists) * 1.8, `one list ${oneList.map(Math.round).join(" ")} ms, short lists ${manyLists.map(Math.round).join(" ")} ms`);

  // On a long page the whole-page reread is spaced out over seconds. A sheet
  // that changes the page's ground must not leave it wrong until then.
  const ground = await page.eval(`(async () => {
    const wait = ms => new Promise(done => setTimeout(done, ms)), list = document.createElement("div"), sheet = document.createElement("style");
    list.innerHTML = "<div><p><b>x</b></p></div>".repeat(6000);
    document.body.append(list, sheet);
    await wait(500);
    sheet.textContent = "body { background-color: #e6f0ff !important }";
    await wait(600);
    const begun = performance.now(), seen = [];
    sheet.textContent = "body { background-color: #f8f9fa !important }";
    while (performance.now() - begun < 5000) {
      const now = getComputedStyle(document.body).backgroundColor;
      if (seen.at(-1)?.[0] !== now) seen.push([now, Math.round(performance.now() - begun)]);
      await new Promise(requestAnimationFrame);
    }
    list.remove();
    sheet.remove();
    return seen;
  })()`);
  check("light invert: a new page ground doesn't wait for the paced reread of a long page", ground.length && ground.at(-1)[1] < 700 && ground.at(-1)[0] !== "rgb(248, 249, 250)", JSON.stringify(ground));

  await page.eval("const many = document.createElement('div'); many.id = 'many'; many.innerHTML = '<div><p><b>x</b></p></div>'.repeat(3000); document.body.append(many); window.ticks = 0; window.ticker = setInterval(() => { document.body.className = 'tick' + ticks++; }, 8); 1");
  await sleep(300);
  await page.eval(`(() => { document.getElementById("slot").insertAdjacentHTML("beforeend", '<button id="busy" class="btn" style="background:#e20074;color:#fff">Buy</button>'); return 1; })()`);
  await sleep(900);
  await keeps("a button added while the page keeps changing keeps its color", "busy", { r: 226, g: 0, b: 116 }, 4);

  // A reading spread over many frames may not show on the page meanwhile: a
  // half-read photo is a negative and half-read text loses its ink.
  const halfRead = await page.eval(`new Promise(done => {
    const seen = {}, added = document.createElement("div"); let frames = 0;
    for (const element of [...document.querySelectorAll('[data-oled-night-scrim]')].slice(0, 8)) if (element.localName !== "path" && !element.contains(document.getElementById("many"))) added.append(element.cloneNode(true));
    for (const element of added.querySelectorAll("[id]")) element.removeAttribute("id");
    document.body.append(added);
    const frame = () => {
      for (const element of document.querySelectorAll('[data-oled-night-turn="read"], [data-oled-night-scrim="read"]')) seen[element.localName] = (seen[element.localName] || 0) + 1;
      if (++frames % 6 === 0) {
        const photo = document.getElementById("latePhoto").cloneNode(), rows = document.createElement("div");
        photo.removeAttribute("id"); photo.removeAttribute("data-oled-night-turn");
        rows.innerHTML = "<div><p><b>x</b></p></div>".repeat(300);
        added.append(rows, photo);
      }
      if (frames < 150) requestAnimationFrame(frame); else { added.remove(); done(JSON.stringify(seen)); }
    };
    requestAnimationFrame(frame);
  })`);
  check("light invert: no photo or text shows half-read while a recheck runs", halfRead === "{}", halfRead);
  await page.eval("document.getElementById('copy').parentElement.style.backgroundColor = ''; document.styleSheets[0].insertRule('#under { background: #101418 !important }'); 1");
  await sleep(1200);
  await keeps("a full recheck finishes while the page keeps changing", "under", { r: 16, g: 20, b: 24 });
  await page.eval("clearInterval(ticker); document.getElementById('many').remove(); document.body.className = ''; document.styleSheets[0].deleteRule(0); document.body.classList.add('calm'); 1");
  await sleep(500);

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
  await page.eval(`(() => {
    const shade = document.createElement('div');
    shade.id = 'fixedShade';
    shade.style.cssText = 'position:fixed;inset:0;z-index:2147483645;background:rgba(0,0,0,.5)';
    document.body.append(shade);
  })()`);
  await sleep(500);
  const { face: dimmedPhoto } = await look("photo");
  const pageFilter = () => page.eval("getComputedStyle(document.documentElement).filter");
  check("light invert: a high fixed backdrop dims the photo without covering it", /#oled-night-flip["')]/.test(await pageFilter()) && dimmedPhoto.b > dimmedPhoto.r + 20 && dimmedPhoto.b < PHOTO.b, show(dimmedPhoto));
  await page.eval("document.getElementById('fixedShade').remove()");
  await sleep(350);
  check("light invert: closing a backdrop restores the fast page filter", (await pageFilter()).includes("oled-night-flip-page"));

  await reads("the text of a hero whose dark paint is a pseudo element stays readable", "nightText");
  await keeps("a hero whose dark paint is a pseudo element stays dark", "nightText", { r: 11, g: 31, b: 92 }, 4);
  await reads("a see-through picture of black words turns light", "inkWords", true);
  for (const shade of [".4", ".6"]) {
    await page.eval(`(() => { const box = document.getElementById("haze"); box.style.background = "rgba(0,0,0,${shade})"; box.showModal(); })()`);
    await sleep(900);
    await reads(`a card in a dialog that dims the page by ${shade} turns dark`, "hazeText", true);
    const haze = pixels((await look("hazeText")).png, { x: 700, y: 60, width: 200, height: 400 }), glare = haze.filter(({ r, g, b }) => r + g + b > 240).length / haze.length;
    check(`light invert: a dialog that dims the page by ${shade} does not whiten it`, glare < .1, glare.toFixed(2));
    await page.eval("document.getElementById('haze').close()");
  }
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

  await page.go(url("light-invert-pictures.html"));
  await sleep(2600);
  await reads("a page's own fixes for the recolored look stay off", "ready", true);
  check("light invert: a page is not told that it is recolored", !await page.eval("document.documentElement.hasAttribute('data-oled-night-root')"));
  for (const [id, label] of [["chip", "a small dark brand plate"], ["bar", "a dark brand bar"]]) {
    const { face } = await look(id);
    check(`light invert: ${label} keeps its brand color`, near(face, { r: 37, g: 99, b: 75 }, 22) && face.g > face.r + 40, show(face));
  }
  const trend = await look("trend");
  check("light invert: a dark brand line in a chart is easy to see on black", trend.ink.ratio >= 4.5 && trend.ink.ink.g > trend.ink.ink.r + 40, `${trend.ink.ratio.toFixed(2)}:1, ${show(trend.ink.ink)}`);
  const grain = async (label, id) => { const { face } = await look(id); check(`light invert: ${label} keeps its real colors`, near(face, PHOTO, 9), show(face)); };
  for (const [id, label] of [["button", "a picture button"], ["before", "a picture on a pseudo element"], ["generated", "a generated picture"], ["replaced", "an element replaced by a picture"], ["sets", "a picture from an image set"], ["thumb", "a small background picture"],
    ["photo2d", "a photo on a canvas"], ["scene3d", "a 3D scene"], ["worker", "a canvas drawn by a worker"], ["rare", "a 3D view that rests after it has loaded"], ["late", "a canvas that turns from blank into a picture"]]) await grain(label, id);
  for (const [id, label, x, y] of [["edged", "a picture border", 10, 10], ["model", "a product on a see-through canvas", 90, 50]]) {
    const { png } = await look(id), box = await rect(id), face = mode(pixels(png, { x: box.x + x, y: box.y + y, width: 40, height: 40 }))?.c;
    check(`light invert: ${label} keeps its real colors`, near(face, PHOTO, 9), show(face));
  }
  check("light invert: an emoji keeps its color", await page.eval(`document.getElementById("emoji").getAttribute("data-oled-night-turn")`) === "1");
  await keeps("the white ground of a shaded model stays white", "onWhite", { r: 255, g: 255, b: 255 }, 2);
  await reads("text that partly covers a pale canvas picture stays readable", "onWave", undefined);
  await reads("white text over a canvas photo stays readable", "caption");
  await reads("white text over a 3D scene stays readable", "glText");
  await keeps("a dark chart stays dark", "nightChart", { r: 16, g: 20, b: 24 }, 4);
  await reads("a chart on white turns dark", "chart", true);
  await reads("a chart without a background turns dark", "clearChart", true);
  await reads("copy around the pictures is light on black", "copy", true);

  await page.go(url("light-invert-scene.html"));
  await sleep(1500);
  const game = await shot(), street = mode(pixels(game, { x: 300, y: 300, width: 200, height: 120 }))?.c;
  check("light invert: a game that fills the window keeps its real colors", near(street, PHOTO, 9), show(street));
  check("light invert: no filter runs over a game that fills the window", await page.eval("getComputedStyle(document.documentElement).filter") === "none" && !(await state()).light, JSON.stringify(await state()));
  await reads("text over a game stays readable", "hud");
  check("light invert: white text over a game stays white", await page.eval(`getComputedStyle(document.getElementById("hud")).color`) === "rgb(255, 255, 255)", await page.eval(`getComputedStyle(document.getElementById("hud")).color`));

  // A filter on the page covers its videos too, and a copy-protected one may
  // then play black. Such a page keeps the current engine.
  await page.go(url("pattern-covered-video.html"));
  await sleep(300);
  check("light invert: ordinary video leaves the page inverted", (await state()).light, JSON.stringify(await state()));
  await page.eval(`document.getElementById("protected").dispatchEvent(new Event("loadedmetadata"))`);
  await sleep(600);
  check("light invert: no page filter runs over a protected video", await page.eval("getComputedStyle(document.documentElement).filter") === "none" && !(await state()).light, JSON.stringify(await state()));
  check("light invert: no filter runs on the protected video", await page.eval(`getComputedStyle(document.getElementById("protected")).filter`) === "none", await page.eval(`getComputedStyle(document.getElementById("protected")).filter`));
  check("light invert: a page with a protected video is still dark", await page.eval("getComputedStyle(document.body).backgroundColor") === "rgb(0, 0, 0)", await page.eval("getComputedStyle(document.body).backgroundColor"));

  // A form hands out its fields under their names, so a field named "id" or
  // "children" hides the form's own. One such form used to end the reading.
  await page.go(url("pattern-shadowing-fields.html"));
  const settled = async (label, late) => {
    const [text, photo, field] = late ? ["lateText", "latePhoto", "lateInForm"] : ["storyText", "storyPhoto", "inForm"];
    await reads(`copy in a form with shadowing field names (${label})`, field, true);
    await isPhoto(`a photo in a dark section beside that form (${label})`, photo);
    await reads(`copy in that dark section (${label})`, text, true);
    const waiting = await page.eval("document.querySelectorAll('[data-oled-night-turn=read]').length");
    check(`light invert: no picture is left half read (${label})`, waiting === 0, `${waiting} left`);
  };
  await isPhoto("a photo above a form with shadowing field names", "plain");
  await settled("at load");
  await page.eval("dispatchEvent(new Event('add-late'))");
  await sleep(900);
  await settled("added later", true);
  await setSettings({ lightInvert: false });
  await sleep(500);
  await reads("with invert off, copy in a form with shadowing field names", "lateInForm", true);
  await isPhoto("with invert off, a photo beside that form", "latePhoto");
  await setSettings({ lightInvert: true });

  // The hero stays blank until its script draws, well after the menu is read.
  await page.go(url("pattern-canvas-hero.html"));
  await sleep(2500);
  await reads("a see-through menu over a hero drawn late on a canvas", "menuOne", true);
  await reads("another label of that menu", "menuTwo", true);
  await reads("copy below that hero", "copy", true);

  // Our filter lifts the photo, so the shade before it must come along, and
  // so must the words after it.
  await page.go(url("pattern-photo-shade.html"));
  await sleep(1200);
  for (const [name, label] of [["wrapped", "a shade in a wrapper before its photo"], ["plain", "a shade right before its photo"]]) {
    const spot = (await look(`${name}Spot`)).face;
    check(`light invert: ${label} still darkens it`, near(spot, black, 12), show(spot));
    await reads(`words after ${label}`, `${name}Words`, true);
  }
  await reads("a caption in a zero-height wrapper before its photo", "offer");
  check("light invert: the caption receives clicks above its photo", await page.eval(`(() => {
    const offer = document.getElementById("offer"), box = offer.getBoundingClientRect();
    return document.elementFromPoint(box.left + 12, box.top + 12) === offer;
  })()`));
  await reads("copy below those photos", "copy", true);

  await page.go(url("pattern-overlapping-flow.html"));
  await reads("an in-flow link pulled over a gradient stays readable", "story", true);
  await reads("the uncovered part of the gradient keeps readable text", "bannerText");
  await reads("an in-flow link pulled over a solid section stays readable", "collection", true);
  await reads("a panel overlapping a wrapped background picture stays readable", "topic", true);
  await keeps("the uncovered photo keeps its color", "scene", { r: 11, g: 99, b: 136 }, 14);
  check("light invert: the overlapping link receives clicks", await page.eval(`(() => {
    return ["story", "topic"].every(id => {
      const link = document.getElementById(id), box = link.getBoundingClientRect();
      return document.elementFromPoint(box.left + 10, box.top + box.height / 2) === link;
    });
  })()`));
  await reads("a heading above a fixed bar with a shadow stays readable", "more", true);
  const transparentShadow = () => page.eval('getComputedStyle(document.documentElement).filter === \'url("#oled-night-flip")\'');
  check("light invert: a wide floating shadow preserves transparency", await transparentShadow());
  await page.eval('document.querySelector("footer").style.cssText = "background:white;color:#121212"');
  await sleep(350);
  check("light invert: a pale bar also preserves the transparency of its shadow", await transparentShadow());
  await page.eval(`{
    const host = document.createElement("div");
    host.id = "notice";
    host.attachShadow({ mode: "open" }).innerHTML = '<div style="position:fixed;width:320px;height:90px;top:0;background:white;box-shadow:0 8px 30px #0006">Updates</div>';
    document.querySelector("footer").replaceWith(host);
  }`);
  await sleep(350);
  check("light invert: a small fixed notice in a shadow root also preserves transparency", await transparentShadow());
  await page.eval('document.getElementById("notice").remove()');
  await sleep(150);
  check("light invert: closing the last notice restores the page filter", !(await transparentShadow()));

  await page.go(url("pattern-colored-layers.html"));
  await sleep(1200);
  await reads("words over a small brand-colored layer", "bar");
  await reads("words over a colored layer that holds pictures", "decorated");
  await reads("words placed over a colored drawing", "badgeText");
  await reads("a label over a small photo that fills it", "chip");
  await reads("a dark label over a small tinted photo that fills it", "tint");
  await reads("words over a pale layer on a colored section", "pale");
  await reads("words over a photo layer", "overPhoto");
  await reads("a heading on a dark gradient with one light end", "fade");
  await reads("a heading painted with a pale gradient in a dark section", "clipped");
  await reads("a label placed over a white field in a dark section", "fieldLabel");
  await reads("a vivid label on a small near-black button", "neonText");
  await reads("a clock over a video's own dark shade", "clock");
  await reads("words on the visible half of an oversized gradient", "slide");
  await reads("a dark heading beside a faint corner glow", "corner", true);
  await reads("words on a see-through bar that blurs a dark section", "glassText");
  // The photo and its shade are uneven, so the letters are the most common color.
  await keeps("a clock over a photo, inside a wrapper with no height, stays white", "timer", { r: 255, g: 255, b: 255 });
  await reads("copy below those layers", "copy", true);

  await page.go(url("pattern-photo-behind.html"));
  await sleep(1200);
  await reads("a dark heading over a pale photo that a header draws behind the page", "headline", true);
  await reads("a dark line over a pale photo in a wrapper behind the page", "line", true);
  await page.eval(`(() => {
    const wrap = document.getElementById("wall").parentElement;
    wrap.style.opacity = "0";
    wrap.classList.add("hidden-image");
  })()`);
  await sleep(500);
  await page.eval(`(() => {
    const wrap = document.getElementById("wall").parentElement;
    wrap.style.transition = "opacity 140ms linear 400ms";
    wrap.style.opacity = "1";
    wrap.classList.remove("hidden-image");
  })()`);
  await sleep(1150);
  await reads("text stays visible after its image fades in from fully transparent", "line", true);
  await reads("white words over a dark photo behind the page", "white", true);
  await reads("a word over a plain white picture that stands in for a photo", "stand", true);

  await page.go(url("pattern-fading-bar.html"));
  await sleep(1200);
  await reads("a link on a solid bar", "first", true);
  await reads("a link on a black bar with a gradient and a layer placed outside it", "faded", true);
  await reads("a link in the layer placed outside that bar", "dropped", true);
  await page.eval("document.getElementById('bar').classList.remove('solid')");
  await sleep(1200);
  await reads("a link that faded to white as its bar turned see-through", "first", true);
  await page.eval("document.getElementById('bar').classList.add('solid')");
  await sleep(1200);
  await reads("a link that faded back to dark on the solid bar", "first", true);
  await reads("copy below bars that change", "after", true);

  await page.go(url("pattern-drawn-lines.html"));
  await sleep(1200);
  for (const [id, label] of [["below", "a line drawn below it"], ["upward", "a line drawn upward"], ["share", "a line in a share of it"], ["filled", "a gradient fill"]])
    await reads(`a link with ${label}`, id, id === "filled" ? undefined : true);
  const sized = (await look("spot")).face;
  check("light invert: a background photo sized in pixels keeps its colors", near(sized, PHOTO, 12), show(sized));
  await reads("words over a background photo sized in pixels", "sizedWords");
  await reads("copy below that photo", "copy", true);

  await page.go(url("pattern-photo-panels.html"));
  await reads("a choice on a light panel over a photo", "choice", true);
  await reads("copy on a light panel over a photo", "note", true);
  const drawn = (await look("icon")).face;
  check("light invert: a dark icon on a light panel over a photo shows", contrast(drawn, black) > 4.5, show(drawn));
  await reads("a dark button on a light panel over a photo", "search");
  await reads("the same button on a plain light panel", "plainSearch");
  await isPhoto("the clear part of a photo card with a dark fade", "fadeTop");
  await reads("white text on a photo card with a dark fade", "fadeText", undefined);
  const shaded = (await look("shadeTop")).face;
  check("light invert: a photo card under a dark shade stays shaded", near(shaded, { r: 30, g: 45, b: 70 }, 4), show(shaded));
  await reads("white text on a shaded photo card", "shadeText", undefined);
  await keeps("a photo panel that holds a hidden layer placed against its dialog keeps its real colors", "side", PHOTO);
  await reads("copy beside that photo panel", "offer", true);
  await keeps("a photo panel with copy and a hidden layer keeps its real colors", "sideTop", PHOTO);
  await reads("white text on that photo panel", "sideText", undefined);
  await reads("dark text on a small picture that fills its label", "chip", undefined);
  await reads("dark text on a one-line picture label", "slimChip", undefined);
  await reads("dark text on a small label whose picture only underlines it", "underlined", undefined);
  await reads("dark text laid over a pale background photo in another layer", "bannerText", undefined);
  await reads("a menu beside a page mask that is hidden", "menuText", true);
  // Ad code builds a block here and then moves it into a frame. A block moved
  // to another document must not stop what else is new from being read.
  const besideMoved = name => `(async () => {
    const frame = document.createElement("iframe"); document.body.append(frame);
    const make = name => { const box = document.createElement("div"); const image = document.createElement("img"); image.src = getComputedStyle(document.querySelector(".side")).backgroundImage.match(/url\\("([^"]+)"\\)/)[1]; image.style.cssText = "display:block;width:200px;height:120px"; image.id = name; box.append(image); return box; };
    const moved = document.createElement("div"); moved.textContent = "Moved"; document.body.append(moved);
    await new Promise(done => queueMicrotask(done));
    if (${JSON.stringify(name)} === "movedOut") frame.contentDocument.body.append(moved);
    else {
      const host = frame.contentDocument.createElement("div"); host.attachShadow({ mode: "open" }).append(moved);
      document.body.append(host);
    }
    document.body.append(make(${JSON.stringify(name)}));
  })()`;
  for (const name of ["movedOut", "movedIn"]) {
    await page.eval(besideMoved(name));
    await sleep(700);
    await isPhoto(name === "movedOut" ? "a photo added while a block moves into a frame" : "a photo added beside a block built inside a frame", name);
  }

  await page.eval(`(() => {
    const host = document.createElement("div"); document.body.append(host);
    const panel = document.createElement("div"); panel.id = "plainHost"; panel.style.cssText = "width:240px;height:120px;background:#0f1517;padding:20px";
    const image = new Image(200, 120); image.id = "plainHostPhoto"; image.src = getComputedStyle(document.querySelector(".side")).backgroundImage.match(/url\\("([^"]+)"\\)/)[1];
    panel.append(image); host.attachShadow({ mode: "open" }).append(panel); host.id = "plainHostBox";
  })()`);
  await sleep(700);
  await isPhoto("a photo on a dark panel in an ordinary element's shadow root", "plainHostPhoto", "plainHostBox");
  // A drawing's colors are unknown until it has loaded, and a busy page is read
  // less often. It must be right as soon as it shows, in a shadow root too.
  const late = await page.eval(`(async () => {
    const host = document.createElement("div"); document.body.append(host);
    const inside = host.attachShadow({ mode: "open" });
    const logos = [document.body, inside].map((parent, i) => { const logo = new Image(160, 60); logo.alt = "Logo"; logo.src = "/late-logo.svg?" + i; parent.append(logo); return logo; });
    const churn = setInterval(() => { const block = document.createElement("div"); block.innerHTML = "<p><span>Row</span><b>Row</b></p>".repeat(700); document.body.append(block); setTimeout(() => block.remove(), 400); }, 120);
    const shown = await Promise.all(logos.map(logo => new Promise(done => logo.addEventListener("load", () => requestAnimationFrame(() => requestAnimationFrame(() => done(logo.getAttribute("data-oled-night-turn"))))))));
    clearInterval(churn);
    return shown;
  })()`);
  check("light invert: a colored logo that loads late on a busy page never shows as a negative", late[0] === "1", late.join());
  check("light invert: a colored logo that loads late in a shadow root never shows as a negative", late[1] === "1", late.join());

  // Counts frames, not end states: a photo that turns negative for a moment is
  // what people see. The page is long, so its rechecks span many frames.
  const added = await page.eval(`(async () => {
    const frame = () => new Promise(done => requestAnimationFrame(done));
    const negative = image => { let flips = 0; for (let e = image; e; e = e.parentElement) flips += (getComputedStyle(e).filter.match(/#oled-night-(?:flip|restore)/g) || []).length; return flips % 2 === 1; };
    const source = getComputedStyle(document.querySelector(".side")).backgroundImage.match(/url\\("([^"]+)"\\)/)[1];
    const dark = document.createElement("div"); dark.style.cssText = "background:#101418;width:1000px;padding:30px;color:#fff"; dark.innerHTML = "<p>Dark menu</p><div style='background:#fff;color:#111;padding:30px;width:800px'><p>Light sheet</p></div>"; document.body.append(dark);
    await new Promise(done => setTimeout(done, 1500));
    const sheet = dark.querySelector("div"), images = []; let bad = 0;
    // Busy work first, so the reading that follows is put off for a while.
    for (let i = 0; i < 6; i++) { const rows = document.createElement("div"); rows.innerHTML = "<p><span>Row</span><b>Row</b></p>".repeat(1500); document.body.append(rows); await frame(); await frame(); await frame();
      const card = document.createElement("article"); card.innerHTML = "<div><p>Card</p></div>"; const image = new Image(60, 40); image.src = source; card.firstChild.append(image); sheet.append(card); images.push(image);
      for (const end = performance.now() + 500; performance.now() < end;) { await frame(); bad += images.some(image => image.complete && negative(image)) ? 1 : 0; } rows.remove(); }
    const turns = [dark, sheet].map(element => element.getAttribute("data-oled-night-turn")), last = images.filter(negative).length; dark.remove();
    return { bad, last, turns };
  })()`);
  check("light invert: a photo added to a part that is already set shows right from its first frame", added.turns.join() === "1,2" && added.bad <= 6 && added.last === 0, JSON.stringify(added));

  const turning = await page.eval(`(async () => {
    const frame = () => new Promise(done => requestAnimationFrame(done));
    const rows = document.createElement("div"); rows.innerHTML = "<p><span>Row</span><b>Row</b></p>".repeat(9000); document.body.append(rows);
    const section = document.createElement("section"); section.className = "turningSection"; section.style.cssText = "width:1000px;padding:20px"; section.innerHTML = "<i></i>".repeat(200); document.body.append(section);
    const source = getComputedStyle(document.querySelector(".side")).backgroundImage.match(/url\\("([^"]+)"\\)/)[1];
    const negative = image => { let flips = 0; for (let e = image; e; e = e.parentElement) flips += (getComputedStyle(e).filter.match(/#oled-night-(?:flip|restore)/g) || []).length; return flips % 2 === 1; };
    const add = () => { const image = new Image(60, 40); image.src = source; section.append(image); return image; };
    const images = [add(), add()]; await new Promise(done => setTimeout(done, 1500));
    const sheet = document.createElement("style"), turns = []; let bad = 0, frames = 0;
    for (const color of ["#101418", "#ffffff", "#101418"]) {
      sheet.textContent = ".turningSection{background:" + color + "}"; document.head.append(sheet);
      const before = section.getAttribute("data-oled-night-turn");
      for (let end = performance.now() + 6000; performance.now() < end; frames++) { if (frames % 4 === 0 && images.length < 400) images.push(add()); await frame(); bad += images.filter(image => image.complete && negative(image)).length ? 1 : 0; const now = section.getAttribute("data-oled-night-turn") + "/" + images[0].getAttribute("data-oled-night-turn"); if (turns.at(-1) !== now) turns.push(now); if (end > performance.now() + 700 && section.getAttribute("data-oled-night-turn") !== before) end = performance.now() + 600; }
    }
    const last = images.filter(negative).length;
    const logo = new Image(160, 60); logo.alt = "Logo"; logo.src = "/late-logo.svg?waiting"; section.replaceWith(logo); let waiting = 0;
    while (!logo.complete) { await frame(); waiting += negative(logo) ? 1 : 0; }
    rows.remove(); sheet.remove(); logo.remove();
    return { bad, frames, last, waiting, turns };
  })()`);
  check("light invert: photos stay right in every frame while the section around them is reread", turning.frames > 30 && turning.bad === 0 && turning.last === 0, JSON.stringify(turning));
  check("light invert: a logo that is still loading is never set to show as a negative", turning.waiting === 0, JSON.stringify(turning));

  await page.go(url("light-invert-short.html"));
  const short = await shot(), below = mode(pixels(short, { x: 40, y: short.height - 60, width: 200, height: 40 }))?.c;
  check("light invert: a short page is dark all the way down", near(below, black, 4), show(below));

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
  // Our loading cover is black. A page that fades its own background would fade
  // from that black, which the page filter shows as white.
  const { identifier } = (await send("Page.addScriptToEvaluateOnNewDocument", { source: `(() => {
    const seen = window.groundsSeen = [];
    const watch = () => { if (document.body && document.documentElement.hasAttribute("data-oled-night-light-invert")) { const now = getComputedStyle(document.body).backgroundColor; if (seen.at(-1) !== now) seen.push(now); } requestAnimationFrame(watch); };
    watch();
  })()` }, page.sessionId)).result;
  await page.go(url("navy-brand-cart.html"));
  await sleep(1000);
  const grounds = await page.eval("window.groundsSeen");
  await send("Page.removeScriptToEvaluateOnNewDocument", { identifier }, page.sessionId);
  check("light invert: a page that fades its background never flashes white while it loads", grounds.length === 1, `${grounds.length} colors, first ${grounds[0]}`);
  await page.go(url("pattern-toolbar-ink.html"));
  await sleep(1000);
  const cut = await page.eval("document.getElementById('cutout').getAttribute('data-oled-night-turn')");
  check("light invert: a blank picture whose dark ground is cut into an icon turns light", cut === null || cut === "0", String(cut));
  await page.go(url("light-invert-short.html"));
  await setSettings({ appearance: "soft" });
  await sleep(500);
  const soft = await shot(), softGround = mode(pixels(soft, { x: 40, y: soft.height - 60, width: 200, height: 40 }))?.c;
  check("light invert: Soft Dark still gives a soft dark page, not a black one", near(softGround, { r: 16, g: 16, b: 20 }, 2), show(softGround));
  await setSettings({ appearance: "oled" });
  await sleep(500);
  check("light invert: leaving Soft Dark inverts the page again", (await state()).light, JSON.stringify(await state()));
  await page.go(url("light-invert.html"));
  await setSettings({ extensionEnabled: false });
  await sleep(500);
  const left = await page.eval(`(() => { const marked = '[data-oled-night-turn],[data-oled-night-raise],[data-oled-night-scrim]'; return { marks: document.querySelectorAll(marked).length + document.getElementById('card').shadowRoot.querySelectorAll(marked).length, styled: [...document.querySelectorAll('[style]')].filter(n => /--ol/.test(n.getAttribute('style'))).length, filter: getComputedStyle(document.documentElement).filter, helpers: document.querySelectorAll('[id^="oled-night"]').length }; })()`);
  check("light invert: turning OLED Night off restores the page", !left.marks && !left.styled && left.filter === "none" && !left.helpers, JSON.stringify(left));
  await setSettings({ extensionEnabled: true, lightInvert: false });
  await checkCodes("recolor");
}
