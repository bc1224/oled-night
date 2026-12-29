const assert = require("node:assert/strict");

(async () => {
  const { pictureFindings, tintedButtonFindings } = await import("./audit/checks.mjs");
  const paint = color => {
    const width = 80, height = 60, data = Buffer.alloc(width * height * 4);
    for (let i = 0; i < width * height; i++) { const c = color(i % width, Math.floor(i / width)); data.set([...c, 255], i * 4); }
    return { width, height, data };
  };
  const box = { x: 0, y: 0, width: 80, height: 60 };
  const photo = paint((x, y) => [200 - x, 60 + y * 2, 40 + x]), greyed = paint((x, y) => x < 40 ? [128, 128, 128] : [200 - x, 60 + y * 2, 40 + x]);
  assert.equal(pictureFindings(photo, box, photo, box, "1").length, 0, "an unchanged photo is fine");
  assert.equal(pictureFindings(greyed, box, photo, box, "1")[0]?.check, "picture", "a photo with a grey half is reported");
  const paper = paint((x, y) => y % 10 < 2 ? [20, 20, 20] : [255, 255, 255]), night = paint((x, y) => y % 10 < 2 ? [230, 230, 230] : [0, 0, 0]);
  assert.equal(pictureFindings(night, box, paper, box, "0").length, 0, "black line art may turn white");
  const flat = color => paint(() => color);
  assert.equal(tintedButtonFindings(flat([1, 108, 228]), box, flat([1, 108, 228]), box).length, 0, "a kept brand button is fine");
  assert.equal(tintedButtonFindings(flat([96, 148, 254]), box, flat([1, 108, 228]), box)[0]?.check, "button-color", "a washed-out brand button is reported");
  console.log("invert audit checks passed");
})();
