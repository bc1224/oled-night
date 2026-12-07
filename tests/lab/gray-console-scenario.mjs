export async function grayConsoleScenario() {
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  const css = (id, prop) => getComputedStyle(document.getElementById(id))[prop];
  const channels = value => (String(value).match(/[\d.]+/g) || []).map(Number);
  const lum = value => {
    const [r, g, b] = channels(value).slice(0, 3).map(v => v / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
    return .2126 * r + .7152 * g + .0722 * b;
  };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
  const black = id => css(id, "backgroundColor") === "rgb(0, 0, 0)";
  const surfaces = () => ({ panel: css("panel", "backgroundColor"), info: css("cardInfo", "backgroundColor"), apis: css("cardApis", "backgroundColor"), inserted: document.getElementById("cardInserted") ? css("cardInserted", "backgroundColor") : null });
  const readable = ids => {
    const low = ids.map(id => {
      let node = document.getElementById(id), paint = "rgb(0, 0, 0)";
      for (; node; node = node.parentElement) { const bg = getComputedStyle(node).backgroundColor; if (channels(bg).length === 3 || channels(bg)[3] >= .5) { paint = bg; break; } }
      return { id, ink: css(id, "color"), paint, ratio: Math.round(ratio(css(id, "color"), paint) * 100) / 100 };
    }).filter(r => r.ratio < 4.5);
    return { ok: !low.length, detail: JSON.stringify(low) };
  };
  const cross = async (from, to) => {
    const event = (target, type, Kind, relatedTarget) => target.dispatchEvent(new Kind(type, { bubbles: true, composed: true, relatedTarget }));
    event(from, "pointerout", PointerEvent, to); event(from, "mouseout", MouseEvent, to);
    event(to, "pointerover", PointerEvent, from); event(to, "mouseover", MouseEvent, from);
    await pause(120);
  };
  const text = ["infoHeading", "infoText", "apisHeading", "apisText", "bannerHeading", "raisedHeading", "raisedText", "sideLink"];
  const checks = [];
  checks.push({ name: "Gray console: the full-page gray panel turns true black", ok: black("panel"), detail: css("panel", "backgroundColor") });
  checks.push({ name: "Gray console: cards painted the panel's gray turn black and keep their border", ok: black("cardInfo") && black("cardApis") && css("cardInfo", "borderTopColor") !== "rgb(0, 0, 0)" && css("cardInfo", "borderTopColor") !== "rgba(0, 0, 0, 0)", detail: JSON.stringify(surfaces()) + " " + css("cardInfo", "borderTopColor") });
  checks.push({ name: "Gray console: a tinted banner and a lighter raised card keep their own shade", ok: css("banner", "backgroundColor") === "rgb(61, 74, 98)" && css("raised", "backgroundColor") === "rgb(72, 76, 82)", detail: css("banner", "backgroundColor") + " " + css("raised", "backgroundColor") });
  checks.push({ name: "Gray console: a narrow side nav of a different gray keeps its depth", ok: css("side", "backgroundColor") === "rgb(43, 45, 49)", detail: css("side", "backgroundColor") });
  checks.push({ name: "Gray console: text on the page reaches 4.5:1", ...readable(text) });
  let from = document.getElementById("top");
  for (const id of ["panel", "cardInfo", "infoHeading", "infoText", "cardApis", "apisHeading", "apisText", "banner", "raised", "top"]) { const to = document.getElementById(id); await cross(from, to); from = to; }
  await pause(700);
  checks.push({ name: "Gray console: the panel and cards stay black after the pointer passes", ok: black("panel") && black("cardInfo") && black("cardApis"), detail: JSON.stringify(surfaces()) });
  const inserted = document.getElementById("cardInfo").cloneNode(true);
  inserted.id = "cardInserted";
  for (const node of inserted.querySelectorAll("[id]")) node.id += "Inserted";
  document.getElementById("grid").append(inserted);
  await pause(700);
  checks.push({ name: "Gray console: a card added later in the panel's gray turns black", ok: black("cardInserted"), detail: JSON.stringify(surfaces()) });
  checks.push({ name: "Gray console: text stays readable after the changes", ...readable([...text, "infoHeadingInserted"]) });
  return checks;
}

export function grayConsoleRestored() {
  const css = (id, prop) => getComputedStyle(document.getElementById(id))[prop];
  const detail = { panel: css("panel", "backgroundColor"), card: css("cardInfo", "backgroundColor"), side: css("side", "backgroundColor") };
  return { name: "Gray console: disable restores authored colors", ok: detail.panel === "rgb(53, 59, 67)" && detail.card === "rgb(53, 59, 67)" && detail.side === "rgb(43, 45, 49)", detail: JSON.stringify(detail) };
}
