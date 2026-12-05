export function invertSafetyProbe() {
  const style = (id) => getComputedStyle(document.getElementById(id));
  return {
    root: getComputedStyle(document.documentElement).filter,
    coverArt: style("coverArt").filter,
    lateArt: document.getElementById("lateArt") ? style("lateArt").filter : "missing",
    hero: style("hero").filter,
    pattern: style("pattern").filter,
    photo: style("photo").filter,
    vectorLogo: style("vectorLogo").filter,
    scrim: style("scrim").backgroundColor,
    fade: style("fade").backgroundImage,
    brand: style("brand").backgroundColor
  };
}

export function judgeInvertSafety(r) {
  const flipped = (filter) => /invert\(1\)/.test(filter);
  return [
    ["invert safety: the page is inverted", flipped(r.root), r.root],
    ["invert safety: an empty cover-photo layer is flipped back to its real colors", flipped(r.coverArt), r.coverArt],
    ["invert safety: a cover photo that arrives later is flipped back too", flipped(r.lateArt), r.lateArt],
    ["invert safety: a photo behind text is not flipped, so its text stays readable", !flipped(r.hero), r.hero],
    ["invert safety: a vector pattern is left inverted with the page", !flipped(r.pattern), r.pattern],
    ["invert safety: a photo element is still flipped back", flipped(r.photo), r.photo],
    ["invert safety: a vector logo stays inverted so dark artwork stays visible", !flipped(r.vectorLogo), r.vectorLogo],
    ["invert safety: a dark scrim stays dark after inversion", r.scrim === "rgba(255, 255, 255, 0.6)", r.scrim],
    ["invert safety: a dark fade over media stays dark after inversion", /rgba\(255, 255, 255, 0\.7\)/.test(r.fade), r.fade],
    ["invert safety: a tinted brand overlay keeps its own color", r.brand === "rgba(10, 37, 64, 0.6)", r.brand]
  ];
}
