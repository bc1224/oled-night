const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");

test("the public audit measures the visible letters on each line, including labels inside a modal", async () => {
  const { launchChrome } = await import("./browser.mjs");
  const browser = await launchChrome();
  try {
    const tab = await browser.open();
    await tab.size(1280, 900);
    await tab.eval(`document.body.innerHTML = ${JSON.stringify(readFileSync(resolve(__dirname, "../e2e/site/pattern-text-coverage.html"), "utf8"))}`);
    await tab.eval(readFileSync(resolve(__dirname, "../audit/collect.js"), "utf8"));
    const scan = () => tab.eval("__oledAudit.scan(true).filter(item => item.kind === 'text' && !item.covered)");
    const front = await scan();
    assert.ok(front.find(row => row.text === "Continue").rect.width < 100);
    assert.ok(front.some(row => row.text === "Visible label"));
    assert.ok(front.filter(row => row.text === "Items in this collection").length > 1);
    assert.ok(!front.some(row => row.text === "Dimmed content" || row.text === "Outside"));
    assert.deepEqual(await tab.eval("__oledAudit.movedText()"), []);
    await tab.eval("document.querySelector('aside').style.transform = 'translateY(38px)'");
    const moved = await tab.eval("__oledAudit.movedText()");
    assert.ok(moved.includes(front.find(row => row.text === "Continue").id));
    assert.ok(moved.includes(front.find(row => row.text === "Visible label").id));
    await tab.eval("document.querySelector('.shade').remove()");
    const back = await scan();
    assert.ok(back.some(row => row.text === "Dimmed content"));
    assert.ok(!back.some(row => row.text === "Outside"));
    await tab.eval(`{
      const host = document.createElement("div");
      host.innerHTML = "<div>Slotted label</div>";
      host.attachShadow({mode: "open"}).innerHTML = '<div role="dialog" style="position:fixed;inset:0;background:white"><slot></slot></div>';
      document.body.append(host);
    }`);
    const slotted = await scan();
    assert.ok(slotted.some(row => row.text === "Slotted label"));
    assert.ok(!slotted.some(row => row.text === "Dimmed content"));
  } finally { await browser.close(); }
});
