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

export async function classChurnScenario({ open, close, url, check }) {
  const tab = await open(url('127.0.0.1', 'class-churn.html'));
  try {
    await tab.eval(quiet);
    const marked = await tab.eval(`document.querySelectorAll('[data-oled-night]').length`);
    const lede = `getComputedStyle(document.querySelector('.card .lede')).color`;
    const before = await tab.eval(lede);
    await tab.eval(`window.__transitions = 0; document.addEventListener('transitionrun', () => window.__transitions++, true)`);
    const records = await tab.eval(`(window.__churnStart = () => document.documentElement.classList.add('alt'), ${quiet})`);
    const transitions = await tab.eval('window.__transitions');
    const after = await tab.eval(lede);
    const [r, g, b] = (after.match(/[\d.]+/g) || []).map(Number);
    check('class churn re-read picks up a cross-origin class rule', after !== before && b > r + 30, `${before} -> ${after}`);
    check('class churn re-read writes under one record per two marked elements', marked > 1500 && records * 2 < marked, `${records} records for ${marked} marked elements`);
    check('class churn re-read starts no page transitions', transitions === 0, `${transitions} transitionrun events`);
  } finally { await close(tab); }
}
