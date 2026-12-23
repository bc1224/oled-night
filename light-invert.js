(function () {
  "use strict";

  // Invert for light pages. One filter on the root flips the whole page, and a
  // second flip ("turn") gives a region its own colors back: photos, dark
  // sections and vivid controls. A light panel inside such a region is turned
  // again. Only these region edges are marked, never ordinary text or cards.
  const TURN = "data-oled-night-turn", RAISE = "data-oled-night-raise", PAINT = "data-oled-night-scrim";
  const FILTER = "oled-night-flip", BACK = "oled-night-restore", DEEPEN = "oled-night-deepen";
  const FLIP = `url("#${FILTER}")`, RESTORE = `url("#${BACK}")`;
  const MEDIA = "img, video, iframe, embed, object";
  const SKIP = /^(?:script|style|link|meta|head|title|template|noscript|br|wbr|source|track|param|option|optgroup|col|colgroup)$/;

  // Two color changes that undo each other. RESTORE runs first, on a photo,
  // and halves its color so that nothing leaves the range; FLIP then runs on
  // the whole page and brings it back exactly. invert() with hue-rotate() is
  // its own reverse but clips, which dulls saturated photos. Vivid page colors
  // do overflow FLIP. They are pulled toward a middle grey by the size of that
  // overflow, so a blue link stays the same blue and gets light enough to read
  // on black. Restored photos never overflow.
  const WEIGHTS = [.34, .4, .26], FADE = .5, PULL = 1.1, MIDDLE = .55;
  const rows = (own, share, offset) => [0, 1, 2].map(row => WEIGHTS.map((weight, i) => +((i === row ? own : 0) - share * weight).toFixed(4)).join(" ") + ` 0 ${offset}`).join(" ") + " 0 0 0 1 0";
  const recolor = ({ r, g, b, a }, change) => {
    const channels = [r, g, b].map(value => value / 255);
    return `rgba(${change(channels, channels.reduce((sum, value, i) => sum + value * WEIGHTS[i], 0)).map(value => Math.round(255 * Math.min(1, Math.max(0, value)))).join(", ")}, ${a})`;
  };
  const restoreColor = color => recolor(color, (channels, grey) => channels.map(value => 1 - grey + FADE * (value - grey)));
  const flipColor = color => recolor(color, (channels, grey) => {
    const raw = channels.map(value => 1 - grey + (value - grey) / FADE), over = raw.reduce((sum, value) => sum + Math.max(0, value - 1), 0);
    return raw.map(value => Math.min(1, Math.max(0, value)) * Math.max(0, 1 - PULL * over) + PULL * MIDDLE * over + Math.max(0, value - 1));
  });

  // A pale photo behind text would light up the page. Dark tones stay, and the
  // lighter a tone is above the middle, the darker it gets, so white turns
  // black. Each entry is the share of its light that a tone keeps.
  const DEEP = Array.from({ length: 41 }, (_, i) => i / 40).map(tone => +(tone <= .4 ? 1 : .4 * (1 - tone) / (.6 * tone)).toFixed(4)).join(" ");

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
    const opaque = values => values.replace(/0 0 0 1 0$/, "0 0 0 0 1");
    const each = (own, shared, offset) => [0, 1, 2].map(row => [0, 1, 2].map(i => +((i === row ? own : 0) + shared).toFixed(4)).join(" ") + ` 0 ${offset}`).join(" ") + " 0 0 0 0 1";
    const svg = make("svg", { id: "oled-night-flip-svg", "aria-hidden": "true", width: "0", height: "0" }, [
      filter(FILTER, [
        matrix(opaque(rows(1 / FADE, 1 + 1 / FADE, 1)), { in: "SourceGraphic", result: "flipped" }),
        matrix(opaque(rows(1 / FADE, 1 + 1 / FADE, 0)), { in: "SourceGraphic", result: "over" }),
        matrix(each(0, -PULL, 1), { in: "over", result: "keep" }),
        matrix(each(1, PULL * MIDDLE, 0), { in: "over", result: "add" }),
        make("feComposite", { operator: "arithmetic", in: "flipped", in2: "keep", k1: "1", k2: "0", k3: "0", k4: "0", result: "pulled" }),
        make("feComposite", { operator: "arithmetic", in: "pulled", in2: "add", k1: "0", k2: "1", k3: "1", k4: "0", result: "light" }),
        make("feComposite", { operator: "in", in: "light", in2: "SourceGraphic" })
      ]),
      filter(BACK, [matrix(rows(FADE, 1 + FADE, 1))]),
      filter(DEEPEN, [
        matrix(opaque(rows(0, -1, 0)), { in: "SourceGraphic", result: "grey" }),
        make("feComponentTransfer", { in: "grey", result: "scale" }, ["R", "G", "B"].map(channel => make(`feFunc${channel}`, { type: "table", tableValues: DEEP }))),
        make("feComposite", { operator: "arithmetic", in: "SourceGraphic", in2: "scale", k1: "1", k2: "0", k3: "0", k4: "0" })
      ])
    ]);
    svg.style.cssText = "position:absolute;width:0;height:0;pointer-events:none";
    (scope === document ? document.documentElement : scope).append(svg);
  }

  const markRules = `
    [${TURN}="1"] { filter: var(--oln-own-filter, ) ${RESTORE} !important; }
    [${TURN}="2"] { filter: var(--oln-own-filter, ) ${FLIP} !important; }
    [${TURN}="deep"] { filter: var(--oln-own-filter, ) url("#${DEEPEN}") ${RESTORE} !important; }
    [${TURN}="ink"] { filter: url("#oled-night-block-ink") ${RESTORE} !important; }
    [${TURN}="line"] { filter: url("#oled-night-logo-ink") ${RESTORE} !important; }
    [${TURN}="0"]:is(${MEDIA}) { filter: none !important; }
    [${RAISE}] { z-index: var(--oln-raise) !important; }
    [${RAISE}="static"] { position: relative !important; }
    [${PAINT}] { transition: none !important; }
    [${PAINT}~="ink"] { color: var(--oln-ink) !important; }
    [${PAINT}~="fill"] { fill: var(--oln-fill) !important; }
    [${PAINT}~="stroke"] { stroke: var(--oln-stroke) !important; }
    [${PAINT}~="self"] { background-color: var(--oln-scrim) !important; }
    [${PAINT}~="back"] { background-image: var(--oln-back) !important; background-blend-mode: normal, color, difference, multiply !important; background-color: rgb(46 46 46) !important; }
    [${PAINT}~="before"]::before { background-color: var(--oln-scrim-before) !important; }
    [${PAINT}~="after"]::after { background-color: var(--oln-scrim-after) !important; }`;

  // The filter covers the root's own box, so a short page needs a tall root. A
  // frame may be sized to its content, so only the top page is stretched.
  const pageRules = layer => {
    const root = "html[data-oled-night-light-invert]", unread = `:not([${TURN}]):not([${TURN}] *)`;
    return `@layer ${layer} {
      ${root} { filter: ${FLIP} !important; color-scheme: light !important; }
      ${window === top ? `${root} { min-height: 100vh !important; }` : ""}
      ${root} { scrollbar-color: rgb(58 58 66) #000 !important; }
      ${root} body { scrollbar-color: auto; }
      html[data-oled-night-light-invert="bare"]:not([data-oled-night-transparent-frame]) { background-color: #fff !important; }
      ${root} :is(${MEDIA})${unread} { filter: ${RESTORE} !important; }
      ${root} :is(:modal, :popover-open)${unread} { filter: ${FLIP} !important; }
      ${markRules}
      ${root}[data-oled-night-dim] :is(img, video):is([${TURN}="1"], ${unread}) { filter: brightness(.78) ${RESTORE} !important; }
    }`;
  };

  function start({ colors, layer, preserve, surfaceOf, staysFlipped, needsLift, needsLineLift, addLiftFilter, writeInline, isDarkPage, onDarkPage }) {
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
      const filter = style.filter === "none" || /#oled-night-(?:flip|restore|deepen)/.test(style.filter) ? null : style.filter;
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

    // Dark text set straight on a photo means that the photo is pale there.
    // Its pixels often cannot be read, because it comes from another site.
    function hasDarkText(layers, photo, box) {
      if (box.width < 240 || box.height < 140) return false;
      let ink = 0, all = 0;
      for (const layer of layers) {
        const walker = document.createTreeWalker(layer, NodeFilter.SHOW_TEXT);
        for (let seen = 0; seen < 300 && all < 600 && walker.nextNode(); seen++) {
          const length = walker.currentNode.data.trim().length, holder = walker.currentNode.parentElement;
          if (!length || !holder || SKIP.test(holder.localName)) continue;
          const r = holder.getBoundingClientRect();
          if (r.width <= 2 || r.height <= 2 || r.right <= box.left || r.left >= box.right || r.bottom <= box.top || r.top >= box.bottom || !shown(holder)) continue;
          let plate = false;
          for (let node = holder; node && node !== photo && !plate; node = node === layer ? null : node.parentElement) {
            const style = getComputedStyle(node);
            plate = style.backgroundImage !== "none" || (colors.parseColor(style.backgroundColor)?.a ?? 0) >= .5;
          }
          if (plate) continue;
          all += length;
          const color = colors.parseColor(getComputedStyle(holder).color);
          if (color && dark(color) && !holder.closest(`[${PAINT}~="ink"]`)) ink += length;
        }
      }
      return all >= 12 && ink >= all * .7;
    }

    // Text placed beside a photo in the page but drawn on top of it.
    function findOverlays(root, backdrops) {
      const found = new Set();
      const photos = root.matches?.("img, video") ? [root] : [...root.querySelectorAll("img, video")];
      for (const photo of photos.slice(0, 400)) {
        const box = photo.getBoundingClientRect();
        if (box.width < 160 || box.height < 90 || !shown(photo) || photo.localName === "img" && staysFlipped(photo)) continue;
        const over = [];
        for (let node = photo, depth = 0; node.parentElement && node.parentElement !== document.body && depth < 8; node = node.parentElement, depth++) {
          const frame = node.parentElement.getBoundingClientRect();
          if (frame.width * frame.height > box.width * box.height * 3) break;
          if ([...node.parentElement.children].filter(other => !SKIP.test(other.localName)).length > 12) continue;
          for (const other of node.parentElement.children) {
            if (other === node || SKIP.test(other.localName)) continue;
            const r = other.getBoundingClientRect(), area = r.width * r.height;
            if (!area) continue;
            const across = Math.min(r.right, box.right) - Math.max(r.left, box.left), down = Math.min(r.bottom, box.bottom) - Math.max(r.top, box.top);
            if (across > 0 && down > 0 && across * down >= area * .8 && getComputedStyle(other).position !== "fixed") over.push(other);
          }
        }
        if (hasDarkText(over, photo, box)) backdrops.add(photo);
        else for (const other of over) found.add(other);
      }
      return found;
    }

    // A card filled by its photo shows the photo, not its own background.
    function filledByPhoto(element, backdrops) {
      const box = element.getBoundingClientRect();
      if (box.width < 160 || box.height < 90) return false;
      for (const photo of [...element.querySelectorAll("img, video")].slice(0, 3)) {
        if (backdrops.has(photo)) continue;
        const r = photo.getBoundingClientRect();
        const across = Math.min(r.right, box.right) - Math.max(r.left, box.left), down = Math.min(r.bottom, box.bottom) - Math.max(r.top, box.top);
        if (across >= box.width * .95 && down >= box.height * .95 && shown(photo) && (photo.localName === "video" || photo.complete && photo.naturalWidth && !staysFlipped(photo))) return true;
      }
      return false;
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

    const CLEAR = "rgba(0, 0, 0, 0)", BUTTON = 'button, a, [role="button"], input[type="submit"], input[type="button"]';
    function wantsOwnColors(element, style, own) {
      if (style.backgroundColor === CLEAR && style.backgroundImage === "none") return { own };
      const surface = surfaceOf(style);
      if (!surface) return { own };
      const box = element.getBoundingClientRect(), unknown = !box.width;
      const small = unknown ? !element.childElementCount : box.height <= 88 && box.width <= (element.matches(BUTTON) ? 960 : 480);
      if (surface.image) return { image: true, own: own || unknown || box.width >= 120 && box.height >= 60 };
      const color = surface.color;
      const field = () => element.matches("input, textarea, select") || small && !!element.querySelector("input:not([type=hidden]), textarea");
      if (own) return { own: vivid(color) || colors.luminance(color) <= .45 || small && !field(), color };
      // A small empty block of color is a key or a choice of color.
      const swatch = !unknown && box.width <= 40 && box.height <= 40 && colors.chroma(color) > .15 && !element.childElementCount && !element.textContent.trim();
      return { own: swatch || vivid(color) || dark(color) && !small, color };
    }

    // An off-white tint doubles in strength when flipped and turns brown or
    // navy. A large surface with a barely visible tint becomes a plain grey,
    // and one with a pale color stays dark enough for its text.
    function plainTint(element, style, color, box = element.getBoundingClientRect()) {
      if (!color || color.a < .95 || style.backgroundImage !== "none" || colors.luminance(color) < .6) return null;
      const tint = colors.chroma(color);
      if (!tint || vivid(color)) return null;
      if (box.height <= 88 && box.width <= 480 && (tint <= .15 || element.closest(BUTTON))) return null;
      const grey = Math.round(color.r * WEIGHTS[0] + color.g * WEIGHTS[1] + color.b * WEIGHTS[2]);
      const kept = tint > .045 ? .25 : 0;
      return `rgb(${[color.r, color.g, color.b].map(value => Math.round(grey + (value - grey) * kept)).join(", ")})`;
    }

    // A brand color stays as it is on black, unless it is too dark to see.
    function brandColor(color) {
      let seen = color;
      for (let step = 1; step <= 40 && colors.luminance(seen) < .1; step++) {
        const top = Math.max(color.r, color.g, color.b), low = Math.min(color.r, color.g, color.b), lift = step / 40;
        const scale = (top + (255 - top) * lift) / top, floor = 160 * Math.max(0, lift - .5);
        seen = { a: color.a, r: Math.min(255, color.r * scale), g: Math.min(255, color.g * scale), b: Math.min(255, color.b * scale) };
        if (floor > low) for (const key of ["r", "g", "b"]) seen[key] = floor + seen[key] * (255 - floor) / 255;
      }
      return seen;
    }

    // Near-white ink on a light page has something dark behind it that is not
    // an ancestor, such as a hero under a see-through header, so it keeps its
    // color. A small plate behind it, drawn by a pseudo element, a neighbor or
    // a canvas, is flipped together with its label instead.
    const pale = color => color && color.a >= .5 && colors.luminance(color) > .7;
    function onPlate(element, canvases) {
      const box = element.getBoundingClientRect(), x = box.left + box.width / 2, y = box.top + box.height / 2;
      if (canvases.some(canvas => { const r = canvas.getBoundingClientRect(); return r.width >= box.width && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom; })) return true;
      const paints = style => { const color = colors.parseColor(style.backgroundColor); return color?.a >= .3 || style.backgroundImage !== "none"; };
      for (let node = element, depth = 0; node && node !== document.body && depth < 5; node = flatParent(node), depth++) {
        for (const side of ["::before", "::after"]) {
          const style = getComputedStyle(node, side);
          if (style.content !== "none" && paints(style) && parseFloat(style.width) >= box.width * .6) return true;
        }
        const row = node.parentElement?.childElementCount <= 6 ? node.parentElement.children : [];
        for (const other of row) {
          if (other === node || SKIP.test(other.localName)) continue;
          const style = getComputedStyle(other);
          if (style.position !== "absolute" && style.position !== "fixed" || !paints(style)) continue;
          const r = other.getBoundingClientRect();
          if (r.height <= 88 && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return true;
        }
      }
      return false;
    }

    // A see-through header is laid over a hero. When most of its labels are
    // near white the hero is dark, and the header keeps all its colors.
    function overDark(element, style, canvases) {
      if (!/absolute|fixed|sticky/.test(style.position) || style.backgroundImage !== "none" || (colors.parseColor(style.backgroundColor)?.a ?? 0) >= .3) return false;
      const box = element.getBoundingClientRect();
      if (box.width < 480 || !box.height || box.height > 220) return false;
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      let light = 0, all = 0;
      for (let seen = 0; seen < 400 && all < 16 && walker.nextNode(); seen++) {
        const holder = walker.currentNode.parentElement;
        if (!walker.currentNode.data.trim() || !holder || SKIP.test(holder.localName)) continue;
        const r = holder.getBoundingClientRect();
        if (r.width <= 2 || r.height <= 2 || r.top < box.top - 1 || r.bottom > box.bottom + 1 || !shown(holder)) continue;
        all++;
        if (pale(colors.parseColor(getComputedStyle(holder).color)) && !onPlate(holder, canvases)) light++;
      }
      return all >= 2 && light >= all * .6;
    }

    // An icon painted in its label's color goes with the label.
    function besideLabel(svg) {
      const home = svg.closest(BUTTON) || svg.parentElement;
      if (!home) return false;
      const walker = document.createTreeWalker(home, NodeFilter.SHOW_TEXT);
      for (let seen = 0; seen < 12 && walker.nextNode(); seen++) {
        const holder = walker.currentNode.parentElement;
        if (!walker.currentNode.data.trim() || !holder || svg.contains(holder)) continue;
        const box = holder.getBoundingClientRect();
        if (box.width > 2 && box.height > 2) return true;
      }
      return false;
    }

    // Icons and drawings in the page's code. Brand colors keep their paint and
    // black ink flips to white, part by part. A white mark on a colored plate
    // keeps its own color with the plate.
    const SHAPES = "path, circle, rect, ellipse, polygon, polyline, line, text, use";
    const brand = color => color && color.a >= .08 && colors.chroma(color) > .2;
    function paintDrawing(svg, writes, state, canvases) {
      const parts = [...svg.querySelectorAll(SHAPES)].filter(part => !part.closest("symbol, defs, mask, clipPath, pattern, marker"));
      let whole = !!svg.querySelector("image"), inked = false;
      const read = [], ink = getComputedStyle(svg).color;
      let companion = null;
      for (const part of parts.slice(0, 60)) {
        const marked = part.getAttribute(PAINT);
        if (marked !== null) part.setAttribute(PAINT, "read");
        const style = getComputedStyle(part), paints = { fill: style.fill, stroke: style.stroke };
        if (marked !== null) part.setAttribute(PAINT, marked);
        const seen = { part, marked };
        for (const kind of ["fill", "stroke"]) {
          if (paints[kind].startsWith("url(")) whole = true;
          else if (paints[kind] !== "none") {
            seen[kind] = colors.parseColor(paints[kind]);
            if (paints[kind] === ink && brand(seen[kind]) && (companion ??= besideLabel(svg))) seen[kind] = null;
          }
        }
        read.push(seen);
        const link = part.localName === "use" ? part.getAttribute("href") : null;
        if (link?.startsWith("#")) {
          const shared = svg.getRootNode().getElementById?.(link.slice(1));
          for (const shape of shared ? [...shared.matches(SHAPES) ? [shared] : [], ...shared.querySelectorAll(SHAPES)].slice(0, 20) : []) {
            const paint = getComputedStyle(shape).fill, color = paint === "none" ? null : colors.parseColor(paint);
            if (paint.startsWith("url(") || brand(color) && colors.luminance(color) >= .1) whole = true;
            else if (color?.a >= .5 && dark(color) && shape.hasAttribute("fill")) inked = true;
          }
        }
      }
      const vividParts = read.filter(({ fill, stroke }) => brand(fill) || brand(stroke)).length;
      inked ||= read.some(({ part, fill, stroke }) => part.localName !== "use" && [fill, stroke].some(color => color?.a >= .5 && dark(color) && !brand(color)));
      if (parts.length > 60) whole = vividParts > 24;
      whole &&= !inked;
      const inks = read.flatMap(({ fill, stroke }) => [fill, stroke]).filter(color => color?.a >= .08);
      const light = !whole && !state.dim && inks.length > 0 && inks.every(pale) && svg.getBoundingClientRect().width <= 64 && !onPlate(svg, canvases);
      const plates = [];
      for (const { part, marked, fill, stroke } of read) {
        const marks = {};
        if (!whole && parts.length <= 60 && (vividParts || light)) {
          let own = light;
          if (plates.length && !brand(fill)) {
            const r = part.getBoundingClientRect();
            own = r.width > 0 && plates.some(p => r.left >= p.left - 1 && r.right <= p.right + 1 && r.top >= p.top - 1 && r.bottom <= p.bottom + 1);
          }
          for (const [kind, color] of [["fill", fill], ["stroke", stroke]]) if (color?.a >= .08 && (own || brand(color))) marks[kind] = restoreColor(own ? color : brandColor(color));
          if (brand(fill) && fill.a >= .9) plates.push(part.getBoundingClientRect());
        }
        if (marks.fill || marks.stroke || marked !== null) writes.push([part, marks]);
      }
      const facts = whole ? layering(svg, getComputedStyle(svg)) : null;
      if (facts && !facts.stacks && facts.position === "static") uncover(svg);
      if (whole || svg.hasAttribute(TURN)) writes.push([svg, whole ? { turn: "1", filter: facts.filter } : {}]);
    }
    function clearDrawing(svg, writes) {
      for (const part of svg.querySelectorAll(`[${PAINT}]`)) writes.push([part, {}]);
      if (svg.hasAttribute(TURN)) writes.push([svg, {}]);
    }

    const hasText = element => { for (const node of element.childNodes) if (node.nodeType === 3 && node.data.trim()) return true; return false; };

    function decideMedia(element, state, backdrops) {
      if (state.own) return state.flipped ? "1" : "0";
      if (state.flipped && backdrops.has(element)) return "deep";
      if (element.localName === "img") {
        if (staysFlipped(element)) return state.flipped ? "0" : "2";
        if (state.flipped && needsLift(element)) { addLiftFilter("block"); return "ink"; }
        if (state.flipped && needsLineLift(element)) { addLiftFilter("logo"); return "line"; }
      }
      return state.flipped ? "1" : "0";
    }

    const gather = (root, selector) => new Set([...root.matches(selector) ? [root] : [], ...root.querySelectorAll(selector)]);

    // Returns false when the time runs out with elements left to read.
    function walk({ pending, writes, overlays, kept, raised, canvases, backdrops }, deadline = Infinity) {
      for (let read = 1; pending.length; read++) {
        if (read % 32 === 0 && performance.now() > deadline) return false;
        const [element, state] = pending.pop();
        if (SKIP.test(element.localName) || element.id?.startsWith("oled-night-")) continue;
        if (element.matches(MEDIA)) {
          const turn = decideMedia(element, state, backdrops), facts = turn === "0" ? null : layering(element, getComputedStyle(element));
          if (facts && !facts.stacks && facts.position === "static") uncover(element);
          writes.push([element, { turn, filter: turn === "0" ? null : facts.filter }]);
          continue;
        }
        if (element.localName === "svg") { (state.flipped && !state.own ? paintDrawing : clearDrawing)(element, writes, state, canvases); continue; }
        if (element.localName === "canvas") continue;
        if (element.localName.includes("-")) { if (element.shadowRoot) watch(element.shadowRoot); else waitingHosts.add(element); }
        const painted = element.hasAttribute(PAINT);
        if (painted) element.setAttribute(PAINT, "read");
        const style = getComputedStyle(element);
        const above = raised.has(element);
        if (overlays.has(element)) drawnOver.add(element); else drawnOver.delete(element);
        const flipped = above ? false : state.flipped;
        const base = element.matches(":fullscreen") || (above ? false : state.own || overlays.has(element) || flipped && !state.dim && overDark(element, style, canvases));
        let { own, color, image } = kept.has(element) ? { own: true } : wantsOwnColors(element, style, base);
        if (!own && color && filledByPhoto(element, backdrops)) own = image = true;
        // A pale picture in the background is repainted dark, as the flip will
        // show it, so that everything placed on it flips with the page.
        let back = null;
        if (own && image && flipped && !base && /^url\((?:"[^"]*"|[^)"]*)\)$/.test(style.backgroundImage) && hasDarkText([element], element, element.getBoundingClientRect())) {
          back = `linear-gradient(rgb(232 232 232 / .5), rgb(232 232 232 / .5)), ${style.backgroundImage}, linear-gradient(#fff, #fff), ${style.backgroundImage}`;
          own = image = false;
        }
        const marks = back ? { back } : {}, dim = image || (color ? colors.luminance(color) < .5 : !!state.dim);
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
          else if (color && style.backgroundImage === "none" && ![...element.children].some(child => child.textContent.trim())) {
            marks.paint = (flipped ? restoreColor : flipColor)(color);
            marks.ink = (flipped ? restoreColor : flipColor)(colors.parseColor(style.color));
          } else if (hasText(element)) next = { flipped, own: !flipped };
        } else if (above) marks.turn = "0";
        if (!marks.turn && !marks.paint && !back && flipped && !own) {
          marks.paint = scrimOf(style, .5) || plainTint(element, style, color);
          const cover = style.position === "fixed";
          if (cover || element.childElementCount < 40 && element.offsetHeight > 88 && element.offsetWidth > 480) for (const side of ["before", "after"]) {
            const pseudo = getComputedStyle(element, `::${side}`);
            if (pseudo.content !== "none") marks[side] = cover && scrimOf(pseudo, 1.01) || plainTint(element, pseudo, colors.parseColor(pseudo.backgroundColor), { width: parseFloat(pseudo.width) || 0, height: parseFloat(pseudo.height) || 0 });
          }
        }
        next.dim = dim;
        if (!marks.turn && !marks.ink && next.flipped && !next.own && !dim && hasText(element)) {
          const color = colors.parseColor(style.color);
          if (pale(color) && !/text/.test(style.webkitBackgroundClip) && !onPlate(element, canvases)) marks.ink = restoreColor(color);
        }
        if (lifts.has(element) && !marks.raise) marks.raise = ["", lifts.get(element)];
        if (Object.values(marks).some(Boolean) || element.hasAttribute(TURN) || element.hasAttribute(RAISE) || painted) writes.push([element, marks]);
        inside.set(element, next);
        const children = [...flatChildren(element)];
        if (next.flipped && !next.own) findLayered(children, overlays);
        for (const child of children) pending.push([child, next]);
      }
      return true;
    }

    function plan(root, writes) {
      const backdrops = new Set(), job = { pending: [], writes, backdrops, canvases: [...document.querySelectorAll("canvas")].slice(0, 12), overlays: findOverlays(root, backdrops), kept: gather(root, preserve), raised: gather(root, ":modal, :popover-open, :fullscreen") };
      const state = root === document.body ? { flipped: true, own: false } : inside.get(flatParent(root)) || { flipped: true, own: false };
      if (root === document.body) {
        inside.set(root, state);
        for (const element of [document.documentElement, root]) {
          const painted = element.hasAttribute(PAINT);
          if (painted) element.setAttribute(PAINT, "read");
          const style = getComputedStyle(element), paint = plainTint(element, style, colors.parseColor(style.backgroundColor));
          if (paint || painted) writes.push([element, { paint }]);
        }
        for (const child of flatChildren(root)) job.pending.push([child, state]);
      }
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
    // Some pages change their body on every frame, so a running recheck always
    // finishes, and the next one starts a little later.
    let recheck = null, recheckFrame = 0, recheckTimer = 0, recheckAgain = false, recheckDone = -Infinity;
    const newer = new Set();
    function askRecheck() {
      if (recheck) { recheckAgain = true; return; }
      if (!recheckTimer) recheckTimer = setTimeout(beginRecheck, Math.max(0, recheckDone + 300 - performance.now()));
    }
    function beginRecheck() {
      recheckTimer = 0;
      if (stopped || !document.body) return;
      if (!backed) { backed = true; backPage(); }
      newer.clear();
      recheck = plan(document.body, []);
      continueRecheck();
    }
    function continueRecheck() {
      recheckFrame = 0;
      if (stopped || !recheck) return;
      if (!walk(recheck, performance.now() + 6)) { recheckFrame = requestAnimationFrame(continueRecheck); return; }
      const { writes } = recheck;
      recheck = null;
      recheckDone = performance.now();
      apply(writes.filter(([element]) => element.isConnected && !newer.has(element)));
      for (const observer of observers) onMutations(observer.takeRecords().filter(record => !/^(?:style|data-oled)/.test(record.attributeName || "")));
      if (recheckAgain) { recheckAgain = false; askRecheck(); }
    }

    const setMark = (element, name, value) => {
      if (value === undefined || value === null) { if (element.hasAttribute(name)) element.removeAttribute(name); }
      else if (element.getAttribute(name) !== value) element.setAttribute(name, value);
    };

    function apply(writes) {
      for (const [element, marks] of writes) {
        setMark(element, TURN, marks.turn);
        setMark(element, RAISE, marks.raise?.[0]);
        setMark(element, PAINT, [marks.ink && "ink", marks.fill && "fill", marks.stroke && "stroke", marks.paint && "self", marks.back && "back", marks.before && "before", marks.after && "after"].filter(Boolean).join(" ") || null);
        const styles = new Map();
        for (const [name, value] of [["--oln-own-filter", marks.filter || null], ["--oln-raise", marks.raise ? String(marks.raise[1]) : null], ["--oln-ink", marks.ink || null], ["--oln-fill", marks.fill || null], ["--oln-stroke", marks.stroke || null], ["--oln-scrim", marks.paint || null], ["--oln-back", marks.back || null], ["--oln-scrim-before", marks.before || null], ["--oln-scrim-after", marks.after || null]])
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
        if (settled) { askRecheck(); roots.delete(document.body); }
        else {
          if (!backed) { backed = true; backPage(); }
          walk(plan(document.body, writes));
          settled = document.readyState === "complete";
        }
      }
      if (!roots.has(document.body)) for (const root of roots) {
        let covered = false;
        for (let parent = flatParent(root); parent && !covered; parent = flatParent(parent)) covered = roots.has(parent);
        if (!covered) walk(plan(root, writes));
      }
      apply(writes);
      if (recheck) for (const [element] of writes) newer.add(element);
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
      clearTimeout(recheckTimer);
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
          writeInline(element, new Map([["--oln-own-filter", null], ["--oln-raise", null], ["--oln-ink", null], ["--oln-fill", null], ["--oln-stroke", null], ["--oln-scrim", null], ["--oln-back", null], ["--oln-scrim-before", null], ["--oln-scrim-after", null]]));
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
