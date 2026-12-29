(() => {
  if (globalThis.__oledAudit) return;
  const nodes = [];
  const SWITCH = /(^|[-_ ])(switch|toggle)([-_ ]|$)/i;
  const CONTROL = 'button, [role="button"], input[type="submit"], input[type="button"], a';
  const all = root => [...root.querySelectorAll('*')].flatMap(e => e.shadowRoot ? [e, ...all(e.shadowRoot)] : [e]);
  const parentOf = node => node.parentElement || node.getRootNode().host || null;
  const idOf = node => { let i = nodes.indexOf(node); if (i < 0) { i = nodes.length; nodes.push(node); } return i; };
  const describe = node => {
    const classes = String(node.className?.baseVal ?? node.className ?? '').split(/\s+/).filter(c => c && !/\d{3}|__|^.{31,}$/.test(c)).slice(0, 2);
    return node.localName + classes.map(c => '.' + c).join('');
  };
  const ownText = node => [...node.childNodes].filter(n => n.nodeType === 3).map(n => n.data).join(' ').replace(/\s+/g, ' ').trim();
  function shown(node, rect) {
    if (!rect.width || !rect.height) return false;
    if (rect.bottom < 0 || rect.top > innerHeight * 3 || rect.right < 0 || rect.left > innerWidth) return false;
    for (let n = node; n && n.nodeType === 1; n = parentOf(n)) {
      const s = getComputedStyle(n);
      if (s.visibility === 'hidden' || s.display === 'none' || +s.opacity < .1) return false;
      if (s.clip === 'rect(0px, 0px, 0px, 0px)' || (s.position === 'absolute' && s.overflow === 'hidden' && Element.prototype.getBoundingClientRect.call(n).width <= 1)) return false;
    }
    return true;
  }
  function backdrop(node) {
    const layers = [];
    let image = false;
    for (let n = node; n && n.nodeType === 1; n = parentOf(n)) {
      const s = getComputedStyle(n);
      if (s.backgroundImage !== 'none' && !/^linear-gradient\(/.test(s.backgroundImage)) image = true;
      if (n !== node && /^(img|video|canvas|picture)$/.test(n.localName)) image = true;
      const c = s.backgroundColor;
      if (c && c !== 'rgba(0, 0, 0, 0)' && c !== 'transparent') { layers.push(c); if (!/rgba/.test(c) || /,\s*1\)$/.test(c)) break; }
    }
    return { layers: layers.reverse(), image };
  }
  function inkOf(node, s) {
    if (node instanceof SVGElement) return s.fill === 'none' ? null : s.fill;
    return s.webkitTextFillColor && s.webkitTextFillColor !== s.color ? s.webkitTextFillColor : s.color;
  }
  function rectOf(node) { const r = Element.prototype.getBoundingClientRect.call(node); return { x: r.x + scrollX, y: r.y + scrollY, width: r.width, height: r.height }; }
  function covered(node) {
    const r = Element.prototype.getBoundingClientRect.call(node);
    return [[.5, .5], [.2, .2], [.8, .2], [.2, .8], [.8, .8]].some(([fx, fy]) => {
      const x = r.left + r.width * fx, y = r.top + r.height * fy;
      if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) return false;
      const top = document.elementFromPoint(x, y);
      if (!top || top === node || node.contains(top) || top.contains(node)) return false;
      const s = getComputedStyle(top), fill = s.backgroundColor.match(/[\d.]+/g)?.map(Number) || [];
      return /^(img|video|canvas|iframe)$/.test(top.localName) || (fill.length === 4 ? fill[3] >= .9 : fill.length === 3);
    });
  }
  function item(node, kind) {
    const s = getComputedStyle(node), back = backdrop(node), r = Element.prototype.getBoundingClientRect.call(node);
    return { id: idOf(node), kind, what: describe(node), text: (ownText(node) || node.getAttribute('aria-label') || node.textContent || '').trim().slice(0, 40),
      rect: rectOf(node), ink: inkOf(node, s), fill: s.backgroundColor, layers: back.layers, imageBackdrop: back.image, size: parseFloat(s.fontSize), weight: +s.fontWeight || 400,
      checked: node.matches?.('input') ? node.checked : node.getAttribute('aria-checked') === 'true', inView: r.top >= 0 && r.bottom <= innerHeight * 3, covered: covered(node) };
  }
  // How many times the invert engine turns this element's colors. Even is real.
  function flipsOf(node) { let n = 0; for (let p = node; p; p = p.assignedSlot || parentOf(p)) if (/#oled-night-(?:flip|restore)/.test(getComputedStyle(p).filter)) n++; return n; }
  function scan(pictures = false) {
    const out = [];
    for (const node of all(document)) {
      if (/^(script|style|noscript|template|head|meta|link|title|option)$/.test(node.localName)) continue;
      const r = Element.prototype.getBoundingClientRect.call(node);
      if (!shown(node, r)) continue;
      const svgText = node instanceof SVGElement && /^(text|tspan)$/.test(node.localName);
      if ((ownText(node) && !(node instanceof SVGElement)) || (svgText && ownText(node))) out.push(item(node, svgText ? 'svgtext' : 'text'));
      const graphic = r.width >= 8 && r.height >= 8 && r.width <= 320 && r.height <= 320;
      const clippedImage = graphic && node.childElementCount === 1 && /^(hidden|clip)$/.test(getComputedStyle(node).overflowX) &&
        getComputedStyle(node.firstElementChild).content.startsWith('url(');
      if (graphic && !ownText(node) && !node.textContent.trim() && !node.closest('svg svg, svg :not(svg)') && (clippedImage || node.localName === 'svg' || node.localName === 'img' || node.localName === 'canvas' || (getComputedStyle(node).backgroundImage !== 'none' && !/gradient\(/.test(getComputedStyle(node).backgroundImage)))) out.push(item(node, 'icon'));
      if (pictures && r.width >= 24 && r.height >= 24 && (/^(img|video|canvas)$/.test(node.localName) || !node.textContent.trim() && /url\(/.test(getComputedStyle(node).backgroundImage)))
        out.push({ ...item(node, 'picture'), turn: node.getAttribute('data-oled-night-turn'), flips: flipsOf(node) });
      if (node.matches(CONTROL) && r.width >= 40 && r.height >= 24 && node.textContent.trim()) out.push(item(node, 'control'));
      const aspect = r.width / r.height;
      if ((node.getAttribute('role') === 'switch' || (node.matches('input[type="checkbox"]') && node.getAttribute('role') === 'switch') || (SWITCH.test(String(node.className?.baseVal ?? node.className ?? '')) && !node.textContent.trim())) && r.height >= 10 && r.height <= 40 && aspect >= 1.3 && aspect <= 3.2) out.push(item(node, 'switch'));
    }
    return out;
  }
  function again(ids) {
    return ids.map(id => { const node = nodes[id]; if (!node?.isConnected) return null; const s = getComputedStyle(node); const back = backdrop(node);
      return { id, rect: rectOf(node), ink: inkOf(node, s), fill: s.backgroundColor, layers: back.layers, imageBackdrop: back.image, size: parseFloat(s.fontSize), weight: +s.fontWeight || 400, covered: covered(node) }; });
  }
  function hoverTargets(limit = 12) {
    const out = [];
    for (const node of all(document)) {
      if (out.length >= limit) break;
      const r = Element.prototype.getBoundingClientRect.call(node);
      if (r.top < 0 || r.bottom > innerHeight || !r.width) continue;
      const chart = node.localName === 'svg' && r.width >= 200 && r.height >= 100 && node.querySelectorAll('*').length >= 30;
      if (chart) { for (const f of [.2, .5, .8, .95]) out.push({ x: r.x + r.width * f, y: r.y + r.height * .5, chart: true }); continue; }
      if (node.matches('[aria-haspopup="true"], [aria-haspopup="menu"], [aria-describedby], [data-tooltip], [data-tip]') && shown(node, r)) out.push({ x: r.x + r.width / 2, y: r.y + r.height / 2 });
    }
    return out.slice(0, limit);
  }
  function visibleText() { return scan().filter(i => i.kind === 'text' || i.kind === 'svgtext').map(i => i.id); }
  function settle(quiet = 800, max = 10000) {
    return new Promise(done => { let last = performance.now(); const start = last;
      const watch = new MutationObserver(() => { last = performance.now(); });
      watch.observe(document.documentElement, { attributes: true, subtree: true, childList: true });
      const tick = () => { const now = performance.now(); if (now - last > quiet || now - start > max) { watch.disconnect(); done(Math.round(now - start)); } else setTimeout(tick, 100); }; tick(); });
  }
  function gapMonitor() {
    let last = performance.now(), longest = 0, timer;
    const tick = () => { const now = performance.now(); longest = Math.max(longest, now - last); last = now; timer = setTimeout(tick, 20); };
    timer = setTimeout(tick, 20);
    return () => { clearTimeout(timer); return Math.round(Math.max(longest, performance.now() - last)); };
  }
  let stopGap = null;
  globalThis.__oledAudit = { scan, again, hoverTargets, visibleText, settle,
    startGaps() { stopGap = gapMonitor(); return true; }, stopGaps() { const v = stopGap ? stopGap() : null; stopGap = null; return v; },
    active() { return document.documentElement.matches('[data-oled-night-root], [data-oled-night-light-invert]'); } };
})();
