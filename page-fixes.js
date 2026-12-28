(function (scope) {
  "use strict";

  const chrome = scope.browser || scope.chrome;
  const CHOICES = { original: "Show original colors", readable: "Make text readable", darken: "Darken this" };
  const PREFIX = "oledFixes:";
  const MAX_FIXES = 50;
  const MAX_GROUP = 200;
  const MAX_AREA = 2000;
  const MAX_PASS = 6000;
  const SHEET_ID = "oled-night-fixes";
  const PICKER_ID = "oled-night-picker";
  const FIX = "data-oled-night-fix";
  const KEEP = "data-oled-night-preserve-colors";
  const MARK = "data-oled-night";
  const RULE_PAINT = "data-oled-night-paint";
  const MEASURE = "data-oled-night-measure";
  const MEASURE_SELF = "data-oled-night-measure-self";
  const NOANIM = "data-oled-night-noanim";
  const MEDIA = "img, video, canvas, picture, iframe, embed, object";
  const FIELDS = "input, textarea, select";
  const SKIP = "head, script, style, link, meta, noscript, template, title, base";
  const STATE_WORD = /^(?:js|is|has|ng|active|inactive|selected|open|opened|closed|hover|hovered|focus|focused|visible|hidden|show|shown|hide|disabled|enabled|loading|loaded|lazy|current|expanded|collapsed|checked|dragging|sticky|stuck|scrolled|entering|entered|leaving|animate|animated|animating|transitioning)$/i;

  const storageKey = (host) => PREFIX + host;
  const matchLimit = (count) => (count <= 1 ? 5 : Math.max(50, count * 10));

  function normalize(value) {
    if (!Array.isArray(value)) return [];
    return value.filter((fix) => fix && typeof fix === "object" && Object.hasOwn(CHOICES, fix.choice) &&
      Array.isArray(fix.path) && fix.path.length > 0 && fix.path.length <= 8 &&
      fix.path.every((step) => typeof step === "string" && step.length > 0 && step.length <= 600))
      .map((fix) => ({
        id: String(fix.id || "").slice(0, 40),
        tag: /^[a-z][a-z0-9-]{0,40}$/.test(fix.tag) ? fix.tag : "element",
        choice: fix.choice,
        path: [...fix.path],
        count: Number.isInteger(fix.count) && fix.count > 0 ? Math.min(fix.count, MAX_GROUP) : 1,
        at: Number.isFinite(fix.at) ? fix.at : 0,
      })).slice(-MAX_FIXES);
  }

  async function read(host) {
    const key = storageKey(host);
    return normalize((await chrome.storage.local.get(key))[key]);
  }

  async function store(host, fixes) {
    const key = storageKey(host);
    if (fixes.length) await chrome.storage.local.set({ [key]: normalize(fixes) });
    else await chrome.storage.local.remove(key);
  }

  const reportDetails = (fixes) => normalize(fixes.map((fix) => ({ ...fix, path: ["x"] })))
    .slice(-20).map(({ choice, tag, count }, index) => ({ choice, tag, count, state: String(fixes.slice(-20)[index]?.state || "saved") }));

  function steadyName(name) {
    if (typeof name !== "string" || name.length < 2 || name.length > 48 || /[^\w-]/.test(name)) return false;
    const parts = name.split(/[-_]+/).filter(Boolean);
    if (!parts.length || STATE_WORD.test(parts[0]) || STATE_WORD.test(parts[parts.length - 1])) return false;
    return !parts.some((part) => {
      if (/\d{3,}/.test(part)) return true;
      if (part.length >= 5 && /\d/.test(part) && /[a-z]/i.test(part)) return true;
      if (/[bcdfghjklmnpqrstvwxz]{6,}/i.test(part)) return true;
      const humps = part.split(/(?=[A-Z])/);
      return humps.length >= 3 && part.length / humps.length < 3;
    });
  }

  const api = { CHOICES, storageKey, matchLimit, normalize, read, store, reportDetails, steadyName };
  scope.OledNightFixes = api;

  const inPage = typeof document !== "undefined" && typeof location !== "undefined" && !/^(?:chrome|moz|safari-web)-extension:$/.test(location.protocol);
  let top = false;
  try { top = inPage && window.top === window; } catch {}
  if (!top) return;

  const colors = () => scope.OledNightColors;
  const luminance = (color) => colors().luminance(color);
  const LIGHT_INK = { r: 232, g: 232, b: 232, a: 1 };
  const DARK_INK = { r: 17, g: 17, b: 17, a: 1 };
  const BLACK = { r: 0, g: 0, b: 0, a: 1 };
  const RAISED = { r: 26, g: 26, b: 26, a: 1 };
  const PHOTO = { r: 61, g: 61, b: 61, a: 1 };
  const WHITE = { r: 255, g: 255, b: 255, a: 1 };
  const text = ({ r, g, b, a }) => (a >= 1 ? `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})` : `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${a})`);
  const over = (front, back) => ({
    r: front.r * front.a + back.r * (1 - front.a), g: front.g * front.a + back.g * (1 - front.a),
    b: front.b * front.a + back.b * (1 - front.a), a: 1,
  });
  const contrast = (one, two) => {
    const a = luminance(one) + 0.05, b = luminance(two) + 0.05;
    return a > b ? a / b : b / a;
  };

  let engine = null;
  let running = false;
  let saved = [];
  let preview = null;
  let states = new Map();
  let history = [];
  let session = 0;
  let picker = null;
  let observer = null;
  let timer = null;
  let lastRun = 0;
  let lastCost = 0;
  let health = null;
  let areas = new Set();
  let painted = new Map();
  let originals = new Map();
  let authored = new WeakMap();
  let tokens = new Map();
  let sheetText = "";
  const sheets = new Map();

  const alive = () => { try { return !!chrome.runtime?.id; } catch { return false; } };
  const parentOf = (node) => node.assignedSlot || node.parentElement || node.parentNode?.host || null;
  const within = (element, ancestor) => {
    for (let node = element; node; node = parentOf(node)) if (node === ancestor) return true;
    return false;
  };
  const guarded = (element) => {
    for (let node = element; node; node = parentOf(node)) if (engine.isProtected(node)) return true;
    return false;
  };
  const sameFix = (one, two) => one.path.length === two.path.length && one.path.every((step, index) => step === two.path[index]);

  function resolvePath(path, limit = Infinity) {
    let scopes = [document];
    let found = [];
    for (let index = 0; index < path.length; index += 1) {
      found = [];
      for (const root of scopes) {
        let matches;
        try { matches = root.querySelectorAll(path[index]); } catch { return { state: "missing", elements: [] }; }
        if (found.length + matches.length > limit + 1) return { state: "too-many", elements: [] };
        for (const element of matches) if (element.id !== PICKER_ID && !element.matches(SKIP)) found.push(element);
      }
      if (index < path.length - 1) scopes = found.map((element) => element.shadowRoot).filter(Boolean);
    }
    if (!found.length) return { state: "missing", elements: [] };
    if (found.length > limit || found.includes(document.documentElement) || found.includes(document.body)) return { state: "too-many", elements: [] };
    return { state: "applied", elements: found.filter((element) => !guarded(element)) };
  }

  function compound(element) {
    let selector = element.localName.replace(/[^\w-]/g, "\\$&");
    let named = selector.includes("-");
    if (steadyName(element.id)) { selector += `#${CSS.escape(element.id)}`; named = true; }
    for (const name of ["data-testid", "data-test", "data-component", "name", "role", "type"]) {
      const value = element.getAttribute(name);
      if (!steadyName(value)) continue;
      selector += `[${name}="${CSS.escape(value)}"]`;
      if (name !== "type") named = true;
    }
    for (const name of [...element.classList].filter(steadyName).slice(0, 4)) { selector += `.${CSS.escape(name)}`; named = true; }
    return { selector, named };
  }

  function position(element) {
    const siblings = [...(element.parentNode?.children || [])].filter((node) => node.localName === element.localName);
    return siblings.length > 1 ? `:nth-of-type(${siblings.indexOf(element) + 1})` : "";
  }

  const countIn = (root, selector) => { try { return root.querySelectorAll(selector).length; } catch { return 0; } };

  function selectorsFor(element, root) {
    const own = compound(element);
    if (own.named && countIn(root, own.selector) === 1) return { group: own.selector, exact: own.selector };
    let exact = own.selector + position(element);
    let group = own.named ? own.selector : exact;
    let grouped = own.named;
    for (let node = element.parentElement; node && node !== document.documentElement; node = node.parentElement) {
      if (countIn(root, exact) === 1) break;
      const outer = node === document.body ? { selector: "body", named: true } : compound(node);
      if (!grouped) {
        group = `${outer.selector} > ${group}`;
        grouped = outer.named;
      }
      exact = `${outer.selector}${node === document.body ? "" : position(node)} > ${exact}`;
      if (exact.length > 560) break;
    }
    if (exact.length > 600 || countIn(root, exact) !== 1) exact = null;
    const matches = countIn(root, group);
    if (group.length > 600 || !matches || matches > MAX_GROUP) group = exact;
    return { group, exact };
  }

  function describe(element) {
    if (!element?.isConnected || element === document.documentElement || element === document.body || element.matches(SKIP) || guarded(element)) return null;
    const group = [], exact = [];
    for (let node = element; node;) {
      const root = node.getRootNode();
      const found = selectorsFor(node, root);
      if (!found.group && !found.exact) return null;
      group.unshift(found.group || found.exact);
      exact.unshift(found.exact || found.group);
      node = root.host || null;
    }
    const build = (path) => {
      const { state, elements } = resolvePath(path, MAX_GROUP);
      return state === "applied" && elements.includes(element) ? { tag: element.localName.slice(0, 41), path, count: elements.length, elements } : null;
    };
    const one = build(exact);
    const all = build(group) || one;
    return all && { all, one: one && all.count > 1 && one.count === 1 ? one : null };
  }

  function token(declarations, pseudo = "") {
    const key = `${pseudo}|${declarations}`;
    if (!tokens.has(key)) {
      const name = `t${tokens.size + 1}`;
      tokens.set(key, name);
      const id = "#oled-night-fix-priority";
      sheetText += `[${FIX}~="${name}"]:not(${id.repeat(8)}):not([${MEASURE}], [${MEASURE}] *):not([${MEASURE_SELF}])${pseudo} { ${declarations} }\n`;
    }
    return tokens.get(key);
  }

  const important = (values) => Object.entries(values).map(([name, value]) => `${name}: ${value} !important;`).join(" ");

  function syncSheets(elements) {
    const roots = new Set();
    for (const element of elements) roots.add(element.getRootNode());
    for (const [root, style] of sheets) if (!roots.has(root) || !style.isConnected) { style.remove(); sheets.delete(root); }
    const content = `@layer oled-night {\n${sheetText}}`;
    for (const root of roots) {
      let style = sheets.get(root);
      if (!style) {
        style = document.createElement("style");
        style.id = SHEET_ID;
        sheets.set(root, style);
        (root === document ? document.head || document.documentElement : root).append(style);
      }
      if (style.textContent !== content) style.textContent = content;
    }
  }

  const muteSheets = (muted) => { for (const style of sheets.values()) if (style.sheet) style.sheet.disabled = muted; };

  function walk(root, stop, budget) {
    const found = [];
    const queue = [root];
    while (queue.length && found.length < MAX_AREA && budget.left > 0) {
      const element = queue.shift();
      if (element.id === PICKER_ID || element.matches(SKIP) || (element !== root && (stop(element) || engine.isProtected(element)))) continue;
      found.push(element);
      budget.left -= 1;
      if (element.shadowRoot) queue.push(...element.shadowRoot.children);
      if (!element.matches("svg")) queue.push(...element.children);
    }
    return found;
  }

  function calmFor(elements) {
    const calm = new Set();
    for (const element of elements) {
      calm.add(element);
      if (element.shadowRoot) for (const child of element.shadowRoot.children) calm.add(child);
    }
    const added = [...calm].filter((element) => !element.hasAttribute(NOANIM));
    for (const element of added) element.setAttribute(NOANIM, "");
    return () => { for (const element of added) element.removeAttribute(NOANIM); };
  }

  function measureAuthored(elements) {
    const root = document.documentElement;
    const calm = calmFor([root, ...elements]);
    const added = !root.hasAttribute(MEASURE);
    if (added) root.setAttribute(MEASURE, "");
    for (const element of elements) {
      const style = getComputedStyle(element);
      let back = null;
      for (let node = element; node; node = parentOf(node)) {
        const layer = colors().parseColor(getComputedStyle(node).backgroundColor);
        if (!layer?.a) continue;
        back = back ? over(back, layer) : layer;
        if (layer.a >= 1) break;
      }
      if (!back || back.a < 1) back = over(back || { ...WHITE, a: 0 }, WHITE);
      const own = colors().parseColor(style.backgroundColor);
      authored.set(element, { color: style.color, backdrop: own?.a >= 1 ? own : back });
    }
    if (added) root.removeAttribute(MEASURE);
    void getComputedStyle(root).color;
    calm();
  }

  function setOriginals(next) {
    for (const [element, had] of originals) {
      if (next.has(element)) continue;
      originals.delete(element);
      authored.delete(element);
      if (!had && element.getAttribute(KEEP) === "fix") element.removeAttribute(KEEP);
      if (element.isConnected) engine.repaint(element);
    }
    for (const element of next) {
      if (originals.has(element) && (originals.get(element) || element.getAttribute(KEEP) === "fix")) continue;
      const had = element.hasAttribute(KEEP) && element.getAttribute(KEEP) !== "fix";
      originals.set(element, had);
      if (!had) element.setAttribute(KEEP, "fix");
      engine.release(element);
    }
  }

  function readStyles(element, cache) {
    if (cache.has(element)) return cache.get(element);
    const style = getComputedStyle(element);
    const value = {
      background: colors().parseColor(style.backgroundColor), image: style.backgroundImage, color: colors().parseColor(style.color),
      fill: colors().parseColor(style.webkitTextFillColor), opacity: Number(style.opacity), filter: style.filter, shadow: style.textShadow,
      scheme: style.colorScheme, painted: null,
    };
    if (value.image === "none") value.image = "";
    cache.set(element, value);
    return value;
  }

  function backdrop(element, cache) {
    let result = null;
    let photo = false;
    for (let node = element; node; node = parentOf(node)) {
      const style = readStyles(node, cache);
      const layer = style.painted || style.background;
      if (!style.painted && style.image) {
        if (style.image.includes("url(")) photo = true;
        const lightest = colors().gradientBackdrop(style.image);
        if (lightest && !photo) { result = result ? over(result, { ...lightest, a: 1 }) : { ...lightest, a: 1 }; break; }
      }
      if (!layer?.a) continue;
      result = result ? { ...over(result, layer), a: Math.min(1, result.a + layer.a) } : layer;
      if (layer.a >= 1) break;
    }
    const canvas = document.documentElement.hasAttribute("data-oled-night-root") ? BLACK : WHITE;
    return { color: result ? (result.a >= 1 ? result : over(result, canvas)) : canvas, photo };
  }

  const hasOwnText = (element) => {
    for (const node of element.childNodes) if (node.nodeType === 3 && node.data.trim()) return true;
    return false;
  };

  function planReadable(members, area, cache, plan, floor) {
    const inked = new Map();
    for (const element of members) {
      const style = readStyles(element, cache);
      const values = plan(element);
      const speaks = hasOwnText(element);
      const field = element.matches(FIELDS);
      if (style.opacity > 0.15 && style.opacity < 0.95 && (speaks || field || element === area || element.childElementCount)) values.set.opacity = "1";
      if (!speaks && !field && !element.matches("svg")) continue;
      if (!style.color) continue;
      const behind = backdrop(element, cache);
      const ink = style.fill || style.color;
      const back = behind.photo ? BLACK : behind.color;
      const passes = !behind.photo && contrast(over(ink, back), back) >= floor;
      if (passes) {
        let owner = parentOf(element);
        while (owner && !inked.has(owner) && owner !== area) owner = parentOf(owner);
        if (owner && inked.has(owner) && inked.get(owner) === text(style.color)) values.set.color = values.set["-webkit-text-fill-color"] = text(style.color);
        continue;
      }
      const chosen = behind.photo || contrast(LIGHT_INK, back) >= contrast(DARK_INK, back) ? LIGHT_INK : DARK_INK;
      inked.set(element, text(style.color));
      values.set.color = values.set["-webkit-text-fill-color"] = text(chosen);
      if (behind.photo) values.set["text-shadow"] = "0 0 3px #000, 0 1px 2px #000";
      if (field && element.hasAttribute("placeholder")) values.placeholder = { color: chosen === LIGHT_INK ? "#b0b0b0" : "#4d4d4d", opacity: "1" };
    }
  }

  function planDarken(members, area, cache, plan) {
    const target = readStyles(area, cache);
    if (area.matches(MEDIA)) {
      plan(area).set.filter = `${target.filter === "none" ? "" : `${target.filter} `}brightness(0.55)`;
      return;
    }
    for (const element of members) {
      const style = readStyles(element, cache);
      if (element.matches("svg") && element !== area) continue;
      const values = plan(element);
      const photo = style.image.includes("url(");
      if (element === area) {
        style.painted = photo ? PHOTO : BLACK;
        values.set["background-color"] = text(style.painted);
        if (photo) values.set["background-blend-mode"] = "multiply";
        else values.set["background-image"] = "none";
        for (const pseudo of ["::before", "::after"]) {
          const extra = getComputedStyle(element, pseudo);
          if (extra.content === "none" || extra.content === "normal") continue;
          const color = colors().parseColor(extra.backgroundColor);
          const image = extra.backgroundImage === "none" ? null : colors().gradientBackdrop(extra.backgroundImage);
          if (color?.a > 0.1 && luminance(color) > 0.3) values[pseudo.slice(2)] = { "background-color": text(RAISED) };
          if (image && luminance(image) > 0.3) values[pseudo.slice(2)] = { ...values[pseudo.slice(2)], "background-image": "none" };
        }
        continue;
      }
      if (element.matches(MEDIA)) continue;
      const lightest = !photo && style.image ? colors().gradientBackdrop(style.image) : null;
      const lightImage = lightest && luminance(lightest) > 0.3;
      if (lightImage) values.set["background-image"] = "none";
      if ((style.background?.a > 0.1 && luminance(style.background) > 0.3) || (lightImage && !style.background?.a)) {
        style.painted = RAISED;
        values.set["background-color"] = text(RAISED);
      }
    }
    planReadable(members, area, cache, plan, 4.5);
  }

  function planOriginal(members, area, cache, plan) {
    const { color, backdrop: back } = authored.get(area);
    const style = readStyles(area, cache);
    const values = plan(area);
    if (!area.matches(MEDIA)) {
      values.set.color = color;
      values.set["color-scheme"] = luminance(back) > 0.4 ? "light" : "dark";
      if (!(style.background?.a >= 1)) values.set["background-color"] = text(back);
    }
    if (document.documentElement.hasAttribute("data-oled-night-dim"))
      for (const element of members) if (element.matches("img, video")) plan(element).set.filter = "none";
  }

  function apply() {
    clearTimeout(timer);
    timer = null;
    if (!running) return;
    const started = performance.now();
    const fixes = preview ? [...saved.filter((fix) => !sameFix(fix, preview)), preview] : saved;
    states = new Map();
    const governing = new Map();
    for (const fix of fixes) {
      const { state, elements } = resolvePath(fix.path, matchLimit(fix.count));
      states.set(fix, state);
      for (const element of elements) { governing.delete(element); governing.set(element, fix.choice); }
    }
    const earlier = areas;
    areas = new Set(governing.keys());
    if (!areas.size && !painted.size && !originals.size) { finish(started); return; }
    const settling = new Set([...earlier, ...areas].filter((element) => element.isConnected));
    const calm = calmFor(settling);
    setOriginals(new Set([...governing].filter(([, choice]) => choice === "original").map(([element]) => element)));
    muteSheets(true);
    const unmeasured = [...originals.keys()].filter((element) => !authored.has(element));
    if (unmeasured.length) measureAuthored(unmeasured);
    const cache = new Map();
    const plans = new Map();
    const plan = (element) => {
      if (!plans.has(element)) plans.set(element, { set: {} });
      return plans.get(element);
    };
    const budget = { left: MAX_PASS };
    const governedBy = (element) => {
      for (let node = parentOf(element); node; node = parentOf(node)) if (governing.has(node) && governing.get(node) !== "readable") return governing.get(node);
      return "";
    };
    const stop = (element) => governing.has(element) && governing.get(element) !== "readable";
    const ordered = [...governing].sort(([one], [two]) => (one === two ? 0 : within(one, two) ? 1 : within(two, one) ? -1 : 0));
    for (const kind of ["original", "darken", "readable"]) for (const [area, choice] of ordered) {
      if (choice !== kind) continue;
      if (choice === "readable" && governedBy(area) === "darken") continue;
      const members = walk(area, stop, budget);
      if (choice === "original") planOriginal(members, area, cache, plan);
      else if (choice === "darken") planDarken(members, area, cache, plan);
      else planReadable(members, area, cache, plan, 7);
    }
    const next = new Map();
    for (const [element, values] of plans) {
      const names = [];
      if (Object.keys(values.set).length) names.push(token(important(values.set)));
      for (const pseudo of ["before", "after", "placeholder"]) if (values[pseudo]) names.push(token(important(values[pseudo]), `::${pseudo}`));
      if (names.length) next.set(element, names.join(" "));
    }
    syncSheets(next.keys());
    muteSheets(false);
    for (const element of painted.keys()) if (!next.has(element)) element.removeAttribute(FIX);
    for (const [element, value] of next) if (element.getAttribute(FIX) !== value) element.setAttribute(FIX, value);
    painted = next;
    for (const area of earlier) if (area.isConnected && !areas.has(area)) engine.repaint(area);
    for (const element of settling) void getComputedStyle(element).color;
    calm();
    finish(started);
  }

  function finish(started) {
    observer?.takeRecords();
    lastRun = performance.now();
    lastCost = lastRun - started;
    picker?.changed();
  }

  function schedule() {
    if (timer !== null || !running) return;
    timer = setTimeout(apply, Math.max(150, Math.min(4000, lastCost * 20 - (performance.now() - lastRun))));
  }

  function onMutations(records) {
    let wanted = false;
    for (const record of records) {
      const target = record.target;
      if (target.id === PICKER_ID) continue;
      if (record.type === "childList") {
        const nodes = [...record.addedNodes, ...record.removedNodes];
        if (nodes.some((node) => node.id !== PICKER_ID && (node.nodeType === 3 || (node.nodeType === 1 && !node.matches(SKIP))))) wanted = true;
        continue;
      }
      const related = [...areas].filter((area) => within(area, target) || within(target, area));
      const engineWrite = record.attributeName === MARK || record.attributeName === RULE_PAINT;
      if (!engineWrite) for (const area of related) if (originals.has(area) && within(area, target)) authored.delete(area);
      if (related.length || record.attributeName === "class" || record.attributeName === "id") wanted = true;
    }
    if (wanted) schedule();
  }

  function watch() {
    const needed = running && (saved.length > 0 || !!preview);
    if (needed && !observer) {
      observer = new MutationObserver(onMutations);
      observer.observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "style", "id", MARK, RULE_PAINT] });
    } else if (!needed && observer) {
      observer.disconnect();
      observer = null;
    }
    if (observer) for (const area of areas) {
      const root = area.getRootNode();
      if (root !== document) observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "style", "id", MARK, RULE_PAINT] });
    }
    const guarded = needed || !!picker;
    if (guarded && !health) health = setInterval(() => { if (!alive()) { stop(); picker?.close(); } }, 1000);
    else if (!guarded && health) { clearInterval(health); health = null; }
  }

  function refresh() {
    apply();
    watch();
  }

  function clearPaint() {
    clearTimeout(timer);
    timer = null;
    const current = !sheets.size || [...sheets.values()].some((style) => style.isConnected);
    if (current) {
      const release = calmFor([...areas].filter((element) => element.isConnected));
      for (const element of painted.keys()) element.removeAttribute(FIX);
      for (const [element, had] of originals) {
        if (!had && element.getAttribute(KEEP) === "fix") element.removeAttribute(KEEP);
        if (alive() && running && element.isConnected) engine.repaint(element);
      }
      for (const area of areas) if (area.isConnected) void getComputedStyle(area).color;
      release();
    }
    for (const style of sheets.values()) style.remove();
    sheets.clear();
    painted = new Map();
    originals = new Map();
    authored = new WeakMap();
    areas = new Set();
    tokens = new Map();
    sheetText = "";
  }

  function stop() {
    if (!running) return;
    running = false;
    session += 1;
    clearPaint();
    watch();
    queueMicrotask(() => { if (!running) { preview = null; picker?.close(); watch(); } });
  }

  async function start(options) {
    engine = options;
    running = true;
    const current = ++session;
    let fixes = [];
    try { fixes = await read(options.host); } catch {}
    if (current !== session) return;
    saved = fixes;
    if (saved.length || preview) refresh();
  }

  async function persist(next) {
    const before = saved;
    saved = normalize(next);
    try { await store(engine.host, saved); } catch { saved = before; refresh(); return false; }
    refresh();
    return true;
  }

  Object.assign(api, {
    start,
    stop,
    describe,
    host: () => engine?.host || "",
    available: () => running,
    saved: () => saved.length,
    canUndo: () => history.length > 0 || saved.length > 0,
    status: () => ({ available: running, fixes: running ? saved.map((fix) => ({ choice: fix.choice, tag: fix.tag, count: fix.count, state: states.get(fix) || "missing" })) : [] }),
    preview(target, choice) {
      if (!running) return null;
      preview = target && choice ? { id: "", tag: target.tag, choice, path: target.path, count: target.count, at: 0 } : null;
      refresh();
      return preview && { state: states.get(preview), changed: painted.size > 0 && [...painted.keys()].some((element) => target.elements.some((area) => within(element, area))) };
    },
    async save() {
      if (!preview || !running) return false;
      const fix = { ...preview, id: Math.random().toString(36).slice(2, 10), at: Date.now() };
      const before = saved;
      const next = [...saved.filter((item) => !sameFix(item, fix)), fix];
      preview = null;
      if (!(await persist(next))) return false;
      history.push(before);
      return true;
    },
    async undo() {
      if (!running) return false;
      const before = history.length ? history[history.length - 1] : saved.slice(0, -1);
      if (!(await persist(before))) return false;
      history.pop();
      return true;
    },
    async reset() {
      if (!running) return false;
      const before = saved;
      if (!(await persist([]))) return false;
      if (before.length) history.push(before);
      return true;
    },
    attach(value) { picker = value; watch(); },
    detach(value) {
      if (picker !== value) return;
      picker = null;
      preview = null;
      if (running) refresh(); else watch();
    },
  });

  function sweep(root) {
    for (const element of root.querySelectorAll("*")) {
      if (element.id === SHEET_ID || element.id === PICKER_ID) { element.remove(); continue; }
      if (element.hasAttribute(FIX)) element.removeAttribute(FIX);
      if (element.getAttribute(KEEP) === "fix") element.removeAttribute(KEEP);
      if (element.shadowRoot) sweep(element.shadowRoot);
    }
  }
  if (document.getElementById(SHEET_ID) || document.getElementById(PICKER_ID) || document.querySelector(`[${KEEP}="fix"]`)) sweep(document);

  chrome?.storage?.onChanged?.addListener((changes, area) => {
    if (area !== "local" || !running) return;
    const change = changes[storageKey(engine.host)];
    if (!change) return;
    const next = normalize(change.newValue);
    if (JSON.stringify(next) === JSON.stringify(saved)) return;
    saved = next;
    history = [];
    refresh();
  });
  chrome?.runtime?.onMessage?.addListener((message, sender, respond) => {
    if (message?.type !== "oled-night-fixes-status" || sender.id !== chrome.runtime.id) return;
    respond(api.status());
  });
})(globalThis);
