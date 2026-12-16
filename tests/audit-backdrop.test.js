const assert = require("node:assert/strict");
const test = require("node:test");

test("settled viewport audit detects a persistent white panel beside dark content", async () => {
  const { backdropFindings } = await import("./audit/checks.mjs");
  const frame = light => {
    const data = Buffer.alloc(160 * 100 * 4);
    for (let y = 0; y < 100; y++) for (let x = 0; x < 160; x++) {
      data.set(light(x,y) ? [255,255,255,255] : [10,31,53,255], 4*(160*y+x));
    }
    return {width:160, height:100, data};
  };
  for (const panel of [frame(x => x > 132), frame((x,y) => y < 18)]) {
    assert.equal(backdropFindings(panel, panel)[0].check, "backdrop");
    assert.deepEqual(backdropFindings(panel, frame(() => false)), []);
  }
  for (const other of [frame(x => x < 3), frame((x,y) => x < 100 && y < 70), frame(() => true)]) {
    assert.deepEqual(backdropFindings(other, other), []);
  }
});
