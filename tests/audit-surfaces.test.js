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

test("emphasis only falls when both the computed and painted text lose contrast", async () => {
  const { textFindings } = await import("./audit/checks.mjs");
  const grey = n => ({ r: n, g: n, b: n, a: 1 });
  const label = (ink, bg) => ({ ink: grey(ink), backdrop: grey(bg), size: 15, weight: 400 });
  const native = label(68, 255), themed = label(190, 0);
  assert.deepEqual(textFindings(themed, native, { on: 11.3, off: 9.74 }), []);
  assert.deepEqual(textFindings(themed, themed, { on: 11.3, off: 11.3 }), []);
  assert.deepEqual(textFindings(label(120, 0), native, { on: 10, off: 9.74 }), []);
  assert.equal(textFindings(label(120, 0), native, { on: 5, off: 9.74 })[0].check, "emphasis");
  assert.equal(textFindings(label(70, 0), native, { on: 2, off: 9.74 })[0].check, "readable");
});

test("antialiased edges do not replace the solid strokes of a chart label", async () => {
  const { paintedTextFindings } = await import("./audit/checks.mjs");
  const native = frame((x, y) => letters(x, y) ? [24, 24, 24] : [255, 255, 255]);
  const label = tone => frame((x, y) => !letters(x, y) ? [0, 0, 0] : x % 6 === 1 ? [tone, tone, tone] : [64, 64, 64]);
  assert.deepEqual(paintedTextFindings("readable", label(185), box, native, box), []);
  assert.equal(paintedTextFindings("readable", label(75), box, native, box)[0].check, "readable");
});

test("text on an image is judged by its painted letters", async () => {
  const { surfaceTextFindings } = await import("./audit/checks.mjs");
  const native = frame((x, y) => letters(x, y) ? [20, 20, 30] : [240, 236, 230]);
  const faint = frame((x, y) => letters(x, y) ? [20, 20, 30] : [0, 0, 0]);
  const clear = frame((x, y) => letters(x, y) ? [224, 224, 224] : [0, 0, 0]);
  assert.equal(surfaceTextFindings("image-text", faint, box, native, box)[0].check, "image-text");
  assert.deepEqual(surfaceTextFindings("image-text", clear, box, native, box), []);
  assert.deepEqual(surfaceTextFindings("image-text", faint, box, faint, box), []);
});

test("painted labels need enough contrasting strokes even when the pixels vary in shade", async () => {
  const { topInk } = await import("./audit/checks.mjs");
  const label = start => frame((x, y) => {
    const tone = letters(x, y) ? start + (x + 3 * y) % 100 : 0;
    return [tone, tone, tone];
  });
  assert.ok(topInk(label(135), box).ratio >= 4.5);
  assert.ok(topInk(label(0), box).ratio < 4.5);
  assert.equal(topInk(frame(() => [255, 210, 31]), box).ratio, 1);
  assert.equal(topInk(frame((x, y) => x === 55 ? [255, 255, 255] : [0, 0, 0]), box).ratio, 1);
});

test("a button that melts into its surroundings is reported", async () => {
  const { lostShapeFindings } = await import("./audit/checks.mjs");
  const face = (fill, around) => frame((x, y) => inside(x, y) ? fill : around);
  const native = face([255, 255, 255], [18, 18, 18]);
  assert.equal(lostShapeFindings(face([0, 0, 0], [0, 0, 0]), box, native, box)[0].check, "lost-shape");
  assert.deepEqual(lostShapeFindings(face([230, 230, 230], [0, 0, 0]), box, native, box), []);
  assert.deepEqual(lostShapeFindings(face([0, 0, 0], [0, 0, 0]), box, face([240, 240, 240], [255, 255, 255]), box), []);
});
