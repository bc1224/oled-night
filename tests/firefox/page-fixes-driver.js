(async () => {
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const HOST = '127.0.0.1';
  const KEY = `oledFixes:${HOST}`;
  const PHASE = 'pageFixesTestPhase';
  const saved = (await browser.storage.local.get(PHASE))[PHASE];
  const checks = saved?.checks || [];
  const check = (name, ok, detail) => checks.push({name, ok: !!ok, detail: ok || detail === undefined ? undefined : JSON.stringify(detail)});
  const until = async (read, test, limit = 5000) => {
    const end = Date.now() + limit;
    let value;
    do { value = await read(); if (test(value)) return value; await wait(100); } while (Date.now() < end);
    return value;
  };
  let tab = saved ? {id: saved.tabId} : null;
  const inspect = async (func, ...args) => (await browser.scripting.executeScript({target: {tabId: tab.id}, func, args}))[0].result;
  const css = (selector, property) => inspect((s, p) => getComputedStyle(document.querySelector(s))[p], selector, property);
  const settled = async (selector, property) => {
    let value = await css(selector, property), since = Date.now();
    const end = Date.now() + 8000;
    while (Date.now() - since < 600 && Date.now() < end) {
      await wait(100);
      const next = await css(selector, property);
      if (next !== value) { value = next; since = Date.now(); }
    }
    return value;
  };
  const traces = () => inspect(() => {
    const found = [];
    for (const selector of ['#oled-night-picker', '#oled-night-fixes', '[data-oled-night-fix]', '[data-oled-night-preserve-colors]']) if (document.querySelector(selector)) found.push(selector);
    return found;
  });
  const stored = async () => (await browser.storage.local.get(KEY))[KEY] || [];
  const status = () => browser.tabs.sendMessage(tab.id, {type: 'oled-night-fixes-status'}, {frameId: 0});
  const loaded = async () => {
    await until(async () => (await browser.tabs.get(tab.id)).status, value => value === 'complete');
    await until(() => inspect(() => !!document.querySelector('[data-oled-night]')).catch(() => false), Boolean);
  };
  const start = async () => {
    await browser.scripting.executeScript({target: {tabId: tab.id}, files: ['page-picker.js']});
    await inspect(() => { globalThis.OledNightPicker.trusts = () => true; });
  };
  const pick = (selector, inset) => inspect((s, corner) => {
    const element = document.querySelector(s);
    element.scrollIntoView({block: 'center'});
    const box = element.getBoundingClientRect();
    const at = corner ? {clientX: box.left + 4, clientY: box.top + 4} : {clientX: box.left + box.width / 2, clientY: box.top + box.height / 2};
    for (const type of ['pointermove', 'pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
      const target = document.elementFromPoint(at.clientX, at.clientY);
      const Kind = type.startsWith('pointer') ? PointerEvent : MouseEvent;
      target.dispatchEvent(new Kind(type, {...at, bubbles: true, cancelable: true, composed: true, button: 0}));
    }
  }, selector, inset);
  const press = async action => {
    const found = await until(() => inspect(name => {
      const button = document.querySelector('#oled-night-picker')?.shadowRoot.querySelector(`[data-action="${name}"]`);
      if (!button || button.disabled || !button.getClientRects().length) return false;
      button.click();
      return true;
    }, action), Boolean);
    if (!found) throw Error(`no ${action} control`);
    await wait(150);
  };
  const key = name => inspect(value => {
    for (const type of ['keydown', 'keyup']) (document.activeElement || document.body).dispatchEvent(new KeyboardEvent(type, {key: value, bubbles: true, cancelable: true, composed: true}));
  }, name);
  const selection = () => inspect(() => document.querySelector('#oled-night-picker')?.shadowRoot.querySelector('[data-selection]').textContent);
  const fix = async (selector, choice, inset = true) => { await start(); await pick(selector, inset); await press(choice); await press('save'); await press('done'); };
  const clear = async () => { await browser.storage.local.remove(KEY); await until(traces, found => !found.length); };
  const black = value => value === 'rgb(0, 0, 0)';

  try {
    if (saved) {
      await browser.storage.local.remove(PHASE);
      check('reloading the extension removes pick mode and its preview', !(await until(traces, found => !found.length)).length, await traces());
    } else {
      await browser.storage.sync.clear();
      await browser.storage.local.clear();
      tab = await browser.tabs.create({url: `${TEST_ORIGIN}/pattern-page-fixes.html`});
      await loaded();
      const before = {card: await settled('.promo-card', 'backgroundColor'), swatch: await settled('#swatch', 'backgroundColor')};
      check('a page with no fixes has no fix markup', !(await traces()).length, await traces());

      await start();
      const clicks = await inspect(() => window.wrappedJSObject.clicks.length);
      await pick('#away');
      check('selecting never triggers the page control', await inspect(() => window.wrappedJSObject.clicks.length) === clicks && !(await inspect(() => location.search)));
      await press('cancel');
      check('Cancel exits', !(await traces()).length, await traces());

      await start();
      await pick('.promo-card h2');
      const child = await selection();
      await key('ArrowUp');
      const parent = await selection();
      await key('ArrowDown');
      check('arrow keys move to the parent and back to the child', child !== parent && await selection() === child, {child, parent});
      await key('Escape');
      check('Escape exits', !(await traces()).length, await traces());

      await start();
      await pick('.promo-card', true);
      for (const choice of ['original', 'readable', 'original', 'darken']) { await press(choice); await wait(400); }
      check('Darken this previews live after trying other choices', black(await settled('.promo-card', 'backgroundColor')), await css('.promo-card', 'backgroundColor'));
      await press('cancel');
      check('leaving without saving restores the page', await until(() => css('.promo-card', 'backgroundColor'), value => value === before.card) === before.card, await css('.promo-card', 'backgroundColor'));

      await fix('#swatch', 'original');
      check('Show original colors returns the exact page color', await settled('#swatch', 'backgroundColor') === 'rgb(230, 60, 60)', await css('#swatch', 'backgroundColor'));
      await fix('#washed', 'readable', false);
      check('Make text readable lifts faint text', +(await settled('#washed', 'opacity')) === 1, await css('#washed', 'opacity'));
      await fix('.promo-card', 'darken');
      check('three fixes are saved on this device only', (await stored()).length === 3 && !Object.keys(await browser.storage.sync.get(null)).some(name => /fix/i.test(name)));

      await browser.tabs.reload(tab.id);
      await wait(300);
      await loaded();
      check('fixes return after reload', black(await until(() => css('.promo-card', 'backgroundColor'), black)) && await until(() => css('#swatch', 'backgroundColor'), value => value === 'rgb(230, 60, 60)') === 'rgb(230, 60, 60)');
      await inspect(() => { window.wrappedJSObject.addCard(); });
      check('content added later gets the fix', black(await until(() => css('.promo-card:last-child', 'backgroundColor'), black)), await css('.promo-card:last-child', 'backgroundColor'));
      await inspect(() => { window.wrappedJSObject.rebuildCards(); });
      check('replaced content gets the fix', black(await until(() => css('.promo-card', 'backgroundColor'), black)), await css('.promo-card', 'backgroundColor'));

      await browser.storage.sync.set({extensionEnabled: false});
      check('turning the extension off removes every trace', !(await until(traces, found => !found.length)).length && await until(() => css('.promo-card', 'backgroundColor'), value => value === 'rgb(255, 247, 224)') === 'rgb(255, 247, 224)', await traces());
      await browser.storage.sync.set({extensionEnabled: true});
      check('turning it back on restores the fixes', black(await until(() => css('.promo-card', 'backgroundColor'), black)));

      await start();
      await pick('.promo-card', true);
      await press('readable'); await press('save');
      await press('undo');
      check('Undo restores the previous fix', (await stored()).some(item => item.choice === 'darken') && black(await until(() => css('.promo-card', 'backgroundColor'), black)), await stored());
      await press('reset');
      check('Reset removes every fix', !(await until(stored, list => !list.length)).length && await until(() => css('#swatch', 'backgroundColor'), value => value === before.swatch) === before.swatch, {now: await css('#swatch', 'backgroundColor'), before});
      await press('done');
      await clear();

      const base = {id: 'a', tag: 'article', choice: 'darken', at: 1, count: 1};
      for (const [state, path] of [['missing', ['.never-here']], ['too-many', ['main *']]]) {
        await browser.storage.local.set({[KEY]: [{...base, path}]});
        const answer = await until(status, value => value.fixes?.[0]?.state === state);
        check(`a saved fix that is ${state} is skipped`, answer.fixes?.[0]?.state === state && !(await inspect(() => document.querySelectorAll('[data-oled-night-fix]').length)) && await css('.promo-card', 'backgroundColor') === before.card, answer);
      }
      await clear();

      await fix('.promo-card', 'darken');
      const popup = await browser.tabs.create({url: browser.runtime.getURL('popup.html')});
      await until(async () => (await browser.tabs.get(popup.id)).status, value => value === 'complete');
      check('the popup page loads the fix controls', await browser.scripting.executeScript({target: {tabId: popup.id}, func: () => !!document.getElementById('fixPage')}).then(result => result[0].result, () => browser.extension.getViews({type: 'tab'}).some(view => view.document.getElementById('fixPage'))));
      await browser.tabs.remove(popup.id);
      await clear();

      await start();
      await pick('.promo-card', true);
      await press('darken');
      await browser.storage.local.set({[PHASE]: {checks, tabId: tab.id}});
      browser.runtime.reload();
      return;
    }
  } catch (error) { check('page fixes run', false, String(error.stack || error)); }
  if (tab) await browser.tabs.remove(tab.id).catch(() => {});
  await fetch(TEST_ORIGIN + '/result', {method: 'POST', body: JSON.stringify(checks)});
})();
