const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// An update, a reload or turning OLED Night off on the extensions page cuts
// off the copy in every open tab. A new copy takes over by itself; without
// one, the page goes back to its own look when it is seen again.
export async function handoverScenario({ send, openTab, site, check, extId, path }) {
  const tab = await openTab(site("127.0.0.1", "light.html"), true);
  const look = () => tab.eval(`JSON.stringify({ marks: [...document.querySelectorAll('*')].filter(e => [...e.attributes].some(a => a.name.startsWith('data-oled-night'))).length, left: document.querySelectorAll('[id^=oled-night]').length, body: getComputedStyle(document.body).backgroundColor, filter: getComputedStyle(document.documentElement).filter })`).then(JSON.parse);
  const seen = () => tab.eval("document.dispatchEvent(new Event('visibilitychange')), true");
  const addRow = () => tab.eval("(() => { const row = document.createElement('p'); row.id = 'fresh'; row.style.cssText = 'background:#fff;color:#111'; row.textContent = 'new row'; document.body.append(row); return true; })()");
  // A tab that no copy can answer from still gets the popup's reload button.
  const chooser = await openTab(`chrome-extension://${extId}/options.html`, true);
  await chooser.eval(`chrome.tabs.query({ url: "${site("127.0.0.1", "light.html")}" }).then(list => chrome.tabs.update(list.at(-1).id, { active: true })).then(() => true)`);
  const popup = await openTab(null, true);
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "Object.defineProperty(chrome.tabs, 'sendMessage', { value: () => Promise.reject(new Error('no copy here')) })" }, popup.sessionId);
  await popup.go(`chrome-extension://${extId}/popup.html`, 1200);
  const lost = await popup.eval("({ status: document.getElementById('status').textContent, reload: !document.getElementById('reloadTab').hidden })");
  check("popup: a tab without a running copy asks for a reload", lost.status === "Reload this tab to apply OLED Night" && lost.reload, JSON.stringify(lost));
  await tab.eval("window.before = true");
  await popup.eval("document.getElementById('reloadTab').click()").catch(() => {});
  await sleep(1500);
  check("popup: its reload button reloads the tab", await tab.eval("!window.before && document.documentElement.hasAttribute('data-oled-night-root')"));
  let installed = extId;
  for (const lightInvert of [false, true]) {
    const kind = lightInvert ? "inverted" : "dark";
    if (lightInvert) installed = (await send("Extensions.loadUnpacked", { path })).result.id;
    const options = await openTab(`chrome-extension://${installed}/options.html`, true);
    await options.eval(`chrome.storage.sync.set({ lightInvert: ${lightInvert} }).then(() => true)`);
    await tab.go(site("127.0.0.1", "light.html"), 1500);
    const before = await look();
    await send("Extensions.loadUnpacked", { path });
    await sleep(1800);
    await seen();
    await addRow();
    await sleep(500);
    const after = await look();
    check(`update: an open ${kind} tab keeps its look and follows the page`, before.marks > 0 && Math.abs(after.marks - before.marks) <= 2 && after.left === before.left && after.body === before.body && after.filter === before.filter && (lightInvert || await tab.eval("getComputedStyle(document.getElementById('fresh')).backgroundColor !== 'rgb(255, 255, 255)'")), JSON.stringify({ before, after }));
    await tab.eval("document.getElementById('fresh').remove(), true");
    const control = await openTab(`chrome-extension://${installed}/options.html`, true);
    const reply = await control.eval(`chrome.tabs.query({ url: "${site("127.0.0.1", "light.html")}" }).then(list => chrome.tabs.sendMessage(list.at(-1).id, { type: "oled-night-status" })).catch(error => ({ error: error.message }))`);
    check(`update: an open ${kind} tab answers the new copy without a reload`, reply?.active === true, JSON.stringify(reply));
    await send("Extensions.uninstall", { id: installed });
    await sleep(400);
    await seen();
    await addRow();
    await sleep(500);
    const gone = await look();
    check(`turned off: an open ${kind} tab gets its own look back`, gone.marks === 0 && gone.left === 0 && gone.body === "rgb(255, 255, 255)" && gone.filter === "none", JSON.stringify(gone));
  }
}
