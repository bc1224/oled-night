export async function vividBandScenario() {
  const ids = ["navTeamText", "navBookText", "navStoryText", "cardHeading", "cardStrong", "cardAddress", "cardHours", "cardPhone", "cardBook"];
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  const channels = value => (String(value).match(/[\d.]+/g) || []).map(Number);
  const lum = value => {
    const [r, g, b] = channels(value).slice(0, 3).map(v => v / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
    return .2126 * r + .7152 * g + .0722 * b;
  };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
  const opaque = value => { const parts = channels(value); return /^rgba?\(/.test(value) && parts.length >= 3 && (parts.length < 4 || parts[3] >= .5); };
  const line = style => style.backgroundSize.split(",").every(size => size.trim().split(/\s+/).some(part => /^0(?:\.0+)?(?:px|%)?$/.test(part) || (/px$/.test(part) && parseFloat(part) <= 4)));
  const paints = style => {
    const image = style.backgroundImage !== "none" && !/url\(/.test(style.backgroundImage) && !line(style) ? (style.backgroundImage.match(/rgba?\([^)]*\)/g) || []).filter(opaque) : [];
    return opaque(style.backgroundColor) ? [...image, style.backgroundColor] : image;
  };
  const probe = list => list.map(id => {
    const element = document.getElementById(id);
    if (!element) return { id, ratio: 0 };
    const ink = getComputedStyle(element).color;
    let backdrop = [];
    for (let node = element; node && !backdrop.length; node = node.parentElement) backdrop = paints(getComputedStyle(node));
    return { id, ink, backdrop: backdrop.join(" "), ratio: backdrop.length ? Math.round(Math.min(...backdrop.map(paint => ratio(ink, paint))) * 100) / 100 : 0 };
  });
  const readable = (results, floor = 4.5) => ({ ok: results.every(r => r.ratio >= floor), detail: JSON.stringify(results.filter(r => r.ratio < floor)) });
  const cross = async (from, to) => {
    const event = (target, type, Kind, relatedTarget) => target.dispatchEvent(new Kind(type, { bubbles: true, composed: true, relatedTarget }));
    event(from, "pointerout", PointerEvent, to); event(from, "mouseout", MouseEvent, to);
    event(to, "pointerover", PointerEvent, from); event(to, "mouseover", MouseEvent, from);
    await pause(120);
  };
  const route = ["headerTop", "navTeamText", "headerTop", "navBookText", "headerTop", "navStoryText", "cardPad", "cardHeading", "cardStrong", "cardAddress", "cardHours", "cardPhone", "plain"];
  const checks = [];
  const card = document.getElementById("card"), header = document.getElementById("header");
  checks.push({ name: "Vivid band: the full-width brand sections keep their color", ok: getComputedStyle(card).backgroundColor === "rgb(241, 160, 105)" && getComputedStyle(header).backgroundColor === "rgb(241, 160, 105)", detail: getComputedStyle(card).backgroundColor + " " + getComputedStyle(header).backgroundColor });
  checks.push({ name: "Vivid band: text and nav links on the band reach 4.5:1 after load", ...readable(probe(ids)) });
  const logo = document.getElementById("logo");
  checks.push({ name: "Vivid band: a dark logo on the band keeps its own pixels", ok: getComputedStyle(logo).filter === "none", detail: getComputedStyle(logo).filter });
  const chevron = getComputedStyle(document.getElementById("chevronPath")).stroke;
  checks.push({ name: "Vivid band: a nav chevron on the band reaches 3:1", ok: ratio(chevron, getComputedStyle(header).backgroundColor) >= 3, detail: chevron });
  checks.push({ name: "Vivid band: text in a section without its own paint turns light on black", ...readable(probe(["plainHeading", "plainText"])) });
  let from = document.getElementById("plain");
  for (const id of route) { const to = document.getElementById(id); await cross(from, to); from = to; }
  await pause(700);
  checks.push({ name: "Vivid band: text and nav links on the band stay readable after the pointer passes over them", ...readable(probe(ids)) });
  const inserted = document.createElement("p");
  inserted.id = "cardInserted";
  inserted.textContent = "Walk-ins welcome on weekdays";
  document.getElementById("cardText").append(inserted);
  await pause(700);
  checks.push({ name: "Vivid band: text added to the band later is readable", ...readable(probe(["cardInserted", ...ids])) });
  card.classList.add("card--loaded");
  await pause(700);
  checks.push({ name: "Vivid band: text stays readable after the band changes class", ...readable(probe(["cardInserted", ...ids])) });
  checks.push({ name: "Vivid band: the light neutral section is still readable", ...readable(probe(["faqText"])) });
  return checks;
}

export function vividBandRestored() {
  const css = (id, prop) => getComputedStyle(document.getElementById(id))[prop];
  const detail = { card: css("card", "backgroundColor"), heading: css("cardHeading", "color"), nav: css("navTeamText", "color"), plain: css("plainText", "color"), logo: css("logo", "filter"), body: getComputedStyle(document.body).backgroundColor };
  return { name: "Vivid band: disable restores authored colors", ok: detail.card === "rgb(241, 160, 105)" && detail.heading === "rgb(22, 21, 20)" && detail.nav === "rgb(0, 0, 0)" && detail.plain === "rgb(22, 21, 20)" && detail.logo === "none" && detail.body === "rgb(241, 160, 105)", detail: JSON.stringify(detail) };
}
