const assert = require("node:assert/strict");
const test = require("node:test");

const frame = paint => {
  const data = Buffer.alloc(200 * 100 * 4);
  for (let y = 0; y < 100; y++) for (let x = 0; x < 200; x++) data.set([...paint(x, y), 255], 4 * (200 * y + x));
  return { width: 200, height: 100, data };
};
const box = { x: 40, y: 30, width: 120, height: 40 };
const letters = (x, y) => x > 60 && x < 140 && y > 42 && y < 58 && x % 6 < 3;
const inside = (x, y) => x >= box.x && x < box.x + box.width && y >= box.y && y < box.y + box.height;

test("text on an image is judged by its painted letters", async () => {
  const { surfaceTextFindings } = await import("./audit/checks.mjs");
  const native = frame((x, y) => letters(x, y) ? [20, 20, 30] : [240, 236, 230]);
  const faint = frame((x, y) => letters(x, y) ? [20, 20, 30] : [0, 0, 0]);
  const clear = frame((x, y) => letters(x, y) ? [224, 224, 224] : [0, 0, 0]);
  assert.equal(surfaceTextFindings("image-text", faint, box, native, box)[0].check, "image-text");
  assert.deepEqual(surfaceTextFindings("image-text", clear, box, native, box), []);
  assert.deepEqual(surfaceTextFindings("image-text", faint, box, faint, box), []);
});

test("a button that melts into its surroundings is reported", async () => {
  const { lostShapeFindings } = await import("./audit/checks.mjs");
  const face = (fill, around) => frame((x, y) => inside(x, y) ? fill : around);
  const native = face([255, 255, 255], [18, 18, 18]);
  assert.equal(lostShapeFindings(face([0, 0, 0], [0, 0, 0]), box, native, box)[0].check, "lost-shape");
  assert.deepEqual(lostShapeFindings(face([230, 230, 230], [0, 0, 0]), box, native, box), []);
  assert.deepEqual(lostShapeFindings(face([0, 0, 0], [0, 0, 0]), box, face([240, 240, 240], [255, 255, 255]), box), []);
});
