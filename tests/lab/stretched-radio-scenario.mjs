export async function stretchedRadioScenario() {
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  const css = (id, prop) => getComputedStyle(document.getElementById(id))[prop];
  const channels = value => (String(value).match(/[\d.]+/g) || []).map(Number);
  const lum = value => {
    const [r, g, b] = channels(value).slice(0, 3).map(v => v / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
    return .2126 * r + .7152 * g + .0722 * b;
  };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return Math.round((x + .05) / (y + .05) * 100) / 100; };
  const over = (top, base) => { const [r, g, b, a = 1] = channels(top), under = channels(base); return `rgb(${[r, g, b].map((v, i) => v * a + under[i] * (1 - a)).join(",")})`; };
  const state = key => ({ ring: ratio(over(css("ring" + key, "borderTopColor"), css("ring" + key, "backgroundColor")), css("ring" + key, "backgroundColor")), dot: ratio(css("dot" + key, "backgroundColor"), css("ring" + key, "backgroundColor")) });
  const all = () => ({ never: state("Never"), booked: state("Booked"), any: state("Any") });
  const checks = [];
  let now = all();
  checks.push({ name: "Stretched radio: every radio ring reaches 3:1", ok: Object.values(now).every(s => s.ring >= 3), detail: JSON.stringify(now) });
  checks.push({ name: "Stretched radio: the selected dot reaches 3:1 inside its ring", ok: now.any.dot >= 3, detail: JSON.stringify(now) });
  checks.push({ name: "Stretched radio: unselected rings show no dot", ok: now.never.dot < 1.5 && now.booked.dot < 1.5, detail: JSON.stringify(now) });
  checks.push({ name: "Stretched radio: a decorative circle without a radio keeps a quiet border", ok: css("avatar", "borderTopColor") !== "rgb(160, 160, 168)", detail: css("avatar", "borderTopColor") });
  document.getElementById("never").click();
  await pause(700);
  now = all();
  checks.push({ name: "Stretched radio: a new selection moves the visible dot", ok: now.never.dot >= 3 && now.any.dot < 1.5 && Object.values(now).every(s => s.ring >= 3), detail: JSON.stringify(now) });
  checks.push({ name: "Stretched radio: the dialog surface turns dark", ok: lum(css("dialog", "backgroundColor")) < .02, detail: css("dialog", "backgroundColor") });
  return checks;
}

export function stretchedRadioRestored() {
  const css = (id, prop) => getComputedStyle(document.getElementById(id))[prop];
  const detail = { ring: css("ringNever", "borderTopColor"), fill: css("ringNever", "backgroundColor"), dot: css("dotNever", "backgroundColor"), dialog: css("dialog", "backgroundColor") };
  return { name: "Stretched radio: disable restores authored colors", ok: detail.ring === "rgb(66, 67, 68)" && detail.fill === "rgb(244, 244, 244)" && detail.dot === "rgb(66, 67, 68)" && detail.dialog === "rgb(255, 255, 255)", detail: JSON.stringify(detail) };
}
