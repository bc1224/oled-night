export async function materialCheckboxScenario() {
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  const css = (id, prop) => getComputedStyle(document.getElementById(id))[prop];
  const channels = value => (String(value).match(/[\d.]+/g) || []).map(Number);
  const lum = value => {
    const [r, g, b] = channels(value).slice(0, 3).map(v => v / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
    return .2126 * r + .7152 * g + .0722 * b;
  };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return Math.round((x + .05) / (y + .05) * 100) / 100; };
  const over = (top, base) => { const [r, g, b, a = 1] = channels(top), under = channels(base); return `rgb(${[r, g, b].map((v, i) => v * a + under[i] * (1 - a)).join(",")})`; };
  const page = () => getComputedStyle(document.body).backgroundColor;
  const box = key => {
    const fill = css("bg" + key, "backgroundColor"), opaque = channels(fill).length < 4 || channels(fill)[3] >= .5;
    const face = opaque ? fill : page();
    return { checked: document.getElementById(key[0].toLowerCase() + key.slice(1)).checked, edge: ratio(over(css("bg" + key, "borderTopColor"), face), page()), fill: opaque ? ratio(fill, page()) : 1, mark: ratio(css("mark" + key, "stroke"), face) };
  };
  const all = () => ({ allDay: box("AllDay"), invite: box("Invite"), guests: box("Guests") });
  const selectedVisible = s => s.mark >= 3 && Math.max(s.fill, s.edge) >= 3;
  const checks = [];
  let now = all();
  checks.push({ name: "Material checkbox: a checked box shows its checkmark at 3:1", ok: selectedVisible(now.invite) && selectedVisible(now.guests), detail: JSON.stringify(now) });
  checks.push({ name: "Material checkbox: an unchecked box keeps a 3:1 outline", ok: now.allDay.edge >= 3, detail: JSON.stringify(now) });
  document.getElementById("allDay").click();
  document.getElementById("invite").click();
  await pause(700);
  now = all();
  checks.push({ name: "Material checkbox: toggling moves the visible checkmark", ok: now.allDay.checked && selectedVisible(now.allDay) && !now.invite.checked && now.invite.edge >= 3, detail: JSON.stringify(now) });
  return checks;
}

export function materialCheckboxRestored() {
  const root = getComputedStyle(document.documentElement);
  const toRgb = hex => { const v = hex.trim().replace("#", ""); return `rgb(${[0, 2, 4].map(i => parseInt(v.slice(i, i + 2), 16)).join(", ")})`; };
  const css = (id, prop) => getComputedStyle(document.getElementById(id))[prop];
  const detail = { fill: css("bgGuests", "backgroundColor"), mark: css("markGuests", "stroke"), primary: toRgb(root.getPropertyValue("--primary")), onPrimary: toRgb(root.getPropertyValue("--on-primary")) };
  return { name: "Material checkbox: disable restores authored colors", ok: detail.fill === detail.primary && detail.mark === detail.onPrimary, detail: JSON.stringify(detail) };
}
