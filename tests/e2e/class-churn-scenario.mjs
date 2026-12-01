const quiet = `new Promise(resolve => {
  let last = performance.now(), records = 0;
  const observer = new MutationObserver(list => { for (const record of list) if (record.attributeName !== 'class') { records++; last = performance.now(); } });
  observer.observe(document, { subtree: true, attributes: true });
  const started = performance.now();
  const timer = setInterval(() => {
    if (performance.now() - last < 1500 && performance.now() - started < 20000) return;
    clearInterval(timer); observer.disconnect();
    resolve(records);
  }, 100);
  window.__churnStart?.();
})`;

const addClass = name => `(window.__churnStart = () => document.documentElement.classList.add('${name}'), ${quiet})`;
const luminance = rgb => {
  const [r, g, b] = (rgb.match(/[\d.]+/g) || []).slice(0, 3).map(v => { const c = +v / 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; });
  return .2126 * r + .7152 * g + .0722 * b;
};

export async function classChurnScenario({ open, close, url, check }) {
  const tab = await open(url('127.0.0.1', 'class-churn.html'));
  try {
    await tab.eval(quiet);
    const marked = await tab.eval(`document.querySelectorAll('[data-oled-night]').length`);
    const lede = `getComputedStyle(document.querySelector('.card .lede')).color`;
    const before = await tab.eval(lede);
    await tab.eval(addClass('menu-ready'));
    const neutral = await tab.eval(addClass('has-search'));
    check('class churn skips the page re-read for an unused class despite cross-origin and shadow sheets', neutral < 50, `${neutral} records for ${marked} marked elements`);
    const sale = `getComputedStyle(document.querySelector('x-sale').shadowRoot.querySelector('b')).color`;
    const saleBefore = await tab.eval(sale);
    const promo = await tab.eval(addClass('promo'));
    const promoBackground = await tab.eval(`getComputedStyle(document.querySelector('.promo-banner')).backgroundColor`);
    const saleInk = await tab.eval(sale);
    check('class churn repaints the few targets of a cross-origin class rule', luminance(promoBackground) < .12 && promo < 200, `${promoBackground}, ${promo} records`);
    const badge = `getComputedStyle(document.querySelector('x-badge').shadowRoot.querySelector('span')).color`;
    const badgeBefore = await tab.eval(badge);
    await tab.eval(addClass('hot'));
    const badgeInk = await tab.eval(badge);
    const [badgeRed, badgeGreen] = (badgeInk.match(/[\d.]+/g) || []).map(Number);
    check('class churn repaints a ::part rule gated by a cross-origin root class', badgeInk !== badgeBefore && luminance(badgeInk) > .15 && badgeRed > badgeGreen + 30, `${badgeBefore} -> ${badgeInk}`);
    await tab.eval(`window.__transitions = 0; document.addEventListener('transitionrun', () => window.__transitions++, true)`);
    const [saleRed, saleGreen] = (saleInk.match(/[\d.]+/g) || []).map(Number);
    check('class churn repaints shadow text inside a cross-origin class target', saleInk !== saleBefore && luminance(saleInk) > .3 && saleRed > saleGreen + 30, `${saleBefore} -> ${saleInk} on ${promoBackground}`);
    const records = await tab.eval(addClass('alt'));
    const transitions = await tab.eval('window.__transitions');
    const after = await tab.eval(lede);
    const [r, g, b] = (after.match(/[\d.]+/g) || []).map(Number);
    check('class churn re-read picks up a cross-origin class rule', after !== before && b > r + 30, `${before} -> ${after}`);
    check('class churn re-read writes fewer records than marked elements', marked > 1500 && records < marked, `${records} records for ${marked} marked elements`);
    check('class churn re-read starts no page transitions', transitions === 0, `${transitions} transitionrun events`);
    await tab.eval(addClass('night'));
    const night = await tab.eval(`JSON.stringify({mode: document.documentElement.getAttribute('data-oled-night-mode'), body: getComputedStyle(document.body).backgroundColor})`);
    const flipped = JSON.parse(night);
    check('class churn rereads page polarity for a cross-origin theme class on body', flipped.mode === 'crush' && luminance(flipped.body) < .01, night);
  } finally { await close(tab); }
  for (const [variant, name] of [['?host-context', 'a shadow :host-context rule'], ['?import', 'a cross-origin @import']]) {
    const page = await open(url('127.0.0.1', `class-churn.html${variant}`));
    try {
      await page.eval(quiet);
      await page.eval(addClass('menu-ready'));
      const records = await page.eval(addClass('has-search'));
      check(`class churn keeps the page re-read with ${name}`, records > 200, `${records} records`);
    } finally { await close(page); }
  }
}
