export function surfaceDepthProbe() {
  const lum = (rgb) => {
    const [r, g, b] = (rgb.match(/[\d.]+/g) || []).slice(0, 3).map((v) => { const c = +v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
    return (0.2126 * r) + (0.7152 * g) + (0.0722 * b);
  };
  const style = (id) => getComputedStyle(document.getElementById(id));
  return {
    app: style("app").backgroundColor, card: style("card").backgroundColor, chip: style("chip").backgroundColor,
    cardShadow: style("card").boxShadow, nightShadow: style("nightCard").boxShadow,
    title: style("cardTitle").color,
    lum: { app: lum(style("app").backgroundColor), card: lum(style("card").backgroundColor), chip: lum(style("chip").backgroundColor), title: lum(style("cardTitle").color) }
  };
}

export function judgeSurfaceDepth(r) {
  const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  return [
    ["surface depth: a white card on an off-white page goes darker than the page, as Invert does", r.lum.card < r.lum.app, `${r.card} on ${r.app}`],
    ["surface depth: a white card is near black", r.lum.card < 0.004, r.card],
    ["surface depth: the card's dark drop shadow becomes a light glow of the same size", /rgba\(255, 255, 255, 0\.1\) 0px 2px 4px 0px/.test(r.cardShadow), r.cardShadow],
    ["surface depth: a light grey chip stays visible on its card", ratio(r.lum.chip, r.lum.card) >= 1.2, `${r.chip} on ${r.card}`],
    ["surface depth: card text stays readable", ratio(r.lum.title, r.lum.card) >= 7, `${r.title} on ${r.card}`],
    ["surface depth: a natively dark card keeps its dark shadow", /rgba\(0, 0, 0, 0\.5\)/.test(r.nightShadow), r.nightShadow]
  ];
}
