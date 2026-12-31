(function () {
  "use strict";
  const { idOf, childrenOf, childCountOf, childNodesOf, textOf, styleOf, parentOf } = globalThis.OledNightRead;

  // Invert for light pages. One filter on the root flips the whole page, and a
  // second flip ("turn") gives a region its own colors back: photos, dark
  // sections and vivid controls. A light panel inside such a region is turned
  // again. Only these region edges are marked, never ordinary text or cards.
  const TURN = "data-oled-night-turn", RAISE = "data-oled-night-raise", PAINT = "data-oled-night-scrim";
  const SHADOW = "data-oled-night-floating-shadow";
  const PAGE = "oled-night-flip-page", FILTER = "oled-night-flip", BACK = "oled-night-restore", DEEPEN = "oled-night-deepen";
  const FLIP_PAGE = `url("#${PAGE}")`, FLIP = `url("#${FILTER}")`, RESTORE = `url("#${BACK}")`;
  const MEDIA = "img, video, iframe, embed, object, input[type=image]";
  const SKIP = /^(?:script|style|link|meta|head|title|template|noscript|br|wbr|source|track|param|option|optgroup|col|colgroup)$/;

  // Two color changes that undo each other. RESTORE runs first, on a photo,
  // and takes half of its color away so that nothing leaves the range; FLIP then runs on
  // the whole page and brings it back exactly. invert() with hue-rotate() is
  // its own reverse but clips, which dulls saturated photos. Vivid page colors
  // do overflow FLIP. They are pulled toward a middle tone by the size of that
  // overflow, so a blue link stays the same blue and gets light enough to read
  // on black. Restored photos never overflow.
  //
  // In FLIP the pull is one see-through layer laid over the flipped color:
  // OVERFLOW gives how far red, green and blue overflow, PULLED the color of the
  // layer and SHARE how solid it is. The numbers were fitted so that greys and
  // restored photos get no layer at all.
  //
  // The whole page is flipped again on every frame, and without a graphics card
  // blending two layers costs far more than any number of color steps. So the
  // page gets its own flip, FLIP_PAGE, without a layer: only vivid blue and
  // purple come out too dark to read, so BLUE measures how vivid they are and
  // DARKER is what that takes off each channel before the flip, which makes the
  // result lighter. Greys and restored photos measure zero. The amount travels
  // from one step to the next as transparency, so the page has to be solid.
  //
  // Doubling the color again would turn every faint tint of a light page, such
  // as grey-green text or a pale card, into a strong one. So FLIP first weakens
  // the faint colors, and RESTORE strengthens them to match. Near black, small
  // steps between greys are hard to see, so FLIP lifts them a little and
  // RESTORE takes that off again. Lines and cards stand out as before.
  const WEIGHTS = [.34, .4, .26], FADE = .48, FAINT = .3, LIFT = .05, NONE = 128 / 255, SPAN = .67;
  const OVERFLOW = [[1.462, -1.4955, -.9528, -.2119], [-1.9062, 1.4717, -1.0686, -.2565], [-.8115, -.9569, 1.1268, -.1296]];
  const PULLED = [[3.349, -.113, .069, .5365], [-.024, 5, .058, .5473], [-.0765, -.165, 5, .5943]], SHARE = [1, 1, 1.395, 0];
  const BLUE = [-.36, -.5, .62, -.145], DARKER = [1.3, 1.3, 1.2];
  const tableOf = change => Array.from({ length: 256 }, (_, i) => +Math.min(1, Math.max(0, change(i / 255))).toFixed(5));
  const readTable = (table, value) => { const at = Math.min(1, Math.max(0, value)) * 255, i = Math.min(254, Math.floor(at)); return table[i] + (table[i + 1] - table[i]) * (at - i); };
  const signed = change => value => NONE + SPAN * Math.sign(value - NONE) * change(Math.abs(value - NONE) / SPAN);
  const CALM = tableOf(signed(size => size >= FAINT ? size : size * (.5 + .5 * size / FAINT)));
  const REVIVE = tableOf(signed(size => size >= FAINT ? size : FAINT * (Math.sqrt(1 + 8 * size / FAINT) - 1) / 2));
  const LIGHTEN = tableOf(tone => { const at = Math.min(1, Math.max(0, (tone - .015) / .345)); return tone + LIFT * Math.sin(Math.PI * at) ** 2 * (1 - at) ** .6; });
  const LOWER = tableOf(tone => { let i = 0; while (i < 254 && LIGHTEN[i + 1] < tone) i++; return (i + (tone - LIGHTEN[i]) / (LIGHTEN[i + 1] - LIGHTEN[i])) / 255; });

  // Both filters split a color into its grey and how far red and blue are from
  // that grey. Green follows from the other two. A filter step holds 256
  // values, so "no color" has to be exactly one of them or greys get a tint.
  const greyOf = channels => channels.reduce((sum, value, i) => sum + value * WEIGHTS[i], 0);
  const joined = (red, blue) => [red, -(WEIGHTS[0] * red + WEIGHTS[2] * blue) / WEIGHTS[1], blue];
  const recolor = ({ r, g, b, a }, change) => `rgba(${change([r, g, b].map(value => value / 255)).map(value => Math.round(255 * Math.min(1, Math.max(0, value)))).join(", ")}, ${a})`;
  const eased = (table, value) => (readTable(table, value * SPAN + NONE) - NONE) / SPAN;
  const restoreColor = color => recolor(color, channels => {
    const plain = channels.map(value => readTable(LOWER, value)), grey = greyOf(plain);
    return joined(...[plain[0], plain[2]].map(value => eased(REVIVE, FADE * (value - grey)))).map(value => 1 - grey + value);
  });
  const flipped = channels => {
    const grey = greyOf(channels);
    return joined(...[channels[0], channels[2]].map(value => eased(CALM, value - grey))).map(value => 1 - grey + value / FADE);
  };
  const pageColor = color => recolor(color, channels => {
    const vivid = Math.min(1, Math.max(0, channels.reduce((sum, value, i) => sum + value * BLUE[i], BLUE[3])));
    return flipped(channels.map((value, i) => Math.max(0, value - vivid * DARKER[i]))).map(value => readTable(LIGHTEN, value));
  });
  const flipColor = color => recolor(color, channels => {
    const raw = flipped(channels);
    const mixed = (rows, from) => rows.map(row => Math.min(1, Math.max(0, from.reduce((sum, value, i) => sum + value * row[i], row[3]))));
    const over = mixed(OVERFLOW, channels), layer = mixed(PULLED, over), [share] = mixed([SHARE], over);
    return raw.map((value, i) => readTable(LIGHTEN, value) * (1 - share) + layer[i] * share);
  });
  const line = values => values.map(value => +value.toFixed(5)).join(" ");
  const splitRows = (turned, share) => [
    line([...WEIGHTS.map(weight => turned ? -weight : weight), 0, turned ? 1 : 0]),
    ...[0, 2].map(channel => line([...WEIGHTS.map((weight, i) => ((i === channel ? 1 : 0) - weight) * share * SPAN), 0, NONE]))
  ].join(" ") + " 0 0 0 1 0";
  const joinRows = (turned, share, offset) => [[1, 0], [-WEIGHTS[0] / WEIGHTS[1], -WEIGHTS[2] / WEIGHTS[1]], [0, 1]].map(([red, blue]) =>
    line([turned ? -1 : 1, red * share / SPAN, blue * share / SPAN, 0, offset - (red + blue) * share * NONE / SPAN])).join(" ") + " 0 0 0 1 0";

  // A pale photo behind text would light up the page. In its backdrop, dark
  // tones stay, and the lighter a tone is above the middle, the darker it gets,
  // so white turns black. That would leave black patches on faces, so the rest
  // of the photo keeps its colors. Until the backdrop is known, or when there
  // is no clear one, the whole photo is dimmed evenly instead. Each entry is
  // the share of its light that a tone keeps.
  const curve = share => Array.from({ length: 41 }, (_, i) => +share(i / 40).toFixed(4)).join(" ");
  const DEEP = curve(tone => tone <= .4 ? 1 : .4 * (1 - tone) / (.6 * tone)), DIM = curve(tone => tone <= .2 ? 1 : (.2 + (tone - .2) * .2) / tone);

  const make = (name, attributes, children = []) => {
    const node = document.createElementNS("http://www.w3.org/2000/svg", name);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
    node.append(...children);
    return node;
  };
  const matrix = (values, rest) => make("feColorMatrix", { type: "matrix", values, ...rest });
  const makeFilter = (id, steps, rest) => make("filter", { id, x: "0", y: "0", width: "1", height: "1", "color-interpolation-filters": "sRGB", ...rest }, steps);
  const darken = (shares, result) => [
    make("feComponentTransfer", { in: "grey", result: `${result}Share` }, ["R", "G", "B"].map(channel => make(`feFunc${channel}`, { type: "table", tableValues: shares }))),
    make("feComposite", { operator: "arithmetic", in: "SourceGraphic", in2: `${result}Share`, k1: "1", k2: "0", k3: "0", k4: "0", result })
  ];
  const greyStep = () => matrix(`${Array(3).fill(line([...WEIGHTS, 0, 0])).join(" ")} 0 0 0 0 1`, { in: "SourceGraphic", result: "grey" });
  // Chrome cuts a table's values down to whole steps, so round them up front.
  const steps = table => table.map(value => +Math.min(1, (Math.round(value * 255) + .2) / 255).toFixed(5)).join(" ");
  const byTable = (table, channels, rest = {}) => make("feComponentTransfer", rest, [...channels].map(channel => make(`feFunc${channel}`, { type: "table", tableValues: steps(table) })));

  // The map is opaque: red where the backdrop is, black elsewhere. A page that
  // blocks the map leaves both cuts empty, which leaves the even dimming.
  const makePhotoFilter = id => makeFilter(id, [
    greyStep(), ...darken(DIM, "dim"), ...darken(DEEP, "dark"),
    make("feImage", { preserveAspectRatio: "none", result: "map" }),
    matrix("0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -1 0 0 1 0", { in: "map", result: "subject" }),
    matrix("0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0 0 0 0", { in: "map", result: "backdrop" }),
    make("feComposite", { operator: "in", in: "SourceGraphic", in2: "subject", result: "kept" }),
    make("feComposite", { operator: "in", in: "dark", in2: "backdrop", result: "darkened" }),
    make("feComposite", { operator: "over", in: "kept", in2: "dim", result: "base" }),
    make("feComposite", { operator: "over", in: "darkened", in2: "base" })
  ], { primitiveUnits: "objectBoundingBox" });

  // A canvas may hold a game, a photo, a chart or a sheet of text, and only its
  // pixels tell which. Charts and text are drawn in a few exact colors, while a
  // photo or a 3D scene hardly repeats one. Pictures and dark drawings keep
  // their colors; ink on white, or on nothing, is flipped with the page.
  function judgeCanvas(data, colors) {
    const total = data.length / 4, counts = new Map();
    let solid = 0, bright = 0, ink = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 230) continue;
      const color = { r: data[i], g: data[i + 1], b: data[i + 2], a: 1 }, key = color.r << 16 | color.g << 8 | color.b;
      solid++;
      counts.set(key, (counts.get(key) || 0) + 1);
      if (colors.chroma(color) > .15) bright++;
      else if (colors.luminance(color) < .35) ink++;
    }
    if (solid < total * .01) return null;
    const usual = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 5), filled = solid >= total * .6;
    if (usual.reduce((sum, entry) => sum + entry[1], 0) < solid * .5) return { own: true, filled };
    if (!filled) return { own: bright > solid * .4 && ink < solid * .005, filled };
    const key = usual[0][0], ground = { r: key >> 16, g: key >> 8 & 255, b: key & 255, a: 1 };
    return { own: colors.luminance(ground) < .2 || colors.chroma(ground) > .45, filled };
  }

  // A shaded object on a flat ground also has few colors. Its neighboring dots
  // differ a little, while text, bars and map lines change at once.
  function shadedCanvas(data, width) {
    let all = 0, steps = 0, soft = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 230) continue;
      all++;
      if ((i / 4 + 1) % width === 0 || data[i + 7] < 230) continue;
      const change = Math.abs(data[i] - data[i + 4]) + Math.abs(data[i + 1] - data[i + 5]) + Math.abs(data[i + 2] - data[i + 6]);
      if (change) steps++;
      if (change && change <= 24) soft++;
    }
    return soft >= all * .03 && soft > steps * .5;
  }

  let emoji = null;
  try { emoji = new RegExp("^(?:\\p{RGI_Emoji}|\\s)+$", "v"); } catch {}
  const onlyEmoji = text => !!emoji && text.length <= 60 && /[^\x00-\xff]/.test(text) && emoji.test(text);

  function addFilter(scope) {
    if (scope.getElementById(FILTER)) return;
    const rows = (list, alpha) => [...list, alpha].map(([red, green, blue, offset]) => `${red} ${green} ${blue} 0 ${offset}`).join(" ");
    const flip = (source, last) => [matrix(splitRows(false, 1), source), byTable(CALM, "GB"), matrix(joinRows(true, 1 / FADE, 1)), byTable(LIGHTEN, "RGB", last)];
    const svg = make("svg", { id: "oled-night-flip-svg", "aria-hidden": "true", width: "0", height: "0" }, [
      makeFilter(PAGE, [
        matrix(`1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 ${line([...BLUE.slice(0, 3).map(value => -value), 1 - BLUE[3], 0])}`, { in: "SourceGraphic" }),
        matrix(DARKER.map((value, i) => line([...[0, 1, 2].map(channel => +(channel === i)), value, -value])).join(" ") + " 0 0 0 900 0"),
        ...flip()
      ]),
      makeFilter(FILTER, [
        ...flip({ in: "SourceGraphic" }, { result: "flipped" }),
        matrix(rows(OVERFLOW, [0, 0, 0, 1]), { in: "SourceGraphic" }),
        matrix(rows(PULLED, SHARE), { result: "pull" }),
        make("feComposite", { operator: "atop", in: "pull", in2: "flipped" })
      ]),
      makeFilter(BACK, [byTable(LOWER, "RGB", { in: "SourceGraphic" }), matrix(splitRows(true, FADE)), byTable(REVIVE, "GB"), matrix(joinRows(false, 1, 0))]),
      makeFilter(DEEPEN, [greyStep(), ...darken(DIM, "dim")])
    ]);
    svg.style.cssText = "position:absolute;width:0;height:0;pointer-events:none";
    (scope === document ? document.documentElement : scope).append(svg);
  }

  const markRules = `
    [${TURN}="1"], [${TURN}="veil"] { filter: var(--oln-own-filter, ) ${RESTORE} !important; }
    [${TURN}="2"] { filter: var(--oln-own-filter, ) ${FLIP} !important; }
    [${TURN}="deep"] { filter: var(--oln-own-filter, ) var(--oln-photo, url("#${DEEPEN}")) ${RESTORE} !important; }
    [${TURN}="ink"] { filter: url("#oled-night-block-ink") ${RESTORE} !important; }
    [${TURN}="line"] { filter: url("#oled-night-line-ink") ${RESTORE} !important; }
    [${TURN}="0"]:is(${MEDIA}) { filter: var(--oln-own-filter, none) !important; }
    [${RAISE}] { z-index: var(--oln-raise) !important; }
    [${RAISE}="static"] { position: relative !important; }
    [${PAINT}] { transition: none !important; }
    [${PAINT}~="ink"] { color: var(--oln-ink) !important; }
    [${PAINT}~="fill"] { fill: var(--oln-fill) !important; }
    [${PAINT}~="stroke"] { stroke: var(--oln-stroke) !important; }
    [${PAINT}~="self"] { background-color: var(--oln-scrim) !important; }
    [${PAINT}~="back"] { background-image: var(--oln-back) !important; background-blend-mode: normal, color, difference, multiply !important; background-color: rgb(46 46 46) !important; }
    [${PAINT}~="shade"] { background-image: var(--oln-shade) !important; }
    [${PAINT}~="picture"] { background-image: var(--oln-picture) !important; background-blend-mode: saturation, color, difference, color-dodge, saturation, multiply, normal !important; }
    [${PAINT}~="before"]::before { background-color: var(--oln-scrim-before) !important; }
    [${PAINT}~="after"]::after { background-color: var(--oln-scrim-after) !important; }
    [${PAINT}~="glass"] { backdrop-filter: var(--oln-glass) !important; }`;

  // The body gets a layer of its own (backface-visibility). Without it, Chrome
  // can leave parts of a page unpainted and white once an animation ends.
  // The filter covers the root's own box, so a short page needs a tall root. A
  // frame may be sized to its content, so only the top page is stretched.
  const pageRules = layer => {
    const root = "html[data-oled-night-light-invert]", unread = `:not([${TURN}]):not([${TURN}] *)`;
    return `@layer ${layer} {
      ${root} { filter: ${FLIP_PAGE} !important; color-scheme: light !important; }
      ${root}[data-oled-night-transparent-frame], ${root}[${SHADOW}], ${root}:has([${TURN}="veil"]) { filter: ${FLIP} !important; }
      ${window === top ? `${root} { min-height: 100vh !important; }` : ""}
      ${root} { scrollbar-color: rgb(58 58 66) #000 !important; }
      ${root} body { scrollbar-color: auto; }
      ${root} body { backface-visibility: hidden; }
      html[data-oled-night-light-invert="bare"]:not([data-oled-night-transparent-frame]) { background-color: #fff !important; }
      ${root} :is(${MEDIA})${unread} { filter: ${RESTORE} !important; }
      ${root} :is(:modal, :popover-open)${unread} { filter: ${FLIP} !important; }
      ${markRules}
      ${root}[data-oled-night-dim] :is(img, video):is([${TURN}="1"], ${unread}) { filter: brightness(.78) ${RESTORE} !important; }
    }`;
  };

  function start({ colors, layer, preserve, surfaceOf, standIn, mediaFace, staysFlipped, needsLift, needsLineLift, addLiftFilter, writeInline, isDarkPage, onDarkPage, onScene, sheetTargets }) {
    const inside = new WeakMap(), authored = new WeakMap(), scopes = new Set(), waitingHosts = new Set(), queue = new Set();
    // Pictures whose own attributes changed. A small one affects only itself.
    const touched = new Set();
    const sheet = document.createElement("style");
    sheet.id = "oled-night-light-invert-sheet";
    sheet.textContent = pageRules(layer);
    let shadowSheet = null, frame = 0, timer = 0, stopped = false, backed = false, settled = false;

    // A block built inside a frame keeps that frame's classes after it moves
    // here, so node types are compared by number and never by class.
    const isElement = node => node?.nodeType === 1;
    const shadowOf = node => { const root = node.parentNode; return root?.nodeType === 11 && root.host ? root : null; };
    const flatParent = node => node.assignedSlot || shadowOf(node)?.host || parentOf(node);
    const flatChildren = node => {
      if (node.shadowRoot) return node.shadowRoot.children;
      if (node.localName === "slot") { const given = node.assignedElements(); if (given.length) return given; }
      return childrenOf(node);
    };
    const dark = color => colors.luminance(color) < .2;
    const vivid = color => colors.chroma(color) > .45;

    // The page's own layering of an element. Once marked, its computed style
    // shows our filter and order, so the first reading is kept.
    function layering(element, style) {
      if (authored.has(element) && (element.hasAttribute(TURN) && element.getAttribute(TURN) !== "read" || element.hasAttribute(RAISE))) return authored.get(element);
      const filter = style.filter === "none" || /#oled-night-(?:flip|restore|deepen|photo)/.test(style.filter) ? null : style.filter;
      const glass = !style.backdropFilter || style.backdropFilter === "none" || /#oled-night/.test(style.backdropFilter) ? null : style.backdropFilter;
      const holds = style.transform !== "none" || !!filter || !!glass || style.perspective !== "none" || /paint|layout|strict|content/.test(style.contain) || /transform|filter/.test(style.willChange);
      const stacks = holds || style.zIndex !== "auto" && style.position !== "static" || style.opacity !== "1" || style.isolation === "isolate" || /fixed|sticky/.test(style.position);
      const facts = { filter, glass, holds, stacks, position: style.position };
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
        const own = getComputedStyle(node), anchored = placed.get(parentOf(node));
        placed.set(node, anchored || own.position !== "static" || own.transform !== "none");
        if (own.position === "static") continue;
        if (!holds && own.position === "fixed" && own.display !== "none") moves = true;
        if (!anchored && !holds && own.position === "absolute" && !(parseFloat(own.width) <= 2)) moves = true;
        if (!stacks && +own.zIndex > raise) raise = +own.zIndex;
      }
      return { moves, raise };
    }

    // Raised that high, the region would also cover later content that the page
    // pulls up over it, such as a row of cards over the lower edge of a hero.
    // The parts of such a region are then given their own colors one by one.
    // A box without height can still hold content, such as a logo over a menu.
    const extent = element => { const box = element.getBoundingClientRect(); return box.height > 1 ? box : [...childrenOf(element)].slice(0, 6).map(child => child.getBoundingClientRect()).find(r => r.height > 1 && r.width > 1) || box; };
    function isOverlapped(element, raise, flat) {
      const box = element.getBoundingClientRect();
      let onTop = null;
      for (let node = element, depth = 0; node && node !== document.body && depth < 8; node = parentOf(node), depth++) {
        if (depth) { const facts = layering(node, getComputedStyle(node)); if (facts.stacks) return false; }
        // Such as a logo before a menu that has items as wide as the header.
        if (flat) for (let other = node.previousElementSibling, seen = 0; other && seen < 12; other = other.previousElementSibling, seen++) {
          if (SKIP.test(other.localName)) continue;
          const style = getComputedStyle(other), r = extent(other);
          if (style.position === "static" || !lifts.has(other) && (+style.zIndex < 0 || +style.zIndex >= raise)) continue;
          if (r.width > 40 && r.height > 20 && Math.min(r.right, box.right) - Math.max(r.left, box.left) > 40 && Math.min(r.bottom, box.bottom) - Math.max(r.top, box.top) > 20 && (+style.zIndex > 0 && !lifts.has(other) || (onTop ??= drawnOnTop(element)).some(mark => meets(mark, r)))) return true;
        }
        for (let other = node.nextElementSibling, seen = 0; other && seen < 12; other = other.nextElementSibling, seen++) {
          if (SKIP.test(other.localName)) continue;
          const style = getComputedStyle(other), r = other.getBoundingClientRect();
          if (style.position === "static" || +style.zIndex < 0 || +style.zIndex >= raise) continue;
          if (r.width > 40 && r.height > 40 && Math.min(r.right, box.right) - Math.max(r.left, box.left) > 40 && Math.min(r.bottom, box.bottom) - Math.max(r.top, box.top) > (style.zIndex === "auto" ? 10 : 4)) return true;
        }
      }
      return false;
    }

    // A filter also lifts an unpositioned element over positioned ones that
    // come before it in the page, such as a badge before its photo or a form
    // before its banner. Raise those to where they were, unless this element
    // holds something that the page itself draws over them.
    const lifts = new WeakMap(), lifted = new Set(), drawnOver = new WeakMap();
    const meets = (a, b) => Math.min(a.right, b.right) > Math.max(a.left, b.left) && Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top);
    function coversFollowingBlock(element) {
      let seen = 0;
      for (let node = element, depth = 0; node && node !== document.body && depth < 4; node = parentOf(node), depth++) {
        if (depth) {
          const wrapper = getComputedStyle(node);
          if (wrapper.position !== "static" || layering(node, wrapper).stacks) return false;
        }
        for (let next = node.nextElementSibling; next; next = next.nextElementSibling) {
          if (++seen > 12) return false;
          if (SKIP.test(next.localName)) continue;
          const style = getComputedStyle(next);
          if (style.display === "none" || style.position === "absolute" || style.position === "fixed") continue;
          const box = next.getBoundingClientRect();
          if (!box.width || !box.height) continue;
          return style.position === "static" && meets(element.getBoundingClientRect(), box) && !layering(next, style).stacks;
        }
      }
      return false;
    }
    function drawnOnTop(element) {
      const boxes = [], walker = document.createTreeWalker(element, NodeFilter.SHOW_ELEMENT);
      for (let node = walker.nextNode(), seen = 0; node && seen < 400; node = walker.nextNode(), seen++) {
        const style = getComputedStyle(node);
        if (style.position !== "static" && !(+style.zIndex < 0) && style.visibility !== "hidden" && style.opacity !== "0") boxes.push(node.getBoundingClientRect());
      }
      return boxes.filter(box => box.width > 2 && box.height > 2);
    }
    const drawnInOrder = style => style.position !== "static" && (style.zIndex === "auto" || style.zIndex === "0");
    // The positioned boxes of a neighbor that take part in that order. They may
    // sit in plain wrappers, which have no size of their own.
    function* placedIn(node, box, depth = 0) {
      if (SKIP.test(node.localName)) return;
      const style = getComputedStyle(node);
      if (style.position !== "static") { if (lifts.has(node) || drawnInOrder(style)) yield [node, style]; return; }
      if (depth > 2 || style.display === "none" || layering(node, style).stacks) return;
      const own = node.getBoundingClientRect();
      if (own.width > 1 && own.height > 1 && !meets(own, box)) return;
      let seen = 0;
      for (const child of childrenOf(node)) { if (++seen > 8) break; yield* placedIn(child, box, depth + 1); }
    }
    function lift(element, style, order) {
      layering(element, style);
      lifts.set(element, Math.max(order, lifts.get(element) || 0));
      lifted.add(element);
    }
    function uncover(element, order = 1) {
      const box = element.getBoundingClientRect();
      if (!box.width || !box.height) return;
      const chain = [], covered = [];
      let onTop = null;
      for (let node = element, depth = 0; node && node !== document.body && depth < 14; node = parentOf(node), depth++) {
        if (depth) { const facts = layering(node, getComputedStyle(node)); if (facts.stacks || facts.position !== "static") break; }
        chain.push(node);
        for (let next = node.previousElementSibling, seen = 0; next && seen < 12; next = next.previousElementSibling, seen++) {
          for (const [other, style] of placedIn(next, box)) {
            const r = extent(other);
            // Its parts behind the page would come forward with it.
            if (["::before", "::after"].some(side => { const part = getComputedStyle(other, side); return part.content !== "none" && +part.zIndex < 0; })) continue;
            if (!meets(r, box) || (onTop ??= drawnOnTop(element)).some(mark => meets(mark, r))) continue;
            lift(other, style, order);
            covered.push(r);
          }
        }
      }
      // What the page draws after those, such as words over a shaded photo,
      // stays on top of them.
      if (covered.length) for (const node of chain) {
        for (let next = node.nextElementSibling, seen = 0; next && seen < 12; next = next.nextElementSibling, seen++) {
          for (const [other, style] of placedIn(next, box)) {
            const r = extent(other);
            if (covered.some(shade => meets(shade, r))) lift(other, style, Math.max(order, reach(other, layering(other, style)).raise));
          }
        }
      }
    }

    const shown = element => element.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) ?? true;

    // Dark text set straight on a photo means that the photo is pale there.
    // Its pixels often cannot be read here, because it comes from another site.
    // Returns where that text is, as shares of the photo's box.
    function darkText(layers, photo, box, inky = dark) {
      if (box.width < 240 || box.height < 140) return null;
      const places = [], range = document.createRange();
      let ink = 0, all = 0;
      for (const layer of layers) {
        const walker = document.createTreeWalker(layer, NodeFilter.SHOW_TEXT);
        // A closed menu or text off the photo must not use up the reading.
        for (let walked = 0, seen = 0; walked < 3000 && seen < 300 && all < 600 && walker.nextNode(); walked++) {
          const length = walker.currentNode.data.trim().length, holder = parentOf(walker.currentNode);
          if (!length || !holder || SKIP.test(holder.localName)) continue;
          const r = holder.getBoundingClientRect();
          if (r.width <= 2 || r.height <= 2 || r.right <= box.left || r.left >= box.right || r.bottom <= box.top || r.top >= box.bottom) continue;
          seen++;
          if (!shown(holder)) continue;
          let plate = false;
          for (let node = holder; node && node !== photo && !plate; node = node === layer ? null : parentOf(node)) {
            const style = getComputedStyle(node);
            plate = style.backgroundImage !== "none" || (colors.parseColor(style.backgroundColor)?.a ?? 0) >= .5;
          }
          if (plate) continue;
          // Text in a middle tone fits a pale and a dark photo, so it does not
          // decide, but it is part of where the text is.
          const color = colors.parseColor(getComputedStyle(holder).color), counts = !color || inky(color) || colors.luminance(color) >= .45;
          if (counts) all += length;
          if (!color || counts && !inky(color) || holder.closest(`[${PAINT}~="ink"]`)) continue;
          if (counts) ink += length;
          if (places.length >= 24) continue;
          range.selectNodeContents(walker.currentNode);
          const line = range.getBoundingClientRect();
          if (line.width && line.height) places.push([(line.left - box.left) / box.width, (line.top - box.top) / box.height, line.width / box.width, line.height / box.height]);
        }
      }
      return all >= 8 && ink >= all * .7 ? places : null;
    }

    // Text placed beside a photo in the page but drawn on top of it.
    // Only a picture this big can lie behind text or fill a card. One that was
    // this big when it was last read may still have marks around it to undo.
    const isBig = box => box.width >= 160 && box.height >= 90;
    const backing = new WeakSet();
    const canBack = image => backing.has(image) || isBig(image.getBoundingClientRect());
    // What lies over a photo: its neighbors, and its wrappers' neighbors while the wrappers stay about its size.
    function layersOver(photo, box) {
      const over = [], near = [];
      for (let node = photo, depth = 0; parentOf(node) && parentOf(node) !== document.body && depth < 8; node = parentOf(node), depth++) {
        const frame = parentOf(node).getBoundingClientRect();
        if (frame.width * frame.height > box.width * box.height * 3) break;
        if ([...childrenOf(parentOf(node))].filter(other => !SKIP.test(other.localName)).length > 12) continue;
        const beside = [...childrenOf(parentOf(node))];
        for (const other of beside) {
          if (other === node || SKIP.test(other.localName)) continue;
          const r = other.getBoundingClientRect(), area = r.width * r.height;
          // A wrapper of placed children has no size of its own.
          if (!area) {
            if (beside.length < 40 && childCountOf(other) <= 12) beside.push(...childrenOf(other));
            continue;
          }
          const across = Math.min(r.right, box.right) - Math.max(r.left, box.left), down = Math.min(r.bottom, box.bottom) - Math.max(r.top, box.top);
          if (!(across > 0 && down > 0) || getComputedStyle(other).position === "fixed") continue;
          near.push(other);
          if (across * down >= area * .8) over.push(other);
        }
      }
      return { over, near };
    }

    function hasDarkText(element) {
      const box = element.getBoundingClientRect();
      return darkText([element], element, box) || isBig(box) && darkText(layersOver(element, box).over, element, box);
    }

    // A photo with a negative order is drawn behind everything else in its
    // stacking context, so the text over it can sit in any other branch there.
    function frontOf(photo) {
      let behind = false;
      for (let node = photo, up = 0; node && up < 60; node = parentOf(node), up++) {
        if (node === document.body) return behind ? childrenOf(node) : [];
        const style = getComputedStyle(node);
        if (style.position !== "static" && parseInt(style.zIndex, 10) < 0) behind = true;
        else if (behind && layering(node, style).stacks) return childrenOf(node);
        else if (!behind && up > 3) return [];
      }
      return [];
    }

    function findOverlays(root, backdrops) {
      const found = new Map();
      const photos = root.matches?.("img, video, canvas") ? [root] : [...root.querySelectorAll("img, video, canvas")];
      for (const photo of photos.slice(0, 400)) {
        const box = photo.getBoundingClientRect();
        const big = isBig(box);
        if (big) backing.add(photo); else backing.delete(photo);
        if (!big || !shown(photo) || photo.localName === "img" && staysFlipped(photo) || photo.localName === "canvas" && !canvasKinds.get(photo)?.own) continue;
        const { over, near } = layersOver(photo, box);
        // A canvas can be read, so text counts only where something is drawn.
        const canvas = photo.localName === "canvas";
        const places = canvas ? darkText(near, photo, box, color => colors.luminance(color) < .5)?.filter(place => isDrawn(photo, place)) : darkText(over, photo, box) ?? darkText(frontOf(photo), photo, box);
        if (canvas ? places?.length : places) backdrops.set(photo, places);
        else if (canvas && !isScene(photo)) continue;
        else for (const other of over) found.set(other, true);
      }
      return found;
    }

    // Where the picture itself is drawn, as shares of the element's box.
    function drawnAt(photo) {
      const style = getComputedStyle(photo), width = photo.offsetWidth, height = photo.offsetHeight, naturalWidth = photo.naturalWidth || photo.videoWidth, naturalHeight = photo.naturalHeight || photo.videoHeight;
      const side = name => (parseFloat(style[`border${name}Width`]) || 0) + (parseFloat(style[`padding${name}`]) || 0);
      const left = side("Left"), top = side("Top"), across = width - left - side("Right"), down = height - top - side("Bottom");
      if (!(across > 0 && down > 0 && naturalWidth && naturalHeight)) return null;
      const fit = style.objectFit, scales = [across / naturalWidth, down / naturalHeight];
      const scale = fit === "cover" ? Math.max(...scales) : fit === "contain" ? Math.min(...scales) : fit === "none" ? 1 : fit === "scale-down" ? Math.min(1, ...scales) : 0;
      const drawn = scale ? [naturalWidth * scale, naturalHeight * scale] : [across, down], place = style.objectPosition.split(" ");
      const start = [across, down].map((room, axis) => /^-?[\d.]+%$/.test(place[axis]) ? (room - drawn[axis]) * parseFloat(place[axis]) / 100 : /^-?[\d.]+px$/.test(place[axis]) ? parseFloat(place[axis]) : NaN);
      return start.some(Number.isNaN) ? null : [(left + start[0]) / width, (top + start[1]) / height, drawn[0] / width, drawn[1] / height];
    }

    // The background script reads the photo and answers with a map of its pale
    // backdrop. A map stays in use while the text keeps to the places it was
    // made for, so a carousel or a countdown does not ask again and again.
    const maps = new Map(), fitted = new Map();
    let photoCount = 0;
    const covers = (known, place) => place[0] >= known[0] - .04 && place[1] >= known[1] - .04 && place[0] + place[2] <= known[0] + known[2] + .04 && place[1] + place[3] <= known[1] + known[3] + .04;
    function askMap(src, places, photo, side) {
      let entry = maps.get(src);
      if (!entry) maps.set(src, entry = { places: [], url: null, tries: 0, photos: new Set() });
      entry.photos.add(photo);
      const fresh = places.filter(place => !entry.places.some(known => covers(known, place)));
      if (!fresh.length && entry.tries) return entry;
      if (entry.tries >= 4) return { url: null };
      entry.places = [...entry.places, ...fresh].slice(-40);
      const turn = ++entry.tries;
      const done = url => {
        if (stopped || turn !== entry.tries || entry.url === (url || null)) return;
        entry.url = url || null;
        for (const user of entry.photos) if (user.isConnected) schedule(user);
      };
      try { chrome.runtime.sendMessage({ type: "oled-night-photo-map", src, places: entry.places, side }, url => { void chrome.runtime.lastError; done(url); }); } catch {}
      return entry;
    }
    function placeMap(photo) {
      const image = fitted.get(photo)?.image, at = image && drawnAt(photo);
      if (at) ["x", "y", "width", "height"].forEach((name, i) => { const value = String(+at[i].toFixed(5)); if (image.getAttribute(name) !== value) image.setAttribute(name, value); });
      return !!at;
    }
    const sizes = new ResizeObserver(entries => { for (const { target } of entries) if (target.isConnected) placeMap(target); });
    // A running video moves, so its map only tells whether it has a clear pale
    // backdrop. All of it is then darkened, until it stops on a last picture.
    const frames = new WeakMap(), EVERYWHERE = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC";
    const stood = video => video.paused || video.ended;
    function frameOf(video) {
      if (video.readyState < 2 || !video.videoWidth) return null;
      const known = frames.get(video), name = `${video.currentSrc} ${stood(video) && video.currentTime}`;
      if (known?.name === name) return known.url;
      let url = null;
      try {
        const scale = Math.min(1, Math.max(640, Math.min(1600, video.offsetWidth / 2)) / Math.max(video.videoWidth, video.videoHeight)), canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
        canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
        canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
        url = canvas.toDataURL("image/webp", .92);
      } catch {}
      frames.set(video, { name, url });
      return url;
    }
    function photoFilter(photo, places) {
      const video = photo.localName === "video", src = video ? frameOf(photo) : photo.complete && photo.naturalWidth >= 32 && photo.currentSrc, at = src && drawnAt(photo);
      if (!at || !/^(?:https?|data):/.test(src)) return null;
      let url = askMap(src, places.map(([x, y, width, height]) => [(x - at[0]) / at[2], (y - at[1]) / at[3], width / at[2], height / at[3]].map(value => +value.toFixed(3))), photo, Math.ceil(Math.max(at[2] * photo.offsetWidth, at[3] * photo.offsetHeight) / 2)).url;
      if (!url) return null;
      if (video && !stood(photo)) url = EVERYWHERE;
      let own = fitted.get(photo);
      if (!own?.filter.isConnected) {
        for (const [other, { filter }] of fitted) if (!other.isConnected || other === photo) { filter.remove(); fitted.delete(other); sizes.unobserve(other); }
        const scope = photo.getRootNode(), filter = makePhotoFilter(`oled-night-photo-${++photoCount}`);
        addFilter(scope);
        scope.getElementById("oled-night-flip-svg").append(filter);
        fitted.set(photo, own = { filter, image: filter.querySelector("feImage") });
        sizes.observe(photo);
      }
      if (own.image.getAttribute("href") !== url) own.image.setAttribute("href", url);
      placeMap(photo);
      return `url("#${own.filter.id}")`;
    }

    // Reads each canvas on the screen until it shows something, and then now
    // and again, because a game starts with a blank or a loading screen. A 3D
    // canvas can only be read in the frame that drew it, so the reading waits
    // its turn behind the page's own drawing.
    const canvasKinds = new WeakMap(), inSight = new Map(), probe = document.createElement("canvas");
    probe.width = 256;
    probe.height = 80;
    const isDrawn = (canvas, [x, y, width, height]) => {
      const { drawn } = canvasKinds.get(canvas);
      if (!drawn) return true;
      let all = 0, solid = 0;
      for (let row = Math.max(0, Math.floor(y * 40)); row < Math.min(40, (y + height) * 40); row++) for (let column = Math.max(0, Math.floor(x * 64)); column < Math.min(64, (x + width) * 64); column++) { all++; solid += drawn[row * 64 + column]; }
      return solid > all * .1;
    };
    const isScene = canvas => { const kind = canvasKinds.get(canvas); return !!kind?.own && kind.filled; };
    const sight = new IntersectionObserver(entries => {
      for (const { target, isIntersecting } of entries) {
        const known = inSight.get(target);
        if (isIntersecting) { if (!known) { const look = { tries: 0, timer: 0, other: 0, cost: 0 }; inSight.set(target, look); lookAgain(target, look); } }
        else if (known) { clearTimeout(known.timer); inSight.delete(target); }
      }
    });
    function lookAgain(canvas, look) {
      const large = canvas.clientWidth * canvas.clientHeight >= innerWidth * innerHeight * .25;
      const delay = look.tries < 20 ? 0 : look.tries < 100 && !canvasKinds.get(canvas)?.own ? 40 : Math.min(large ? 1000 : 4000, 60 * 1.4 ** Math.min(20, Math.abs(look.tries - 100)));
      look.tries++;
      // Reading a large 3D canvas can take a whole frame, so a costly one waits.
      look.timer = setTimeout(() => requestAnimationFrame(() => readCanvas(canvas, look)), Math.max(delay, look.cost > 3 ? look.cost * 25 : 0));
    }
    function readCanvas(canvas, look) {
      if (stopped || inSight.get(canvas) !== look) return;
      if (!canvas.isConnected) { sight.unobserve(canvas); inSight.delete(canvas); return; }
      const begun = performance.now();
      let kind = null, sealed = false;
      if (canvas.width && canvas.height) try {
        const context = probe.getContext("2d", { willReadFrequently: true });
        context.imageSmoothingEnabled = false;
        context.clearRect(0, 0, 256, 80);
        context.drawImage(canvas, 0, 0, 64, 40);
        const { data } = context.getImageData(0, 0, 64, 40);
        kind = judgeCanvas(data, colors);
        if (kind) kind.drawn = Uint8Array.from({ length: 2560 }, (_, i) => data[i * 4 + 3] >= 128 ? 1 : 0);
        if (kind && !kind.own) {
          const width = Math.min(256, canvas.width);
          context.clearRect(0, 0, 256, 80);
          for (const [row, share] of [[0, .33], [40, .67]]) context.drawImage(canvas, Math.round((canvas.width - width) * share), 0, width, canvas.height, 0, row, width, 40);
          kind.own = shadedCanvas(context.getImageData(0, 0, 256, 80).data, 256);
        }
      } catch {
        // Only a canvas with a picture from another site refuses to be read.
        kind = { own: true, filled: true };
        sealed = true;
        probe.width = 256;
      }
      const known = canvasKinds.get(canvas);
      if (kind && (kind.own !== known?.own || kind.filled !== known?.filled)) {
        // A picture can pass through a flat moment, such as a fade.
        if (!known || kind.own && !known.own || ++look.other >= 3) {
          look.other = 0;
          canvasKinds.set(canvas, kind);
          if (fillsWindow(canvas, kind)) { onScene(canvas); return; }
          schedule(canvas);
        }
      } else if (kind) {
        look.other = 0;
        if (look.tries % 4 === 0 && fillsWindow(canvas, kind)) { onScene(canvas); return; }
      }
      if (sealed) { sight.unobserve(canvas); inSight.delete(canvas); } else { look.cost = performance.now() - begun; lookAgain(canvas, look); }
    }
    // A click can start a game, and moving a map draws it again.
    const onTouch = () => { for (const [canvas, look] of inSight) if (!canvasKinds.get(canvas)?.own && look.tries >= 100) { clearTimeout(look.timer); look.tries = 60; lookAgain(canvas, look); } };
    // A picture as large as the window is an app or a game, not a light page.
    // On a page that scrolls it may be a pale backdrop for dark text instead.
    function fillsWindow(canvas, kind) {
      if (!kind.own || !kind.filled) return false;
      const box = canvas.getBoundingClientRect();
      const across = Math.min(box.right, innerWidth) - Math.max(box.left, 0), down = Math.min(box.bottom, innerHeight) - Math.max(box.top, 0);
      if (across < innerWidth * .8 || down < innerHeight * .8) return false;
      if (document.scrollingElement.scrollHeight <= innerHeight * 1.2) return true;
      return getComputedStyle(canvas).position === "fixed" && !darkText([document.body], canvas, box);
    }

    // Most elements have no pseudo elements, and asking again each time costs a
    // lot on a large page. That answer is kept until a class or a sheet changes.
    const unadorned = new WeakMap();
    let sheets = 0;
    function pseudosOf(element) {
      const key = `${sheets} ${element.className}`;
      if (unadorned.get(element) === key) return [];
      const found = ["::before", "::after"].map(side => getComputedStyle(element, side)).filter(style => style.content !== "none" && style.content !== "normal");
      if (!found.length) unadorned.set(element, key);
      return found;
    }

    // Pictures that are not the background of their element: a border, a
    // pseudo element, generated content, or a small background picture.
    const URL_PAINT = /url\(/;
    // A dark see-through layer or fade that a page lays over a photo.
    function isShade(style) {
      const paints = style.backgroundImage === "none" ? [style.backgroundColor] : URL_PAINT.test(style.backgroundImage) ? [] : style.backgroundImage.match(/rgba?\([^)]*\)/g) || [];
      const inks = paints.map(colors.parseColor).filter(color => color?.a > .02);
      return inks.length > 0 && inks.every(dark) && inks.some(color => color.a >= .2);
    }
    // A label drawn on a picture of its own size. The two were made to be read
    // together, so they keep their colors together.
    function isPictureLabel(element, style) {
      if (!ONE_PICTURE.test(style.backgroundImage) || !/^(?:cover|100%)/.test(style.backgroundSize) || !textOf(element).trim()) return false;
      const box = element.getBoundingClientRect();
      return box.width >= 24 && box.height >= 14 && box.width <= 480 && box.height <= 88;
    }
    function holdsPicture(element, style, backdrops) {
      if (childCountOf(element) > 12 && !URL_PAINT.test(style.content) && !URL_PAINT.test(style.backgroundImage) && !URL_PAINT.test(style.borderImageSource)) return false;
      const box = element.getBoundingClientRect();
      if (URL_PAINT.test(style.content) && !/\.svg|image\/svg/i.test(style.content)) return box.width >= 60 && box.height >= 40;
      if (box.width < 24 || box.height < 24) return false;
      const bare = !textOf(element).trim(), large = box.width >= 120 && box.height >= 60;
      if (URL_PAINT.test(style.backgroundImage) && !/\.svg|image\/svg/i.test(style.backgroundImage)) {
        if (large && style.backgroundImage.includes("image-set(")) return bare || !darkText([element], element, box);
        if (bare && (style.backgroundSize === "cover" || /\.(?:jpe?g|webp|avif)\b/i.test(style.backgroundImage))) return true;
      }
      if (!large) return false;
      if (bare && URL_PAINT.test(style.borderImageSource)) return true;
      if (childCountOf(element) > 12) return false;
      for (const pseudo of pseudosOf(element)) {
        if (bare && URL_PAINT.test(pseudo.content) && !/\.svg|image\/svg/i.test(pseudo.content)) return true;
        if (URL_PAINT.test(pseudo.backgroundImage) && surfaceOf(pseudo)?.image && parseFloat(pseudo.width) >= box.width * .95 && parseFloat(pseudo.height) >= box.height * .95 && +pseudo.opacity >= .5) return !darkText([element], element, box);
        // Flipped, the shade over the photo of a card would wash it out.
        if (isShade(pseudo) && filledByPhoto(element, backdrops)) return true;
      }
      return false;
    }

    // A card filled by its photo shows the photo, not its own background.
    function filledByPhoto(element, backdrops) {
      const box = element.getBoundingClientRect();
      if (box.width < 160 || box.height < 90) return false;
      for (const photo of [...element.querySelectorAll("img, video, canvas")].slice(0, 3)) {
        if (backdrops.has(photo)) continue;
        const r = photo.getBoundingClientRect();
        const across = Math.min(r.right, box.right) - Math.max(r.left, box.left), down = Math.min(r.bottom, box.bottom) - Math.max(r.top, box.top);
        if (across >= box.width * .95 && down >= box.height * .95 && shown(photo) && (photo.localName === "video" || photo.localName === "canvas" && isScene(photo) || photo.complete && photo.naturalWidth && !staysFlipped(photo))) return true;
      }
      return false;
    }

    // The brand color of a drawn shape that fills its box, such as a badge.
    function shapeColor(svg, box) {
      for (const part of [...svg.querySelectorAll("path, circle, rect, ellipse, polygon")].slice(0, 6)) {
        const r = part.getBoundingClientRect();
        if (r.width < box.width * .8 || r.height < box.height * .8) continue;
        const marked = part.getAttribute(PAINT);
        if (marked !== null) part.setAttribute(PAINT, "read");
        const color = colors.parseColor(getComputedStyle(part).fill);
        if (marked !== null) part.setAttribute(PAINT, marked);
        if (color?.a >= .9 && vivid(color)) return color;
      }
      return null;
    }

    const isPlaced = style => style.position === "absolute" || style.position === "fixed";
    const wordsIn = element => hasText(element) ? element : [...element.querySelectorAll("*")].slice(0, 40).find(part => hasText(part) && shown(part));
    const hasPaleText = element => {
      const words = wordsIn(element);
      return !!words && pale(colors.parseColor(getComputedStyle(words).color));
    };

    // A layer placed behind its siblings holds no text itself, so the text
    // drawn on it has to follow the layer: it keeps its own colors on a layer
    // that does, and flips with a pale layer inside a colored section.
    function findLayered(children, overlays, own) {
      if (children.length < 2 || children.length > 12) return;
      for (const layer of children) {
        const photo = layer.localName === "img", svg = layer.localName === "svg";
        if (childCountOf(layer) > 8 || SKIP.test(layer.localName) || !photo && layer.matches(MEDIA)) continue;
        const style = getComputedStyle(layer), placed = isPlaced(style);
        if (!placed && !svg && !(own && layer.matches("input, textarea, select")) || textOf(layer).trim()) continue;
        const box = layer.getBoundingClientRect(), drawn = svg ? layer : childCountOf(layer) < 2 ? layer.querySelector(":scope > svg") : null;
        // A small photo keeps its own colors, so all words on it do too. On a
        // background picture only light words follow it: dark ones were placed
        // on a pale picture, which is handled where the photo is read.
        let pictured = false;
        if (own) {
          const color = drawn || photo ? null : surfaceOf(style)?.color;
          if (!color || color.a < .95 || +style.opacity < .95 || wantsOwnColors(layer, style, true).own) continue;
        }
        else if (photo) { if (box.width < 24 || box.height < 14 || isBig(box) || staysFlipped(layer)) continue; }
        else if (drawn) { const color = shapeColor(drawn, box); if (!color || !dark(color) && !vivid(color)) continue; }
        else {
          const paint = wantsOwnColors(layer, style, false);
          if (!paint.own || !paint.color && !paint.image) continue;
          pictured = !!paint.image;
        }
        if (!shown(layer)) continue;
        for (const other of children) {
          if (other === layer || !placed && !isPlaced(getComputedStyle(other)) || pictured && !hasPaleText(other)) continue;
          const r = other.getBoundingClientRect(), area = r.width * r.height;
          const across = Math.min(r.right, box.right) - Math.max(r.left, box.left), down = Math.min(r.bottom, box.bottom) - Math.max(r.top, box.top);
          if (area && across > 0 && down > 0 && across * down >= area * (drawn ? .6 : .8)) overlays.set(other, !own);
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

    // The dark paint of a whole hero can be a pseudo element behind its text.
    function nightCoat(element) {
      const box = element.getBoundingClientRect();
      if (box.width < 480 || box.height < 160) return null;
      for (const style of pseudosOf(element)) {
        if (style.position !== "absolute" || +style.opacity < .9 || !(+style.zIndex < 0)) continue;
        if (parseFloat(style.width) < box.width - 6 || parseFloat(style.height) < box.height - 6) continue;
        const color = surfaceOf(style)?.color;
        if (color?.a >= .9 && dark(color)) return { color };
      }
      return null;
    }

    // A button or a header is often painted by a pseudo element that fills it.
    // The plate may reach past a small element, such as a slanted logo plate.
    function coatOf(element) {
      const box = element.getBoundingClientRect(), covers = (size, own) => size >= own - 6 && size <= Math.max(own + 6, own * 2.5);
      for (const style of pseudosOf(element)) {
        if (style.position !== "absolute" || +style.opacity < .9 || style.visibility === "hidden") continue;
        if (!covers(parseFloat(style.width), box.width) || Math.abs(parseFloat(style.height) - box.height) > 6) continue;
        const color = style.backgroundImage === "none" ? colors.parseColor(style.backgroundColor) : null;
        if (color?.a >= .9) return { color };
      }
      return null;
    }

    // Small empty boxes of one size in several colors are choices, such as the
    // colors of a product. Black and white ones keep their colors as well.
    let choices = new WeakMap();
    function isChoice(element) {
      for (let node = parentOf(element), depth = 0; node && depth < 6; node = parentOf(node), depth++) {
        const peers = node.getElementsByTagName(element.localName), key = `${element.localName} ${element.offsetWidth} ${element.offsetHeight}`;
        if (peers.length > 120) return false;
        let known = choices.get(node);
        if (!known) choices.set(node, known = new Map());
        if (known.has(key)) { if (known.get(key)) return true; continue; }
        const seen = new Set();
        let colored = 0;
        for (const peer of peers) {
          if (childCountOf(peer) > 1 || textOf(peer).trim() || Math.abs(peer.offsetWidth - element.offsetWidth) > 1 || Math.abs(peer.offsetHeight - element.offsetHeight) > 1) continue;
          const paint = getComputedStyle(peer).backgroundColor, color = seen.has(paint) ? null : colors.parseColor(paint);
          if (!(color?.a >= .9)) continue;
          seen.add(paint);
          if (colors.chroma(color) > .1) colored++;
        }
        known.set(key, seen.size >= 3 && colored > 0);
        if (known.get(key)) return true;
      }
      return false;
    }

    const ratio = (a, b) => { const [x, y] = [colors.luminance(a), colors.luminance(b)]; return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
    const rgbOf = value => typeof value === "string" ? colors.parseColor(value) : value;
    const CLEAR = "rgba(0, 0, 0, 0)", BUTTON = 'button, a, [role="button"], input[type="submit"], input[type="button"]';
    const mayWearCoat = (element, style) => element.matches(BUTTON) || style.position !== "static" && childCountOf(element) <= 3 && element.offsetHeight <= 200 && (hasText(element) ? pale(colors.parseColor(style.color)) : element.offsetHeight <= 88 && element.offsetHeight > 12);
    function wantsOwnColors(element, style, own) {
      // A gradient cut to the shape of the words is their ink, not a surface.
      if (/text/.test(style.webkitBackgroundClip)) return { own };
      const bare = style.backgroundColor === CLEAR && style.backgroundImage === "none";
      const surface = bare ? (own || mayWearCoat(element, style) ? coatOf(element) : null) || (!own && style.position !== "static" ? nightCoat(element) : null) : surfaceOf(style);
      if (!surface) return { own };
      const box = element.getBoundingClientRect(), unknown = !box.width;
      const small = unknown ? !childCountOf(element) : box.height <= 88 && box.width <= (element.matches(BUTTON) ? 960 : 480);
      if (surface.image) return { image: true, own: own || unknown || box.width >= 120 && box.height >= 60 };
      const color = surface.color;
      const field = () => element.matches("input, textarea, select") || small && !!element.querySelector("input:not([type=hidden]), textarea");
      if (own) return { own: vivid(color) || colors.luminance(color) <= .45 || small && !field(), color };
      // A small empty block of color is a key or a choice of color.
      const swatch = !unknown && box.width <= 40 && box.height <= 40 && colors.chroma(color) > .15 && childCountOf(element) < 2 && !textOf(element).trim();
      // A dark brand color, such as a green logo plate or a bar, stays as it is
      // while it is light enough to see on black.
      const tinted = dark(color) && colors.chroma(color) > .2 && (colors.luminance(color) >= .06 || (unknown || box.width > 240) && !element.matches(BUTTON));
      const choice = !swatch && !unknown && box.width >= 8 && box.width <= 40 && box.height >= 8 && box.height <= 40 && childCountOf(element) < 2 && !textOf(element).trim() && isChoice(element);
      // A tone in the middle hardly changes when flipped, but its label does.
      // A vivid label stays vivid, so a small dark button under it stays dark.
      const words = colors.chroma(color) > .2 && hasText(element) ? element : small && !unknown && dark(color) && element.matches(BUTTON) ? wordsIn(element) : null;
      const tint = words ? colors.parseColor(getComputedStyle(words).color) : null;
      const label = tint && ratio(color, tint) >= 4 && ratio(rgbOf(pageColor(color)), rgbOf(pageColor(tint))) < 3.5;
      return { own: swatch || choice || label || tinted || vivid(color) || dark(color) && !small, color };
    }

    // An off-white tint doubles in strength when flipped and turns brown or
    // navy. A large surface with a barely visible tint becomes a plain grey,
    // and one with a pale color stays dark enough for its text.
    function plainTint(element, style, color, box) {
      if (!color || color.a < .95 || style.backgroundImage !== "none" || colors.luminance(color) < .6) return null;
      const tint = colors.chroma(color);
      if (!tint || vivid(color)) return null;
      box ||= element.getBoundingClientRect();
      if (box.height <= 88 && box.width <= 480 && (tint <= .15 || element.closest(BUTTON))) return null;
      const grey = Math.round(color.r * WEIGHTS[0] + color.g * WEIGHTS[1] + color.b * WEIGHTS[2]);
      const kept = tint > .045 ? .25 : 0;
      return `rgb(${[color.r, color.g, color.b].map(value => Math.round(grey + (value - grey) * kept)).join(", ")})`;
    }

    // A brand color stays as it is on black, unless it is too dark to see.
    function brandColor(color, least = .1) {
      let seen = color;
      for (let step = 1; step <= 40 && colors.luminance(seen) < least; step++) {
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
    // a canvas, is flipped together with its label instead. Anything larger is
    // the scene itself, even a canvas that has yet to draw.
    const pale = color => color && color.a >= .5 && colors.luminance(color) > .7;
    function onPlate(element, canvases) {
      const box = element.getBoundingClientRect(), x = box.left + box.width / 2, y = box.top + box.height / 2;
      if (canvases.some(canvas => { const r = canvas.getBoundingClientRect(); return r.height <= 88 && r.width >= box.width && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom; })) return true;
      const paints = style => { const color = colors.parseColor(style.backgroundColor); return color?.a >= .3 || style.backgroundImage !== "none"; };
      for (let node = element, depth = 0; node && node !== document.body && depth < 5; node = flatParent(node), depth++) {
        for (const side of ["::before", "::after"]) {
          const style = getComputedStyle(node, side);
          if (style.content !== "none" && paints(style) && parseFloat(style.width) >= box.width * .6) return true;
        }
        const holder = parentOf(node), row = holder && childCountOf(holder) <= 6 ? childrenOf(holder) : [];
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

    // Its labels may still be fading to the color that goes with the new hero,
    // so what was read of them is kept until they are done.
    const readLabels = new WeakMap();
    const isPale = holder => pale(colors.parseColor(getComputedStyle(holder).color));
    function relabeled(element) {
      for (let bar = element, up = 0; bar && up < 12; bar = parentOf(bar), up++) {
        const labels = readLabels.get(bar);
        if (labels) return labels.some(([holder, light]) => holder.isConnected && isPale(holder) !== light) ? bar : null;
      }
      return null;
    }

    // A see-through header is laid over a hero. When most of its labels are
    // near white the hero is dark, and the header keeps all its colors.
    function overDark(element, style, canvases) {
      readLabels.delete(element);
      if (!/absolute|fixed|sticky/.test(style.position) || style.backgroundImage !== "none" || (colors.parseColor(style.backgroundColor)?.a ?? 0) >= .3) return false;
      const box = element.getBoundingClientRect();
      if (box.width < 480 || !box.height || box.height > 220) return false;
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      const labels = [];
      let light = 0, all = 0;
      for (let seen = 0; seen < 400 && all < 16 && walker.nextNode(); seen++) {
        const holder = parentOf(walker.currentNode);
        if (!walker.currentNode.data.trim() || !holder || SKIP.test(holder.localName)) continue;
        const r = holder.getBoundingClientRect();
        if (r.width <= 2 || r.height <= 2 || r.top < box.top - 1 || r.bottom > box.bottom + 1 || !shown(holder)) continue;
        all++;
        const white = isPale(holder);
        labels.push([holder, white]);
        if (white && !onPlate(holder, canvases)) light++;
      }
      readLabels.set(element, labels);
      return all >= 2 && light >= all * .6;
    }

    // An icon painted in its label's color goes with the label.
    function besideLabel(svg) {
      const home = svg.closest(BUTTON) || parentOf(svg);
      if (!home) return false;
      const walker = document.createTreeWalker(home, NodeFilter.SHOW_TEXT);
      for (let seen = 0; seen < 12 && walker.nextNode(); seen++) {
        const holder = parentOf(walker.currentNode);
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
      // Thin lines and dots in a chart need more light than a solid shape.
      const plates = [], room = svg.getBoundingClientRect(), chart = room.width >= 240 && room.height >= 80;
      const thin = (part, kind) => { if (!chart || kind === "stroke") return chart; const r = part.getBoundingClientRect(); return r.width <= 16 && r.height <= 16; };
      for (const { part, marked, fill, stroke } of read) {
        const marks = {};
        if (!whole && parts.length <= 60 && (vividParts || light)) {
          let own = light;
          if (plates.length && !brand(fill)) {
            const r = part.getBoundingClientRect();
            own = r.width > 0 && plates.some(p => r.left >= p.left - 1 && r.right <= p.right + 1 && r.top >= p.top - 1 && r.bottom <= p.bottom + 1);
          }
          for (const [kind, color] of [["fill", fill], ["stroke", stroke]]) if (color?.a >= .08 && (own || brand(color))) marks[kind] = restoreColor(own ? color : brandColor(color, thin(part, kind) ? .2 : .1));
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

    // A drawing on a light panel whose own flip was not possible.
    function flipDrawing(svg, writes) {
      clearDrawing(svg, writes);
      writes.push([svg, { turn: "2", filter: layering(svg, getComputedStyle(svg)).filter }]);
    }

    const hasText = element => { for (const node of childNodesOf(element)) if (node.nodeType === 3 && node.data.trim()) return true; return false; };

    function decideMedia(element, state, backdrops) {
      if (state.own) {
        // A blank picture may hang far below the colored bar that holds it, and
        // then lies behind the page's own words.
        if (state.flipped && element.localName === "img" && standIn(element)) return "0";
        return state.flipped ? "1" : "0";
      }
      if (state.flipped && backdrops.has(element)) return "deep";
      // A small picture button may be a dark icon drawn on nothing.
      if (element.localName === "input" && element.getBoundingClientRect().width < 60) return state.flipped ? "0" : "2";
      if (element.localName === "img") {
        if (staysFlipped(element)) return state.flipped ? "0" : "2";
        if (state.flipped && needsLift(element)) { addLiftFilter("block"); return "ink"; }
        if (state.flipped && needsLineLift(element)) { addLiftFilter("line"); return "line"; }
      }
      return state.flipped ? "1" : "0";
    }

    const gather = (root, selector) => new Set([...root.matches(selector) ? [root] : [], ...root.querySelectorAll(selector)]);

    // Returns false when the time runs out with elements left to read.
    function walk(job, deadline = Infinity) {
      for (let read = 1; job.pending.length; read++) {
        if (read % 32 === 0 && performance.now() > deadline) return false;
        const [element, state] = job.pending.pop();
        guard(element, () => readElement(element, state, job));
      }
      return true;
    }

    // Reading an element's own look takes our mark off it for a moment. A
    // reading can span frames, so the mark goes back before the page paints.
    const borrowed = new Map();
    function borrow(element, name) {
      if (element.getAttribute(name) === "read") return;
      borrowed.set(element, [name, element.getAttribute(name)]);
      element.setAttribute(name, "read");
    }
    function giveBack() {
      for (const [element, [name, value]] of borrowed) if (element.getAttribute(name) === "read") {
        if (value === null) element.removeAttribute(name); else element.setAttribute(name, value);
      }
      borrowed.clear();
    }

    // One element that can't be read must not cost the page its whole reading.
    // It keeps what the sheet gives it, and the error still gets reported.
    function guard(element, step) {
      try { step(); }
      catch (error) {
        for (const name of [TURN, PAINT]) if (element.getAttribute(name) === "read") element.removeAttribute(name);
        borrowed.delete(element);
        reportError(error);
      }
    }

    // A filter on the element would move what it holds, such as a layer placed
    // against the dialog around it. So its picture is drawn as a negative that
    // the page's flip turns back. From the bottom up: the picture as a grey
    // that weighs colors like the flip does, that grey inverted, the picture's
    // colors on top, and a part of their strength taken off again.
    const ONE_PICTURE = /^url\((?:"[^"]*"|[^)"]*)\)$/;
    // A gradient is recolored stop by stop, since only its colors are the page's.
    const DRAWN = /url\(|image\(|image-set\(|cross-fade\(|element\(|paint\(/i;
    const COLOR = /(?:rgba?|hsla?|hwb|color|oklch|oklab|lch|lab)\([^()]*\)/gi;
    const turnedGradient = (value, turn) => value.replace(COLOR, token => { const color = colors.parseColor(token); return color ? turn(color) : token; });
    const plain = color => `linear-gradient(${color}, ${color})`;
    const negativeOf = picture => [plain("rgb(128 128 128 / .314)"), picture, plain("#fff"), plain("rgb(176 176 176)"), plain("rgb(128 128 128)"), plain("rgb(97 38 244)"), picture].join(", ");

    const floatingShadows = new Set();
    function syncShadows() {
      for (const element of floatingShadows) if (!element.isConnected) floatingShadows.delete(element);
      document.documentElement.toggleAttribute(SHADOW, floatingShadows.size > 0);
    }

    function readElement(element, state, { pending, writes, overlays, kept, raised, canvases, backdrops, states }) {
      if (SKIP.test(element.localName) || idOf(element).startsWith("oled-night-")) return;
      const face = mediaFace(element);
      if (face) {
        writes.push([element, { turn: state.flipped ? "1" : "0", paint: face }]);
        return;
      }
      if (element.matches(MEDIA)) {
        const turn = decideMedia(element, state, backdrops);
        // Until it is marked, our own filter hides the page's filter for it.
        if (!element.hasAttribute(TURN)) borrow(element, TURN);
        const facts = layering(element, getComputedStyle(element));
        if (turn !== "0" && !facts.stacks && facts.position === "static") uncover(element);
        writes.push([element, { turn, filter: facts.filter, photo: turn === "deep" ? photoFilter(element, backdrops.get(element)) : null }]);
        return;
      }
      if (element.localName === "svg") { if (!state.flipped && !state.own) flipDrawing(element, writes); else (state.flipped && !state.own ? paintDrawing : clearDrawing)(element, writes, state, canvases); return; }
      if (element.localName === "canvas") {
        sight.observe(element);
        const turn = !state.flipped ? null : backdrops.has(element) ? "deep" : state.own || canvasKinds.get(element)?.own ? "1" : null;
        const facts = turn ? layering(element, getComputedStyle(element)) : null;
        if (facts && !facts.stacks && facts.position === "static") uncover(element);
        if (turn || element.hasAttribute(TURN)) writes.push([element, turn ? { turn, filter: facts.filter } : {}]);
        return;
      }
      if (element.shadowRoot) watch(element.shadowRoot);
      else if (element.localName.includes("-")) waitingHosts.add(element);
      const painted = element.hasAttribute(PAINT);
      if (painted) borrow(element, PAINT);
      const style = getComputedStyle(element);
      const above = raised.has(element);
      if (overlays.has(element)) drawnOver.set(element, overlays.get(element)); else drawnOver.delete(element);
      const flipped = above ? false : state.flipped;
      const base = element.matches(":fullscreen") || (above ? false : (overlays.has(element) ? overlays.get(element) : state.own) || flipped && !state.dim && overDark(element, style, canvases));
      let { own, color, image } = kept.has(element) ? { own: true } : wantsOwnColors(element, style, base);
      // A dialog that dims the page is no dark surface for what it holds.
      const haze = above ? scrimOf(style, .95) : null;
      if (haze) { own = false; color = null; }
      if (!own && color && filledByPhoto(element, backdrops)) own = image = true;
      const label = !own && flipped && isPictureLabel(element, style);
      if (label || !own && flipped && holdsPicture(element, style, backdrops)) own = image = true;
      if (!own && flipped && !color && !childCountOf(element) && onlyEmoji(textOf(element))) own = true;
      // A pale picture in the background is repainted dark, as the flip will
      // show it, so that everything placed on it flips with the page.
      let back = null;
      if (own && image && flipped && !base && ONE_PICTURE.test(style.backgroundImage) && hasDarkText(element)) {
        back = `linear-gradient(rgb(232 232 232 / .5), rgb(232 232 232 / .5)), ${style.backgroundImage}, linear-gradient(#fff, #fff), ${style.backgroundImage}`;
        own = image = false;
      }
      const marks = back ? { back } : {}, dim = image || (color ? colors.luminance(color) < .5 : !!state.dim);
      let next = { flipped, own };
      if (own === flipped) {
        const facts = layering(element, style), { moves, raise } = reach(element, facts);
        const split = !moves && (
          color && raise > 1 && style.backgroundImage === "none" && !hasText(element) && isOverlapped(element, raise, facts.position === "static") ||
          !facts.stacks && facts.position === "static" && !style.display.startsWith("inline") &&
            (color && !DRAWN.test(style.backgroundImage) || flipped && image && ONE_PICTURE.test(style.backgroundImage)) &&
            (!childCountOf(element) || !hasText(element)) && coversFollowingBlock(element)
        );
        if (split) for (const side of ["before", "after"]) {
          const pseudo = getComputedStyle(element, `::${side}`), paint = pseudo.content === "none" ? null : colors.parseColor(pseudo.backgroundColor);
          if (paint?.a >= .08) marks[side] = (flipped ? restoreColor : flipColor)(paint);
        }
        if (!moves && !split && style.display !== "contents") {
          marks.turn = flipped ? "1" : "2";
          if (flipped && facts.position === "fixed" && color?.a < 1 && !image &&
              element.offsetWidth >= innerWidth * .9 && element.offsetHeight >= innerHeight * .9) marks.turn = "veil";
          if (!facts.stacks && facts.position === "static") uncover(element, raise || 1);
          if (raise) marks.raise = [facts.position === "static" ? "static" : "", raise];
          marks.filter = facts.filter;
          // Frosted glass draws what lies behind it into the element, where the
          // element's own turn would hit it too. Turn it the other way first.
          if (facts.glass) marks.glass = `${facts.glass} ${flipped ? FLIP : RESTORE}`;
          // The picture may be mostly clear, such as a drawn underline. Dark
          // text on it then needs the light page that it was made for.
          const lettering = label && !color && colors.parseColor(style.color);
          if (lettering && dark(lettering)) marks.paint = "#fff";
          next = { flipped: !flipped, own };
        } else if (flipped && image && ONE_PICTURE.test(style.backgroundImage)) {
          marks.picture = negativeOf(style.backgroundImage);
          if (color) marks.paint = restoreColor(color);
          if (hasText(element) && ![...childrenOf(element)].some(child => textOf(child).trim())) marks.ink = restoreColor(colors.parseColor(style.color));
        } else if (style.backgroundImage !== "none" && !DRAWN.test(style.backgroundImage) && (!hasText(element) || ![...childrenOf(element)].some(child => textOf(child).trim()))) {
          const turn = flipped ? restoreColor : flipColor;
          marks.shade = turnedGradient(style.backgroundImage, turn);
          if (color) marks.paint = turn(color);
          if (hasText(element)) marks.ink = turn(colors.parseColor(style.color));
        } else if (color && style.backgroundImage === "none" && !hasText(element)) marks.paint = (flipped ? restoreColor : flipColor)(color);
        else if (color && style.backgroundImage === "none" && ![...childrenOf(element)].some(child => textOf(child).trim())) {
          marks.paint = (flipped ? restoreColor : flipColor)(color);
          marks.ink = (flipped ? restoreColor : flipColor)(colors.parseColor(style.color));
        } else if (hasText(element)) next = { flipped, own: !flipped };
      }
      // Until it has a mark, the sheet itself flips what lies above the page.
      if (above && !marks.turn) marks.turn = "0";
      if (haze && marks.turn === "2") marks.paint = haze;
      if (!marks.turn && !marks.paint && !marks.picture && !back && flipped && !own) {
        marks.paint = scrimOf(style, .5) || plainTint(element, style, color);
        const cover = style.position === "fixed";
        if (cover || childCountOf(element) < 40 && element.offsetHeight > 88 && element.offsetWidth > 480) for (const side of ["before", "after"]) {
          const pseudo = getComputedStyle(element, `::${side}`);
          if (pseudo.content !== "none") marks[side] = cover && scrimOf(pseudo, 1.01) || plainTint(element, pseudo, colors.parseColor(pseudo.backgroundColor), { width: parseFloat(pseudo.width) || 0, height: parseFloat(pseudo.height) || 0 });
        }
      }
      next.dim = dim;
      if (!marks.turn && !marks.ink && next.flipped && !next.own && !dim && hasText(element)) {
        const color = colors.parseColor(style.color);
        if (pale(color) && !/text/.test(style.webkitBackgroundClip) && !onPlate(element, canvases)) marks.ink = restoreColor(color);
      }
      if (flipped && style.position === "fixed" && style.boxShadow !== "none" && element.offsetWidth) floatingShadows.add(element);
      else if (floatingShadows.size) floatingShadows.delete(element);
      if (lifts.has(element) && !marks.raise) marks.raise = ["", lifts.get(element)];
      if (Object.values(marks).some(Boolean) || element.hasAttribute(TURN) || element.hasAttribute(RAISE) || painted) writes.push([element, marks]);
      if (states) states.set(element, next);
      else { inside.set(element, next); if (recheck) newer.add(element); }
      const children = [...flatChildren(element)];
      if (next.flipped !== next.own) findLayered(children, overlays, next.own);
      for (const child of children) pending.push([child, next]);
    }

    function coveredIn(parent, batch, own) {
      const layered = batch.layered ||= new Map();
      if (!layered.has(parent)) { const covered = new Map(); findLayered([...flatChildren(parent)], covered, own); layered.set(parent, covered); }
      return layered.get(parent);
    }

    // Roots read together share what is the same for all of them. A list can
    // add thousands of rows at once, and each would search the whole page.
    function plan(root, writes, batch = {}) {
      choices = new WeakMap();
      batch.canvases ||= [...document.querySelectorAll("canvas")].filter(canvas => !canvasKinds.get(canvas)?.own).slice(0, 12);
      const backdrops = new Map(), job = { pending: [], writes, backdrops, canvases: batch.canvases, overlays: findOverlays(root, backdrops), kept: gather(root, preserve), raised: gather(root, ":modal, :popover-open, :fullscreen") };
      const state = root === document.body ? { flipped: true, own: false } : inside.get(flatParent(root)) || { flipped: true, own: false };
      if (root === document.body) {
        inside.set(root, state);
        readGround(writes);
        for (const child of flatChildren(root)) job.pending.push([child, state]);
      }
      else {
        // The layer or photo behind this root may lie outside it.
        if (drawnOver.has(root)) job.overlays.set(root, drawnOver.get(root));
        else if (state.flipped !== state.own) {
          const covered = coveredIn(flatParent(root), batch, state.own);
          if (covered.has(root)) job.overlays.set(root, covered.get(root));
        }
        job.pending.push([root, state]);
      }
      return job;
    }

    // The first reading happens before the page shows. Later readings of the
    // whole page are spread over frames, so typing and scrolling stay smooth.
    // Some pages change their body on every frame, so a running recheck always
    // finishes. The next one waits longer the more work it is likely to be, which
    // keeps rechecks to a small share of the time while a big page loads. The
    // last one tells what an element costs. A page that has since dropped most
    // of its content is read again sooner, even when a longer wait has begun.
    let recheckCost = 0, recheckSize = 1, recheckDue = 0;
    const everything = document.getElementsByTagName("*");
    let recheck = null, recheckFrame = 0, recheckTimer = 0, recheckAgain = false, recheckDone = -Infinity;
    // A recheck keeps what it finds to itself until its marks are written.
    // Until then a photo read on its own goes by the marks that are showing.
    // Anything read meanwhile is newer, so it is kept, and read once more if
    // the recheck turned the section around it.
    const newer = new Set(), newerRoots = new Map();
    const readAs = root => inside.get(flatParent(root)) || { flipped: true, own: false };
    function readRoots(roots, writes) {
      const batch = {};
      for (const root of roots) {
        let covered = false;
        for (let parent = flatParent(root); parent && !covered; parent = flatParent(parent)) covered = roots.has(parent);
        if (covered) continue;
        if (recheck) newerRoots.set(root, readAs(root));
        walk(plan(root, writes, batch));
      }
    }
    function readGround(writes) {
      for (const element of [document.documentElement, document.body]) {
        const painted = element.hasAttribute(PAINT);
        if (painted) borrow(element, PAINT);
        const style = getComputedStyle(element), color = colors.parseColor(style.backgroundColor);
        let paint = plainTint(element, style, color);
        if (!paint && color?.a >= .95 && colors.chroma(color) > .2 && style.backgroundImage === "none") {
          const ink = colors.parseColor(style.color);
          if (ink && dark(ink) && ratio(ink, color) >= 4.5 && ratio(rgbOf(pageColor(ink)), rgbOf(pageColor(color))) < 4.5) paint = "#fff";
        }
        if (paint || painted) writes.push([element, { paint }]);
      }
    }
    function askRecheck() {
      if (recheck) { recheckAgain = true; return; }
      const cost = recheckCost * Math.min(1, everything.length / recheckSize), due = recheckDone + Math.min(3000, Math.max(300, cost * 10));
      if (recheckTimer && due >= recheckDue - 50) return;
      clearTimeout(recheckTimer);
      recheckDue = due;
      recheckTimer = setTimeout(beginRecheck, Math.max(0, due - performance.now()));
    }
    function beginRecheck() {
      recheckTimer = 0;
      if (stopped || !document.body) return;
      if (!backed) { backed = true; backPage(); }
      newer.clear();
      newerRoots.clear();
      const begun = performance.now();
      recheck = plan(document.body, []);
      recheck.states = new Map();
      recheckCost = performance.now() - begun;
      recheckSize = everything.length;
      continueRecheck();
    }
    function continueRecheck() {
      recheckFrame = 0;
      if (stopped || !recheck) return;
      const begun = performance.now(), finished = walk(recheck, begun + 6);
      giveBack();
      recheckCost += performance.now() - begun;
      if (!finished) { recheckFrame = requestAnimationFrame(continueRecheck); return; }
      const { states } = recheck, writes = recheck.writes.filter(([element]) => element.isConnected && !newer.has(element));
      recheck = null;
      recheckDone = performance.now();
      for (const [element, state] of states) if (!newer.has(element)) inside.set(element, state);
      const turned = new Set();
      for (const [root, was] of newerRoots) {
        const now = readAs(root);
        if (root.isConnected && (now.flipped !== was.flipped || now.own !== was.own || !now.dim !== !was.dim)) turned.add(root);
      }
      readRoots(turned, writes);
      giveBack();
      apply(writes);
      for (const observer of observers) onMutations(observer.takeRecords().filter(record => !/^(?:style|data-oled)/.test(record.attributeName || "")));
      if (recheckAgain) { recheckAgain = false; askRecheck(); }
    }

    const setMark = (element, name, value) => {
      if (value === undefined || value === null) { if (element.hasAttribute(name)) element.removeAttribute(name); }
      else if (element.getAttribute(name) !== value) element.setAttribute(name, value);
    };

    function apply(writes) {
      syncShadows();
      for (const [element, marks] of writes) guard(element, () => {
        setMark(element, TURN, marks.turn);
        setMark(element, RAISE, marks.raise?.[0]);
        setMark(element, PAINT, [marks.ink && "ink", marks.fill && "fill", marks.stroke && "stroke", marks.paint && "self", marks.back && "back", marks.shade && "shade", marks.picture && "picture", marks.before && "before", marks.after && "after", marks.glass && "glass"].filter(Boolean).join(" ") || null);
        const styles = new Map();
        for (const [name, value] of [["--oln-own-filter", marks.filter || null], ["--oln-glass", marks.glass || null], ["--oln-photo", marks.photo || null], ["--oln-raise", marks.raise ? String(marks.raise[1]) : null], ["--oln-ink", marks.ink || null], ["--oln-fill", marks.fill || null], ["--oln-stroke", marks.stroke || null], ["--oln-scrim", marks.paint || null], ["--oln-back", marks.back || null], ["--oln-shade", marks.shade || null], ["--oln-picture", marks.picture || null], ["--oln-scrim-before", marks.before || null], ["--oln-scrim-after", marks.after || null]])
          if (value !== null || styleOf(element).getPropertyValue(name)) styles.set(name, value);
        writeInline(element, styles);
      });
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
        const parent = parentOf(scope);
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
      const begun = performance.now();
      const starting = !settled && document.readyState === "loading";
      if (isDarkPage()) { onDarkPage(); return; }
      addFilter(document);
      if (!sheet.isConnected) (document.head || document.documentElement).append(sheet);
      const roots = new Set();
      for (const node of queue) if (node.isConnected && node.ownerDocument === document) roots.add(node === document.body || node === document.documentElement ? document.body : scopeOf(node));
      for (const image of touched) if (image.isConnected && image.ownerDocument === document) roots.add(canBack(image) ? scopeOf(image) : image);
      queue.clear();
      touched.clear();
      const writes = [];
      if (roots.has(document.body)) {
        // The page's own ground is the largest thing on screen and only two
        // elements, so it doesn't wait for the rest of the page.
        if (settled) { askRecheck(); readGround(writes); roots.delete(document.body); }
        else {
          if (!backed) { backed = true; backPage(); }
          walk(plan(document.body, writes));
          settled = true;
        }
      }
      if (!roots.has(document.body)) readRoots(roots, writes);
      giveBack();
      apply(writes);
      if (recheck) for (const [element] of writes) newer.add(element);
      for (const observer of observers) observer.takeRecords();
      flushDone = performance.now();
      flushCost = starting ? 0 : flushDone - begun;
    }

    // A page that keeps adding content or loading pictures is read in larger
    // batches: after a costly reading the next one waits a few times as long.
    let flushDone = -Infinity, flushCost = 0;
    function schedule(node) {
      if (node) queue.add(node);
      if (frame || timer || stopped) return;
      const rest = flushCost < 8 ? 0 : Math.min(500, flushCost * 4) - (performance.now() - flushDone);
      if (rest > 16) { timer = setTimeout(flush, rest); return; }
      frame = requestAnimationFrame(flush);
      timer = setTimeout(flush, document.hidden ? 50 : 250);
    }

    const watched = { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "style", "src", "srcset", "open", "hidden"] };
    const looks = new WeakMap();
    // Animations rewrite inline styles every frame; only paint, visibility and
    // placement can change a region.
    const look = element => { const { backgroundColor, backgroundImage, display, position, visibility, boxShadow } = styleOf(element); return [backgroundColor, backgroundImage, display, position, visibility, boxShadow].join("|"); };
    const onMutations = records => {
      if (floatingShadows.size && records.some(record => record.removedNodes.length)) syncShadows();
      for (const record of records) {
        const node = record.target;
        if (record.type === "childList") {
          for (const added of record.addedNodes) if (added.nodeType === 1 && !idOf(added).startsWith("oled-night-")) queue.add(added);
        } else if (record.attributeName === "style") {
          const now = look(node);
          if (looks.get(node) === now || !looks.has(node) && now === "|||||") continue;
          looks.set(node, now);
          queue.add(node);
        } else (node.localName === "img" ? touched : queue).add(node);
      }
      if (queue.size || touched.size) schedule();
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
      scope.addEventListener("load", onSheet, true);
      observe(scope);
    }

    const rescan = () => schedule(document.body);
    // A new sheet changes only what its rules match. Pages add small sheets all
    // the time, so the whole page is read again only when that is not known.
    // An edited sheet no longer names what its old rules matched.
    const knownSheets = new WeakSet([...document.styleSheets].map(known => known.ownerNode).filter(Boolean));
    const readSheet = node => {
      if (!node.sheet) return;
      sheets++;
      if (!settled || !node.isConnected) return rescan();
      const first = !knownSheets.has(node), scope = node.getRootNode();
      knownSheets.add(node);
      if (scope !== document) return schedule(scope.host || document.body);
      const targets = first ? sheetTargets(node) : null;
      if (!targets) return rescan();
      for (const target of targets) queue.add(target);
      if (queue.size) schedule();
    };
    const themes = new MutationObserver(() => { sheets++; backed = false; schedule(document.body); });
    const onToggle = event => { if (isElement(event.target)) schedule(event.target); };
    // A color read while it fades is not the final one.
    const onFade = event => {
      const target = event.target;
      if (!isElement(target) || event.pseudoElement) return;
      if (event.propertyName === "opacity") {
        if (isBig(target.getBoundingClientRect()) && shown(target) &&
            (target.matches("img, video, canvas") || target.querySelector("img, video, canvas"))) schedule(target);
        return;
      }
      if (target.matches(":hover")) return;
      const changed = event.propertyName === "background-color" ? target : event.propertyName === "color" && relabeled(target);
      if (changed) schedule(changed);
    };
    const onAnimated = event => { if (isElement(event.target) && !event.pseudoElement) schedule(event.target); };
    // Whether a picture is ink is only known once it has loaded. It shows in
    // the next frame, and the next reading can be further off than that.
    const judgeLoaded = image => guard(image, () => {
      // Its own box may not be read yet; the nearest one that is shows how the
      // page is drawn there.
      let parent = flatParent(image);
      while (parent && !inside.has(parent)) parent = flatParent(parent);
      const state = inside.get(parent), turn = image.getAttribute(TURN);
      if (stopped || !state || turn === "deep" || turn === "read") return;
      if (mediaFace(image) || image.hasAttribute(PAINT)) { schedule(image); return; }
      if (recheck) { newer.add(image); newerRoots.set(image, state); }
      setMark(image, TURN, decideMedia(image, state, new Map()));
    });
    const onSheet = event => { const name = event.target?.localName; if (name === "link" || name === "style") readSheet(event.target); else if (name === "img") { judgeLoaded(event.target); if (canBack(event.target)) schedule(event.target); } };
    const VIDEO_EVENTS = ["loadeddata", "play", "pause", "ended"];
    const onVideo = event => { if (event.target?.getAttribute?.(TURN) === "deep") schedule(event.target); };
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
    document.addEventListener("animationend", onAnimated, true);
    for (const name of VIDEO_EVENTS) document.addEventListener(name, onVideo, true);
    for (const name of ["pointerdown", "wheel"]) addEventListener(name, onTouch, { capture: true, passive: true });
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
      sizes.disconnect();
      sight.disconnect();
      for (const { timer } of inSight.values()) clearTimeout(timer);
      inSight.clear();
      for (const observer of observers) observer.disconnect();
      document.removeEventListener("toggle", onToggle, true);
      document.removeEventListener("fullscreenchange", rescan);
      document.removeEventListener("load", onSheet, true);
      document.removeEventListener("transitionend", onFade, true);
      document.removeEventListener("animationend", onAnimated, true);
      for (const name of VIDEO_EVENTS) document.removeEventListener(name, onVideo, true);
      for (const name of ["pointerdown", "wheel"]) removeEventListener(name, onTouch, true);
      document.removeEventListener("DOMContentLoaded", rescan);
      removeEventListener("load", rescan);
      for (const scope of [document, ...scopes]) {
        for (const element of scope.querySelectorAll(`[${TURN}], [${RAISE}], [${PAINT}]`)) {
          for (const name of [TURN, RAISE, PAINT]) element.removeAttribute(name);
          writeInline(element, new Map([["--oln-own-filter", null], ["--oln-glass", null], ["--oln-photo", null], ["--oln-raise", null], ["--oln-ink", null], ["--oln-fill", null], ["--oln-stroke", null], ["--oln-scrim", null], ["--oln-back", null], ["--oln-shade", null], ["--oln-picture", null], ["--oln-scrim-before", null], ["--oln-scrim-after", null]]));
          if (element.getAttribute("style") === "") element.removeAttribute("style");
        }
        if (scope !== document) scope.removeEventListener("load", onSheet, true);
        scope.getElementById("oled-night-flip-svg")?.remove();
        if (scope !== document && shadowSheet) try { scope.adoptedStyleSheets = scope.adoptedStyleSheets.filter(item => item !== shadowSheet); } catch {}
      }
      sheet.remove();
      document.documentElement.removeAttribute(SHADOW);
      document.documentElement.removeAttribute("data-oled-night-light-invert");
    };
  }

  globalThis.OledNightLightInvert = { start, flipColor, pageColor, restoreColor, judgeCanvas, shadedCanvas };
})();
