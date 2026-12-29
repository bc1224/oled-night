"use strict";
const assert = require("node:assert");
require("../photo-map.js");
const { findBackdrop } = globalThis.OledNightPhotoMap;

const WHITE = [245, 244, 240];
function photo(paint, width = 200, height = 100) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set([...paint(x, y), 255], (y * width + x) * 4);
  return { data, width, height };
}
const inside = (x, y, [left, top, right, bottom]) => x >= left && x < right && y >= top && y < bottom;
const text = [[.05, .1, .3, .3]];
const at = ({ backdrop: map }, x, y, width = 200) => map[y * width + x];

const card = [100, 20, 180, 80];
const studio = findBackdrop(photo((x, y) => inside(x, y, card) ? inside(x, y, [106, 40, 110, 60]) ? WHITE : [20, 30, 90] : WHITE), text);
assert.equal(at(studio, 20, 80), 255, "the wall behind the text is backdrop");
assert.equal(at(studio, 190, 50), 255, "the wall on the far side is backdrop");
assert.equal(at(studio, 140, 50), 0, "a dark card is not backdrop");
assert.equal(at(studio, 108, 50), 0, "a white letter on the card is not backdrop, though it matches the wall");

const divided = findBackdrop(photo((x, y) => inside(x, y, [100, 0, 160, 100]) ? inside(x, y, [120, 30, 140, 70]) ? WHITE : [20, 30, 90] : WHITE), text);
assert.equal(at(divided, 180, 50), 255, "a wall cut off from the text by a product still reaches the photo's edge");
assert.equal(at(divided, 130, 50), 0, "a white screen inside the product does not");

const gradient = findBackdrop(photo((x) => inside(x, 50, [170, 0, 180, 100]) ? [230, 180, 150] : [250 - x / 2, 250 - x / 2, 250 - x / 2]), text);
assert.equal(at(gradient, 160, 50), 255, "a slow gradient is one backdrop");
assert.equal(at(gradient, 175, 50), 0, "skin beside it is not");

const dots = findBackdrop(photo((x, y) => { const ring = Math.max(Math.abs(x - 140), Math.abs(y - 50)); return ring <= 6 && ring > 2 ? [10, 10, 10] : WHITE; }), text);
assert.equal(at(dots, 140, 50), 255, "the inside of a small dark letter is backdrop");

const fade = findBackdrop(photo(x => x < 90 ? WHITE : [245, 244 - Math.min(90, x - 90), 240 - Math.min(90, x - 90) / 2]), text);
assert.equal(at(fade, 80, 50), 255);
let steepest = 0;
for (let x = 90; x < 198; x++) steepest = Math.max(steepest, at(fade, x, 50) - at(fade, x + 1, 50));
assert.equal(at(fade, 195, 50), 0, "a backdrop that turns pink leaves the pink alone");
assert.ok(steepest <= 90, `it fades out instead of ending in a line (${steepest})`);

const label = findBackdrop(photo((x, y) => inside(x, y, card) ? [150, 90, 60] : WHITE), [...text, [.6, .4, .1, .1]]);
assert.ok(label.plates[45 * 200 + 130] > 200, "a label that stands on something else gets a dim plate");
assert.equal(label.plates[90 * 200 + 20], 0);

let seed = 7;
const noise = () => (seed = seed * 16807 % 2147483647) % 150 + 100;
assert.equal(findBackdrop(photo(() => [noise(), noise(), noise()]), text), null, "a busy photo has no clear backdrop");
assert.equal(findBackdrop(photo(() => [120, 120, 124]), text), null, "a middle grey wall is no pale backdrop");
assert.equal(findBackdrop(photo(() => WHITE), []), null, "nothing to start from");
assert.equal(findBackdrop(photo(() => WHITE), [[2, 2, .1, .1]]), null, "text outside the photo is no start");
console.log("photo-map: 18 assertions passed");
