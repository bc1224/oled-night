(() => {
  if (globalThis.__oledInteract) return;
  const all = root => [...root.querySelectorAll('*')].flatMap(e => e.shadowRoot ? [e, ...all(e.shadowRoot)] : [e]);
  const parentOf = node => node.parentElement || node.getRootNode().host || null;
  const BANNER = /consent|cookie|gdpr|onetrust|privacy-banner|cmp/i;
  const PRIVATE = /pass|card|cvc|cvv|ccnum|login|user|e-?mail|phone|otp|zip|postal|ssn|account|iban|routing/i;
  const describe = node => {
    const classes = String(node.className?.baseVal ?? node.className ?? '').split(/\s+/).filter(c => c && !/\d{3}|__|^.{31,}$/.test(c)).slice(0, 2);
    return node.localName + (node.id && node.id.length < 32 ? '#' + node.id : '') + classes.map(c => '.' + c).join('');
  };
  const rect = node => { const r = node.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; };
  const inView = r => r.width >= 8 && r.height >= 8 && r.y >= 0 && r.x >= 0 && r.y + r.height <= innerHeight && r.x + r.width <= innerWidth;
  const visible = node => { const r = rect(node); if (!inView(r)) return false; const s = getComputedStyle(node); return s.visibility !== 'hidden' && +s.opacity > .1 && node.checkVisibility?.() !== false; };
  const onTop = node => { const r = node.getBoundingClientRect(), top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !!top && (top === node || node.contains(top) || top.contains(node)); };
  function safe(node) {
    for (let n = node; n && n.nodeType === 1; n = parentOf(n)) {
      if (BANNER.test(n.id || '') || BANNER.test(String(n.className?.baseVal ?? n.className ?? '')) || BANNER.test(n.getAttribute('aria-label') || '')) return false;
      if (n.localName === 'a' && n.hasAttribute('href')) return false;
    }
    const form = node.closest('form');
    if (form && form.querySelector('input[type="password"], input[autocomplete^="cc-"]')) return false;
    if (node.matches('[type="submit"], [type="image"], [disabled], [aria-disabled="true"]')) return false;
    return true;
  }
  function field() {
    const fields = all(document).filter(n => n.matches?.('input, textarea, [contenteditable=""], [contenteditable="true"]'));
    const ok = n => {
      if (n.matches('input') && !/^(search|text|)$/.test(n.getAttribute('type') || '')) return false;
      const words = [n.name, n.id, n.getAttribute('autocomplete'), n.getAttribute('aria-label'), n.placeholder].join(' ');
      return !PRIVATE.test(words) && !n.readOnly && visible(n) && onTop(n) && safe(n);
    };
    const search = n => n.matches('input[type="search"], [role="combobox"], [role="searchbox"]') || /search|query|^q$|keyword/i.test([n.name, n.id, n.getAttribute('aria-label'), n.placeholder].join(' '));
    const pick = fields.find(n => ok(n) && search(n)) || fields.find(n => ok(n) && n.matches('textarea, [contenteditable]')) || fields.find(ok);
    return pick ? { what: describe(pick), rect: rect(pick), placeholder: !!pick.placeholder } : null;
  }
  function openers(limit = 6) {
    const out = [];
    for (const n of all(document)) {
      if (out.length >= limit) break;
      if (!n.matches?.('button[aria-expanded="false"], [role="button"][aria-expanded="false"], summary, [role="tab"][aria-selected="false"], button[aria-haspopup]:not([aria-haspopup="false"])')) continue;
      if (!visible(n) || !onTop(n) || !safe(n)) continue;
      out.push({ what: describe(n), rect: rect(n) });
    }
    return out;
  }
  function hovers(limit = 10) {
    const out = [], seen = new Set();
    for (const n of all(document)) {
      if (out.length >= limit) break;
      if (!n.matches?.('[aria-haspopup], [aria-describedby], [title], [data-tooltip], [data-tip], nav a, header a, [role="menuitem"]')) continue;
      if (!visible(n) || !onTop(n)) continue;
      const r = rect(n), key = Math.round(r.x / 40) + ',' + Math.round(r.y / 40);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ what: describe(n), x: r.x + r.width / 2, y: r.y + r.height / 2 });
    }
    return out;
  }
  function paragraph() {
    for (const n of all(document)) {
      if (!n.matches?.('p, li, td, dd, blockquote, span, div')) continue;
      const own = [...n.childNodes].filter(c => c.nodeType === 3).map(c => c.data).join(' ').replace(/\s+/g, ' ').trim();
      if (own.length < 40 || n.isContentEditable || !visible(n) || !onTop(n) || !safe(n)) continue;
      const r = rect(n);
      if (r.height > 160) continue;
      return { what: describe(n), rect: r, text: own.slice(0, 40) };
    }
    return null;
  }
  function focused() {
    let n = document.activeElement;
    while (n?.shadowRoot?.activeElement) n = n.shadowRoot.activeElement;
    if (!n || n === document.body || n === document.documentElement) return null;
    const r = rect(n);
    return inView(r) ? { what: describe(n), rect: r, scroll: scrollY } : null;
  }
  let longest = 0, observer = null;
  globalThis.__oledInteract = {
    field, openers, hovers, paragraph, focused,
    href: () => location.href,
    expanded: (x, y) => { const n = document.elementFromPoint(x, y)?.closest('[aria-expanded]'); return n?.getAttribute('aria-expanded') === 'true'; },
    blur() { document.activeElement?.blur?.(); getSelection()?.removeAllRanges(); return true; },
    startLong() { longest = 0; observer?.disconnect(); observer = new PerformanceObserver(list => { for (const e of list.getEntries()) longest = Math.max(longest, e.duration); }); observer.observe({ type: 'longtask' }); return true; },
    stopLong() { observer?.disconnect(); observer = null; return Math.round(longest); }
  };
})();
