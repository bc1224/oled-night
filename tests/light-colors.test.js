const assert = require("node:assert/strict");
globalThis.window = globalThis;
require("../page-read.js");
require("../color-utils.js");
require("../light-invert.js");
const { flipColor, pageColor, restoreColor } = globalThis.OledNightLightInvert, colors = globalThis.OledNightColors;
const color = (r, g, b) => ({ r, g, b, a: 1 }), flip = (...c) => colors.parseColor(flipColor(color(...c)));
const chroma = c => Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b);
const contrast = (a, b) => (Math.max(colors.luminance(a), colors.luminance(b)) + .05) / (Math.min(colors.luminance(a), colors.luminance(b)) + .05);

for (const c of [[30, 40, 36], [95, 109, 102], [234, 240, 236], [245, 247, 250], [51, 65, 85], [100, 116, 139]])
  assert.ok(chroma(flip(...c)) <= chroma(color(...c)) * 1.6 + 1, `the tint of ${c} is not blown up: ${JSON.stringify(flip(...c))}`);
for (const c of [[234, 240, 236], [226, 231, 228], [229, 231, 235]])
  assert.ok(contrast(flip(...c), flip(255, 255, 255)) >= contrast(color(...c), color(255, 255, 255)) * .98, `${c} stands out from the page as much as before: ${JSON.stringify(flip(...c))}`);
assert.deepEqual(flip(255, 255, 255), color(0, 0, 0), "white turns black");
assert.ok(Math.max(...Object.values(flip(250, 250, 250)).slice(0, 3)) <= 6, "an off-white page stays black");
for (const c of [[226, 0, 116], [255, 216, 20], [0, 104, 255], [60, 90, 140], [24, 34, 92], [250, 250, 252], [40, 40, 40], [238, 196, 172]]) {
  const back = colors.parseColor(flipColor(colors.parseColor(restoreColor(color(...c)))));
  for (const [i, key] of ["r", "g", "b"].entries()) assert.ok(Math.abs(back[key] - c[i]) <= 5, `${c} comes back as itself: ${JSON.stringify(back)}`);
}
for (const c of [[0, 0, 238], [51, 102, 204], [26, 13, 171], [180, 40, 30]]) assert.ok(contrast(flip(...c), color(0, 0, 0)) >= 4.5, `text in ${c} stays readable`);

const page = (...c) => colors.parseColor(pageColor(color(...c)));
for (const c of [[0, 0, 238], [0, 0, 255], [51, 102, 204], [26, 13, 171], [0, 102, 204], [85, 26, 139], [180, 40, 30]])
  assert.ok(contrast(page(...c), color(0, 0, 0)) >= 4.5, `a link in ${c} stays readable on the page: ${JSON.stringify(page(...c))}`);
for (const c of [[0, 0, 238], [26, 13, 171], [0, 102, 204]]) { const { r, g, b } = page(...c); assert.ok(b > r && b > g, `the link ${c} stays blue: ${JSON.stringify({ r, g, b })}`); }
for (const value of [0, 40, 119, 200, 250, 255]) assert.deepEqual(page(value, value, value), flip(value, value, value), `grey ${value} is the same on the page and in it`);
for (const c of [[226, 0, 116], [255, 216, 20], [0, 104, 255], [60, 90, 140], [24, 34, 92], [250, 250, 252], [238, 196, 172]]) {
  const back = colors.parseColor(pageColor(colors.parseColor(restoreColor(color(...c)))));
  for (const [i, key] of ["r", "g", "b"].entries()) assert.ok(Math.abs(back[key] - c[i]) <= 5, `a photo color ${c} comes back through the page filter: ${JSON.stringify(back)}`);
}
let widest = 0;
for (let r = 0; r <= 255; r += 51) for (let g = 0; g <= 255; g += 51) for (let b = 0; b <= 255; b += 51) {
  const restored = colors.parseColor(restoreColor(color(r, g, b))), onPage = colors.parseColor(pageColor(restored)), inPage = colors.parseColor(flipColor(restored));
  for (const key of ["r", "g", "b"]) widest = Math.max(widest, Math.abs(onPage[key] - inPage[key]));
}
assert.ok(widest <= 1, `photos look the same through both flips, off by ${widest}`);
console.log("light colors: 48 assertions passed");
