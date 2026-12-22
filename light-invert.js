(function () {
  "use strict";

  // Invert for light pages. One filter on the root flips the whole page, and a
  // second flip ("turn") gives a region its own colors back: photos, dark
  // sections and vivid controls. A light panel inside such a region is turned
  // again. Only these region edges are marked, never ordinary text or cards.
  const TURN = "data-oled-night-turn", RAISE = "data-oled-night-raise", PAINT = "data-oled-night-scrim";
  const FILTER = "oled-night-flip", BACK = "oled-night-restore";
  const FLIP = `url("#${FILTER}")`, RESTORE = `url("#${BACK}")`;
  const MEDIA = "img, video, iframe, embed, object";
  const SKIP = /^(?:script|style|link|meta|head|title|template|noscript|br|wbr|source|track|param|option|optgroup|col|colgroup)$/;

  // Two color changes that undo each other. RESTORE runs first, on a photo,
  // and halves its color so that nothing leaves the range; FLIP then runs on
  // the whole page and brings it back exactly. invert() with hue-rotate() is
  // its own reverse but clips, which dulls saturated photos. Vivid page colors
  // do overflow FLIP, and that overflow becomes brightness, so blue and violet
  // links stay readable on black. Restored photos never overflow.
  const WEIGHTS = [.34, .4, .26], FADE = .5, LIFT = .5;
  const rows = (own, share, offset) => [0, 1, 2].map(row => WEIGHTS.map((weight, i) => +((i === row ? own : 0) - share * weight).toFixed(4)).join(" ") + ` 0 ${offset}`).join(" ") + " 0 0 0 1 0";
  const recolor = ({ r, g, b, a }, change) => {
    const channels = [r, g, b].map(value => value / 255);
    return `rgba(${change(channels, channels.reduce((sum, value, i) => sum + value * WEIGHTS[i], 0)).map(value => Math.round(255 * Math.min(1, Math.max(0, value)))).join(", ")}, ${a})`;
  };
  const restoreColor = color => recolor(color, (channels, grey) => channels.map(value => 1 - grey + FADE * (value - grey)));
  const flipColor = color => recolor(color, (channels, grey) => {
    const raw = channels.map(value => 1 - grey + (value - grey) / FADE), over = raw.reduce((sum, value) => sum + Math.max(0, value - 1), 0);
    return raw.map(value => Math.min(1, Math.max(0, value)) + LIFT * over);
  });

  function addFilter(scope) {
    if (scope.getElementById(FILTER)) return;
    const make = (name, attributes, children = []) => {
      const node = document.createElementNS("http://www.w3.org/2000/svg", name);
      for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
      node.append(...children);
      return node;
    };
    const matrix = (values, rest) => make("feColorMatrix", { type: "matrix", values, ...rest });
    const filter = (id, steps) => make("filter", { id, x: "0", y: "0", width: "1", height: "1", "color-interpolation-filters": "sRGB" }, steps);
    const sum = `${LIFT} ${LIFT} ${LIFT} 0 0 `;
    const svg = make("svg", { id: "oled-night-flip-svg", "aria-hidden": "true", width: "0", height: "0" }, [
      filter(FILTER, [
        matrix(rows(1 / FADE, 1 + 1 / FADE, 1), { in: "SourceGraphic", result: "flipped" }),
        matrix(rows(1 / FADE, 1 + 1 / FADE, 0), { in: "SourceGraphic" }),
        matrix(sum.repeat(3) + "0 0 0 1 0", { result: "over" }),
        make("feComposite", { operator: "arithmetic", in: "flipped", in2: "over", k1: "0", k2: "1", k3: "1", k4: "0" })
      ]),
      filter(BACK, [matrix(rows(FADE, 1 + FADE, 1))])
    ]);
    svg.style.cssText = "position:absolute;width:0;height:0;pointer-events:none";
    (scope === document ? document.documentElement : scope).append(svg);
  }

  const markRules = `
    [${TURN}="1"] { filter: var(--oln-own-filter, ) ${RESTORE} !important; }
    [${TURN}="2"] { filter: var(--oln-own-filter, ) ${FLIP} !important; }
    [${TURN}="ink"] { filter: url("#oled-night-logo-ink") ${RESTORE} !important; }
    [${TURN}="0"]:is(${MEDIA}) { filter: none !important; }
    [${RAISE}] { z-index: var(--oln-raise) !important; }
    [${RAISE}="static"] { position: relative !important; }
    [${PAINT}~="self"] { background-color: var(--oln-scrim) !important; }
    [${PAINT}~="before"]::before { background-color: var(--oln-scrim-before) !important; }
    [${PAINT}~="after"]::after { background-color: var(--oln-scrim-after) !important; }`;

  const pageRules = layer => {
    const root = "html[data-oled-night-light-invert]", unread = `:not([${TURN}]):not([${TURN}] *)`;
    return `@layer ${layer} {
      ${root} { filter: ${FLIP} !important; color-scheme: light !important; }
      html[data-oled-night-light-invert="bare"]:not([data-oled-night-transparent-frame]) { background-color: #fff !important; }
      ${root} :is(${MEDIA})${unread} { filter: ${RESTORE} !important; }
      ${root} :is(:modal, :popover-open)${unread} { filter: ${FLIP} !important; }
      ${markRules}
      ${root}[data-oled-night-dim] :is(img, video):is([${TURN}="1"], ${unread}) { filter: brightness(.78) ${RESTORE} !important; }
    }`;
  };

  function start({ colors, layer, preserve, surfaceOf, staysFlipped, needsLift, addLiftFilter, writeInline, isDarkPage, onDarkPage }) {
    const inside = new WeakMap(), authored = new WeakMap(), scopes = new Set(), waitingHosts = new Set(), queue = new Set();
    const sheet = document.createElement("style");
    sheet.id = "oled-night-light-invert-sheet";
    sheet.textContent = pageRules(layer);
    let shadowSheet = null, frame = 0, timer = 0, stopped = false, backed = false, settled = false;

    const flatParent = node => node.assignedSlot || (node.parentNode instanceof ShadowRoot ? node.parentNode.host : node.parentElement);
    const flatChildren = node => {
      if (node.shadowRoot) return node.shadowRoot.children;
      if (node.localName === "slot") { const given = node.assignedElements(); if (given.length) return given; }
      return node.children;
    };
    const dark = color => colors.luminance(color) < .2;
    const vivid = color => colors.chroma(color) > .45;

    // The page's own layering of an element. Once marked, its computed style
    // shows our filter and order, so the first reading is kept.
    function layering(element, style) {
      if (authored.has(element) && (element.hasAttribute(TURN) || element.hasAttribute(RAISE))) return authored.get(element);
      const filter = style.filter === "none" || /#oled-night-(?:flip|restore)/.test(style.filter) ? null : style.filter;
      const holds = style.transform !== "none" || !!filter || style.perspective !== "none" || /paint|layout|strict|content/.test(style.contain) || /transform|filter/.test(style.willChange);
      const stacks = holds || style.zIndex !== "auto" && style.position !== "static" || style.opacity !== "1" || style.isolation === "isolate" || /fixed|sticky/.test(style.position);
      const facts = { filter, holds, stacks, position: style.position };
      authored.set(element, facts);
      return facts;
    }

    // A filter becomes the containing block of fixed and absolute children and
    // seals their stacking order. Report whether that would move anything, and
    // the order the region needs so its menus still open above the page.
    function reach(element, { holds, stacks, position }) {
      let raise = 0, moves = false;
      if (holds && stacks) return { moves, raise };
      const placed = new Map([[element, position !== "static"]]);
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_ELEMENT);
      for (let node = walker.nextNode(), seen = 0; node && seen < 4000 && !moves; node = walker.nextNode(), seen++) {
        const own = getComputedStyle(node), anchored = placed.get(node.parentElement);
        placed.set(node, anchored || own.position !== "static" || own.transform !== "none");
        if (own.position === "static") continue;
        if (!holds && own.position === "fixed" && own.display !== "none") moves = true;
        if (!anchored && !holds && own.position === "absolute" && !(parseFloat(own.width) <= 2)) moves = true;
        if (!stacks && +own.zIndex > raise) raise = +own.zIndex;
      }
      return { moves, raise };
    }

    // A filter also lifts an unpositioned element over positioned ones that
    // come before it in the page, such as a badge before its photo or a form
    // before its banner. Raise those to where they were.
    const lifts = new WeakMap(), lifted = new Set(), drawnOver = new WeakSet();
    function uncover(element, order = 1) {
      const box = element.getBoundingClientRect();
      if (!box.width || !box.height) return;
      for (let node = element, depth = 0; node && node !== document.body && depth < 14; node = node.parentElement, depth++) {
        if (depth) { const facts = layering(node, getComputedStyle(node)); if (facts.stacks || facts.position !== "static") return; }
        for (let other = node.previousElementSibling, seen = 0; other && seen < 12; other = other.previousElementSibling, seen++) {
          if (SKIP.test(other.localName)) continue;
          const style = getComputedStyle(other);
          if (style.position === "static" || !lifts.has(other) && style.zIndex !== "auto" && style.zIndex !== "0") continue;
          const r = other.getBoundingClientRect();
          if (Math.min(r.right, box.right) - Math.max(r.left, box.left) <= 0 || Math.min(r.bottom, box.bottom) - Math.max(r.top, box.top) <= 0) continue;
          layering(other, style);
          lifts.set(other, Math.max(order, lifts.get(other) || 0));
          lifted.add(other);
        }
      }
    }

    const shown = element => element.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) ?? true;

    // Text placed beside a photo in the page but drawn on top of it.
    function findOverlays(root) {
      const found = new Set();
      const photos = root.matches?.("img, video") ? [root] : [...root.querySelectorAll("img, video")];
      for (const photo of photos.slice(0, 400)) {
        const box = photo.getBoundingClientRect();
        if (box.width < 160 || box.height < 90 || !shown(photo) || photo.localName === "img" && staysFlipped(photo)) continue;
        for (let node = photo, depth = 0; node.parentElement && node.parentElement !== document.body && depth < 8; node = node.parentElement, depth++) {
          const frame = node.parentElement.getBoundingClientRect();
          if (frame.width * frame.height > box.width * box.height * 3) break;
          if (node.parentElement.childElementCount > 12) continue;
          for (const other of node.parentElement.children) {
            if (other === node || SKIP.test(other.localName)) continue;
            const r = other.getBoundingClientRect(), area = r.width * r.height;
            if (!area) continue;
            const across = Math.min(r.right, box.right) - Math.max(r.left, box.left), down = Math.min(r.bottom, box.bottom) - Math.max(r.top, box.top);
            if (across > 0 && down > 0 && across * down >= area * .8 && getComputedStyle(other).position !== "fixed") found.add(other);
          }
        }
      }
      return found;
    }

    // A dark layer placed behind its siblings holds no text itself, so the
    // text drawn on it has to keep its own colors too.
    function findLayered(children, overlays) {
      if (children.length < 2 || children.length > 12) return;
      for (const layer of children) {
        if (layer.childElementCount > 1 || SKIP.test(layer.localName) || layer.matches(MEDIA)) continue;
        const style = getComputedStyle(layer);
        if (style.position !== "absolute" && style.position !== "fixed" || layer.textContent.trim()) continue;
        const color = surfaceOf(style)?.color;
        if (!color || !dark(color) && !vivid(color)) continue;
        const box = layer.getBoundingClientRect();
        if (box.height <= 88 && box.width <= 480) continue;
        for (const other of children) {
          if (other === layer) continue;
          const r = other.getBoundingClientRect(), area = r.width * r.height;
          const across = Math.min(r.right, box.right) - Math.max(r.left, box.left), down = Math.min(r.bottom, box.bottom) - Math.max(r.top, box.top);
          if (area && across > 0 && down > 0 && across * down >= area * .8) overlays.add(other);
        }
      }
    }

    // The page may dim itself with a translucent dark layer, often a pseudo
    // element. Flipped, that layer would whiten the page.
    function scrimOf(style, limit) {
      if (style.backgroundColor === CLEAR) return null;
      const color = colors.parseColor(style.backgroundColor);
      return color && color.a >= .25 && color.a < limit && dark(color) && colors.chroma(color) < .05 ? restoreColor(color) : null;
    }

    const CLEAR = "rgba(0, 0, 0, 0)";
    function wantsOwnColors(element, style, own) {
      if (style.backgroundColor === CLEAR && style.backgroundImage === "none") return { own };
      const surface = surfaceOf(style);
      if (!surface) return { own };
      const box = element.getBoundingClientRect(), unknown = !box.width;
      const small = unknown ? !element.childElementCount : box.height <= 88 && box.width <= 480;
      if (surface.image) return { own: own || unknown || box.width >= 120 && box.height >= 60 };
      const color = surface.color;
      const field = () => element.matches("input, textarea, select") || small && !!element.querySelector("input:not([type=hidden]), textarea");
      if (own) return { own: vivid(color) || colors.luminance(color) <= .45 || small && !field(), color };
      return { own: vivid(color) || dark(color) && !small, color };
    }

    const hasText = element => { for (const node of element.childNodes) if (node.nodeType === 3 && node.data.trim()) return true; return false; };

    function decideMedia(element, state) {
      if (state.own) return state.flipped ? "1" : "0";
      if (element.localName === "img") {
        if (staysFlipped(element)) return state.flipped ? "0" : "2";
        if (state.flipped && needsLift(element)) { addLiftFilter(); return "ink"; }
      }
      return state.flipped ? "1" : "0";
    }

    const gather = (root, selector) => new Set([...root.matches(selector) ? [root] : [], ...root.querySelectorAll(selector)]);

    // Returns false when the time runs out with elements left to read.
    function walk({ pending, writes, overlays, kept, raised }, deadline = Infinity) {
      for (let read = 1; pending.length; read++) {
        if (read % 32 === 0 && performance.now() > deadline) return false;
        const [element, state] = pending.pop();
        if (SKIP.test(element.localName) || element.id?.startsWith("oled-night-")) continue;
        if (element.matches(MEDIA)) {
          const turn = decideMedia(element, state), facts = turn === "0" ? null : layering(element, getComputedStyle(element));
          if (facts && !facts.stacks && facts.position === "static") uncover(element);
          writes.push([element, { turn, filter: turn === "0" ? null : facts.filter }]);
          continue;
        }
        if (element.localName === "svg" || element.localName === "canvas") continue;
        if (element.localName.includes("-")) { if (element.shadowRoot) watch(element.shadowRoot); else waitingHosts.add(element); }
        if (element.hasAttribute(PAINT)) element.removeAttribute(PAINT);
        const style = getComputedStyle(element);
        const above = raised.has(element);
        if (overlays.has(element)) drawnOver.add(element); else drawnOver.delete(element);
        const flipped = above ? false : state.flipped;
        const base = element.matches(":fullscreen") || (above ? false : state.own || overlays.has(element));
        const { own, color } = kept.has(element) ? { own: true } : wantsOwnColors(element, style, base);
        const marks = {};
        let next = { flipped, own };
        if (own === flipped && (own !== base || above || color || base !== state.own || own)) {
          const facts = layering(element, style), { moves, raise } = reach(element, facts);
          if (!moves && style.display !== "contents") {
            marks.turn = flipped ? "1" : "2";
            if (!facts.stacks && facts.position === "static") uncover(element, raise || 1);
            if (raise) marks.raise = [facts.position === "static" ? "static" : "", raise];
            marks.filter = facts.filter;
            next = { flipped: !flipped, own };
          } else if (color && style.backgroundImage === "none" && !hasText(element)) marks.paint = (flipped ? restoreColor : flipColor)(color);
          else if (hasText(element)) next = { flipped, own: !flipped };
        } else if (above) marks.turn = "0";
        if (!marks.turn && !marks.paint && flipped && !own) {
          marks.paint = scrimOf(style, .5);
          if (style.position === "fixed") for (const side of ["before", "after"]) {
            const pseudo = getComputedStyle(element, `::${side}`);
            if (pseudo.content !== "none") marks[side] = scrimOf(pseudo, 1.01);
          }
        }
        if (lifts.has(element) && !marks.raise) marks.raise = ["", lifts.get(element)];
        if (Object.values(marks).some(Boolean) || element.hasAttribute(TURN) || element.hasAttribute(RAISE)) writes.push([element, marks]);
        inside.set(element, next);
        const children = [...flatChildren(element)];
        if (next.flipped && !next.own) findLayered(children, overlays);
        for (const child of children) pending.push([child, next]);
      }
      return true;
    }

    function plan(root, writes) {
      const job = { pending: [], writes, overlays: findOverlays(root), kept: gather(root, preserve), raised: gather(root, ":modal, :popover-open, :fullscreen") };
      const state = root === document.body ? { flipped: true, own: false } : inside.get(flatParent(root)) || { flipped: true, own: false };
      if (root === document.body) { inside.set(root, state); for (const child of flatChildren(root)) job.pending.push([child, state]); }
      else {
        // The layer or photo behind this root may lie outside it.
        if (drawnOver.has(root)) job.overlays.add(root);
        else if (state.flipped && !state.own) findLayered([...flatChildren(flatParent(root))], job.overlays);
        job.pending.push([root, state]);
      }
      return job;
    }

    // The first reading happens before the page shows. Later readings of the
    // whole page are spread over frames, so typing and scrolling stay smooth.
    let recheck = null, recheckFrame = 0;
    function continueRecheck() {
      recheckFrame = 0;
      if (stopped || !recheck) return;
      if (!walk(recheck, performance.now() + 6)) { recheckFrame = requestAnimationFrame(continueRecheck); return; }
      apply(recheck.writes.filter(([element]) => element.isConnected));
      recheck = null;
      for (const observer of observers) onMutations(observer.takeRecords().filter(record => !/^(?:style|data-oled)/.test(record.attributeName || "")));
    }

    const setMark = (element, name, value) => {
      if (value === undefined || value === null) { if (element.hasAttribute(name)) element.removeAttribute(name); }
      else if (element.getAttribute(name) !== value) element.setAttribute(name, value);
    };

    function apply(writes) {
      for (const [element, marks] of writes) {
        setMark(element, TURN, marks.turn);
        setMark(element, RAISE, marks.raise?.[0]);
        setMark(element, PAINT, [marks.paint && "self", marks.before && "before", marks.after && "after"].filter(Boolean).join(" ") || null);
        const styles = new Map();
        for (const [name, value] of [["--oln-own-filter", marks.filter || null], ["--oln-raise", marks.raise ? String(marks.raise[1]) : null], ["--oln-scrim", marks.paint || null], ["--oln-scrim-before", marks.before || null], ["--oln-scrim-after", marks.after || null]])
          if (value !== null || element.style.getPropertyValue(name)) styles.set(name, value);
        writeInline(element, styles);
      }
      for (const element of lifted) if (!element.hasAttribute(RAISE)) {
        setMark(element, RAISE, "");
        writeInline(element, new Map([["--oln-raise", String(lifts.get(element))]]));
      }
      lifted.clear();
    }

    // The bare browser canvas is white and sits outside the root filter, so a
    // page without any background of its own needs one to flip.
    function backPage() {
      const root = document.documentElement;
      root.setAttribute("data-oled-night-light-invert", "");
      const bare = [root, document.body].every(element => { const color = colors.parseColor(getComputedStyle(element).backgroundColor); return !color || color.a < .05; });
      if (bare) root.setAttribute("data-oled-night-light-invert", "bare");
    }

    // Photos and the text over them can sit a few levels apart, so a changed
    // node is judged from a nearby ancestor when that ancestor is small.
    function scopeOf(node) {
      let scope = node;
      for (let depth = 0; depth < 3; depth++) {
        const parent = scope.parentElement;
        if (!parent || parent === document.body || parent === document.documentElement || parent.getElementsByTagName("*").length > 150) break;
        scope = parent;
      }
      return scope;
    }

    function flush() {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      frame = timer = 0;
      if (stopped || !document.body) return;
      if (isDarkPage()) { onDarkPage(); return; }
      addFilter(document);
      if (!sheet.isConnected) (document.head || document.documentElement).append(sheet);
      const roots = new Set();
      for (const node of queue) if (node.isConnected) roots.add(node === document.body || node === document.documentElement ? document.body : scopeOf(node));
      queue.clear();
      const writes = [];
      if (roots.has(document.body)) {
        if (!backed) { backed = true; backPage(); }
        const job = plan(document.body, writes);
        if (settled) {
          cancelAnimationFrame(recheckFrame);
          recheck = job;
          recheckFrame = requestAnimationFrame(continueRecheck);
        } else walk(job);
        settled = document.readyState === "complete";
      } else for (const root of roots) {
        let covered = false;
        for (let parent = flatParent(root); parent && !covered; parent = flatParent(parent)) covered = roots.has(parent);
        if (!covered) walk(plan(root, writes));
      }
      apply(writes);
      for (const observer of observers) observer.takeRecords();
    }

    function schedule(node) {
      if (node) queue.add(node);
      if (frame || timer || stopped) return;
      frame = requestAnimationFrame(flush);
      timer = setTimeout(flush, document.hidden ? 50 : 250);
    }

    const watched = { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "style", "src", "srcset", "open", "hidden"] };
    const looks = new WeakMap();
    // Animations rewrite inline styles every frame; only paint, visibility and
    // placement can change a region.
    const look = element => { const { backgroundColor, backgroundImage, display, position, visibility } = element.style; return [backgroundColor, backgroundImage, display, position, visibility].join("|"); };
    const onMutations = records => {
      for (const record of records) {
        const node = record.target;
        if (record.type === "childList") {
          for (const added of record.addedNodes) if (added.nodeType === 1 && !added.id?.startsWith("oled-night-")) queue.add(added);
        } else if (record.attributeName === "style") {
          const now = look(node);
          if (looks.get(node) === now || !looks.has(node) && now === "||||") continue;
          looks.set(node, now);
          queue.add(node);
        } else queue.add(node);
      }
      if (queue.size) schedule();
    };
    const observers = [];
    const observe = root => {
      const observer = new MutationObserver(onMutations);
      observer.observe(root, watched);
      observers.push(observer);
    };

    function watch(scope) {
      if (scopes.has(scope)) return;
      scopes.add(scope);
      waitingHosts.delete(scope.host);
      addFilter(scope);
      try {
        if (!shadowSheet) { shadowSheet = new CSSStyleSheet(); shadowSheet.replaceSync(`@layer ${layer} { ${markRules} }`); }
        scope.adoptedStyleSheets = [...scope.adoptedStyleSheets, shadowSheet];
      } catch {}
      observe(scope);
    }

    const rescan = () => schedule(document.body);
    const themes = new MutationObserver(() => { backed = false; schedule(document.body); });
    const onToggle = event => { if (event.target instanceof Element) schedule(event.target); };
    // A color read while it fades is not the final one.
    const onFade = event => { if (event.propertyName === "background-color" && event.target instanceof Element && !event.pseudoElement && !event.target.matches(":hover")) schedule(event.target); };
    const onSheet = event => { const name = event.target?.localName; if (name === "link" || name === "style") rescan(); else if (name === "img") schedule(event.target); };
    const findHosts = () => {
      for (const host of waitingHosts) if (!host.isConnected) waitingHosts.delete(host); else if (host.shadowRoot) queue.add(host);
      if (queue.size) schedule();
    };
    const hostTimers = [400, 1500, 4000].map(delay => setTimeout(findHosts, delay));

    addFilter(document);
    (document.head || document.documentElement).append(sheet);
    document.documentElement.setAttribute("data-oled-night-light-invert", "");
    observe(document.documentElement);
    themes.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-theme", "data-color-mode", "data-mode", "data-bs-theme", "theme"] });
    document.addEventListener("toggle", onToggle, true);
    document.addEventListener("fullscreenchange", rescan);
    document.addEventListener("load", onSheet, true);
    document.addEventListener("transitionend", onFade, true);
    document.addEventListener("DOMContentLoaded", rescan);
    addEventListener("load", rescan);
    queue.add(document.body || document.documentElement);
    flush();

    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      cancelAnimationFrame(recheckFrame);
      hostTimers.forEach(clearTimeout);
      themes.disconnect();
      for (const observer of observers) observer.disconnect();
      document.removeEventListener("toggle", onToggle, true);
      document.removeEventListener("fullscreenchange", rescan);
      document.removeEventListener("load", onSheet, true);
      document.removeEventListener("transitionend", onFade, true);
      document.removeEventListener("DOMContentLoaded", rescan);
      removeEventListener("load", rescan);
      for (const scope of [document, ...scopes]) {
        for (const element of scope.querySelectorAll(`[${TURN}], [${RAISE}], [${PAINT}]`)) {
          for (const name of [TURN, RAISE, PAINT]) element.removeAttribute(name);
          writeInline(element, new Map([["--oln-own-filter", null], ["--oln-raise", null], ["--oln-scrim", null], ["--oln-scrim-before", null], ["--oln-scrim-after", null]]));
          if (element.getAttribute("style") === "") element.removeAttribute("style");
        }
        scope.getElementById("oled-night-flip-svg")?.remove();
        if (scope !== document && shadowSheet) try { scope.adoptedStyleSheets = scope.adoptedStyleSheets.filter(item => item !== shadowSheet); } catch {}
      }
      sheet.remove();
      document.documentElement.removeAttribute("data-oled-night-light-invert");
    };
  }

  globalThis.OledNightLightInvert = { start, flipColor, restoreColor };
})();
