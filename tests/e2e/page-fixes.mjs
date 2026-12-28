import {createServer} from 'node:http';
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {launchChrome, wait} from '../lab/browser.mjs';

const root = resolve(import.meta.dirname, '../..');
const evidence = process.env.EVIDENCE_DIR;
if (evidence) mkdirSync(evidence, {recursive: true});
const checks = [];
const check = (name, ok, detail = '') => {
  checks.push(!!ok);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ' ' + (typeof detail === 'string' ? detail : JSON.stringify(detail))}`);
};
const server = createServer((request, response) => {
  try {
    const file = request.url.split('?')[0].slice(1);
    if (!/^[a-z-]+\.html$/.test(file)) throw Error('invalid path');
    response.setHeader('content-type', 'text/html');
    response.end(readFileSync(join(root, 'tests/e2e/site', file)));
  } catch { response.statusCode = 404; response.end(); }
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const page = `http://127.0.0.1:${server.address().port}/pattern-page-fixes.html`;
const HOST = '127.0.0.1', KEY = `oledFixes:${HOST}`;
const browser = await launchChrome();

const lum = value => { const [r, g, b] = (value.match(/[\d.]+/g) || []).map(n => { const v = n / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
const alpha = value => { const parts = value.match(/[\d.]+/g) || []; return parts.length > 3 ? +parts[3] : 1; };

async function until(read, ok, limit = 4000) {
  const end = Date.now() + limit;
  let value;
  do { value = await read(); if (ok(value)) return value; await wait(60); } while (Date.now() < end);
  return value;
}

try {
  const {id} = await browser.send('Extensions.loadUnpacked', {path: resolve(process.env.EXT_PATH || root)});
  await wait(600);
  const admin = await browser.open(`chrome-extension://${id}/options.html`);
  const tab = await browser.open();
  await tab.size(1000, 760);
  await tab.go(page);
  const tabId = await admin.eval(`chrome.tabs.query({}).then(tabs=>tabs.find(tab=>tab.url?.includes('pattern-page-fixes')).id)`);
  const stored = () => admin.eval(`chrome.storage.local.get('${KEY}').then(value=>value['${KEY}']||[])`);
  const setStored = value => admin.eval(`chrome.storage.local.set({'${KEY}':${JSON.stringify(value)}})`);
  const status = () => admin.eval(`chrome.tabs.sendMessage(${tabId},{type:'oled-night-fixes-status'})`);
  const start = async () => {
    await admin.eval(`chrome.scripting.executeScript({target:{tabId:${tabId}},files:['page-picker.js']}).then(()=>true)`);
    await until(() => tab.eval(`!!document.getElementById('oled-night-picker')`), Boolean);
  };
  const css = (selector, property) => tab.eval(`getComputedStyle(document.querySelector(${JSON.stringify(selector)}))[${JSON.stringify(property)}]`);
  const center = selector => tab.eval(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return{x:r.left+Math.min(r.width/2,60),y:r.top+r.height/2}})()`);
  const mouse = (type, point, extra = {}) => browser.send('Input.dispatchMouseEvent', {type, ...point, ...extra}, tab.sessionId);
  const click = async point => {
    await mouse('mouseMoved', point);
    await mouse('mousePressed', point, {button: 'left', clickCount: 1});
    await mouse('mouseReleased', point, {button: 'left', clickCount: 1});
    await wait(120);
  };
  const KEYS = {Escape: 27, Enter: 13, ArrowUp: 38, ArrowDown: 40, ArrowLeft: 37, ArrowRight: 39, Tab: 9};
  const key = async name => {
    for (const type of [name === 'Enter' ? 'keyDown' : 'rawKeyDown', 'keyUp']) await browser.send('Input.dispatchKeyEvent', {type, key: name, code: name, windowsVirtualKeyCode: KEYS[name], ...(name === 'Enter' && type === 'keyDown' ? {text: '\r'} : {})}, tab.sessionId);
    await wait(80);
  };
  const ui = expression => tab.eval(`(()=>{const root=document.getElementById('oled-night-picker')?.shadowRoot;return root?(${expression}):null})()`);
  const press = async action => {
    const point = await ui(`(()=>{const b=root.querySelector('[data-action="${action}"]');if(!b||b.hidden||b.disabled)return null;const r=b.getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2}})()`);
    if (!point || !point.x) throw Error(`No usable ${action} control`);
    await click(point);
  };
  const shown = action => ui(`(()=>{const b=root.querySelector('[data-action="${action}"]');return !!b&&b.getClientRects().length>0&&!b.disabled})()`);
  const picked = () => ui(`root.querySelector('[data-selection]')?.textContent||''`);
  const gone = () => tab.eval(`!document.getElementById('oled-night-picker')`);
  const traces = () => tab.eval(`(()=>{const found=[];const walk=root=>{for(const e of root.querySelectorAll('*')){if(e.id==='oled-night-fixes'||e.id==='oled-night-picker'||[...e.attributes].some(a=>a.name.startsWith('data-oled-night-fix')||a.value==='fix'))found.push(e.localName+'#'+e.id);if(e.shadowRoot)walk(e.shadowRoot)}};walk(document);return found})()`);
  const shoot = async name => { if (evidence) writeFileSync(join(evidence, name + '.png'), await tab.screenshot()); };
  const edge = selector => tab.eval(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return{x:r.left+4,y:r.top+r.height/2}})()`);
  const fix = async (selector, choice, aim = center) => { await start(); await click(await aim(selector)); await press(choice); await press('save'); };
  const clear = async () => { await admin.eval(`chrome.storage.local.remove('${KEY}')`); await until(traces, found => !found.length); };

  const settled = async (selector, property) => {
    let last = '', since = Date.now();
    return until(async () => {
      const value = await css(selector, property);
      if (value !== last) { last = value; since = Date.now(); }
      return Date.now() - since > 500 ? value : '';
    }, Boolean);
  };
  await until(() => tab.eval(`document.querySelector('.promo-card').hasAttribute('data-oled-night')`), Boolean);
  const before = {card: await settled('.promo-card', 'backgroundColor'), swatch: await settled('#swatch', 'backgroundColor')};
  check('the engine recolors the page before any fix', before.card !== 'rgb(255, 247, 224)', before.card);
  check('page without fixes carries no trace of the tool', !(await traces()).length, await traces());

  await start();
  check('pick mode shows instructions and a Cancel control', await shown('cancel'));
  let point = await center('#buy');
  await mouse('mouseMoved', point); await wait(120);
  const outline = await ui(`(()=>{const r=root.querySelector('.outline')?.getBoundingClientRect();const b=document.querySelector('#buy').getBoundingClientRect();return r&&Math.abs(r.left-b.left)<4&&Math.abs(r.width-b.width)<8})()`);
  check('hovering outlines the element under the pointer', outline);
  await shoot('pick');
  await tab.eval('window.clicks.length=0');
  await click(point);
  check('selecting a button does not trigger the page', !(await tab.eval('window.clicks.length')), await tab.eval('window.clicks'));
  check('selection offers exactly the three choices', await ui(`[...root.querySelectorAll('[data-choice]')].map(b=>b.textContent.trim()).join('|')`) === 'Show original colors|Make text readable|Darken this', await ui(`[...root.querySelectorAll('[data-choice]')].map(b=>b.textContent.trim())`));
  await key('Escape');
  check('Escape exits and removes the tool', await gone() && !(await traces()).length, await traces());
  await start();
  await click(await center('#away'));
  check('selecting a link does not leave the page', !(await tab.eval('location.search')));
  await press('cancel');
  check('Cancel exits and removes the tool', await gone());
  await tab.eval(`document.getElementById('buy').click()`);
  check('the page works normally afterwards', (await tab.eval('window.clicks')).includes('click:buy'));

  await start();
  await mouse('mouseMoved', await center('.promo-card p')); await wait(120);
  const first = await picked();
  await key('ArrowUp'); const parent = await picked();
  await key('ArrowDown'); const child = await picked();
  check('arrow keys move to the parent and back to the child', first && parent !== first && child === first, {first, parent, child});
  await key('ArrowUp'); await tab.eval('window.clicks.length=0'); await key('Enter');
  check('Enter selects without the page seeing the key', await shown('darken') && !(await tab.eval('window.clicks.length')), await tab.eval('window.clicks'));
  check('repeated items say how many will change', /3/.test(await picked()), await picked());

  await press('darken');
  const previewCards = await until(() => tab.eval(`[...document.querySelectorAll('.promo-card')].map(e=>getComputedStyle(e).backgroundColor)`), all => all.every(value => lum(value) < .001));
  check('Darken this previews live on every matching item', previewCards.every(value => lum(value) < .001), previewCards);
  check('a preview is not saved', !(await stored()).length, await stored());
  await shoot('choose');
  await key('Escape');
  check('leaving without saving restores the page', await until(() => css('.promo-card', 'backgroundColor'), value => value === before.card) === before.card && !(await traces()).length, await traces());

  await start();
  await click(await edge('.promo-card'));
  for (const choice of ['original', 'readable', 'original', 'darken']) { await press(choice); await wait(500); }
  check('switching between choices ends on the last one', lum(await css('.promo-card', 'backgroundColor')) < .001, await css('.promo-card', 'backgroundColor'));
  await press('cancel');
  check('leaving after trying every choice restores the page', await until(() => css('.promo-card', 'backgroundColor'), value => value === before.card) === before.card, await css('.promo-card', 'backgroundColor'));

  await fix('.promo-card', 'darken');
  let list = await stored();
  check('saving stores one fix for this site on this device only', list.length === 1 && list[0].choice === 'darken' && list[0].count === 3 && !Object.keys(await admin.eval('chrome.storage.sync.get(null)')).some(name => /fix/i.test(name)), list);
  check('saved fixes hold no page text', !/card one|Example text|First card/i.test(JSON.stringify(list)), list);
  await shoot('saved');
  check('saving offers Undo, reset and the report flow', await shown('undo') && await shown('reset') && await shown('report'));
  await press('undo');
  check('Undo removes the last fix and its paint', !(await stored()).length && await until(() => css('.promo-card', 'backgroundColor'), value => value === before.card) === before.card, await stored());
  await press('done');

  await fix('.promo-card', 'darken');
  await press('done');
  check('Done closes the tool and keeps the fix', await gone() && lum(await css('.promo-card', 'backgroundColor')) < .001);
  await tab.go(page);
  check('a fix is applied again after reload', lum(await until(() => css('.promo-card', 'backgroundColor'), value => lum(value) < .001)) < .001);
  check('text on a darkened area stays readable', lum(await css('.promo-card p', 'color')) > .4, await css('.promo-card p', 'color'));
  await tab.eval('window.addCard();0');
  check('an item the page adds later is fixed too', lum(await until(() => css('.promo-card:last-child', 'backgroundColor'), value => lum(value) < .001)) < .001);
  await tab.eval('window.rebuildCards();0');
  check('items the page rebuilds are fixed again', lum(await until(() => css('.promo-card', 'backgroundColor'), value => lum(value) < .001)) < .001);

  await admin.eval('chrome.storage.sync.set({extensionEnabled:false})');
  await until(traces, found => !found.length);
  check('turning the extension off removes every fix', !(await traces()).length && await until(() => css('.promo-card', 'backgroundColor'), value => value === 'rgb(255, 247, 224)') === 'rgb(255, 247, 224)', await traces());
  check('saved fixes are kept while off', (await stored()).length === 1);
  check('status says fixes are unavailable while off', (await status()).available === false, await status());
  await admin.eval('chrome.storage.sync.set({extensionEnabled:true})');
  check('turning the extension on applies fixes again', lum(await until(() => css('.promo-card', 'backgroundColor'), value => lum(value) < .001)) < .001);
  await start();
  await admin.eval('chrome.storage.sync.set({extensionEnabled:false})');
  check('turning the extension off closes pick mode', await until(gone, Boolean));
  await admin.eval('chrome.storage.sync.set({extensionEnabled:true})');
  await until(() => css('.promo-card', 'backgroundColor'), value => lum(value) < .001);
  await start();
  await press('reset');
  check('reset removes every fix for this site', !(await stored()).length && await until(() => css('.promo-card', 'backgroundColor'), value => lum(value) > .001 || value === before.card) === before.card);
  await press('undo');
  check('Undo brings back fixes removed by reset', (await stored()).length === 1);
  await press('cancel');
  await clear();

  await fix('#swatch', 'original', edge);
  await press('done');
  const swatch = () => tab.eval(`(()=>{const s=document.querySelector('#swatch');return{bg:getComputedStyle(s).backgroundColor,ink:getComputedStyle(s.firstElementChild).color}})()`);
  const original = value => value.bg === 'rgb(230, 60, 60)' && value.ink === 'rgb(255, 255, 255)';
  check('Show original colors restores the exact page colors', original(await until(swatch, original)), await swatch());
  await tab.eval(`document.querySelector('#swatch').insertAdjacentHTML('beforeend','<b style="background:#fff;color:#000">New</b>');0`);
  await wait(500);
  const added = await tab.eval(`(()=>{const e=getComputedStyle(document.querySelector('#swatch b'));return e.backgroundColor+e.color})()`);
  check('content added inside an original area keeps its own colors', added === 'rgb(255, 255, 255)rgb(0, 0, 0)', added);
  await tab.go(page);
  check('original colors return after reload', original(await until(swatch, original)), await swatch());
  await clear();
  check('removing an original fix darkens the area again', (await until(() => css('#swatch', 'backgroundColor'), value => value === before.swatch)) === before.swatch, await css('#swatch', 'backgroundColor'));

  await fix('.promo-card p', 'original');
  await press('done');
  const plain = await until(() => tab.eval(`(()=>{const s=getComputedStyle(document.querySelector('.promo-card p'));return{ink:s.color,bg:s.backgroundColor}})()`), value => value.ink === 'rgb(68, 68, 68)');
  check('original dark text keeps a light surface behind it', plain.ink === 'rgb(68, 68, 68)' && alpha(plain.bg) === 1 && lum(plain.bg) > .8, plain);
  await clear();

  await fix('#washed', 'readable');
  await press('done');
  const washed = await until(() => tab.eval(`(()=>{const s=getComputedStyle(document.querySelector('#washed'));return{ink:s.color,opacity:s.opacity}})()`), value => +value.opacity === 1);
  check('Make text readable lifts faint text', +washed.opacity === 1 && lum(washed.ink) > .4, washed);
  await clear();

  await start();
  point = await tab.eval(`(()=>{const e=document.querySelector('demo-panel').shadowRoot.querySelector('.panel-body');e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return{x:r.right-20,y:r.top+4}})()`);
  await click(point); await press('darken'); await press('save'); await press('done');
  const inner = () => tab.eval(`getComputedStyle(document.querySelector('demo-panel').shadowRoot.querySelector('.panel-body')).backgroundColor`);
  check('a fix works inside a web component', lum(await until(inner, value => lum(value) < .001)) < .001 && (await stored())[0]?.path.length === 2, await stored());
  await tab.go(page);
  check('a component fix returns after reload', lum(await until(inner, value => lum(value) < .001)) < .001);
  await clear();

  const base = {id: 'a', tag: 'article', choice: 'darken', at: 1};
  const card = await css('.promo-card', 'backgroundColor');
  await setStored([{...base, path: ['.never-here'], count: 1}]);
  let state = await until(status, value => value.fixes?.[0]?.state === 'missing');
  check('a fix that matches nothing is skipped', state.fixes[0].state === 'missing' && !(await tab.eval(`document.querySelectorAll('[data-oled-night-fix]').length`)), state);
  await setStored([{...base, path: ['main *'], count: 1}]);
  state = await until(status, value => value.fixes?.[0]?.state === 'too-many');
  check('a fix that matches far more than when saved is skipped', state.fixes[0].state === 'too-many' && await css('.promo-card', 'backgroundColor') === card && !(await tab.eval(`document.querySelectorAll('[data-oled-night-fix]').length`)), state);
  for (const path of [['html'], ['body'], ['p::('], [], 'x', ['*']]) await setStored([{...base, path, count: 1}]);
  await wait(300);
  check('damaged or whole-page fixes never repaint the page', await css('.promo-card', 'backgroundColor') === card && !(await tab.eval(`document.querySelectorAll('[data-oled-night-fix]').length`)));
  await clear();

  await fix('.promo-card', 'darken');
  await press('done');
  await tab.eval(`window.__fixWrites=0;new MutationObserver(r=>window.__fixWrites+=r.length).observe(document,{subtree:true,attributes:true,childList:true});0`);
  await wait(1500);
  check('a page at rest is not rewritten by saved fixes', await tab.eval('window.__fixWrites') === 0, await tab.eval('window.__fixWrites'));

  const popup = await browser.open();
  await popup.size(360, 760);
  await browser.send('Page.addScriptToEvaluateOnNewDocument', {source: `if(globalThis.chrome?.tabs){chrome.tabs.query=async()=>[{id:${tabId},windowId:1,url:${JSON.stringify(page)}}];window.close=()=>{window.__closed=true}}`}, popup.sessionId);
  await popup.go(`chrome-extension://${id}/popup.html`);
  const popupText = () => popup.eval(`document.getElementById('fixCount').hidden?'':document.getElementById('fixCount').textContent`);
  check('popup shows how many fixes the site has', /1 saved fix\b/.test(await until(popupText, Boolean)), await popupText());
  const popupSize = await popup.eval(`({height:document.body.getBoundingClientRect().height,width:document.body.scrollWidth})`);
  check('popup with saved fixes still fits the browser popup', popupSize.height <= 600 && popupSize.width <= 360, popupSize);
  if (evidence) writeFileSync(join(evidence, 'popup.png'), Buffer.from((await browser.send('Page.captureScreenshot', {format: 'png'}, popup.sessionId)).data, 'base64'));
  await popup.eval(`document.getElementById('report').click()`);
  const details = await until(() => popup.eval(`document.getElementById('reportPreview').open&&!document.getElementById('reportFixes').hidden?document.getElementById('reportFixes').textContent:''`), Boolean);
  check('report preview shows the fix details it would include', /Darken this/.test(details) && !/promo-card/.test(await popup.eval(`document.getElementById('reportDiagnostics').textContent`)), details);
  if (evidence) writeFileSync(join(evidence, 'popup-report.png'), Buffer.from((await browser.send('Page.captureScreenshot', {format: 'png'}, popup.sessionId)).data, 'base64'));
  await popup.eval(`document.getElementById('reportCancel').click()`);
  await popup.eval(`document.getElementById('fixPage').click()`);
  check('popup button starts pick mode and closes the popup', await until(async () => !(await gone()), Boolean) && await until(() => popup.eval('!!window.__closed'), Boolean));
  await press('cancel');
  await popup.eval(`document.getElementById('resetFixes').click()`);
  check('popup can remove every fix for the site', !(await until(stored, value => !value.length)).length && await until(popupText, value => !value) === '');

  await fix('.promo-card', 'darken');
  await press('report');
  const offer = await until(() => admin.eval(`chrome.storage.local.get('oledFixReport').then(v=>v.oledFixReport||null)`), Boolean, 1500);
  const note = await ui(`root.textContent`);
  check('reporting a fix hands over to the popup without sending anything', !!offer || /popup/i.test(note || ''), {offer, note});
  await admin.eval(`chrome.storage.local.set({oledFixReport:{tabId:${tabId},host:'${HOST}',at:Date.now()}})`);
  await popup.go(`chrome-extension://${id}/popup.html`);
  check('the popup opens the report preview after a fix', await until(() => popup.eval(`document.getElementById('reportPreview').open`), Boolean));
  check('the offer is used once', !(await admin.eval(`chrome.storage.local.get('oledFixReport').then(v=>v.oledFixReport||null)`)));
  if (!(await gone())) await key('Escape');

  await start();
  await browser.send('Extensions.uninstall', {id}).catch(async () => admin.eval('chrome.runtime.reload()').catch(() => {}));
  check('removing or reloading the extension clears fixes and pick mode', !(await until(traces, found => !found.length, 5000)).length, await traces());
  check('no page errors', !browser.errors.length, browser.errors.slice(0, 3));
} catch (error) { check('page fixes run', false, error.stack || String(error)); }
finally {
  await browser.close(); server.closeAllConnections?.(); server.close();
  console.log(`${checks.filter(Boolean).length}/${checks.length} passed`);
  process.exit(checks.every(Boolean) ? 0 : 1);
}
