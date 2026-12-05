export function invertParityProbe() {
  const lum = (rgb) => {
    const [r, g, b] = (rgb.match(/[\d.]+/g) || []).slice(0, 3).map((v) => { const c = +v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
    return (0.2126 * r) + (0.7152 * g) + (0.0722 * b);
  };
  const ratio = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
  const style = (id) => getComputedStyle(document.getElementById(id));
  const page = getComputedStyle(document.documentElement).backgroundColor;
  const ctas = Object.fromEntries([["ctaBlack", "ctaBlackText"], ["ctaNavy", "ctaNavy"], ["ctaPurple", "ctaPurple"]].map(([face, label]) => {
    const bg = style(face).backgroundColor, ink = style(label).color;
    return [face, { bg, ink, edge: +ratio(bg, page).toFixed(2), text: +ratio(bg, ink).toFixed(2) }];
  }));
  return {
    page,
    band: style("band").backgroundColor,
    bandTitle: style("bandTitle").color,
    raised: style("raised").backgroundColor,
    raisedShadow: style("raised").boxShadow,
    ctas,
    darkCta: style("darkCta").backgroundColor,
    darkCtaInk: style("darkCta").color,
    bigDark: style("bigDark").backgroundColor,
    lum: { darkCta: lum(style("darkCta").backgroundColor), bigDark: lum(style("bigDark").backgroundColor), bandTitle: lum(style("bandTitle").color) }
  };
}

export function judgeInvertParity(r) {
  return [
    ["invert parity: a flat white section on a white page joins the black canvas", r.band === r.page && r.lum.bandTitle > 0.5, `${r.band} on ${r.page}`],
    ["invert parity: a shadowed white card is set off by a light glow", /rgba\(255, 255, 255, 0\.2\)/.test(r.raisedShadow), r.raisedShadow],
    ...Object.entries(r.ctas).map(([id, c]) => [`invert parity: dark call to action ${id} stands out on the black page with readable text`, c.edge >= 3 && c.text >= 4.5, JSON.stringify(c)]),
    ["invert parity: a dark button inside a dark band stays dark", r.lum.darkCta < 0.1 && lum255(r.darkCtaInk) > 0.4, `${r.darkCta} / ${r.darkCtaInk}`],
    ["invert parity: a large dark tile is not turned into a light pill", r.lum.bigDark < 0.1, r.bigDark]
  ];
}

function lum255(rgb) {
  const [r, g, b] = (rgb.match(/[\d.]+/g) || []).slice(0, 3).map((v) => { const c = +v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return (0.2126 * r) + (0.7152 * g) + (0.0722 * b);
}
