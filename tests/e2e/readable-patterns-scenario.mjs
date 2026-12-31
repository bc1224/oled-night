import { contrast, mode, pixels, readPng, ringBackdrop, strongestInk, topInk } from "../audit/checks.mjs";

const black = { r: 0, g: 0, b: 0 }, show = c => c ? `rgb(${c.r} ${c.g} ${c.b})` : "none";
const sleep = ms => new Promise(done => setTimeout(done, ms));

export async function readablePatternsScenario({ send, page, site, check }) {
  const shot = async () => readPng(Buffer.from((await send("Page.captureScreenshot", { format: "png" }, page.sessionId)).result.data, "base64"));
  const rect = id => page.eval(`(() => { const r = document.getElementById(${JSON.stringify(id)}).getBoundingClientRect(), d = devicePixelRatio; return { x: r.x * d, y: r.y * d, width: r.width * d, height: r.height * d } })()`);
  const inset = (r, by) => ({ x: r.x + by, y: r.y + by, width: r.width - by * 2, height: r.height - by * 2 });
  const read = (png, r) => { const face = mode(pixels(png, r))?.c; return { face, ink: strongestInk(png, r, face) }; };
  const readable = async (label, id, by = 0) => {
    const png = await shot(), { face, ink } = read(png, inset(await rect(id), by));
    check(`${label}: ${id} is readable`, ink.ratio >= 4.5, `${ink.ratio.toFixed(2)}:1, ${show(ink.ink)} on ${show(face)}`);
    return face;
  };

  await page.go(site("127.0.0.1", "pattern-photo-panels.html"));
  await page.eval("document.getElementById('underlined').scrollIntoView({block:'center', behavior:'instant'})");
  await sleep(250);
  const labels = await page.eval(`document.fonts.ready.then(() => ["underlined", "chip"].map(id => {
    const range = document.createRange(), node = document.getElementById(id), d = devicePixelRatio;
    range.selectNodeContents(node);
    const r = range.getBoundingClientRect(), label = node.getBoundingClientRect();
    const top = Math.max(r.top, label.top + 4), bottom = Math.min(r.bottom, label.bottom - 4);
    return { id, x: r.left * d, y: top * d, width: r.width * d, height: (bottom - top) * d };
  }))`);
  const panels = await shot();
  for (const box of labels) {
    const ink = topInk(panels, box);
    check(`background images: ${box.id} is readable`, ink?.ratio >= 4.5, ink ? `${ink.ratio.toFixed(2)}:1 on ${show(ink.face)}` : "no text pixels");
  }
  await page.go(site("127.0.0.1", "pattern-photo-backdrops.html"));
  for (const id of ["empty", "missing", "cover", "repeatCover", "tile", "strip"]) await readable("background images", id);
  await page.eval("Object.assign(document.getElementById('lateBox').style, { backgroundImage: 'url(photo-light.png?late)', backgroundSize: 'cover' })");
  await sleep(700);
  await readable("background images", "late");
  const strip = read(await shot(), await rect("strip")).face;
  check("background images: a flat pale strip becomes a dark surface", contrast(strip, black) < 1.6, show(strip));

  const standsOut = async (label, id) => {
    const png = await shot(), box = await rect(id), { face, ink } = read(png, inset(box, 4)), around = ringBackdrop(png, box);
    check(`${label}: ${id} keeps its shape and label`, contrast(face, around) >= 3 && ink.ratio >= 4.5, `face ${show(face)} around ${show(around)}, label ${ink.ratio.toFixed(2)}:1`);
  };
  await page.go(site("127.0.0.1", "pattern-distinct-buttons.html"));
  for (const id of ["lightLink", "innerFace", "nestedInk", "tall", "navWide"]) await standsOut("distinct buttons", id);
  await readable("distinct buttons", "icon");
  await readable("distinct buttons", "outlineIcon");
  const quiet = read(await shot(), inset(await rect("sameAsPage"), 4)).face;
  check("distinct buttons: a button that matched its page stays dark", contrast(quiet, black) < 1.6, show(quiet));
  await page.go(site("127.0.0.1", "pattern-distinct-buttons-dark.html"));
  for (const id of ["lightLink", "innerFace"]) await standsOut("distinct buttons on a dark page", id);
  await page.eval("document.getElementById('lightLink').focus()");
  await sleep(400);
  await standsOut("distinct buttons on a dark page, focused", "lightLink");
  await page.eval("document.activeElement.blur()");
  await sleep(200);
  await readable("distinct buttons on a dark page", "icon");
  const card = read(await shot(), inset(await rect("card"), 4)).face;
  check("distinct buttons: a light card on a dark page still darkens", contrast(card, black) < 1.6, show(card));

  await send("DOM.enable", {}, page.sessionId);
  await send("CSS.enable", {}, page.sessionId);
  const ids = ["onPhoto", "clearOnPhoto", "plain", "shaded", "shelled"];
  for (const file of ["pattern-autofilled-fields.html", "pattern-autofilled-fields-dark.html"]) {
    const label = file.includes("dark") ? "autofilled field on a dark page" : "autofilled field";
    await page.go(site("127.0.0.1", file));
    const root = (await send("DOM.getDocument", { depth: 0 }, page.sessionId)).result.root.nodeId, nodes = [];
    const force = states => Promise.all(nodes.map(nodeId => send("CSS.forcePseudoState", { nodeId, forcedPseudoClasses: states }, page.sessionId)));
    const announce = async () => { await page.eval("for (const field of document.querySelectorAll('input')) for (const type of ['input', 'change']) field.dispatchEvent(new Event(type, { bubbles: true }))"); await sleep(700); };
    for (const id of ids) nodes.push((await send("DOM.querySelector", { nodeId: root, selector: "#" + id }, page.sessionId)).result.nodeId);
    await page.eval("for (const field of document.querySelectorAll('input')) field.value = 'MEMBER NAME SAMPLE 27'");
    await announce();
    const before = {};
    for (const id of ids) before[id] = await readable(`${label} before filling`, id, 5);
    await force(["autofill"]);
    await announce();
    for (const id of ids) await readable(`${label} once filled`, id, 5);
    await page.eval("for (const field of document.querySelectorAll('input')) { field.setAttribute('aria-invalid', 'true'); field.style.borderColor = 'red' }");
    await announce();
    for (const id of ids) await readable(`${label} marked invalid`, id, 5);
    await force([]);
    await announce();
    for (const id of ids) {
      const after = await readable(`${label} after the fill clears`, id, 5);
      check(`${label}: ${id} returns to its earlier surface`, contrast(after, before[id]) < 1.1, `${show(before[id])} then ${show(after)}`);
    }
  }
  await send("CSS.disable", {}, page.sessionId);
  await send("DOM.disable", {}, page.sessionId);
}
