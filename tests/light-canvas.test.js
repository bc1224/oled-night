const assert = require("node:assert/strict");
globalThis.window = globalThis;
require("../page-read.js");
require("../color-utils.js");
require("../light-invert.js");
const { judgeCanvas, shadedCanvas } = globalThis.OledNightLightInvert;
const colors = globalThis.OledNightColors || require("../color-utils.js");

let seed = 7;
const next = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const draw = paint => {
  const data = new Uint8ClampedArray(64 * 40 * 4);
  for (let y = 0; y < 40; y++) for (let x = 0; x < 64; x++) data.set(paint(x, y), (y * 64 + x) * 4);
  return judgeCanvas(data, colors);
};
const noisy = (r, g, b, by = 20) => [r + (next() - .5) * by, g + (next() - .5) * by, b + (next() - .5) * by, 255];
const CLEAR = [0, 0, 0, 0], WHITE = [255, 255, 255, 255], INK = [34, 34, 34, 255], BLUE = [26, 115, 232, 255];

assert.equal(draw(() => CLEAR), null, "nothing drawn yet");
assert.deepEqual(draw(() => noisy(120, 90, 70)), { own: true, filled: true }, "a 3D scene");
assert.deepEqual(draw((x, y) => y < 20 ? noisy(235, 240, 250, 8) : noisy(120, 110, 100)), { own: true, filled: true }, "a scene with a pale sky");
assert.deepEqual(draw((x, y) => x > 20 && x < 44 && y > 5 ? noisy(180, 60, 50) : CLEAR), { own: true, filled: false }, "a product on nothing");
assert.deepEqual(draw((x, y) => y === 30 ? INK : x % 8 < 3 && y > 15 ? BLUE : WHITE), { own: false, filled: true }, "a chart on white");
assert.deepEqual(draw((x, y) => y === 38 ? INK : x % 8 < 4 && y > 10 ? BLUE : CLEAR), { own: false, filled: false }, "a chart on nothing");
assert.deepEqual(draw((x, y) => x % 8 < 3 && y > 15 ? BLUE : [16, 20, 24, 255]), { own: true, filled: true }, "a chart on black");
assert.deepEqual(draw((x, y) => y % 4 === 0 && x % 3 ? INK : WHITE), { own: false, filled: true }, "a page of text");
assert.deepEqual(draw((x, y) => x > 20 && x < 40 && y > 10 ? (x + y) % 9 ? [240, 90, 60, 255] : [250, 210, 40, 255] : CLEAR), { own: true, filled: false }, "a flat cartoon on nothing");
assert.deepEqual(draw(() => WHITE), { own: false, filled: true }, "an empty sheet");
const strip = paint => {
  const data = new Uint8ClampedArray(256 * 80 * 4);
  for (let y = 0; y < 80; y++) for (let x = 0; x < 256; x++) data.set(paint(x, y), (y * 256 + x) * 4);
  return shadedCanvas(data, 256);
};
assert.equal(strip((x, y) => x > 90 && x < 140 && y > 10 ? [80 + x, 60 + x / 2, 40, 255] : WHITE), true, "a shaded 3D model on white is a picture");
assert.equal(strip((x, y) => y % 6 === 0 && x % 5 < 3 ? x % 5 === 1 ? INK : [150, 150, 150, 255] : WHITE), false, "smooth-edged text is not");
assert.equal(strip((x, y) => x % 40 < 20 && y > 30 ? BLUE : WHITE), false, "bars are not");
assert.equal(strip(() => WHITE), false, "an empty sheet is not");
console.log("light canvas: 14 assertions passed");
