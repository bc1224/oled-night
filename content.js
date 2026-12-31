(function () {
  "use strict";
  const chrome = globalThis.browser || globalThis.chrome;

  const VERSION = "0.6.124";
  const Settings = globalThis.OledNightSettings;
  const { childrenOf, childCountOf, childNodesOf, classOf, firstChildOf, idOf, parentOf, styleOf, textOf } = globalThis.OledNightRead;
  const DEFAULTS = Settings.DEFAULTS;
  const MEDIA_SELECTOR = "img, picture, video, canvas, svg, iframe, object, embed, shreddit-player, shreddit-async-loader, shreddit-media-lightbox, zoomable-img";
  // Explicit color controls carry data, not decorative page colors.
  const COLOR_CONTROL = 'input[type="color"], [data-oled-night-preserve-colors], .react-colorful, .color-picker, .color-swatch, .goog-palette-colorswatch, .goog-palette-customcolor, .docs-material-colorpalette-colorswatch, .docs-material-colorpalette-colorswatch-color, [role="slider"][aria-label*="hue" i], [role="slider"][aria-label*="saturation" i], [role="slider"][aria-label*="color" i]';

  const ICON_PARTS = "path, circle, rect, ellipse, polygon, polyline, line, text, use, g";
  const CHART_PARTS = `${ICON_PARTS}, stop, tspan`;
  const MARK = "data-oled-night";
  // Every forced (!important) rule of the theme lives in this cascade layer.
  // A layered important declaration outranks every unlayered one, and among
  // layers the first declared wins. Utility frameworks force colors that way
  // (an important text utility inside "@layer utilities"), which no selector
  // specificity can answer. Unforced declarations stay outside the layer,
  // where they keep competing with the page by specificity.
  const LAYER = "oled-night";
  // Document metadata never paints. Marking it also breaks frameworks that
  // compare head tags by isEqualNode (Next.js re-inserts, so scripts run twice).
  const NON_RENDERED = "head, script, style, link, meta, noscript, template, title, base";
  const SHARED_BG = "data-oled-night-bg";
  const RULE_PAINT = "data-oled-night-paint";
  const MEASURE = "data-oled-night-measure";
  // Set while we swap overrides in and out, so site CSS transitions on colors
  // never animate between our dark value and the original light one.
  const NOANIM = "data-oled-night-noanim";
  const MOTION = "data-oled-night-motion";
  // Element-only variants. Toggling the subtree forms on a large ancestor
  // restyles every descendant, which is expensive on any large page.
  const MEASURE_SELF = "data-oled-night-measure-self";
  const NOANIM_SELF = "data-oled-night-noanim-self";
  // Chrome restyles the whole subtree around any element whose attribute is
  // named in a ::placeholder/::before/::after rule, so those rules use their own
  // switch, set only on elements that carry pseudo-element overrides.
  const MEASURE_PSEUDO = "data-oled-night-measure-pseudo";
  const PSEUDO_KEYS = /(?:^|\s)(?:before-|after-|placeholder)/;
  // Switches off only the page background on <html>/<body>. The inherited
  // color-scheme stays, so a polarity check does not restyle the whole page.
  const MEASURE_ROOT = "data-oled-night-measure-root";
  // Overrides that descendants inherit, so switching them needs a subtree calm.
  const INHERITED_KEYS = /(?:^|\s)(?:fg|ink|caret|fill|stroke|field)(?:\s|$)/;
  // Above this many re-read overrides, subtree switches cost less than per-element ones.
  const MANY_MARKED = 150;
  const COLOR_TRANSITION = /^all$|color|background|border|shadow|fill|stroke/;
  const LOGO = "data-oled-night-logo";
  const LOGO_INK = "data-oled-night-logo-ink";
  // "Multiply"-style blends hide a photo's white background on a light page;
  // over black they turn the whole photo black (Amazon product images).
  const DARKENING_BLENDS = /^(multiply|darken|color-burn|plus-darker)$/;
  const PROPS = ["bg", "img", "shadow", "fg", "ink", "caret", "placeholder", "field", "cover", "bt", "br", "bb", "bl", "fill", "stroke", "stop", "blend", "faded-icon", "asset-icon", "icon-invert", "data", "tshadow",
    "before-bg", "before-img", "before-shadow", "before-fg", "before-choice", "before-tick", "after-bg", "after-img", "after-shadow", "after-fg", "after-choice", "after-tick", "sprite-ink", "before-ink", "after-ink", "before-edge", "after-edge"];
  const SIDES = [["Top", "bt"], ["Right", "br"], ["Bottom", "bb"], ["Left", "bl"]];
  // Frames that are players, maps, ads or challenges are left exactly as they are.
  const UNTOUCHED_FRAMES = /(youtube(-nocookie)?\.com|vimeo\.com|player\.|twitch\.tv|spotify\.com|soundcloud\.com|maps\.google|google\.[a-z.]+\/maps|doubleclick\.net|googlesyndication\.com)/i;
  // Bot and human verification of any provider (Turnstile, reCAPTCHA, hCaptcha,
  // Arkose, DataDome, HUMAN/PerimeterX, GeeTest, AWS WAF, Friendly Captcha and
  // others). These check the page for tampering, so their frames, widgets and
  // full-page challenges are never recolored, marked or observed. Frame URLs
  // are matched on origin and path only, so a query or hash that merely
  // mentions a challenge doesn't leave a normal embed white.
  const BOT_CHECK_URL = /captcha|challenges\.cloudflare\.com|challenge-platform|turnstile|arkoselabs|funcaptcha|geetest|perimeterx|px-cloud\.net|px-cdn\.net|humansecurity|datadome|awswaf|kasada|friendlycaptcha|frcapi|\/cdn-cgi\//i;
  const AUTH_PATH = /\/(?:account\/)?(?:login|signin|sign-in|register|signup)(?:\/|$)/i;
  const frameUrl = (src) => { try { const url = new URL(src, location.href); return url.origin + url.pathname; } catch { return ""; } };
  // Provider widgets by their own markup. A site's own element that merely has
  // "captcha" in its name counts only while it holds no form of its own, so a
  // login form wrapped in "login-captcha-wrapper" is still darkened.
  const BOT_CHECK = ':is([data-sitekey], .cf-turnstile, [id^="cf-chl-"], [id^="cf-turnstile"], .g-recaptcha, .grecaptcha-badge, .h-captcha, .frc-captcha, .frc-container, #px-captcha, [class^="geetest_"], [class*=" geetest_"], [id^="arkose"], [id^="funcaptcha"], awswaf-captcha, :is([class*="captcha" i], [id*="captcha" i]):not(input, select, button, textarea):not(:has(form, input:not([type="hidden"]), select, button, textarea:not([name*="response" i]))), iframe[src*="captcha" i], iframe[src*="challenges.cloudflare.com"], iframe[src*="/challenge-platform/"], iframe[src*="arkoselabs"], iframe[src*="geetest"], iframe[src*="perimeterx"], iframe[src*="px-cloud.net"], iframe[src*="px-cdn.net"], iframe[src*="datadome"], iframe[src*="awswaf"], iframe[src*="kasada"], iframe[src*="frcapi"]):not(html, body)';
  // Subtrees we never recolor: color data and verification widgets.
  const PRESERVE = `${COLOR_CONTROL}, ${BOT_CHECK}`;
  // Password managers inject top-layer menus into the page. Bitwarden's menu
  // hosts use this manual-popover/fixed/max-z combination and actively remove any
  // foreign attributes or styles. Marking them causes both extensions to
  // repeatedly undo each other's mutations and can interrupt autofill.
  const isExternalOverlay = (element) => element.getAttribute("popover") === "manual" &&
    ownStyle(element).position === "fixed" && ownStyle(element).zIndex === "2147483647";
  const STATE_ATTRIBUTES = ["aria-selected", "aria-checked", "aria-current", "aria-pressed", "aria-expanded", "aria-disabled", "data-state", "data-highlighted", "selected", "disabled", "open", "hidden"];
  const classSnapshots = new WeakMap();
  const sheetSnapshots = new WeakMap();
  // Linked sheets observed before their CSSOM existed. Only elements decided
  // while a sheet was still missing can hold paint its load makes stale.
  const unavailableSheets = new Map();
  // Recorded elements are decided again on their own. Descendants decided
  // later read their surface, tier and ink; a changed one rescans its subtree.
  const sheetRechecks = new Map();
  let measuredElements = 0;
  const largeScopes = new WeakSet();
  const OBSERVE = { childList: true, characterData: true, subtree: true, attributes: true, attributeOldValue: true, attributeFilter: ["class", "style", "href", "media", MARK, SHARED_BG, ...STATE_ATTRIBUTES] };
  const isTopFrame = (() => { try { return typeof window === "undefined" || window.top === window; } catch { return false; } })();

  let observer = null;
  // Sites apply a saved theme with any attribute on <html>/<body>
  // (data-theme, data-ds-dark-theme, data-bs-theme). The main observer's
  // attribute filter cannot list them all, so the two roots get their own.
  let themeObserver = null;
  const THEME_ATTRIBUTE = /theme|dark|light|scheme|mode|appearance/i;
  const NESTED_THEME_ATTRIBUTE = /(?:^|[-_])(?:theme|dark|light|scheme|mode|appearance)(?=$|[-_])|(?:dark|light)mode|colou?rscheme/i;
  const themeAttributes = new Set(), themeSheetsRead = new WeakMap();
  const stateAttribute = name => STATE_ATTRIBUTES.includes(name) || themeAttributes.has(name);
  const observeOptions = () => themeAttributes.size ? { ...OBSERVE, attributeFilter: [...OBSERVE.attributeFilter, ...themeAttributes] } : OBSERVE;
  function learnThemeAttributes(sheets) {
    let budget = 20000, added = false;
    const inspect = rules => {
      for (const rule of rules) {
        if (--budget < 0 || themeAttributes.size >= 32) return;
        const selector = rule.selectorText;
        if (selector?.includes("[")) for (const [, name] of selector.matchAll(/\[\s*([\w-]+)/g)) {
          const key = name.toLowerCase();
          if (themeAttributes.has(key) || key.startsWith(MARK) || OBSERVE.attributeFilter.includes(key) || !NESTED_THEME_ATTRIBUTE.test(key)) continue;
          themeAttributes.add(key); added = true;
        }
        if (rule.cssRules) inspect(rule.cssRules);
      }
    };
    for (const sheet of sheets) {
      if (!sheet || sheet.ownerNode?.id?.startsWith("oled-night-")) continue;
      try {
        if (themeSheetsRead.get(sheet) === sheet.cssRules.length) continue;
        themeSheetsRead.set(sheet, sheet.cssRules.length);
        inspect(sheet.cssRules);
      } catch {}
    }
    if (added && observer) for (const root of [document.documentElement, ...shadowRoots]) observer.observe(root, observeOptions());
    return added;
  }
  let stopYouTubeTheme = null;
  let stopNativeChat = null;
  let stopInvertAssist = null;
  let stopLightInvert = null;
  let earlyChatSheet = null;
  const EMPTY_CHAT = 'html:not(:has(main, [role="main"], form, [role="dialog"], #challenge-stage))';
  let challengeTimer = null;
  let active = false;
  let darkPage = false;
  // The canvas of a game or another picture that fills the window of a light
  // page. Such a page is not inverted, and text over it stands on a picture.
  let sceneCanvas = null;
  let protectedPlayer = null;
  let pageColor = { r: 255, g: 255, b: 255, a: 1 };
  let polarityDirty = false;
  // The page's own background follows color-scheme (light-dark(), Canvas):
  // polarity checks must also switch off our forced dark scheme.
  let schemeSensitive = false;
  let batchPolarity = null;
  let domReady = document.readyState !== "loading";
  let loadingPaintFrame = false;
  const parsingSurfaces = new Set();
  const basePaints = new Set();
  if (!domReady) {
    let frame = null;
    const clearFrame = () => { loadingPaintFrame = false; };
    const reset = typeof globalThis.scheduler?.postTask === "function" ? null : new MessageChannel();
    if (reset) reset.port1.onmessage = clearFrame;
    // Register before page callbacks. A loading document can still animate;
    // keep those callbacks' repairs in their current paint, while parser tasks
    // between frames share one scheduled style measurement.
    const mark = () => {
      frame = null;
      if (document.readyState !== "loading") return;
      loadingPaintFrame = true;
      // A default-priority message may wait behind resumed parser work and
      // falsely classify those tasks as part of the preceding paint.
      if (reset) reset.port2.postMessage(null);
      else globalThis.scheduler.postTask(clearFrame, { priority: "user-blocking" });
      frame = requestAnimationFrame(mark);
    };
    frame = requestAnimationFrame(mark);
    document.addEventListener("DOMContentLoaded", () => {
      if (frame !== null) cancelAnimationFrame(frame);
      reset?.port1.close();
      reset?.port2.close();
      loadingPaintFrame = false;
    }, { once: true });
  }
  let settings = DEFAULTS;
  let revision = 0;
  let tuningTimer = null;
  let applied = new WeakMap();
  let missingPaint = new WeakMap();
  let rulePaint = new WeakMap();
  const paintRules = new WeakMap();
  // Only observed repeated containers retain paint snapshots. Ink objects are
  // shared immutable color conversions, and both maps release detached nodes.
  let containerPaint = new WeakMap();
  let nativeInk = new WeakMap();
  let simpleScopeFingerprint = null;
  let compiledPaintScope = null;
  let simpleScopeEpoch = 0;
  const simpleScopeIdentities = new Map();
  let simpleScopeIdentity = 0;
  let recentBackgroundWrites = new Map();
  let recentSharedBackgrounds = new Map();
  const sharedBackgrounds = new Map();
  let sharedBackgroundScope = null;
  // Browsers serialize shorthand defaults differently (initial vs repeat,
  // scroll, etc.). Compare to that engine's own color-only declaration.
  const backgroundDefaults = (() => {
    const style = document.createElement('div').style;
    if (!style) return new Map(); // Reduced non-rendering test documents have no CSSOM.
    style.background = '#000';
    return new Map(Array.from(style, name => [name, style.getPropertyValue(name)]));
  })();
  let originalSurface = new WeakMap();
  const slottedMarked = new Set();
  let mediaCopies = new WeakMap();
  let coveredCopies = new WeakSet();
  const fadingLayers = new WeakSet();
  let canvasPaint = new WeakMap();
  let canvasVisits = new WeakMap();
  let canvasWatch = null;
  const veiledCanvases = new Set();
  const PROTECTED = "data-oled-night-protected";
  const VIDEO_EVENTS = ["encrypted", "loadedmetadata", "playing"];
  let mediaCopyMeasurements = new WeakSet();
  let textTiers = new WeakMap();
  // Each sampled logo remembers the source it was sampled from, so a lazy
  // loader swapping a placeholder for the real logo gets a second look. The
  // budget is per page URL: single-page apps keep bringing new views.
  let logoChecked = new WeakMap();
  // Every image considered as a possible logo, with the source it had then
  // ("" while still loading). A later load of another source is rechecked.
  let logoSeen = new WeakMap();
  let logoBudget = 80;
  let logoBudgetHref = "";
  const spriteDocuments = new Map();
  const localSpriteWaiters = new Set();
  let inlineStyles = new WeakMap();
  const pendingTrees = new Set();
  const pendingSelf = new Set();
  // Revalidate existing dark paint in small frames when an unknown stylesheet
  // forces a large scope. New content and controls still paint immediately.
  // Retain cursors, rather than arrays of every descendant, and reuse the
  // existing 64-owner work bound. Invalidation requests one additional pass.
  const refreshRoots = new Map();
  let refreshFrame = null;
  let refreshIdle = false;
  let refreshBatchLimit = 32, bulkBatchLimit = 256;
  let refreshEpoch = 0;
  const surfaceEpoch = new WeakMap();
  let lastPaintFrame = null;
  let pageUpdatedAt = 0;
  let refreshWaitSince = null;
  const retainedHeadFrames = new WeakMap();
  let parsedShadowCursor = null;
  let flushScheduled = false;
  let flushHandle = null;
  let flushTimer = false;
  let flushMicrotask = false;
  let flushEpoch = 0;
  let repairFrame = null;
  let frameRepairs = 0;
  const settleSelf = new Set();
  const settleTrees = new Set();
  let settleTimer = null;
  let restyles = new WeakMap();
  const restyleChecks = new Map();
  const laggingRestyles = new Set();
  let restyleWrites = null;
  let restyleTimer = null;
  const interactionSelf = new Set();
  const interactionTrees = new Set();
  let interactionFrame = null;
  let nativeTextInputTurn = false;
  let nativeTextInputEpoch = 0;
  const typedFields = new WeakSet();
  const textFieldPaint = new WeakMap();
  const pendingFieldChecks = new Map();
  const TEXT_FIELD_STATES = [":placeholder-shown", ":invalid", ":user-invalid", ":autofill", ":dir(rtl)", ":read-only"];
  const interactionSurfaces = new WeakSet();
  const SETTLE_MS = 400;
  const RESTYLE_MS = 200;
  const RESTYLE_PROOFS = 3;
  const PAINT_OVERFLOW = 100;
  const INTERACTION_EVENTS = ["pointerover", "pointerout", "pointerdown", "pointerup", "pointercancel", "focusin", "focusout", "input", "change", "keydown", "keyup"];
  const TEXT_FIELD = 'textarea, select, input:not([type="checkbox"], [type="radio"], [type="range"], [type="color"], [type="file"], [type="image"], [type="hidden"], [type="button"], [type="submit"], [type="reset"])';
  const CONTROL = 'a, button, input, textarea, select, option, label, li, [role="option"], [role^="menuitem"], [role="button"], [role="combobox"], [aria-haspopup], [aria-expanded], [data-action], [contenteditable="true"], [tabindex]';
  // A row's hover/focus paints sibling cells, even when the event originates
  // inside a nested button or a checkbox's shadow root. Keep that state unit
  // local; a table or results layout must never become an interaction scan.
  const STATE_GROUP = 'tr, [role="row"]';
  const DROPDOWN = 'select, [role="listbox"], [role="menu"], [role="combobox"]';
  const LIGHT_UI = `${CONTROL}, ${STATE_GROUP}, form, [role="dialog"], [role="listbox"], [role="menu"]`;
  // Gmail renames its obfuscated header classes; the search form keeps its role.
  const GMAIL_LIGHT_REGIONS = '.nH.a98.iY, .a3s, .gssb_e, form.gb_Pd.gb_2e, form[role="search"]';
  // Open shadow roots (web components) we style and watch. Page stylesheets
  // never reach inside them, so each gets our rules adopted directly.
  const shadowRoots = new Set();
  const fetchedSheets = new WeakMap();
  let sheetTextRequests = 0;
  // Only fully styled, ordinary offscreen branches can retain their existing
  // dark paint. New/uncertain content stays eager. Bound observer ownership.
  const deferredPaint = new Set();
  const observedPaint = new Set();
  const paintContainers = new Set();
  const nearViewport = new WeakMap();
  const MAX_DEFERRED_PAINT = 2048;
  const MAX_OBSERVED_PAINT = 4096;
  const MAX_PENDING_OBSERVED_PAINT = 64;
  const LARGE_ENABLE_ELEMENTS = 2800;
  let settingsChanging = false;
  let viewportObserver = null;

  function forgetDeferredPaint(node) {
    deferredPaint.delete(node);
    if (observedPaint.delete(node)) viewportObserver?.unobserve(node);
  }

  function observePaint(node, pending = false) {
    if (observedPaint.has(node)) return true;
    if (pending && observedPaint.size >= MAX_PENDING_OBSERVED_PAINT) return false;
    if (observedPaint.size >= MAX_OBSERVED_PAINT || typeof IntersectionObserver === "undefined") return;
    if (!viewportObserver) {
      const margin = Math.max(innerWidth, innerHeight);
      viewportObserver = new IntersectionObserver(entries => {
        for (const entry of entries) {
          nearViewport.set(entry.target, entry.isIntersecting);
          if (entry.target.isConnected && entry.isIntersecting && deferredPaint.has(entry.target)) {
            forgetDeferredPaint(entry.target);
            pendingTrees.add(entry.target);
          }
          // Initial geometry sampling is one-shot. Only branches with actual
          // postponed paint stay observed across subsequent layout frames.
          if (!deferredPaint.has(entry.target)) {
            viewportObserver?.unobserve(entry.target);
            observedPaint.delete(entry.target);
          }
        }
        if (pendingTrees.size) schedule(true);
      }, { rootMargin: `${margin}px` });
    }
    observedPaint.add(node);
    viewportObserver.observe(node);
    return true;
  }

  const hiddenPaint = new Map();
  const hiddenHiders = new Map();
  const MAX_HIDDEN_PAINT = 4096;
  let hiddenWatch = null, hiddenSight = null;

  function forgetHiddenPaint(node) {
    const hiders = hiddenPaint.get(node);
    if (!hiders) return;
    hiddenPaint.delete(node);
    for (const hider of hiders) {
      const roots = hiddenHiders.get(hider);
      if (!roots) continue;
      roots.delete(node);
      if (!roots.size) { hiddenHiders.delete(hider); hiddenWatch?.unobserve(hider); }
    }
    if (!hiddenHiders.has(node)) hiddenWatch?.unobserve(node);
    hiddenSight?.unobserve(node);
    if (!hiddenPaint.size) { hiddenWatch?.disconnect(); hiddenSight?.disconnect(); hiddenWatch = hiddenSight = null; hiddenHiders.clear(); }
  }

  function dropShownHiders(node) {
    for (const hider of hiddenPaint.get(node) || []) {
      const roots = hiddenHiders.get(hider);
      if (!roots) continue;
      hiddenHiders.delete(hider);
      for (const root of roots) {
        const list = root === node ? null : hiddenPaint.get(root);
        const index = list ? list.indexOf(hider) : -1;
        if (index >= 0) list.splice(index, 1);
      }
      if (hider !== node && !hiddenPaint.has(hider)) hiddenWatch?.unobserve(hider);
    }
  }
  function revealHiddenPaint() {
    for (const node of [...hiddenPaint.keys()]) {
      if (!hiddenPaint.has(node)) continue;
      if (!node.isConnected) forgetHiddenPaint(node);
      else if (node.checkVisibility()) { dropShownHiders(node); forgetHiddenPaint(node); pendingTrees.add(node); }
    }
    if (pendingTrees.size) schedule(true);
  }

  function watchHiddenPaint(root, hiders) {
    hiddenWatch ||= new ResizeObserver(revealHiddenPaint);
    hiddenPaint.set(root, hiders);
    for (const hider of hiders) {
      let roots = hiddenHiders.get(hider);
      if (!roots) { hiddenHiders.set(hider, roots = new Set()); hiddenWatch.observe(hider, { box: "border-box" }); }
      roots.add(root);
    }
    hiddenWatch.observe(root, { box: "border-box" });
    (hiddenSight ||= new IntersectionObserver(revealHiddenPaint)).observe(root);
  }

  function hiddenPaintRoom() {
    if (hiddenPaint.size >= MAX_HIDDEN_PAINT) for (const node of [...hiddenPaint.keys()]) if (!node.isConnected) forgetHiddenPaint(node);
    return hiddenPaint.size < MAX_HIDDEN_PAINT;
  }

  function rememberHiddenPaint(root) {
    if (!(root instanceof Element) || !root.isConnected || root === document.documentElement || root === document.body ||
        typeof root.checkVisibility !== "function" || typeof ResizeObserver === "undefined" || typeof IntersectionObserver === "undefined" ||
        hiddenPaint.has(root) || root.closest(NON_RENDERED) || root.checkVisibility() || !hiddenPaintRoom()) return;
    const hiders = [];
    for (let node = root; node; node = parentAcrossShadow(node)) if (node instanceof Element && getComputedStyle(node).display === "none") {
      if (node.localName === "dialog" || node.hasAttribute("popover")) return;
      hiders.push(node);
    }
    if (hiders.length) watchHiddenPaint(root, hiders);
  }

  function settleShownHiddenPaint(decided, trees) {
    if (!hiddenPaint.size) return;
    const roots = new Set(trees);
    for (const node of decided) {
      if (!hiddenPaint.has(node)) continue;
      let tree = node;
      while (tree && !roots.has(tree)) tree = parentAcrossShadow(tree);
      if (tree && node.checkVisibility()) { dropShownHiders(node); forgetHiddenPaint(node); }
    }
  }

  function deferNonRendered(root) {
    if (!(root instanceof Element) || !root.isConnected || !hiddenHiders.size) return false;
    const hiders = [];
    for (let node = root; node; node = parentAcrossShadow(node)) {
      if (hiddenPaint.has(node)) return true;
      if (hiddenHiders.has(node)) hiders.push(node);
    }
    if (!hiders.length || !hiddenPaintRoom()) return false;
    watchHiddenPaint(root, hiders);
    return true;
  }

  function deferDistantIcons(icons) {
    const bulk = icons.size >= 64;
    const margin = bulk ? Math.max(innerWidth, innerHeight) : 0;
    for (const svg of icons) {
      if (bulk && svg.isConnected && svg.getRootNode() === document && !svg.id && !svg.hasAttribute(MARK) &&
          svg.childElementCount === 1 && svg.firstElementChild.localName === "path" && !svg.firstElementChild.id &&
          !svg.firstElementChild.hasAttribute(MARK) && (deferredPaint.has(svg) || deferredPaint.size < MAX_DEFERRED_PAINT)) {
        const box = svg.getBoundingClientRect();
        if (box.width > 0 && box.width <= 64 && box.height > 0 && box.height <= 64 &&
            (box.top > innerHeight + margin || box.bottom < -margin) && observePaint(svg)) {
          deferredPaint.add(svg);
          icons.delete(svg);
          continue;
        }
      }
      if (deferredPaint.has(svg)) forgetDeferredPaint(svg);
    }
  }

  function eagerPaintList(list, trees) {
    // IntersectionObserver supplies viewport state without a synchronous full
    // page layout during each mutation. Retain old dark paint until its next
    // notification on a jump/layout move; new content is never deferred.
    if (trees.length < 8 || list.length < 64) return list;
    const scopes = new Map(), deferred = new Set();
    for (const root of trees) {
      if (!(root instanceof Element) || !root.hasAttribute(MARK) || root.getRootNode() !== document ||
          nearViewport.get(root) !== false || root.matches(MEDIA_SELECTOR) || root.querySelector(MEDIA_SELECTOR) || root.localName.includes("-")) continue;
      // Generated content can paint beyond its originating element's rect;
      // inaccessible/imported rules and shadow/custom scopes remain eager.
      if (!scopes.has(document)) scopes.set(document, hasAuthoredRules(document, "generated") || hasAuthoredRules(document, "viewport"));
      if (scopes.get(document)) continue;
      const branch = list.filter(node => node === root || root.contains(node));
      if (!branch.length || branch.some(node => node.localName.includes("-") || node.shadowRoot ||
          !applied.has(node) || !overridesIntact(node) || inlineStyles.get(node) !== inlineSignature(node) ||
          node.matches('input,textarea,select,button') || /position|transform|translate|rotate|scale|margin|float|animation|text-indent/i.test(ownStyle(node).cssText.replace(/--oln-[^;]+;?/g, '')))) continue;
      if (!deferredPaint.has(root) && deferredPaint.size >= MAX_DEFERRED_PAINT) continue;
      if (!observePaint(root, true)) continue;
      deferredPaint.add(root);
      for (const node of branch) deferred.add(node);
    }
    return deferred.size ? list.filter(node => !deferred.has(node)) : list;
  }
  // Hosts can attach roots after their light-DOM scan without a mutation.
  // Poll only unresolved custom hosts, with a fixed per-frame work bound.
  const unresolvedShadowHosts = new Set();
  // Elements decided while their component had no slot for them. They were not
  // part of the page yet, so every style read back empty.
  const awaitingSlot = new WeakSet();
  let shadowDiscoveryFrame = null;
  let handledInteractions = new WeakSet();
  let focusedSelects = new WeakSet();
  let shadowSheet = null;
  let layerOrder = null;
  let layerRepairs = 0;
  let shadowHealthTimer = null;

  const colorsApi = () => globalThis.OledNightColors;
  const domApi = globalThis.chrome?.dom;

  // Site rules follow the page in the address bar, including inside its frames.
  function hostname() {
    try {
      if (!isTopFrame && location.ancestorOrigins?.length) return new URL(location.ancestorOrigins[location.ancestorOrigins.length - 1]).hostname;
      return location.hostname;
    } catch { return ""; }
  }

  function prefersDark() {
    try { return matchMedia("(prefers-color-scheme: dark)").matches; } catch { return true; }
  }

  // "Auto" follows the operating system: OLED Black in dark mode, off in light mode.
  function isEnabled(config) {
    return Settings.isEnabled(config, hostname(), prefersDark());
  }

  const currentSiteMode = () => Settings.siteMode(settings, hostname());

  function resolvedAppearance(config) {
    return config.appearance === "auto" ? "oled" : config.appearance;
  }

  function frameIsUntouched() {
    if (isTopFrame) return false;
    try {
      if (BOT_CHECK_URL.test(frameUrl(location.href))) return true;
      // Script-built (about:blank/srcdoc) frames inside a verification widget.
      if (window.frameElement?.closest(BOT_CHECK)) return true;
      // A collapsed chat can be zero-sized when its content script starts.
      // Admit only the chat documents on YouTube, never a player or ad frame.
      if (/^(?:www\.)?youtube\.com$/i.test(location.hostname) && /^\/live_chat(?:_replay)?\/?$/.test(location.pathname)
        && colorsApi().usesNativeSafeMode(hostname())) return false;
      if (UNTOUCHED_FRAMES.test(location.href)) return true;
      // Consent and sign-in frames are often created collapsed and sized
      // later (BBC's privacy dialog). Wait for real size instead of skipping.
      return innerWidth < 80 || innerHeight < 16 ? "tiny" : false;
    } catch { return true; }
  }

  function preservesColor(element) {
    for (let node = element; node; node = parentAcrossShadow(node))
      if (node.matches?.(PRESERVE) || isExternalOverlay(node)) return true;
    return false;
  }

  // A whole-page challenge ("Just a moment...", "Press & Hold", "Verify you are
  // human") is left alone rather than darkened.
  function isChallengePage() {
    try {
      if (document.querySelector('#challenge-form, #challenge-running, #challenge-stage, #challenge-success-text, #cf-challenge-running, #sec-if-cpt-container, [data-translate="checking_browser"], iframe#main-iframe[src*="_Incapsula_Resource"]')) return true;
      // Only markers that exist on the interstitial itself. Ordinary protected
      // pages load bot-detection scripts and inline data mentioning captchas.
      for (const script of document.scripts) {
        if (script.src ? /\/cdn-cgi\/challenge-platform\/h\/[a-z]\/orchestrate\/|\/\/[\w.-]*captcha-delivery\.com\//i.test(script.src) : /(?:^|[\s;{(])(?:window\.)?(?:_cf_chl_opt|gokuProps)\s*=/.test(script.textContent.slice(0, 4000))) return true;
      }
    } catch {}
    return false;
  }

  // CAPTCHA providers can reject an authentication form after any third-party
  // DOM/style intervention, even when their own frames are untouched. Keep the
  // complete form page native when a provider guards a password form.
  function isCaptchaProtectedAuth() {
    if (!AUTH_PATH.test(location.pathname)) return false;
    const form = document.querySelector('form:has(input[type="password"])');
    return !!form && !!document.querySelector('#captcha-bootstrap, #captcha-provider, script[src*="hcaptcha"], script[src*="recaptcha"], [data-sitekey]');
  }

  // Custom elements named like media ("media-info-tile", "tiles-carousel",
  // "product-gallery") are usually ordinary text components. Only players and
  // embeds are protected by name alone; a layout component that carries
  // readable light-DOM text is themed like the rest of the page. Text never
  // turns such a component back into media, so only that answer is kept.
  const textComponents = new WeakSet();
  function isMedia(element) {
    if (element.matches(MEDIA_SELECTOR)) return true;
    const tag = element.localName;
    if (!tag.includes("-") || !colorsApi().isProtectedMediaTag(tag)) return false;
    if (/player|video|lightbox|embed|canvas/.test(tag)) return true;
    if (textComponents.has(element)) return false;
    if (!textOf(element).trim()) return true;
    textComponents.add(element);
    return false;
  }

  function hasMoreChildren(parent, limit) {
    let count = 0;
    for (let child = (parent && firstChildOf(parent)); child; child = child.nextElementSibling) if (++count > limit) return true;
    return false;
  }

  function parentAcrossShadow(node) {
    if (parentOf(node)) return parentOf(node);
    const parent = node.parentNode;
    return parent && parent.host ? parent.host : null;
  }

  function inheritanceParent(node) {
    // Assigned content inherits a slot's ink before its light-DOM parent.
    return node.assignedSlot || parentAcrossShadow(node);
  }

  function adoptShadowRoot(root) {
    if (!shadowRoots.has(root)) {
      shadowRoots.add(root);
      observer?.observe(root, observeOptions());
      // Record the sheets already inside, so removing one later rechecks this
      // host instead of looking like a sheet no decision ever saw.
      for (const node of root.querySelectorAll('style, link[rel~="stylesheet"]'))
        if (isPageSheet(node) && !sheetSnapshots.has(node)) sheetSnapshots.set(node, {selectors: null, fingerprint: null, opaque: opaqueSheetState(node), scope: root});
      // Moving between children retargets target and relatedTarget to the
      // same host outside a shadow tree, so those events never reach document.
      // Listen inside every managed root; composed events are handled once.
      for (const type of INTERACTION_EVENTS) root.addEventListener(type, onInteraction, true);
      root.addEventListener("load", onImageLoad, true);
      root.addEventListener("slotchange", onSlotChange, true);
      // Constructed sheets are not observed by MutationObserver. Some apps
      // replace the whole adoptedStyleSheets array after our initial pass.
      if (!shadowHealthTimer) {
        shadowHealthTimer = setInterval(repairShadowSheets, 1200);
        document.addEventListener("visibilitychange", repairShadowSheets);
      }
    }
    ensureShadowSheet(root);
  }

  function ensureShadowSheet(root) {
    try {
      if (!shadowSheet) { shadowSheet = new CSSStyleSheet(); shadowSheet.replaceSync(overrideRules()); }
      const sheets = root.adoptedStyleSheets;
      if (!sheets.includes(shadowSheet)) root.adoptedStyleSheets = [...sheets, shadowSheet];
    } catch {}
  }

  function releaseDetachedComponents(removedNodes) {
    if (removedNodes) {
      let removedContainer = false;
      for (const node of removedNodes) {
        if (!(node instanceof Element) || node.isConnected) continue;
        if (childCountOf(node) || node.shadowRoot || node.localName.includes("-")) {
          removedContainer = true;
          continue;
        }
        // Streaming a single plain text leaf must not enumerate thousands of
        // unrelated retained rows. Components and removed subtrees still get
        // the full immediate ownership sweep, including in hidden tabs.
        paintContainers.delete(node);
        deferredPaint.delete(node);
        if (observedPaint.delete(node)) viewportObserver?.unobserve(node);
        forgetHiddenPaint(node);
        refreshRoots.delete(node);
        for (const set of [pendingTrees, pendingSelf, settleTrees, settleSelf, laggingRestyles, interactionTrees, interactionSelf]) set.delete(node);
      }
      if (!removedContainer) {
        if (!observedPaint.size) { viewportObserver?.disconnect(); viewportObserver = null; }
        return;
      }
    }
    for (const node of paintContainers) if (!node.isConnected) paintContainers.delete(node);
    for (const node of deferredPaint) if (!node.isConnected) forgetDeferredPaint(node);
    for (const node of [...hiddenPaint.keys()]) if (!node.isConnected) forgetHiddenPaint(node);
    for (const node of observedPaint) if (!node.isConnected) { viewportObserver?.unobserve(node); observedPaint.delete(node); }
    if (!observedPaint.size) { viewportObserver?.disconnect(); viewportObserver = null; }
    for (const root of shadowRoots) {
      if (!root.host.isConnected) {
        for (const type of INTERACTION_EVENTS) root.removeEventListener(type, onInteraction, true);
        root.removeEventListener("load", onImageLoad, true);
        root.removeEventListener("slotchange", onSlotChange, true);
        shadowRoots.delete(root);
      }
    }
    for (const host of unresolvedShadowHosts) if (!host.isConnected) unresolvedShadowHosts.delete(host);
    for (const root of refreshRoots.keys()) if (!root.isConnected) refreshRoots.delete(root);
    for (const set of [pendingTrees, pendingSelf, settleTrees, settleSelf, laggingRestyles, interactionTrees, interactionSelf])
      for (const node of set) if (!node.isConnected) set.delete(node);
    if (!unresolvedShadowHosts.size && shadowDiscoveryFrame !== null) {
      cancelAnimationFrame(shadowDiscoveryFrame);
      shadowDiscoveryFrame = null;
    }
    if (!shadowRoots.size) {
      clearInterval(shadowHealthTimer);
      shadowHealthTimer = null;
      document.removeEventListener("visibilitychange", repairShadowSheets);
    }
  }

  function repairShadowSheets() {
    releaseDetachedComponents();
    if (document.hidden) return;
    for (const root of shadowRoots) ensureShadowSheet(root);
  }

  // Computed style names a background image whether or not it ever painted.
  // Load it from the document's own cache to learn what is really on screen.
  // Pixels are read only where the page itself may read them, off the main
  // thread, to tell a see-through tile or a flat pale fill from a photo.
  const pictures = new Map(), MAX_PICTURES = 512;
  function readPicture(url) {
    let picture = pictures.get(url);
    if (picture) return picture;
    if (pictures.size >= MAX_PICTURES) pictures.delete(pictures.keys().next().value);
    picture = { state: "pending", settled: false, read: false, width: 0, height: 0, opaque: false, flat: null, users: new Set() };
    pictures.set(url, picture);
    const image = new Image();
    image.onerror = () => { picture.state = "failed"; picture.settled = true; repaintPictureUsers(picture); };
    image.onload = async () => {
      Object.assign(picture, { state: "loaded", width: image.naturalWidth, height: image.naturalHeight });
      try {
        if (/^https?:/i.test(url) && new URL(url).origin !== location.origin) return;
        const size = 24;
        const context = new OffscreenCanvas(size, size).getContext("2d", { willReadFrequently: true });
        if (/^data:image\/svg|\.svg(?:[?#]|$)/i.test(url)) context.drawImage(image, 0, 0, size, size);
        else {
          const bitmap = await createImageBitmap(image, { resizeWidth: size, resizeHeight: size });
          context.drawImage(bitmap, 0, 0);
          bitmap.close();
        }
        const { data } = context.getImageData(0, 0, size, size);
        const edgeOnly = data.subarray(data.length / 6, data.length * 5 / 6).every((v, i) => i % 4 !== 3 || v < 16);
        Object.assign(picture, { read: true, edgeOnly }, describePixels(data));
        if (picture.opaque || edgeOnly) repaintPictureUsers(picture);
      } catch {} finally { picture.settled = true; picture.users.clear(); }
    };
    image.src = url;
    return picture;
  }

  function describePixels(data) {
    const colors = colorsApi(), total = data.length / 4, sum = [0, 0, 0], low = [255, 255, 255], high = [0, 0, 0];
    let solid = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] >= 250) solid++;
      for (let channel = 0; channel < 3; channel++) {
        const value = data[i + channel];
        sum[channel] += value;
        low[channel] = Math.min(low[channel], value);
        high[channel] = Math.max(high[channel], value);
      }
    }
    const opaque = solid >= total * .98, [r, g, b] = sum.map(value => Math.round(value / total));
    const average = { r, g, b, a: 1 };
    const pale = opaque && colors.luminance(average) > .6 && colors.chroma(average) < .15 && high.every((value, channel) => value - low[channel] <= 72);
    return { opaque, flat: pale ? average : null };
  }

  function repaintPictureUsers(picture) {
    if (observer) {
      for (const element of picture.users) if (element.isConnected) pendingTrees.add(element);
      schedule();
    }
    picture.users.clear();
  }

  function backgroundLayers(computed) {
    const images = computed.backgroundImage.match(/(?:[^,(]|\((?:[^()"]|"(?:[^"\\]|\\.)*"|\([^()]*\))*\))+/g) || [];
    const sizes = computed.backgroundSize.split(","), repeats = computed.backgroundRepeat.split(",");
    let washed = false;
    return images.map((image, index) => {
      const url = image.trim().match(/^url\("((?:[^"\\]|\\.)*)"\)$/i);
      const [across, down = across === "repeat-x" ? "no-repeat" : across === "repeat-y" ? "repeat" : across] = repeats[index % repeats.length].trim().split(/\s+/);
      const under = washed, stops = url ? [] : image.match(/rgba?\([^)]*\)/g) || [];
      if (stops.length && stops.every(stop => colorsApi().parseColor(stop)?.a >= .8)) washed = true;
      return { url: url ? url[1].replace(/\\(.)/g, "$1") : null, size: sizes[index % sizes.length].trim(), washed: under,
        across: across !== "no-repeat" && across !== "repeat-y", down: down !== "no-repeat" };
    });
  }

  // How one layer paints its box: "void" when it shows nothing, "photo" when
  // text on it needs the page's own ink, a color when it is only a flat fill.
  function layerPaint(layer, computed, element) {
    if (layer.url === null) return null;
    if (!layer.url) return "void";
    const width = parseFloat(computed.width), height = parseFloat(computed.height);
    const readable = /^(?:https?|blob|data):/i.test(layer.url) && width > 0 && height > 0;
    const picture = readable ? readPicture(layer.url) : null;
    if (picture?.state === "failed") return "void";
    if (picture?.edgeOnly && !layer.down && /^(?:100% 100%|contain)$/.test(layer.size)) return null;
    if (picture && element && picture.users.size < 256 && !picture.settled) picture.users.add(element);
    const fills = layer.size === "cover" || layer.size === "100% 100%" || !layer.across && !layer.down && /contain|100%/.test(layer.size);
    // The pixels of a photo from another host can't be read, so nothing more
    // will be known about it. One sized to its box is there to fill it.
    if (!fills && !(picture && !picture.read && !layer.washed && sizedToBox(layer.size, width, height))) {
      // A repeating tile under a nearly solid wash is only a faint texture.
      if (!picture?.opaque || layer.washed) return null;
      const [x, y = "auto"] = layer.size.split(/\s+/), natural = picture.width / picture.height;
      const length = (value, box) => value === "auto" ? NaN : value.endsWith("%") ? parseFloat(value) * box / 100 : parseFloat(value);
      let tileWidth = length(x, width), tileHeight = length(y, height);
      if (layer.size === "contain") { tileWidth = Math.min(width, height * natural); tileHeight = tileWidth / natural; }
      else if (Number.isNaN(tileWidth) && Number.isNaN(tileHeight)) { tileWidth = picture.width; tileHeight = picture.height; }
      else if (Number.isNaN(tileWidth)) tileWidth = tileHeight * natural;
      else if (Number.isNaN(tileHeight)) tileHeight = tileWidth / natural;
      if (!(layer.across || tileWidth >= width * .9) || !(layer.down || tileHeight >= height * .9)) return null;
    }
    return picture?.flat || "photo";
  }

  function sizedToBox(size, width, height) {
    const sides = /^([\d.]+)px\s+([\d.]+)px$/.exec(size);
    if (!sides || width < 120 || height < 60) return false;
    return [parseFloat(sides[1]) / width, parseFloat(sides[2]) / height].every(share => share >= .9 && share <= 1.1);
  }

  function backgroundPaint(computed, element = null) {
    if (!/url\(/i.test(computed.backgroundImage)) return { image: false, flat: null, blank: false };
    const layers = backgroundLayers(computed).map(layer => layerPaint(layer, computed, element));
    const flat = layers.find(paint => paint?.r !== undefined) || null;
    return { image: layers.includes("photo"), flat: layers.includes("photo") ? null : flat, blank: layers.length > 0 && layers.every(paint => paint === "void") };
  }

  // Markup often leaves a line break inside an otherwise empty layer.
  function isBlankLayer(element) {
    return !childCountOf(element) && !textOf(element).trim();
  }

  // An empty pale sheet with a darkening blend barely changes what is under
  // it. Turned black it would hide a picture or video there, so it is cleared.
  function isPaleSheet(element, style) {
    if (!DARKENING_BLENDS.test(style.mixBlendMode) || style.backgroundImage !== "none" || paintsInk(style) ||
        element.matches("input, textarea, select, " + MEDIA_SELECTOR)) return false;
    const paint = colorsApi().parseColor(style.backgroundColor);
    return paint?.a > 0 && colorsApi().luminance(paint) > .8;
  }

  // Pages round or cut a shape by painting their own color over part of it:
  // a thick border, a ring, a small generated corner. That paint is page, so
  // it must become what the page became, or it shows as a box round the shape.
  // Paint in the text's own color right on the page is ink that the page left
  // unseen, not a cover: there is no shape under it, and its text is lightened.
  function mapPageCovers(element, style, ctx, mode, found, pseudo = "") {
    const colors = colorsApi(), page = ctx.pageColor;
    if (!(page?.a >= .95) || page.r + page.g + page.b === 0) return;
    if (mode === "crush" ? !(colors.mapBackground(page, "crush") || basePaints.has(`${page.r},${page.g},${page.b}`)) :
      colors.luminance(page) <= .5) return;
    const same = (one, other) => ["r", "g", "b"].every(channel => one?.[channel] === other[channel]);
    const isPage = value => {
      const paint = colors.parseColor(value);
      return paint?.a >= .95 && same(paint, page);
    };
    let ink = null;
    const isInk = () => ink ??= isPage(style.color) && same(backdropOf(element, ctx).color, page);
    const covers = value => isPage(value) && !isInk();
    const sides = SIDES.filter(([side]) => parseFloat(style[`border${side}Width`]) > 0 && style[`border${side}Style`] !== "none");
    if (!pseudo) {
      for (const [side, key] of sides) if (covers(style[`border${side}Color`])) found[key] = "#000000";
      if (parseFloat(style.outlineWidth) > 0 && style.outlineStyle !== "none" && covers(style.outlineColor)) found.outline = "#000000";
    } else {
      if (sides.length && sides.every(([side]) => covers(style[`border${side}Color`]))) found[`${pseudo}-edge`] = "#000000";
      if (covers(style.backgroundColor) && !paintsInk(style)) found[`${pseudo}-bg`] = "#000000";
    }
    if (style.boxShadow !== "none") {
      const shadow = style.boxShadow.replace(/rgba?\([^)]*\)/g, value => covers(value) ? "rgb(0, 0, 0)" : value);
      if (shadow !== style.boxShadow) found[pseudo ? `${pseudo}-shadow` : "shadow"] = shadow;
    }
  }

  // On a light page a white line can also be a frame or a control's outline.
  // Only a thick rounded edge of an empty layer laid over something is a cover.
  function isCornerCover(style) {
    return style.position === "absolute" && style.backgroundImage === "none" && parseFloat(style.borderTopLeftRadius) > 0 &&
      !(colorsApi().parseColor(style.backgroundColor)?.a >= .08) &&
      (parseFloat(style.borderTopWidth) >= 4 || parseFloat(style.outlineWidth) >= 4 && style.outlineStyle !== "none");
  }

  // The same cut made with a filled patch: page-colored, laid over a shape and
  // rounded on the one corner that faces it. Bars and dots round none, two or
  // four corners, so a patch that happens to be their size is not one of them.
  function isCornerPatch(style, ctx) {
    if (style.position !== "absolute" || style.backgroundImage !== "none") return false;
    const page = ctx.pageColor, paint = colorsApi().parseColor(style.backgroundColor);
    return page?.a >= .95 && paint?.a >= .95 && ["r", "g", "b"].every(channel => paint[channel] === page[channel]) &&
      ["TopLeft", "TopRight", "BottomRight", "BottomLeft"].filter(corner => parseFloat(style[`border${corner}Radius`]) > 0).length === 1;
  }

  function hasImageBackdrop(computed) {
    return backgroundPaint(computed).image;
  }

  // The browser paints a filled-in field over the site's own colors and
  // reports that temporary tint as its computed style. Measure the paint the
  // field had before, or an opaque form of the tint if it was filled first.
  const authoredFields = new WeakMap(), FIELD_PAINT = ["backgroundColor", "backgroundImage", "color", "webkitTextFillColor"];
  function isAutofilled(element) {
    return /^(?:input|select|textarea)$/.test(element.localName) && element.matches(":autofill");
  }

  function withPaint(computed, paint) {
    return new Proxy(computed, { get(target, key) {
      if (Object.hasOwn(paint, key)) return paint[key];
      const value = target[key];
      return typeof value === "function" ? value.bind(target) : value;
    } });
  }

  function nativeStyle(element) {
    const computed = getComputedStyle(element);
    if (isAutofilled(element)) {
      const authored = authoredFields.get(element);
      if (authored) return withPaint(computed, authored);
      const tint = colorsApi().parseColor(computed.backgroundColor);
      return tint && tint.a < .95 ? withPaint(computed, { backgroundColor: `rgb(${tint.r}, ${tint.g}, ${tint.b})` }) : computed;
    }
    return computed.backgroundImage.includes("url(") && backgroundPaint(computed, element).blank ? withPaint(computed, { backgroundImage: "none" }) : computed;
  }

  // What an element originally painted behind its children: real imagery,
  // a color, or nothing (transparent).
  function surfaceInfo(computed, gradient = colorsApi().gradientSurface) {
    const colors = colorsApi();
    const image = computed.backgroundImage;
    if (image && image !== "none") {
      if (/url\(/i.test(image)) {
        // Only full-bleed photos/banners protect text; icons, sprites and
        // repeating patterns under text must not leave dark text on black.
        const paint = backgroundPaint(computed);
        if (paint.image) return { image: true };
        if (paint.flat) return { color: paint.flat };
      } else if (!thinBackgroundLayers(computed)) {
        const stop = gradient(image, computed);
        if (stop) return { color: stop };
      }
    }
    const background = colors.parseColor(computed.backgroundColor);
    return background && background.a >= 0.5 ? { color: background } : null;
  }

  function thinBackgroundLayers(computed) {
    const repeats = computed.backgroundRepeat.split(",");
    return computed.backgroundSize.split(",").every((size, index) => (repeats[index] ?? repeats[0]).trim() !== "repeat" &&
      size.trim().split(/\s+/).some(part => /^0(?:\.0+)?(?:px|%)?$/.test(part) || (/px$/.test(part) && parseFloat(part) <= 4)));
  }

  // Nearest original surface behind an element. Originals are remembered when
  // each element is decided, because afterwards our overrides hide them.
  function mediaUnderlay(sibling, frame, content, ctx, copy) {
    let candidates = ctx.media.get(sibling);
    if (!candidates) {
      candidates = [];
      // Responsive creative wrappers can be several levels deep. Bound this
      // local walk so an overlay beside a large application tree stays cheap.
      // Breadth first: a card's backdrop layer is shallow, and must not be
      // starved by a deep product mock-up that happens to come before it.
      const layer = !sibling.matches("img, video, canvas") && isBlankLayer(sibling) && hasImageBackdrop(ctx.style(sibling));
      const pending = !layer && (sibling.hasChildNodes() || sibling.matches("img, video, canvas")) ? [sibling] : [];
      if (layer) candidates.push(sibling);
      candidates.slots = [];
      for (let visited = 0; pending.length && visited < 48; visited++) {
        const node = pending.shift();
        if (!childCountOf(node) && !node.matches("img, video, canvas") && !textOf(node).trim()) candidates.slots.push(node);
        if (node.matches("img, video, canvas")) candidates.push(node);
        // Responsive <picture> sources are metadata, not separate branches.
        // They must not push its actual image past the wrapper fanout bound.
        else if (node.localName === "picture") pending.push(...Array.from(node.children).filter(child => child.localName === "img"));
        else if (childCountOf(node) <= 4) pending.push(...childrenOf(node));
      }
      ctx.media.set(sibling, candidates);
    }
    // A video may have no dimensions on the first pass. Remember only the
    // local copies that depend on it, so readiness can repair those copies.
    for (const media of [...candidates, ...(candidates.slots || [])]) for (let node = media; node && node !== parentOf(sibling); node = parentOf(node)) {
      let copies = mediaCopies.get(node);
      if (!copies) mediaCopies.set(node, copies = new Set());
      copies.add(copy);
    }
    let unread = null;
    const painted = candidates.some(media => {
      const underlay = media.getBoundingClientRect();
      if (!underlay.width || !underlay.height || !content.width || !content.height) return false;
      const overlapWidth = Math.max(0, Math.min(underlay.right, content.right) - Math.max(underlay.left, content.left));
      const overlapHeight = Math.max(0, Math.min(underlay.bottom, content.bottom) - Math.max(underlay.top, content.top));
      if (!(underlay.width >= frame.width * 0.7 && underlay.height >= frame.height * 0.7 &&
        overlapWidth >= content.width * 0.7 && overlapHeight >= content.height * 0.7)) return false;
      // Only imagery that is really painted protects text. A vector file is
      // decoration with a transparent canvas (Duolingo's floating artwork),
      // and a faded-out raster is a hidden fallback or an inactive slide
      // (Stripe's hero wave, Calendly's story cards). The page behind them
      // goes dark, so pinned dark ink there would be unreadable. Inline data
      // images stay authored creatives: nothing says they are see-through.
      if (media.localName === "img" && /^https?:[^?#]*\.svg(?:[?#]|$)/i.test(media.currentSrc || media.src || "")) {
        const overlay = media === sibling && frame.width <= 360 && frame.height <= 480 &&
          ctx.style(copy).position === "absolute" && ctx.style(media).position === "static" &&
          parentOf(copy)?.childElementCount === 2 && copy.closest("a,button") && copy.textContent.trim() &&
          overlapWidth >= frame.width * .9 && overlapHeight >= frame.height * .9;
        if (!overlay) return false;
      }
      // The same holds for a vector drawn as an empty layer's cover image.
      if (!media.matches("img, video, canvas") && /\.svg(?:[?#"')]|$)|image\/svg/i.test(ctx.style(media).backgroundImage)) return false;
      if (ctx.style(media).visibility !== "visible") return false;
      // A canvas may be an opaque painted backdrop (Stripe's card artwork) or
      // see-through particles over the page. Only its pixels can tell, and a
      // WebGL buffer is readable only during a frame, so the answer arrives
      // later and repairs the copies that depend on it.
      for (let node = media; node && node !== parentOf(sibling); node = parentOf(node)) {
        const style = ctx.style(node), opacity = parseFloat(style.opacity);
        if (opacity < 1 || (style.transitionDuration !== "0s" && /\b(?:opacity|all)\b/.test(style.transitionProperty)))
          awaitMediaFade(node);
        if (opacity < .1) return false;
      }
      if (media.localName === "canvas" && !canvasOpaque(media)) { unread ||= media; return false; }
      return true;
    });
    if (painted || unread) coveredCopies.add(copy);
    return painted || unread;
  }

  function awaitMediaFade(node) {
    if (fadingLayers.has(node)) return;
    const running = (node.getAnimations?.() || []).filter(animation =>
      (animation.pending || animation.playState === "running") &&
      (animation.transitionProperty === "opacity" || (!animation.transitionProperty &&
        Number.isFinite(animation.effect?.getComputedTiming().endTime) &&
        animation.effect.getKeyframes().some(frame => frame.opacity !== undefined))));
    if (!running.length) return;
    fadingLayers.add(node);
    Promise.allSettled(running.map(animation => animation.finished)).then(() => {
      fadingLayers.delete(node);
      const copies = mediaCopies.get(node);
      if (active && copies) { queueMediaCopies(copies); schedule(); }
    });
  }

  // Lazy artwork draws only while it is on screen, so an unanswered canvas
  // is sampled again, for a few frames, each time it scrolls into view.
  function canvasOpaque(canvas) {
    if (canvasPaint.has(canvas)) return canvasPaint.get(canvas);
    canvasPaint.set(canvas, false);
    if (!canvasWatch) canvasWatch = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) probeCanvas(entry.target, 30);
    });
    canvasWatch.observe(canvas);
    return false;
  }

  function probeCanvas(canvas, frames) {
    const visits = (canvasVisits.get(canvas) || 0) + 1;
    canvasVisits.set(canvas, visits);
    if (visits > 4) { canvasWatch?.unobserve(canvas); return; }
    const probe = () => {
      if (!active || !canvas.isConnected || canvasPaint.get(canvas)) return;
      let alpha = 0;
      try {
        const copy = document.createElement("canvas");
        copy.width = copy.height = 4;
        const context = copy.getContext("2d", { willReadFrequently: true });
        context.drawImage(canvas, 0, 0, 4, 4);
        const data = context.getImageData(0, 0, 4, 4).data;
        for (let i = 3; i < data.length; i += 4) alpha += data[i];
        alpha /= 16 * 255;
      } catch { canvasWatch?.unobserve(canvas); return; } // Tainted or zero-sized: stays unknown.
      if (alpha >= 0.6) {
        canvasPaint.set(canvas, true);
        unveilCanvas(canvas);
        canvasWatch?.unobserve(canvas);
        const copies = mediaCopies.get(canvas);
        if (copies) { queueMediaCopies(copies); schedule(); }
      } else if (--frames > 0) requestAnimationFrame(probe);
    };
    requestAnimationFrame(probe);
  }

  function veilCanvas(canvas) {
    if (veiledCanvases.has(canvas) || canvasPaint.get(canvas)) return;
    veiledCanvases.add(canvas);
    canvas.setAttribute("data-oled-night-veil", "");
  }

  // Browsers may show a copy-protected video as black once a filter is on it,
  // so dimming skips any player that holds, or asks for, media keys.
  function markProtectedVideo(video, encrypted = false) {
    if (video?.localName === "video" && (encrypted || video.mediaKeys)) video.setAttribute(PROTECTED, "");
  }

  function onVideoState(event) {
    markProtectedVideo(event.target, event.type === "encrypted");
  }

  function unveilCanvas(canvas) {
    if (veiledCanvases.delete(canvas)) canvas.removeAttribute("data-oled-night-veil");
  }

  function pseudoPlate(owner, rect) {
    if (!owner) return null;
    const colors = colorsApi();
    for (const which of ["::before", "::after"]) {
      const s = getComputedStyle(owner, which);
      if (!s.content || s.content === "none" || s.content === "normal" || s.display === "none") continue;
      const w = parseFloat(s.width), h = parseFloat(s.height), bw = parseFloat(s.borderTopWidth) || 0;
      if (!(w >= rect.width - 1 && h >= rect.height - 1 && w <= 64 && h <= 64)) continue;
      const inner = Math.min(w, h) - (s.boxSizing === "border-box" ? 2 * bw : 0);
      const border = s.borderTopStyle !== "none" && colors.parseColor(s.borderTopColor);
      if (border?.a >= .5 && inner <= 1) return border;
      const fill = colors.parseColor(s.backgroundColor);
      if (fill?.a >= .5) return fill;
    }
    return null;
  }

  function staysLight(backdrop) {
    return backdrop.dark === false && colorsApi().luminance(backdrop.face || backdrop.color) > .18;
  }

  function backdropOf(element, ctx) {
    const chain = [];
    let result = { color: ctx.pageColor, mapped: "#000000" }, canvas = null, over = 0;
    for (let node = element; node; node = node.assignedSlot || parentAcrossShadow(node)) {
      // <html>/<body> are painted black by our root rule; use their original color.
      if (node === document.documentElement || node === document.body) break;
      if (ctx.backdrop.has(node)) { result = ctx.backdrop.get(node); break; }
      chain.push(node);
      const surface = originalSurface.has(node) ? originalSurface.get(node) : surfaceInfo(ctx.style(node));
      // A retained layout is refreshed in chunks. An ancestor outside this
      // chunk was measured afresh but not decided again; keep its native
      // surface proof only while the authored paint still matches. Remember
      // that refreshed proof for the next chunk too.
      const retained = ctx.retainedAncestors.get(node);
      if (retained && !originalSurface.has(node)) {
        const computed = ctx.style(node);
        if (surface?.color && computed.backgroundImage === "none" && !paintsInk(computed, node) &&
            ["r", "g", "b", "a"].every(key => surface.color[key] === retained.color[key])) {
          if (retained.retained) {
            surface.retained = true;
            surface.mapped = computed.backgroundColor;
          } else if (retained.mapped) surface.mapped = retained.mapped;
          if (typeof retained.dark === "boolean") surface.dark = retained.dark;
          if (retained.face) surface.face = retained.face;
        }
        originalSurface.set(node, surface);
      }
      if (surface) { result = surface; break; }
      // Full-bleed media in either adjacent sibling can paint behind a text
      // overlay (retail cards and hero sections). It is still real imagery
      // even though no ancestor has a CSS background-image.
      // A small layered card stacks its copy, border and artwork as separate
      // children, so the artwork need not be the adjacent one.
      const layers = parentOf(node) && !hasMoreChildren(parentOf(node), 4) ? childrenOf(parentOf(node)) : [node.previousElementSibling, node.nextElementSibling];
      for (const sibling of layers) {
        if (sibling === node) continue;
        // Most text siblings contain no media. Avoid style/layout reads for
        // them on every streaming update.
        // An empty layer can paint the artwork itself as a CSS cover image
        // (a store's coupon card). It has no words at all, unlike text.
        if (!sibling || (!sibling.matches("img, video, canvas") && !sibling.childElementCount && !isBlankLayer(sibling))) continue;
        const directMedia = sibling?.matches("img, picture, video") || (sibling && firstChildOf(sibling))?.matches("img, picture, video");
        if (!sibling || (hasMoreChildren(parentOf(node), 4) && !directMedia) ||
            !(directMedia || ctx.style(node).position === "absolute" || ctx.style(sibling).position === "absolute")) continue;
        const frame = parentOf(node)?.getBoundingClientRect();
        const content = node.getBoundingClientRect();
        const media = frame && mediaUnderlay(sibling, frame, content, ctx, node);
        if (media?.localName === "canvas") { if (!canvas) { canvas = media; over = chain.length; } continue; }
        // A <picture> can have a zero-sized inline box when its absolutely
        // positioned image fills the slide. mediaUnderlay validates the actual
        // rendered image bounds and overlap, so the wrapper's box is irrelevant.
        if (frame && media) {
          result = { image: true };
          break;
        }
      }
      if (result.image) break;
    }
    if (canvas && !result.image) {
      const veiled = { ...result, canvas };
      for (let index = 0; index < chain.length; index++) ctx.backdrop.set(chain[index], index < over ? veiled : result);
      return veiled;
    }
    // In a game the page's own ground is the scene, wherever the canvas reaches.
    if (sceneCanvas?.isConnected && result.color === ctx.pageColor && !result.image) {
      const scene = sceneCanvas.getBoundingClientRect(), box = element.getBoundingClientRect(), x = box.left + box.width / 2, y = box.top + box.height / 2;
      if (x >= scene.left && x <= scene.right && y >= scene.top && y <= scene.bottom) return { image: true };
    }
    for (const node of chain) ctx.backdrop.set(node, result);
    return result;
  }

  // An element drawn through a mask (icon fonts, logos) or with its background
  // clipped to its text shows its background color AS the icon or the text.
  // A gradient-only mask over real content is a fade or a rounded-corner clip
  // (AlphaSense buttons use radial-gradient(#fff, #000)); the background is
  // still the surface behind that text, so it must be mapped with its ink.
  // Shaped url() masks, and empty gradient-masked elements such as spinner
  // rings, keep painting their background as the visible ink.
  function paintsInk(computed, element) {
    if (/text/.test(computed.webkitBackgroundClip || computed.backgroundClip || "")) return true;
    const mask = computed.maskImage || computed.webkitMaskImage;
    if (!mask || mask === "none") return false;
    if (opaqueGradientMask(mask)) return false;
    if (element && !/url\(|image-set\(|element\(/i.test(mask) &&
        (childCountOf(element) || textOf(element).trim())) return false;
    return true;
  }

  function opaqueGradientMask(mask) {
    if (/url\(|image-set\(|element\(|transparent|\//i.test(mask)) return false;
    return [...mask.matchAll(/rgba\(([^)]*)\)/gi)].every(match => parseFloat(match[1].split(",")[3]) >= 1);
  }

  const surfaceMappings = new Map();
  function mapSurface(computed, prefix, mode, found, element) {
    // Reuse only pure mappings of complete paint inputs, never element state.
    const ink = paintsInk(computed, element);
    // An empty element (a progress or rating bar) has no label to protect,
    // so its gradient keeps its full brightness against the dark track.
    const label = !element || element.hasChildNodes();
    const key = JSON.stringify([mode, computed.backgroundColor, computed.backgroundImage, computed.boxShadow,
      ink, hasImageBackdrop(computed), label]);
    let mapped = surfaceMappings.get(key);
    if (!mapped) {
      mapped = {};
      computeSurface(computed, "", mode, mapped, ink, label);
      if (surfaceMappings.size >= 512) surfaceMappings.clear();
      surfaceMappings.set(key, mapped);
    }
    for (const name of Object.keys(mapped)) found[prefix + name] = mapped[name];
  }

  function computeSurface(computed, prefix, mode, found, ink = paintsInk(computed), label = true) {
    const colors = colorsApi();
    const original = colors.parseColor(computed.backgroundColor);
    if (ink) {
      if (mode !== "oled" && mode !== "soft") return;
      const ink = original && original.a >= 0.08 && colors.luminance(original) < 0.5 && colors.chroma(original) < 0.15 ? colors.mapForeground(original, 1) :
        computed.maskImage?.startsWith("url(") ? colors.mapIconPaint(original) : null;
      if (ink) found[`${prefix}bg`] = ink;
      if (/text/.test(computed.webkitBackgroundClip || computed.backgroundClip || "")) {
        const boxShadow = colors.mapShadow(computed.boxShadow, mode);
        if (boxShadow) found[`${prefix}shadow`] = boxShadow;
      }
      return;
    }
    const alreadyBlack = original && mode !== "soft" && original.r <= 2 && original.g <= 2 && original.b <= 2;
    let background = alreadyBlack ? null : colors.mapBackground(original, mode);
    let gradient = hasImageBackdrop(computed) ? null : colors.mapGradient(computed.backgroundImage, mode, label);
    // Light surface guard: text on this surface is lightened, so the final
    // paint must be proven dark, not just mapped where its syntax is known.
    // Paint layers in other forms (image-set() or cross-fade() around a
    // gradient) are adapted too. A surface that holds content and still
    // cannot be proven dark becomes the flat mapped color of its lightest stop.
    if ((mode === "oled" || mode === "soft") && !hasImageBackdrop(computed) &&
        !colors.provenDarkImage(gradient || computed.backgroundImage)) {
      gradient = colors.mapGradient(computed.backgroundImage, mode, label, true);
      if (label && !colors.provenDarkImage(gradient)) {
        gradient = "none";
        background ||= colors.mapBackground(colors.gradientBackdrop(computed.backgroundImage) || { r: 255, g: 255, b: 255, a: 1 }, mode);
      }
    }
    const shadow = colors.mapShadow(computed.boxShadow, mode,
      (mode === "oled" || mode === "soft") && !!original && original.a >= .5 && colors.luminance(original) > .5);
    if (background) found[`${prefix}bg`] = background;
    if (gradient) found[`${prefix}img`] = gradient;
    if (shadow) found[`${prefix}shadow`] = shadow;
  }

  // Truncation fades reveal the surrounding surface, rather than adding a
  // raised gradient panel. Rebase only single-color alpha fades that match
  // that original backdrop; multicolor artwork keeps its normal mapping.
  function mapBackdropFade(computed, backdrop) {
    const image = computed.backgroundImage;
    if (!backdrop.color || !backdrop.mapped || !/^(?:-webkit-)?linear-gradient\(/.test(image) || /url\(/.test(image)) return null;
    const tokens = image.match(/rgba?\([^)]*\)/g) || [];
    const colors = tokens.map(token => colorsApi().parseColor(token));
    if (colors.length < 2 || !colors.every(color => color && ["r", "g", "b"].every(key => color[key] === backdrop.color[key])) ||
        !colors.some(color => color.a < .95) || !colors.some(color => color.a >= .95)) return null;
    return image.replace(/rgba?\([^)]*\)/g, token => {
      const alpha = colorsApi().parseColor(token).a;
      return alpha === 1 ? backdrop.mapped : `color-mix(in srgb, ${backdrop.mapped} ${alpha * 100}%, transparent)`;
    });
  }

  // True when element or an ancestor up to and including scope paints an
  // opaque surface, so the backdrop belongs to that UI rather than a wrapper.
  function paintsSurfaceWithin(element, scope, ctx) {
    for (let node = element; node; node = parentAcrossShadow(node)) {
      const surface = originalSurface.has(node) ? originalSurface.get(node) : surfaceInfo(ctx.style(node));
      if (surface?.color || surface?.image) return true;
      if (node === scope) return false;
    }
    return false;
  }

  function modeForElement(element, ctx) {
    // Gmail's shell is natively dark, but its message reader and search UI
    // still paint light surfaces. Recolor each whole region, including text.
    if (ctx.mode === "crush" && ctx.gmail && element.closest(GMAIL_LIGHT_REGIONS)) return "oled";
    return ctx.mode;
  }

  // A page-sized, flat layout is the black canvas, not a raised card. Keep
  // bordered, rounded, shadowed and smaller panels distinct from that canvas.
  function isPageLayout(element, computed, color) {
    if (!color || color.a < 0.95 || colorsApi().chroma(color) > 0.03 || colorsApi().luminance(color) < 0.62) return false;
    if (!element.matches('main, [role="main"], [class*="layout" i], [class*="content" i], [class*="page" i], [class*="results" i]')) return false;
    if (element.closest('[role="dialog"], [role="menu"], [role="listbox"], [role="img"], article, table')) return false;
    if (computed.boxShadow !== "none" || ["TopLeft", "TopRight", "BottomLeft", "BottomRight"].some(corner => parseFloat(computed[`border${corner}Radius`]) > 0) ||
        SIDES.some(([side]) => computed[`border${side}Style`] !== "none" && parseFloat(computed[`border${side}Width`]) > 0)) return false;
    return parseFloat(computed.width) >= document.documentElement.clientWidth * 0.7 &&
      parseFloat(computed.height) >= window.innerHeight * 0.6;
  }

  // External images and CSS sprites cannot inherit color. Give small named UI
  // assets a light edge without inverting colored artwork or reading remote
  // pixels. Photos, charts, swatches and standalone content images stay native.
  function isProductMedia(element) {
    return !!element.closest('[itemprop~="image"], [data-product-media], .image-swatch, [class*="product-image" i], [class*="product-photo" i], [class*="product-swatch" i], [class*="colorway" i]') ||
      /\b(?:photo(?:graph)?|jacket|product|colorway|swatch)\b/i.test(`${element.getAttribute('alt') || ''} ${element.getAttribute('aria-label') || ''}`);
  }

  function isControlAsset(element, computed, source) {
    const named = /(?:icon|sprite|bell|hamburger|menu|search|cart|bag)(?:[\W_]|$)/i.test(`${classOf(element)} ${source}`);
    const labelledImage = element.localName === "img" &&
      /\b(?:payment|card|crypto|currency|back|icon|menu|notification|search|cart|bag)\b/i.test(element.alt || "");
    return (named || labelledImage) &&
      parseFloat(computed.width) >= 8 && parseFloat(computed.width) <= 48 &&
      parseFloat(computed.height) >= 8 && parseFloat(computed.height) <= 48 &&
      !isProductMedia(element) && !!element.closest('a, button, [role="button"], [role="radio"], [aria-haspopup], [data-action]');
  }

  function homeArtwork(element, width, height) {
    const link = parentOf(element);
    if (link?.localName !== "a" || link.childElementCount !== 1 ||
        !(link.href === `${location.origin}/` || link.matches('[rel~="home"], [aria-label~="home" i], .home')) || link.textContent.trim()) return false;
    width ??= element.width;
    height ??= element.height;
    return width > 64 && width <= 420 && height >= 8 && height <= (element.localName === "img" ? 96 : 64) && width >= 2 * height;
  }

  const MAX_WORDMARK_WIDTH = 1280;
  const wordmarkToken = /(?:^|[\s_./#-])(?:logos?|wordmark)(?:[\s_./?#-]|$)/i;

  function imageSourceName(src) {
    if (!/^https?:/i.test(src) || !src.includes("%")) return src;
    try { return decodeURIComponent(src); } catch { return src; }
  }

  function wrappedBrandImage(img) {
    const picture = img.parentElement?.localName === "picture" ? img.parentElement : null;
    const owner = (picture || img).parentElement;
    if (picture && (picture.matches('[itemprop~="logo"]') || wordmarkToken.test(`${picture.id} ${picture.className}`))) return true;
    if (owner?.childElementCount !== 1) return false;
    const label = `${idOf(owner)} ${classOf(owner)} ${owner.getAttribute("aria-label") || ""}`;
    if (owner.matches('[itemprop~="logo"]') || wordmarkToken.test(label)) return true;
    return /(?:^|[\s_-])icon(?:[\s_-]|$)/i.test(label) && !img.alt &&
      img.width >= 12 && img.width <= 32 && img.height >= 12 && img.height <= 32 &&
      !!owner.closest('a[href], button, [role="button"]');
  }

  function inBrandGroup(img) {
    if (img.width < 24 || img.height < 10 || img.height > 160) return false;
    let node = img.parentElement;
    for (let depth = 0; node && depth < 4; depth++, node = parentOf(node)) {
      if (node === document.body || childCountOf(node) > 40) break;
      if (/(?:^|[\s_/-])logos(?:$|[\s_-])/i.test(`${node.getAttribute("aria-label") || ""} ${classOf(node)} ${idOf(node)}`)) return true;
      if (childCountOf(node) > 2) break;
    }
    return false;
  }

  function smallImageMatte(img, rect, computed, ctx) {
    if (rect.width < 16 || rect.width > 48 || Math.abs(rect.width - rect.height) > 1 ||
        computed.filter !== "none" || computed.backgroundImage !== "none" || computed.maskImage !== "none" ||
        colorsApi().parseColor(computed.backgroundColor)?.a !== 0 || isProductMedia(img)) return false;
    if (/seal[._-]/i.test(img.currentSrc || img.src) && /\bhome\b/i.test(img.alt) && img.closest('a[href]')) {
      const plate = backdropOf(img.parentElement, ctx);
      return !plate.image && !staysLight(plate) && colorsApi().luminance(plate.color) > .5 && "seal";
    }
    const byline = /\bbyline\b|\bbyline__/i.test(img.className) && parseFloat(computed.borderRadius) >= rect.width / 2;
    if (!byline) {
      if (rect.width < 32 || img.alt || !img.parentElement) return false;
      if (!inBrandGroup(img)) {
        const peers = childrenOf(img.parentElement);
        if (peers.length < 3 || peers.length > 24) return false;
        let marks = 0;
        for (const peer of peers) {
          if (peer !== img && svgImage(peer) && wordmarkToken.test(peer.currentSrc || peer.src) && ++marks === 2) break;
        }
        if (marks < 2) return false;
      }
    }
    const plate = backdropOf(img.parentElement, ctx);
    return !plate.image && !staysLight(plate) && colorsApi().luminance(plate.color) > .55;
  }

  function namedWordmark(img) {
    const src = imageSourceName(img.currentSrc || img.src);
    return img.matches('[itemprop~="logo"]') ||
      (img.width >= 64 && img.height >= 8 && img.height <= 100 && img.width >= 2 * img.height &&
        (/(?:^|[\W_])(?:slogan|seal|sponsors?)(?:[\W_]|$)/i.test(`${img.className} ${img.alt} ${src.slice(-96)}`) ||
         !!img.closest('nav button, [role="navigation"] button, h1 a, h2 a') ||
         (img.width >= 4 * img.height && !!img.closest('button, [role="button"]')) ||
         (img.width >= 5 * img.height && svgImage(img) && !!img.closest("a")) ||
         /(?:^|[\W_])(?:[a-z]+logos|sponsor)(?:[\W_]|$)/i.test(src.slice(-96)) ||
         /(?:^|[\s_-])sponsors?(?:[\s_-]|$)/i.test(img.parentElement?.parentElement?.className || ""))) ||
      wordmarkToken.test(`${img.alt} ${img.className} ${img.id} ${src}`) || wrappedBrandImage(img) || inBrandGroup(img) ||
      (img.width >= 64 && img.height >= 8 && img.height <= 64 && img.width >= 2 * img.height &&
        (/\/logos\//i.test(src.split(/[?#]/, 1)[0]) ||
         (/(?:^|[\s_-])sponsors?(?:[\s_-]|$)/i.test(img.parentElement?.className || "") && !!img.closest("a[href]"))));
  }

  function cssArtwork(element, computed, ctx) {
    const background = computed.backgroundImage;
    const clipped = childCountOf(element) === 1 && background === "none" &&
      /^(hidden|clip)$/.test(computed.overflowX) && /^(hidden|clip)$/.test(computed.overflowY);
    if (!clipped && (!background.startsWith("url(") || !computed.backgroundRepeat.startsWith("no-repeat"))) return false;
    const w = parseFloat(computed.width), h = parseFloat(computed.height);
    const wordmark = !clipped && (homeArtwork(element, w, h) ||
      (w >= 32 && w <= 640 && h >= 10 && h <= 160 && wordmarkToken.test(`${idOf(element)} ${classOf(element)}`)));
    const tinted = !wordmark && !clipped && /^invert\(0?\.\d+\)(?: (?:sepia|saturate|hue-rotate|brightness|contrast)\([-\d.]+(?:deg)?\))+$/.test(computed.filter);
    if (!wordmark && ((!clipped && childCountOf(element)) || !(w >= 8 && w <= 48 && h >= 8 && h <= 48))) return false;
    if (computed.filter !== "none" && !tinted || colorsApi().parseColor(computed.backgroundColor)?.a !== 0 || isProductMedia(element)) return false;
    if (wordmark && childCountOf(element) && (!element.matches('a, [role="img"]') || element.querySelector("img, video, svg, button"))) return false;
    if (textOf(element).trim() && !(wordmark && (element.localName === "a" || parseFloat(computed.textIndent) < -w))) return false;
    if (clipped) {
      const sheet = ctx.style(firstChildOf(element));
      if (sheet.position !== "absolute" || sheet.filter !== "none" || !sheet.content.startsWith("url(") ||
          !(parseFloat(sheet.width) >= 2 * w || parseFloat(sheet.height) >= 2 * h)) return false;
    } else if (!wordmark && !tinted && !/(^|\s)-[\d.]+px/.test(computed.backgroundPosition)) {
      const control = element.localName === "i" || element.getAttribute("role") === "img" ||
        element.matches('button, [role=button]') && isControlAsset(element, computed, background);
      if (!control || computed.backgroundSize === "cover") {
        if (computed.backgroundSize !== "auto" || !/^url\(["']?data:image\/svg\+xml/i.test(background)) return false;
        const header = background.slice(0, 384).split(/%3e|>/i, 1)[0];
        if (!(Number(header.match(/\bwidth=['"](\d+)/i)?.[1]) >= w * 2 || Number(header.match(/\bheight=['"](\d+)/i)?.[1]) >= h * 2)) return false;
      }
    }
    const backdrop = backdropOf(parentOf(element), ctx);
    if (backdrop.image || staysLight(backdrop) || colorsApi().luminance(backdrop.color) <= .5) return false;
    return wordmark ? "logo" : "sprite";
  }

  function isLabelledRowIcon(element, computed, source) {
    if (!/icon(?:[\W_]|$)/i.test(`${classOf(element)} ${source}`)) return false;
    const w = parseFloat(computed.width), h = parseFloat(computed.height);
    if (!(w >= 12 && w <= 32 && h >= 12 && h <= 32) || isProductMedia(element)) return false;
    for (let node = parentOf(element), depth = 0; node && depth < 3; node = parentOf(node), depth++) {
      const text = textOf(node).trim();
      if (text) return text.length <= 40 && node.getElementsByTagName("img").length <= 2;
    }
    return false;
  }

  function decorativeGlyph(img) {
    return svgImage(img) && !img.alt && /(?:^|[\s_-])icon(?:[\s_-]|$)/i.test(img.className);
  }

  function remoteRowGlyph(img, rect) {
    if (rect.width < 12 || rect.height < 12 || rect.width > 32 || rect.height > 32 ||
        !decorativeGlyph(img) || img.crossOrigin !== null || isProductMedia(img)) return false;
    const src = img.currentSrc || img.src;
    if (!/^https?:/i.test(src) || src.startsWith(location.origin + "/")) return false;
    const owner = img.parentElement?.childElementCount === 1 ? img.parentElement : img;
    const label = owner.nextElementSibling;
    if (label && !label.childElementCount && !label.closest('[aria-hidden="true"]')) {
      const length = label.textContent.trim().length;
      if (length > 0 && length <= 40) return true;
    }
    return [owner.previousElementSibling, label].some(item =>
      decorativeGlyph(item) || (item?.childElementCount === 1 && decorativeGlyph(firstChildOf(item))));
  }

  function isLabelledControlGlyph(element, computed) {
    if (element.localName !== "img" || isProductMedia(element)) return false;
    const w = parseFloat(computed.width), h = parseFloat(computed.height);
    if (!(w >= 12 && w <= 48 && h >= 12 && h <= 48 && Math.max(w, h) <= 1.5 * Math.min(w, h))) return false;
    const control = element.closest('a, button, [role="button"]');
    if (!control) return false;
    if (svgImage(element) && control.matches('button,[role="button"]') &&
        (control.hasAttribute("aria-label") || /\p{L}/u.test(element.alt || "")) &&
        !/avatar|profile|emoji/i.test(element.alt || ""))
      return computed.filter === "none" && getComputedStyle(control).filter === "none";
    if (!/\p{L}/u.test(element.alt || "")) return false;
    for (let node = parentOf(element), depth = 0; node && depth < 3; node = parentOf(node), depth++) {
      const text = textOf(node).trim();
      if (text) return control.contains(node) && text.length <= 40 && node.getElementsByTagName("img").length <= 2;
    }
    return false;
  }

  // Painted, empty rectangles sharing a track's short axis are bar values,
  // including charts without ARIA roles. Read cached styles, not subtree scans
  // or extra layout measurements. Ordinary panels and standalone separators
  // do not have this nested thin-track shape.
  function isDataFill(element, computed, ctx, pseudo = false) {
    if (computed.backgroundImage !== "none" || paintsInk(computed, pseudo ? undefined : element) || isCornerPatch(computed, ctx)) return false;
    if (!pseudo && (childCountOf(element) || textOf(element).trim())) return false;
    if (!pseudo && element.matches("input, select, textarea")) return false;
    const paint = colorsApi().parseColor(computed.backgroundColor);
    if (!paint || paint.a < .08) return false;
    const track = pseudo ? element : parentOf(element);
    if (!track || track.matches("html, body, svg")) return false;
    if (pseudo && !track.matches('[role="progressbar"], [role="meter"], [role="img"]')) return false;
    const trackStyle = ctx.style(track);
    const base = originalSurface.get(track)?.color || colorsApi().parseColor(trackStyle.backgroundColor);
    if (!base || base.a < .5) return false;
    const w = parseFloat(computed.width), h = parseFloat(computed.height);
    const tw = parseFloat(trackStyle.width), th = parseFloat(trackStyle.height);
    const sharesAxis = (fill, track) => fill >= track - 1 && fill <= Math.max(track + 1, Math.min(3 * track, 12));
    const horizontal = h > 0 && h <= 24 && tw >= Math.max(24,3*h) && sharesAxis(h, th) && w >= 0 && w <= tw+1;
    const vertical = w > 0 && w <= 24 && th >= Math.max(24,3*w) && sharesAxis(w, tw) && h >= 0 && h <= th+1;
    return horizontal || vertical;
  }

  function isThinDataTrack(element, computed, ctx) {
    const count = childCountOf(element);
    if (count < 1 || count > 2 || computed.backgroundImage !== "none") return false;
    const w = parseFloat(computed.width), h = parseFloat(computed.height);
    const thickness = Math.min(w, h), length = Math.max(w, h);
    if (!(thickness > 0 && thickness <= 6 && length >= Math.max(24, 6 * thickness))) return false;
    const colors = colorsApi(), paint = colors.parseColor(computed.backgroundColor);
    if (!paint || paint.a < .5 || colors.chroma(paint) >= .15) return false;
    if (paintsInk(computed, element) || textOf(element).trim()) return false;
    return [...childrenOf(element)].some(child => isDataFill(child, ctx.style(child), ctx));
  }

  // A design system can put role="radio"/"checkbox" on the whole option card
  // and draw the unchecked marker as a small bordered child. That edge is the
  // control boundary, not a decorative separator. Geometry is checked first
  // so ordinary bordered elements never pay for the ancestor lookup.
  function stateMarkerHost(element, computed) {
    const width = parseFloat(computed.width), height = parseFloat(computed.height);
    if (!(width >= 10 && width <= 28) || Math.abs(width - height) > 2 || textOf(element).trim()) return null;
    const host = parentOf(element)?.closest('[role="radio"], [role="checkbox"]') || hiddenChoiceBeside(element);
    return host && !host.matches(':disabled, [aria-disabled="true"], [data-disabled]') ? host : null;
  }

  function hiddenChoiceBeside(element) {
    const input = element.previousElementSibling;
    if (!input?.matches('input[type="radio"], input[type="checkbox"]')) return null;
    const style = getComputedStyle(input);
    return parseFloat(style.opacity) <= .05 || (parseFloat(style.width) <= 1 && parseFloat(style.height) <= 1) ? input : null;
  }

  function mapInsetChoice(element, style, pseudo, found) {
    if (style.outlineStyle !== "solid" || style.borderTopStyle !== "solid" || style.backgroundImage !== "none" ||
        (style.content !== '""' && style.content !== "''")) return;
    const size = parseFloat(style.width), inset = parseFloat(style.borderTopWidth);
    if (!(size >= 10 && size <= 32 && Math.abs(size - parseFloat(style.height)) <= 1 &&
        inset >= 2 && inset < size / 2 && SIDES.every(([side]) => style[`border${side}Width`] === style.borderTopWidth))) return;
    const control = hiddenChoiceBeside(element) || element.closest("label")?.control || element;
    if (!control.matches('input[type="checkbox"], input[type="radio"], [role="checkbox"], [role="radio"]') ||
        control.matches(':disabled, [aria-disabled="true"]')) return;
    const colors = colorsApi(), gap = colors.parseColor(style.borderTopColor), edge = colors.parseColor(style.outlineColor);
    if (!gap || gap.a < .8 || colors.luminance(gap) < .7 || colors.chroma(gap) > .15 ||
        !edge || edge.a < .5 || colors.chroma(edge) > .15) return;
    const selected = control.matches(':checked, [aria-checked="true"]');
    found[`${pseudo}-choice`] = selected ? "rgb(232 232 236)" : "rgb(160 160 168)";
    const dot = colors.parseColor(style.backgroundColor);
    if (selected && dot?.a >= .5) found[`${pseudo}-bg`] = colors.mapForeground(dot, 1);
  }

  function checkedBox(element) {
    return element.matches('input[type="checkbox"]:checked, [role="checkbox"][aria-checked="true"]') ||
      hiddenChoiceBeside(element)?.matches('input[type="checkbox"]:checked');
  }

  function checkImage(element, image) {
    if (image.length > 4096 || !image.startsWith('url("data:image/svg+xml') || !checkedBox(element)) return null;
    const data = image.match(/^url\("data:image\/svg\+xml(?:;charset=utf-8)?(;base64)?,([^"]+)"\)$/i);
    if (!data) return null;
    try {
      const svg = data[1] ? atob(data[2]) : decodeURIComponent(data[2]);
      if (!/<(?:path|polyline)\b/i.test(svg) || /<(?:rect|circle|style|image|use|mask|defs)\b/i.test(svg)) return null;
      const ink = svg.replace(/\b(fill|stroke)=(['"])(?:black|#000(?:000)?)\2/gi, "$1=$2#f5f5f5$2");
      return ink === svg ? null : `url("data:image/svg+xml,${encodeURIComponent(ink)}")`;
    } catch { return null; }
  }

  function mapCheckStroke(element, style, pseudo, found) {
    if (style.transform === "none" && style.rotate === "none") return;
    const w = parseFloat(style.width), h = parseFloat(style.height);
    if (!(w >= 2 && h >= 2 && w <= 20 && h <= 20) || !checkedBox(element)) return;
    const edges = SIDES.filter(([side]) => style[`border${side}Style`] === "solid" && parseFloat(style[`border${side}Width`]) > 0);
    if (edges.length !== 2 || edges[0][0] === "Top" && edges[1][0] === "Bottom" ||
        edges[0][0] === "Right" && edges[1][0] === "Left") return;
    const colors = colorsApi();
    if (edges.every(([side]) => {
      const paint = colors.parseColor(style[`border${side}Color`]);
      return paint?.a >= .5 && colors.chroma(paint) <= .15 && colors.luminance(paint) < .2;
    })) found[`${pseudo}-tick`] = "#f5f5f5";
  }

  function isStateMarker(element, computed) {
    const fill = colorsApi().parseColor(computed.backgroundColor);
    if (fill && fill.a >= 0.5 && colorsApi().luminance(fill) < 0.8) return false;
    return !!stateMarkerHost(element, computed);
  }

  // The selected marker's accent fill is state ink with its own light glyph.
  // Darkened like a surface it disappears into the selected card around it.
  function checkedStateMarker(element, computed) {
    const fill = colorsApi().parseColor(computed.backgroundColor);
    if (!fill || fill.a < 0.5 || colorsApi().chroma(fill) <= 0.15 || computed.backgroundImage !== "none") return false;
    const luminance = colorsApi().luminance(fill);
    return luminance >= 0.08 && luminance <= 0.6 && !!stateMarkerHost(element, computed)?.matches('[aria-checked="true"], input:checked');
  }

  // A tiny solid shape is ink, not a panel: slider dots, the square beside a
  // menu entry. It keeps its contrast with what is behind it. Marks over a
  // picture or a dark layer keep their paint; dark marks on a page turned
  // black become light, with the strongest one still the strongest.
  function smallMark(element, computed, ctx) {
    if (childCountOf(element) || computed.backgroundImage !== "none" || textOf(element).trim()) return null;
    const w = parseFloat(computed.width), h = parseFloat(computed.height);
    if (!(w >= 4 && w <= 12 && h >= 4 && h <= 12) || isCornerPatch(computed, ctx)) return null;
    const colors = colorsApi(), paint = colors.parseColor(computed.backgroundColor);
    if (!paint || paint.a < .5 || colors.chroma(paint) > .15 || paintsInk(computed, element) || isStateMarker(element, computed) ||
        SIDES.some(([side]) => computed[`border${side}Style`] !== "none" && parseFloat(computed[`border${side}Width`]) > 0) ||
        element.closest('label, [role="switch"], [role="slider"], [role="progressbar"], [role="meter"], [role="option"], [role="radio"], [class*="swatch" i]')) return null;
    const behind = backdropOf(parentAcrossShadow(element), ctx);
    if (behind.image) return computed.backgroundColor;
    if (!behind.color) return null;
    const own = colors.luminance(paint), around = colors.luminance(behind.color);
    const ratio = (Math.max(own, around) + .05) / (Math.min(own, around) + .05);
    if (ratio < 3) return null;
    if (own > around) return computed.backgroundColor;
    return staysLight(behind) ? null : colors.mapForeground(paint, ratio >= 9 ? 1 : .66);
  }

  // Some compact controls draw their icon with thin neutral background bars.
  // Measure authored width/height, so rotating a hamburger into a close glyph
  // does not turn its thin stroke into a square surface. Exclude separators,
  // text, artwork and bars outside a small semantic control.
  function isControlStroke(element, computed, ctx) {
    if (childCountOf(element) || textOf(element).trim() || computed.backgroundImage !== "none") return false;
    const w = parseFloat(computed.width), h = parseFloat(computed.height);
    if (!((w >= 6 && w <= 64 && h > 0 && h <= 3) || (h >= 6 && h <= 64 && w > 0 && w <= 3))) return false;
    const control = parentOf(element)?.closest('button, [role="button"]');
    if (!control) return false;
    const style = ctx.style(control), cw = parseFloat(style.width), ch = parseFloat(style.height);
    if (!(cw > 0 && cw <= 96 && ch > 0 && ch <= 96) || backdropOf(element, ctx).image) return false;
    const colors = colorsApi(), paint = colors.parseColor(computed.backgroundColor);
    return paint?.a >= .5 && colors.chroma(paint) < .15 &&
      !element.closest('[role="progressbar"], [role="meter"], [role="img"]');
  }

  // A switch's moving knob is state ink, not a second panel to crush to
  // black. Bound this to compact, empty, rounded children or generated knobs
  // of semantic switches; generated knobs otherwise follow surface mapping.
  function namedSwitchPart(element) {
    return /(?:^|[\s_-])(?:switch|toggle|slider)(?:$|[\s_-])/i.test(`${classOf(element)} ${parentOf(element)?.className || ""}`);
  }

  function checkboxSwitchTrack(control, ctx) {
    if (!control) return false;
    const checkbox = control.matches('input[type="checkbox"]') ? control :
      Array.prototype.find.call(parentOf(control) ? childrenOf(parentOf(control)) : [], child => child.matches('input[type="checkbox"]'));
    if (!checkbox || checkbox.compareDocumentPosition(control) & Node.DOCUMENT_POSITION_PRECEDING) return false;
    const track = ctx.style(control), w = parseFloat(track.width), h = parseFloat(track.height);
    return h >= 12 && h <= 40 && w >= h * 1.4 && w <= 96 && (parseFloat(track.borderTopLeftRadius) >= h / 3 || namedSwitchPart(control));
  }

  function choiceRing(element, computed) {
    if (computed.boxShadow === "none" || childCountOf(element) || textOf(element).trim() || computed.backgroundImage !== "none") return null;
    const w = parseFloat(computed.width), h = parseFloat(computed.height);
    if (!(w >= 10 && w <= 24 && Math.abs(w - h) <= 1 && parseFloat(computed.borderTopLeftRadius) >= w / 2 - 1)) return null;
    const colors = colorsApi();
    let changed = false;
    const layers = computed.boxShadow.split(/,(?![^(]*\))/).map(layer => {
      const token = /\binset\b/.test(layer) && (layer.match(/rgba?\([^)]*\)/) || [])[0];
      const color = token && colors.parseColor(token);
      if (!color || color.a < .3 || colors.chroma(color) > .15 || colors.luminance(color) > .2) return layer;
      const lengths = (layer.replace(token, "").match(/-?[\d.]+(?=px)/g) || []).map(Number);
      if (lengths.length !== 4) return layer;
      const [x, y, blur, spread] = lengths;
      if (x || y || blur > 1 || spread >= Math.min(w, h) / 2) return layer;
      const edge = spread >= 1 && spread <= 2 && !blur && element.matches('[aria-hidden="true"], [role="radio"], input[type="radio"]');
      if (!edge && (spread < 3 || color.a < .5)) return layer;
      changed = true;
      return layer.replace(token, edge ? "rgb(160 160 168)" : "rgb(190 190 190)");
    });
    return changed ? layers.join(",") : null;
  }

  function hasSwitchInput(parent) {
    return !!parent && Array.prototype.some.call(childrenOf(parent), child => child.matches('input[role="switch"]'));
  }

  function isOffSwitchTrack(element, computed, ctx) {
    if (childCountOf(element) > 1 || computed.backgroundImage !== "none") return false;
    const h = parseFloat(computed.height), w = parseFloat(computed.width);
    if (!(h >= 12 && h <= 40 && w >= 1.4 * h && w <= 96) || textOf(element).trim()) return false;
    if (element.getAttribute("role") !== "switch" && !checkboxSwitchTrack(element, ctx) &&
        !hasSwitchInput(element.previousElementSibling)) return false;
    const colors = colorsApi(), fill = colors.parseColor(computed.backgroundColor);
    return !!fill && fill.a >= .5 && colors.chroma(fill) <= .15 &&
      (colors.luminance(fill) > .5 || element.matches('[role="switch"][aria-checked="false"]'));
  }

  function switchThumb(element, computed, ctx, pseudo = false) {
    if (ctx.mode === "crush" && !ctx.recolorLightRegions) return null;
    if (!pseudo && childCountOf(element)) return null;
    if ((!pseudo && textOf(element).trim()) || computed.backgroundImage !== "none" ||
        (pseudo && computed.content !== '""' && computed.content !== "''")) return null;
    const w = parseFloat(computed.width), h = parseFloat(computed.height);
    if (!(w >= 8 && w <= 32 && h >= 8 && h <= 32 && w / h >= .5 && w / h <= 2 &&
        (parseFloat(computed.borderTopLeftRadius) >= Math.min(w, h) / 4 || (pseudo && namedSwitchPart(element))))) return null;
    let control = pseudo ? element : parentOf(element);
    if (!pseudo && control?.childElementCount === 1 && parentOf(control)?.getAttribute("role") === "switch")
      control = parentOf(control);
    const role = control?.getAttribute("role");
    if (role !== "switch" &&
        !(control?.localName === "button" && (!pseudo || !role) && control.hasAttribute("aria-checked")) &&
        !checkboxSwitchTrack(control, ctx) &&
        !(!pseudo && parseFloat(computed.borderTopLeftRadius) >= Math.min(w, h) / 2 - 1 && hasSwitchInput(control))) return null;
    const colors = colorsApi(), paint = colors.parseColor(computed.backgroundColor);
    if (!paint || paint.a < .5 || colors.chroma(paint) > .15) return null;
    const track = colors.parseColor(ctx.style(control).backgroundColor);
    let trackMode = modeForElement(control, ctx);
    if (trackMode === "crush" && ctx.recolorLightRegions && track?.a >= .5 &&
        colors.luminance(track) > .5 && control.closest(LIGHT_UI)) trackMode = "oled";
    // Native bright checked tracks already need a dark knob. Recolored
    // tracks are dark, so keep their knob light in either logical state.
    return trackMode === "crush" && track && colors.luminance(track) > .18 ? "#000000" : "rgb(238 238 242)";
  }

  // Instagram-style radios put the visible dot beside a transparent native
  // input, rather than in that input's pseudo-element. Treat only a compact
  // neutral circle in the same bounded control as state ink, not a surface.
  function siblingRadioMarker(element, computed, ctx) {
    if (ctx.mode === "crush" && !ctx.recolorLightRegions) return null;
    if (element.localName !== "span" && element.localName !== "div") return null;
    if (childCountOf(element) || textOf(element).trim() || computed.backgroundImage !== "none") return null;
    const w = parseFloat(computed.width), h = parseFloat(computed.height);
    if (!(w >= 4 && w <= 20 && h >= 4 && h <= 20 && Math.abs(w - h) <= 1 &&
        parseFloat(computed.borderTopLeftRadius) >= Math.min(w, h) / 2)) return null;
    const colors = colorsApi(), paint = colors.parseColor(computed.backgroundColor);
    if (!paint || paint.a < .5 || colors.chroma(paint) > .15 || isProductMedia(element)) return null;
    for (let scope = parentOf(element), depth = 0; scope && depth < 3; scope = parentOf(scope), depth++) {
      if (hasMoreChildren(scope, 8)) continue;
      const control = Array.from(childrenOf(scope)).find(child => child.matches('input[type="radio"]'));
      if (!control) continue;
      if (!control.checked || control.matches(':disabled, [aria-disabled="true"]')) return null;
      const style = ctx.style(control), cw = parseFloat(style.width), ch = parseFloat(style.height);
      if (!(parseFloat(style.opacity) <= .05)) return null;
      const ring = parentOf(element), ringStyle = ring && ring !== scope && ring.previousElementSibling === control && ctx.style(ring);
      const rw = ringStyle && parseFloat(ringStyle.width), rh = ringStyle && parseFloat(ringStyle.height);
      const boxed = cw <= 40 && ch <= 40 ? w <= cw * .8 && h <= ch * .8 :
        rw >= 10 && rw <= 28 && Math.abs(rw - rh) <= 2 && parseFloat(ringStyle.borderTopLeftRadius) >= rw / 2 - 1 && w <= rw * .8 && h <= rh * .8;
      return boxed ? colors.mapForeground(paint, 1) : null;
    }
    return null;
  }

  // Read-only: decides overrides from original computed styles. No DOM writes
  // happen here, so the whole batch costs a single style recalculation.
  // Ink for text on a surface that stays light. Ink that reads on that
  // surface is kept, and so is light ink on a mid-tone surface, where it is
  // the authored design (a white label on a brand color). Other ink (often
  // our own lightened ink, inherited from a wrapper) becomes dark, colored
  // text keeping its hue.
  function keptInk(computed, surface, darken = false) {
    const colors = colorsApi(), text = colors.parseColor(computed.color);
    const bg = colors.luminance(surface), ink = colors.luminance(text);
    if (!darken && ((Math.max(bg, ink) + 0.05) / (Math.min(bg, ink) + 0.05) >= 4.5 || bg <= 0.5 && ink >= 0.4)) return computed.color;
    if (!darken && bg < .18 && colors.chroma(text) < .15) return colors.mapForeground(text, 1);
    return darkInk(text);
  }

  function darkInk(text) {
    return colorsApi().chroma(text) > 0.15 ? `color-mix(in srgb, rgb(${text.r} ${text.g} ${text.b}) 45%, black)` : "rgb(32 33 36)";
  }

  function preservesRobinhoodControl(element, ctx) {
    // A disabled button's face follows currentColor. Keep it paired with
    // its separate native label, and keep the Legend link's lime and black.
    return ctx.robinhood && ctx.mode === "crush" &&
      element.closest('button:disabled, a[href="/legend"], a[href^="/legend?"]');
  }

  const systemButtonFaces = new Map();
  function systemButtonFace(scheme) {
    if (!systemButtonFaces.has(scheme)) {
      const probe = document.createElement("span");
      probe.style.cssText = `all: initial; display: none; color-scheme: ${scheme}; background-color: ButtonFace;`;
      document.documentElement.append(probe);
      systemButtonFaces.set(scheme, getComputedStyle(probe).backgroundColor);
      probe.remove();
    }
    return systemButtonFaces.get(scheme);
  }

  const LABELLED_CONTROL = 'a, button, [role="button"], input[type="submit"], input[type="button"]';
  // A button can paint its face on an inner wrapper that fills it, and its
  // label color on the text inside. Read both where the page put them.
  function controlOfFace(element, ctx) {
    if (element.matches(LABELLED_CONTROL)) return element;
    const control = parentOf(element)?.closest(LABELLED_CONTROL);
    if (!control || surfaceInfo(ctx.style(control))) return null;
    const face = element.getBoundingClientRect(), box = control.getBoundingClientRect();
    return face.width >= box.width * .9 && face.height >= box.height * .9 ? control : null;
  }

  function labelInk(element, ctx) {
    if (!childCountOf(element)) return ctx.style(element).color;
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    for (let seen = 0; seen < 12 && walker.nextNode(); seen++)
      if (walker.currentNode.data.trim() && walker.currentNode.parentElement.getClientRects().length) return ctx.style(walker.currentNode.parentElement).color;
    return ctx.style(element).color;
  }

  // A light face marks a main action only at rest. One that turns pale when
  // hovered, focused, pressed or disabled is a state of a dark control, and a
  // row of alike links is a menu: those surfaces darken with everything else.
  const restingLightControls = new WeakSet();
  const LIGHT_STATE = ':disabled, [aria-disabled="true"], [aria-pressed="true"], [aria-selected="true"], [aria-checked="true"], [aria-current]:not([aria-current="false"])';
  function isRestingLightControl(control, ctx) {
    if (control.matches(LIGHT_STATE)) { restingLightControls.delete(control); return false; }
    if (control.matches(":hover, :focus, :active")) return restingLightControls.has(control);
    const paintOf = node => { const color = (originalSurface.has(node) ? originalSurface.get(node) : surfaceInfo(ctx.style(node)))?.color; return color ? `${color.r},${color.g},${color.b},${color.a}` : ""; };
    const paint = paintOf(control);
    let alike = 0;
    if (paint) for (const next of ["previousElementSibling", "nextElementSibling"])
      for (let node = control[next]; node && alike < 2 && node.localName === control.localName && paintOf(node) === paint; node = node[next]) alike++;
    if (alike >= 2) { restingLightControls.delete(control); return false; }
    restingLightControls.add(control);
    return true;
  }

  // The face a labelled button needs so it still stands out: a dark one on a
  // light page is lifted, a light one on dark surroundings or a photo that
  // keep their own paint stays light. Anything else is mapped as a surface.
  function distinctControlFace(element, computed, ctx) {
    if (computed.backgroundImage !== "none") return null;
    const colors = colorsApi(), face = colors.parseColor(computed.backgroundColor);
    if (!face || face.a < .95) return null;
    const lightness = colors.luminance(face), dark = lightness < .08 && !(colors.chroma(face) > .3 && lightness > .02);
    if (!dark && !(lightness > .6 && colors.chroma(face) < .12) || dark && darkPage) return null;
    if (!textOf(element).trim() && !element.matches("input")) return null;
    const control = controlOfFace(element, ctx);
    if (!control || paintsInk(computed, element)) return null;
    if (control.matches("button, input") && computed.backgroundColor === systemButtonFace(computed.colorScheme)) return null;
    const ink = colors.parseColor(labelInk(element, ctx));
    if (!ink || ink.a < .5 || (dark ? colors.luminance(ink) < .4 : colors.luminance(ink) > .18)) return null;
    const outside = backdropOf(parentAcrossShadow(control), ctx);
    if (dark ? outside.image || !outside.color || colors.luminance(outside.color) <= .5 :
      !outside.image && (!outside.color || (lightness + .05) / (colors.luminance(outside.color) + .05) < 4)) return null;
    if (!dark && !isRestingLightControl(control, ctx)) return null;
    const box = element.getBoundingClientRect();
    if (childCountOf(element) && (element.querySelector("img,svg use") ||
        (box.width <= box.height * 1.25 || !element.innerText?.trim()) && element.querySelector("svg"))) return null;
    if (!(box.height >= 20 && box.height <= 88 && box.width >= 40 && box.width <= 480)) return null;
    return dark ? colors.liftControlFace(face) : colors.softenControlFace(face);
  }

  function statusMark(element, computed, paint) {
    if (childCountOf(element) || textOf(element).trim() || element.matches(TEXT_FIELD) || colorsApi().chroma(paint) < 0.1) return false;
    return Math.min(parseFloat(computed.width), parseFloat(computed.height)) <= 12;
  }

  function embeddedGraphicFace(element, computed) {
    if (isTopFrame || !frameDocumentClear || innerHeight > 96 || !childCountOf(element) ||
        computed.backgroundImage !== "none" || parseFloat(computed.height) < innerHeight * .7 ||
        (!element.closest('button, [role="button"]') && !element.getRootNode().host?.matches('[role="button"]'))) return false;
    const colors = colorsApi(), bg = colors.parseColor(computed.backgroundColor);
    if (!bg || bg.a < .95 || (colors.chroma(bg) < .1 && colors.luminance(bg) > .2)) return false;
    if (element.innerText?.trim()) return false;
    const graphics = element.querySelectorAll("svg, img");
    for (let i = 0; i < Math.min(graphics.length, 8); i++) {
      if (graphics.length === 1 && graphics[i].parentElement?.localName === "picture") return true;
      const rect = graphics[i].getBoundingClientRect();
      if (rect.width >= parseFloat(computed.width) * .4 && rect.height >= innerHeight * .25) return true;
    }
    return false;
  }

  function decide(element, ctx) {
    const colors = colorsApi();
    const computed = ctx.style(element);
    if (!computed.display) awaitingSlot.add(element);
    if (ctx.rememberInk) nativeInk.set(element, colors.parseColor(computed.color));
    else nativeInk.delete(element);
    const found = {};
    originalSurface.set(element, surfaceInfo(computed));
    surfaceEpoch.set(element, refreshEpoch);
    if (element.matches(TEXT_FIELD) && !isAutofilled(element))
      authoredFields.set(element, Object.fromEntries(FIELD_PAINT.map(key => [key, computed[key]])));
    if (ctx.mode === "none" || preservesRobinhoodControl(element, ctx)) return found;
    if (embeddedGraphicFace(element, computed)) {
      originalSurface.set(element, {image:true});
      return {fg:computed.color};
    }
    // Some stores paint a pale, darken-blended matte *above* a product photo.
    // Turning that matte black hides a fully loaded image (Amazon Grocery).
    // Keep the store's original matte and blend; the image remains untouched.
    if (DARKENING_BLENDS.test(computed.mixBlendMode) && computed.position === "absolute") {
      const matte = colors.parseColor(computed.backgroundColor);
      if (matte && matte.a >= 0.5 && colors.luminance(matte) > 0.8 &&
          parentOf(element)?.querySelector(":scope > img, :scope > picture")) {
        // The kept matte stays light: text inside it must not be lightened.
        originalSurface.get(element).dark = false;
        if (textOf(element).trim() && colors.parseColor(computed.color)?.a >= 0.08) found.fg = keptInk(computed, matte);
        return found;
      }
    }
    // Document polarity is only a default. A native dark page can still have
    // light hover cells, fields or popups. Decide their surface and inherited
    // ink together from the local original backdrop, not the site's mode.
    // Actual imagery remains protected by the same backdrop classification.
    const localMode = modeForElement(element, ctx);
    const nativeBackdrop = localMode === "crush" && (ctx.recolorLightRegions || element.closest(DROPDOWN)) ? backdropOf(element, ctx) : null;
    // Automatic mode pairs plain light islands with their ink, including
    // unlabelled banners and email tables. Restrict colored native surfaces
    // to the existing UI scope; status colors and artwork keep their meaning.
    // A colored light surface counts only when the UI scope paints it itself.
    // A link inside a tinted notice bar (Gmail's yellow message bar) must not
    // take light ink while the bar around it keeps its native light hue.
    const uiScope = nativeBackdrop && element.closest(ctx.recolorLightRegions ? LIGHT_UI : DROPDOWN);
    // A text field has no child text, yet its typed value is text. Without it
    // a white search box (Bing) turns dark while its input keeps black ink.
    const stateRing = (localMode !== "crush" || ctx.recolorLightRegions) && choiceRing(element, computed);
    const lightIsland = nativeBackdrop && !nativeBackdrop.image && colors.luminance(nativeBackdrop.color) > 0.5 &&
      ((colors.chroma(nativeBackdrop.color) < 0.1 && (stateRing || childCountOf(element) || textOf(element).trim() || element.shadowRoot?.childElementCount ||
        element.matches(TEXT_FIELD))) ||
        (uiScope && !statusMark(element, computed, nativeBackdrop.color) && paintsSurfaceWithin(element, uiScope, ctx)));
    const maskPlate = localMode === "crush" && ctx.recolorLightRegions && !childCountOf(element) &&
      computed.maskImage?.startsWith("url(") && parseFloat(computed.width) <= 64 && parseFloat(computed.height) <= 64 &&
      backdropOf(parentOf(element), ctx);
    const recolorMask = maskPlate && !maskPlate.image && !staysLight(maskPlate) &&
      (maskPlate.dark || colors.luminance(maskPlate.color) < .15);
    const mode = lightIsland || recolorMask ? "oled" : localMode;
    mapSurface(computed, "", mode, found, element);
    const flatFill = (mode === "oled" || mode === "soft") && computed.backgroundImage.includes("url(") && backgroundPaint(computed).flat;
    if (flatFill) {
      found.img = "none";
      found.bg = colors.mapBackground(flatFill, mode);
    }
    if (computed.backgroundRepeat === "repeat" && computed.backgroundImage.startsWith("url(") &&
        /[/_.-]pattern(?:ed)?[_.-]/i.test(computed.backgroundImage) &&
        parseFloat(computed.width) >= innerWidth * .7 && parseFloat(computed.height) >= innerHeight * .5 &&
        childCountOf(element) && (mode === "oled" || mode === "soft")) found.img = "none";
    // A compact logo/avatar tile paints its artwork as a background image over
    // a light plate (Stack Overflow collectives). Its ink is authored for that
    // plate; a black plate hides dark logos. Keep the plate with its image.
    if (found.bg && /^url\([^)]*\)$/.test(computed.backgroundImage) && computed.backgroundRepeat.startsWith("no-repeat") &&
        (!childCountOf(element) && !textOf(element).trim() ||
         element.matches("a, [role=img]") && wordmarkToken.test(`${classOf(element)} ${idOf(element)}`))) {
      const w = parseFloat(computed.width), h = parseFloat(computed.height);
      const plate = colors.parseColor(computed.backgroundColor);
      if (w >= 12 && h >= 12 && (w <= 64 && h <= 64 || w <= 120 && h <= 120 && wordmarkToken.test(classOf(element))) &&
          plate?.a >= .5 && colors.luminance(plate) > .6) delete found.bg;
    }
    // Native dark dashboards distinguish raised cards with subtle shades.
    // Keep that authored depth; crushing both the page and its cards to black
    // removes their boundaries. A text composer's short shell and footer
    // share that depth even before the draft grows to multiple lines.
    if (mode !== "soft" && found.bg && computed.backgroundImage === "none" && !paintsInk(computed, element) &&
        element !== document.documentElement && element !== document.body &&
        parseFloat(computed.width) >= 120 &&
        (parseFloat(computed.borderTopLeftRadius) >= 4 || computed.boxShadow !== "none")) {
      const bg = colors.parseColor(computed.backgroundColor);
      if (bg?.a >= .5 && colors.chroma(bg) < .1 && colors.luminance(bg) >= .005 && colors.luminance(bg) < .025) {
        const height = parseFloat(computed.height);
        if (document.readyState === 'loading' && height < 64) parsingSurfaces.add(element);
        else parsingSurfaces.delete(element);
        if ((childCountOf(element) || textOf(element).trim()) &&
            (height >= 64 || (height >= 32 && element.closest('form')?.querySelector('textarea, [contenteditable="true"]'))))
          found.bg = computed.backgroundColor;
      }
    }
    if (mode === "crush" && !found.bg && computed.backgroundImage === "none" && !paintsInk(computed, element)) {
      const bg = originalSurface.get(element)?.color;
      if (ctx.recolorLightRegions && bg?.a >= .95 && computed.boxShadow === "none" && !element.matches(CONTROL) &&
          colors.luminance(bg) < .06 && ["r", "g", "b", "a"].every(key => bg[key] === ctx.pageColor[key]) &&
          parseFloat(computed.width) >= 160 && parseFloat(computed.borderTopLeftRadius) === 0 &&
          backdropOf(parentAcrossShadow(element), ctx).mapped === "#000000") found.bg = "#000000";
      if (bg?.a >= .95 && colors.chroma(bg) < .1 && colors.luminance(bg) >= .02 && colors.luminance(bg) < .06) {
        const key = `${bg.r},${bg.g},${bg.b}`;
        const page = ctx.pageColor;
        if (!basePaints.has(key) && ((page?.a >= .95 && `${page.r},${page.g},${page.b}` === key) ||
            (parseFloat(computed.width) >= innerWidth * .6 && parseFloat(computed.height) >= innerHeight * .6))) basePaints.add(key);
        else if (!basePaints.has(key) && document.readyState === "loading") parsingSurfaces.add(element);
        if (basePaints.has(key)) found.bg = "#000000";
      }
    }
    // A repeated native paint inside a retained card is the same surface,
    // even when the text wrapper or truncation button is small and square.
    // Keep genuinely different insets, controls and page canvases distinct.
    if (mode !== "soft" && found.bg && computed.backgroundImage === "none" && !paintsInk(computed, element)) {
      const bg = originalSurface.get(element)?.color;
      if (bg?.a >= .95 && colors.chroma(bg) < .1 && colors.luminance(bg) >= .005 && colors.luminance(bg) < .025) {
        const parent = backdropOf(parentAcrossShadow(element), ctx);
        if (parent.retained && parent.color && ["r", "g", "b", "a"].every(key => bg[key] === parent.color[key]))
          found.bg = computed.backgroundColor;
      }
    }
    const thumb = switchThumb(element, computed, ctx);
    if (thumb) found.bg = thumb;
    if ((mode === "oled" || mode === "soft" || ctx.recolorLightRegions) &&
        (found.bg || element.getAttribute("role") === "switch") && isOffSwitchTrack(element, computed, ctx))
      found.bg = parseFloat(computed.opacity) < .6 && !childCountOf(element) ? computed.backgroundColor : "rgb(100 100 108)";
    if (computed.backgroundImage !== "none" && (mode === "oled" || mode === "soft")) {
      const image = checkImage(element, computed.backgroundImage);
      if (image) found.img = image;
    }
    const radioMarker = siblingRadioMarker(element, computed, ctx);
    if (radioMarker) found.bg = radioMarker;
    if (stateRing && (mode === "oled" || mode === "soft")) found.shadow = stateRing;
    if ((mode === "oled" || mode === "soft") && found.bg && checkedStateMarker(element, computed)) found.bg = computed.backgroundColor;
    // Its light inner dot is the same state ink, not a surface to darken.
    if ((mode === "oled" || mode === "soft") && found.bg && !childCountOf(element) && computed.backgroundImage === "none" &&
        parseFloat(computed.width) <= 16 && parseFloat(computed.height) <= 16 && !textOf(element).trim()) {
      const glyph = colors.parseColor(computed.backgroundColor), marker = parentOf(element);
      if (glyph?.a >= .5 && colors.chroma(glyph) <= .15 && colors.luminance(glyph) > .8 && marker &&
          checkedStateMarker(marker, ctx.style(marker))) found.bg = colors.mapForeground(glyph, 1);
    }
    const mark = (mode === "oled" || mode === "soft") && smallMark(element, computed, ctx);
    if (mark) found.bg = mark;
    // Apple-style checkboxes hide the native input and paint its label cover.
    // That inset shadow is the control boundary, not a decorative dark shadow.
    if ((mode === "oled" || mode === "soft") && element.classList.contains("form-input__label__cover") &&
        !childCountOf(element) && !textOf(element).trim() && computed.backgroundImage === "none" &&
        parseFloat(computed.width) >= 8 && parseFloat(computed.width) <= 32 &&
        parseFloat(computed.height) >= 8 && parseFloat(computed.height) <= 32) {
      const control = element.closest("label")?.control;
      if (control?.matches('input[type="checkbox"]:not(:disabled)')) {
        found.shadow = "rgb(160 160 168) 0px 0px 0px 1px inset";
        const fill = colors.parseColor(computed.backgroundColor);
        // A brightened face can erase its white checkmark. Keep an authored
        // dark accent behind that marker; the boundary stays visible outside.
        if (control.checked && fill?.a >= .5 && colors.chroma(fill) > .15 && colors.luminance(fill) < .3)
          found.bg = computed.backgroundColor;
      }
    }
    // The read-only popularity component encodes a value with tiny filled and
    // empty circles. Preserve that state instead of mapping both to surfaces.
    if ((mode === "oled" || mode === "soft") && element.classList.contains("popularity-dots__dot") &&
        !childCountOf(element) && !textOf(element).trim() && computed.backgroundImage === "none" &&
        parseFloat(computed.width) > 0 && parseFloat(computed.width) <= 12 &&
        parseFloat(computed.height) > 0 && parseFloat(computed.height) <= 12) {
      const owner = element.getRootNode().host || element.closest("apui-wc-popularity-dots");
      if (owner?.localName === "apui-wc-popularity-dots" && owner.getAttribute("aria-readonly") === "true") {
        if (element.classList.contains("popularity-dots__dot--on")) {
          found.bg = colors.mapDataPaint(colors.parseColor(computed.backgroundColor));
          found.shadow = "none";
        } else {
          found.shadow = "rgb(160 160 168) 0px 0px 0px 1px inset";
        }
        found.data = "1";
      }
    }
    // Flat list rows that repeat their canvas paint should not become little
    // raised rectangles around transparent controls (appointment time slots).
    if (mode === "oled" && found.bg && computed.backgroundImage === "none" && computed.boxShadow === "none" &&
        (element.matches('[role="listitem"], [role="list"], [role="row"], [role="cell"], [role="gridcell"]') || !/^(absolute|fixed)$/.test(computed.position)) && !element.matches(CONTROL) &&
        ["TopLeft", "TopRight", "BottomLeft", "BottomRight"].every(corner => parseFloat(computed[`border${corner}Radius`]) === 0) &&
        SIDES.every(([side]) => computed[`border${side}Style`] === "none" || parseFloat(computed[`border${side}Width`]) === 0)) {
      const bg = originalSurface.get(element)?.color, parent = backdropOf(parentAcrossShadow(element), ctx);
      if (bg?.a >= .95 && parent.mapped && parent.color?.a >= .95 &&
          ["r", "g", "b", "a"].every(key => bg[key] === parent.color[key])) found.bg = parent.mapped;
    }
    // Protect native links/buttons before their first interaction too. CSSOM
    // hydration can change their surface without a mutation or input event.
    // Other semantic controls gain the same protection on interaction. Native
    // tag checks avoid another selector query during the full-page scan.
    if ((mode === "oled" || mode === "soft") && !found.bg &&
        (element.localName === "a" || element.localName === "button" || interactionSurfaces.has(element)) &&
        computed.backgroundImage === "none" && !paintsInk(computed, element))
      found.bg = computed.backgroundColor;
    if (mode === "oled" && isPageLayout(element, computed, colors.parseColor(computed.backgroundColor))) found.bg = "#000000";
    const face = (mode === "oled" || mode === "soft") && distinctControlFace(element, computed, ctx);
    if (face) found.bg = face;
    // A light card on a light page is separated only by its dark drop shadow
    // (rewards interstitials, sign-in cards). Once both are dark the shadow is
    // invisible. Outline it faintly instead of lifting the fill to grey.
    // A rounded panel a shade darker than its page (notice bars) maps to nearly
    // the same black; it gets the same faint edge, without a glow.
    if (mode === "oled" && found.bg && !found.shadow &&
        element !== document.documentElement && element !== document.body && !element.matches(CONTROL) &&
        parseFloat(computed.width) >= 120 &&
        parseFloat(computed.height) + (computed.boxSizing === "border-box" ? 0 : parseFloat(computed.paddingTop) + parseFloat(computed.paddingBottom)) >= 40) {
      const flat = computed.boxShadow === "none";
      const edge = flat ? "0 0 0 1px rgb(255 255 255 / .09)" : colors.liftShadow(computed.boxShadow);
      const outlined = SIDES.some(([side]) => computed[`border${side}Style`] !== "none" && parseFloat(computed[`border${side}Width`]) > 0);
      const bg = edge && !(flat && (outlined || parseFloat(computed.borderTopLeftRadius) < 6)) &&
        (originalSurface.get(element)?.color || colors.parseColor(computed.backgroundColor));
      const parent = bg && backdropOf(parentAcrossShadow(element), ctx);
      const gap = parent?.color && Math.abs(colors.luminance(bg) - colors.luminance(parent.color));
      if (parent && !parent.image && bg.a >= .95 && parent.color?.a >= .95 &&
          colors.chroma(bg) < .1 && colors.chroma(parent.color) < .1 && colors.luminance(bg) > .62 &&
          colors.luminance(parent.color) > .62 && (flat ? gap >= .03 && gap < .2 : gap < .1)) found.shadow = edge;
    }
    // A flat header wrapper and its navigation are one continuous band.
    // Cards, dialogs and control faces remain separate surface decisions.
    if (mode === 'oled' && computed.backgroundImage === 'none' && !paintsInk(computed, element) &&
        !element.matches(CONTROL) && !element.closest('[role="dialog"], dialog, [role="menu"], [role="listbox"]') &&
        parseFloat(computed.borderTopLeftRadius) === 0 &&
        parseFloat(computed.width) >= document.documentElement.clientWidth * .7 &&
        parseFloat(computed.height) <= innerHeight * .4) {
      const bg = colors.parseColor(computed.backgroundColor);
      if (bg?.a >= .95 && colors.chroma(bg) <= .03 &&
          (element.matches('header, [role="banner"]') || element.querySelector('nav, [role="navigation"]')) &&
          // A page header can cast a separating shadow while its wrapper and
          // centered navigation still form one band. Raised navigation cards
          // farther down the page retain their own surface and shadow.
          (computed.boxShadow === 'none' || element.matches('header, [role="banner"]') ||
            /^(sticky|fixed)$/.test(computed.position) ||
            (parentOf(element) && /^(sticky|fixed)$/.test(ctx.style(parentOf(element)).position)))) found.bg = '#000000';
    }
    // Full-width neutral navigation is page chrome, rather than a raised card.
    // Paint it opaque black so translucent flyouts cannot reveal a white page.
    if (!face && mode === "oled" && !paintsInk(computed, element) && computed.backgroundImage === "none") {
      const bg = colors.parseColor(computed.backgroundColor);
      if (bg?.a >= 0.5 && colors.chroma(bg) <= 0.03) {
        const nav = element.closest('nav, [role="navigation"]');
        if (nav && element.getBoundingClientRect().width >= nav.getBoundingClientRect().width * 0.7) found.bg = "#000000";
      }
    }
    if (mode === "oled" || mode === "soft" || (ctx.recolorLightRegions && computed.backgroundImage.startsWith("url("))) {
      const artwork = cssArtwork(element, computed, ctx);
      if (artwork) {
        const authored = computed.filter === "none" ? "" : computed.filter + " ";
        found["sprite-ink"] = `${authored}url("#oled-night-${artwork}-ink")`;
        ctx.inkScopes[artwork].add(element.getRootNode());
      } else if (mode !== "crush" && computed.filter === "none" && !childCountOf(element) && computed.backgroundImage.startsWith("url(") &&
          !textOf(element).trim() && isControlAsset(element, computed, computed.backgroundImage)) found["asset-icon"] = "1";
    }
    if ((mode === "oled" || mode === "soft") && isDataFill(element, computed, ctx)) {
      found.bg = colors.mapDataPaint(colors.parseColor(computed.backgroundColor));
      found.data = "1";
    } else if ((mode === "oled" || mode === "soft") && isThinDataTrack(element, computed, ctx)) {
      found.bg = "rgb(88 88 96)";
    }
    if ((mode === "oled" || mode === "soft") && isControlStroke(element, computed, ctx)) {
      // currentColor can already inherit our light foreground during a
      // shallow state update; it remains ink at either native lightness.
      found.bg = colors.mapForeground(colors.parseColor(computed.backgroundColor), 1);
    }
    const bandFill = (mode === "oled" || mode === "soft") && computed.backgroundImage === "none" ? colors.parseColor(computed.backgroundColor) : null;
    if (bandFill?.a >= .95 && found.bg && colors.luminance(bandFill) > .75 &&
        computed.width === computed.height && parseFloat(computed.width) >= 28 && parseFloat(computed.width) <= 56 &&
        parseFloat(computed.borderRadius) >= parseFloat(computed.width) / 2 && computed.boxShadow === "none" &&
        parentOf(element)?.matches("button,[role=button]") && childCountOf(element) === 1 && firstChildOf(element).localName === "svg")
      found.shadow = "inset 0 0 0 1px rgb(140 140 148)";
    if (bandFill?.a >= .8 && found.bg && parseFloat(computed.width) <= 14 &&
        parseFloat(computed.width) === parseFloat(computed.height) && parseFloat(computed.width) >= 4 &&
        parseFloat(computed.borderTopLeftRadius) >= parseFloat(computed.width) / 2 &&
        statusMark(element, computed, bandFill) && !element.closest('[role="switch"],[role="radio"],[role="checkbox"]')) {
      const plate = backdropOf(parentOf(element), ctx);
      if (!plate.image && !staysLight(plate)) found.bg = colors.mapDataPaint(bandFill);
    }
    if (bandFill && colors.mapBrandBand(bandFill, false) && parseFloat(computed.height) >= 120 &&
        parseFloat(computed.width) >= document.documentElement.clientWidth * .7 && !paintsInk(computed, element) && !element.closest(CONTROL) && textOf(element).trim()) {
      const ink = colors.parseColor(computed.color);
      found.bg = colors.mapBrandBand(bandFill, !!ink && colors.luminance(ink) >= .4);
    }
    const nativeSurface = originalSurface.get(element);
    if (nativeSurface) nativeSurface.retained = found.bg === computed.backgroundColor && computed.backgroundImage === "none" && !paintsInk(computed, element);
    if (nativeSurface?.image && found.bg && colors.provenDarkColor(found.bg)) {
      const base = colors.parseColor(computed.backgroundColor);
      if (base?.a >= .95 && colors.luminance(base) > .5) nativeSurface.darkenedBase = base;
    }
    if (nativeSurface?.color && computed.backgroundImage === "none" && !paintsInk(computed, element))
      nativeSurface.mapped = found.bg || computed.backgroundColor;
    // Light surface guard: record whether this light surface really ends dark
    // under our final paint. backdropOf hands this record to every text
    // decision on it, which keeps readable ink where the surface stays light.
    if (nativeSurface?.color && (mode === "oled" || mode === "soft") && !paintsInk(computed, element))
      nativeSurface.dark = colors.provenDarkColor(computed.backgroundColor) && colors.provenDarkImage(computed.backgroundImage) ||
        colors.provenDarkColor(found.bg ?? computed.backgroundColor) && colors.provenDarkImage(found.img ?? computed.backgroundImage);
    if (face && nativeSurface) {
      nativeSurface.dark = false;
      nativeSurface.face = colors.parseColor(face);
    }
    if (element.matches("input, textarea, select")) found.field = "1";
    if (computed.maskImage?.startsWith("url(") && !childCountOf(element) && parseFloat(computed.width) <= 64 && parseFloat(computed.height) <= 64) {
      const plate = backdropOf(parentOf(element), ctx);
      const face = plate.face || colors.parseColor(plate.mapped) || (!plate.dark && !plate.mapped && plate.color);
      const ink = colors.parseColor(computed.backgroundColor);
      if (!plate.image && face && colors.luminance(face) > .3 && ink?.a >= .8 && colors.luminance(ink) < .08) {
        found.fg = computed.color;
        found.bg = computed.backgroundColor;
        return found;
      }
    }
    if (mode === "crush") {
      // The parent may have been recolored as a light UI island while this
      // descendant still sits over artwork. Pin its authored ink here too.
      if (nativeBackdrop?.image) {
        found.fg = computed.color;
        if (found.field && colors.luminance(colors.parseColor(computed.color) || ctx.pageColor) < .4) found.cover = "rgb(232 240 254)";
      }
      mapPageCovers(element, computed, ctx, mode, found);
      if (ctx.generated(element)) for (const pseudo of ["before", "after"]) {
        const style = getComputedStyle(element, `::${pseudo}`);
        if (/^(["'])\s*\1$/.test(style.content)) mapPageCovers(element, style, ctx, mode, found, pseudo);
      }
      const text = colors.parseColor(computed.color);
      // A dark panel inside a bright channel accent must keep its own
      // readable ink when the parent gets a darker foreground for contrast.
      if (ctx.recolorLightRegions && nativeSurface?.color?.a >= 0.95 &&
          computed.backgroundImage === "none" && text?.a >= 0.95 &&
          colors.luminance(nativeSurface.color) < 0.2 &&
          (colors.luminance(text) + 0.05) / (colors.luminance(nativeSurface.color) + 0.05) >= 4.5) {
        const outside = backdropOf(parentAcrossShadow(element), ctx);
        if (outside.color && colors.luminance(outside.color) > 0.5) found.fg = computed.color;
      }
      // Native dark readers sometimes replace the message canvas while
      // leaving explicit dark HTML ink. Repair only unreadable neutral ink
      // on a solid dark backdrop; keep readable native text and imagery.
      if (ctx.recolorLightRegions && nativeBackdrop && !nativeBackdrop.image && text?.a >= 0.95 &&
          colors.chroma(text) < 0.1 && colors.luminance(text) < 0.2) {
        const bg = colors.luminance(nativeBackdrop.color), ink = colors.luminance(text);
        if (bg < 0.2 && (Math.max(bg, ink) + 0.05) / (Math.min(bg, ink) + 0.05) < 4.5) {
          // Empty layout ancestors do not paint text. Giving them inherited
          // ink forces a document-wide restyle whenever a leaf is measured.
          // Keep actual text, controls, generated paint and uncertain scopes.
          const structural = !ctx.rememberInk && element instanceof HTMLElement &&
            (largeScopes.has(element) || element === document.body || element === document.documentElement) &&
            childCountOf(element) && !element.localName.includes('-') && !element.shadowRoot &&
            !element.assignedSlot && !element.hasAttribute('part') && element.localName !== 'slot' &&
            computed.display !== 'list-item' && !element.matches(CONTROL) &&
            !element.isContentEditable && !paintsInk(computed, element) &&
            !Array.from(childNodesOf(element)).some(node => node.nodeType === Node.TEXT_NODE && textOf(node).trim());
          const generated = structural && ['::before', '::after'].some(pseudo => {
            const content = getComputedStyle(element, pseudo).content;
            return content && content !== 'none' && content !== 'normal';
          });
          if (!structural || generated) found.fg = colors.mapForeground(text, 1);
        }
      }
      // A native dark theme can keep a tinted light notice while lightening
      // its links. Darken only ink that has lost contrast on that surface;
      // readable authored text and the notice's own hue stay as they are.
      if (ctx.recolorLightRegions && nativeBackdrop && !nativeBackdrop.image && !found.fg && text?.a >= 0.5 &&
          colors.luminance(nativeBackdrop.color) > 0.5) {
        const bg = colors.luminance(nativeBackdrop.color), ink = colors.luminance(text);
        if ((Math.max(bg, ink) + 0.05) / (Math.min(bg, ink) + 0.05) < 3) {
          const hsl = colors.chroma(text) > 0.15 ? text : null;
          found.fg = hsl ? `color-mix(in srgb, rgb(${text.r} ${text.g} ${text.b}) 45%, black)` : "rgb(32 33 36)";
        }
      }
      // Raised buttons can paint their entire face in a generated layer
      // (PostHog's LemonButton__chrome). Their element itself is transparent,
      // so the ordinary light-island check cannot see the bright surface.
      const control = ctx.recolorLightRegions && element.closest('button, [role="button"], [role="switch"]');
      const panel = ctx.recolorLightRegions && !control &&
        parseFloat(computed.width) >= innerWidth * .2 && parseFloat(computed.height) >= innerHeight * .35;
      if ((control || panel) && ctx.generated(element)) {
        for (const pseudo of ["before", "after"]) {
          const style = getComputedStyle(element, `::${pseudo}`);
          if (panel) {
            if (!/^["']\s*["']$/.test(style.content) || !/^(absolute|fixed)$/.test(style.position) ||
                style.backgroundImage !== "none" || style.mixBlendMode !== "normal" || style.clipPath !== "none" ||
                parseFloat(style.opacity) < .95 || paintsInk(style) ||
                !(parseFloat(style.width) >= innerWidth * .2 && parseFloat(style.height) >= innerHeight * .5)) continue;
            const paint = colors.parseColor(style.backgroundColor);
            if (paint?.a >= .95 && colors.chroma(paint) < .1 && colors.luminance(paint) > .5)
              mapSurface(style, `${pseudo}-`, "oled", found);
            continue;
          }
          const paint = colors.parseColor(style.backgroundColor);
          // Cover a button face, not a small generated switch knob or badge.
          if ((style.content === '""' || style.content === "''") && style.position === "absolute" &&
              parseFloat(style.width) >= parseFloat(computed.width) * .7 &&
              parseFloat(style.height) >= parseFloat(computed.height) * .7 &&
              paint?.a >= .5 && colors.luminance(paint) > .5)
            mapSurface(style, `${pseudo}-`, "oled", found);
          const thumb = switchThumb(element, style, ctx, true);
          if (thumb) found[`${pseudo}-bg`] = thumb;
        }
      }
      return found;
    }
    if (DARKENING_BLENDS.test(computed.mixBlendMode)) {
      found.blend = "normal";
      if (isBlankLayer(element) && isPaleSheet(element, computed)) found.bg = "rgba(0, 0, 0, 0)";
    }
    let visibleControlBoundary;
    for (const [side, key] of SIDES) {
      if (computed[`border${side}Width`] === "0px" || computed[`border${side}Style`] === "none") continue;
      if (visibleControlBoundary === undefined) {
        const type = element.localName === "input" ? element.type : null, role = element.getAttribute("role");
        // A role on a whole option card labels the card; its marker child
        // carries the boundary. Only a compact role element is the control.
        const compact = parseFloat(computed.width) <= 72 && parseFloat(computed.height) <= 40;
        visibleControlBoundary = (type === "checkbox" || type === "radio" ||
          ((role === "checkbox" || role === "radio" || role === "switch") && compact) ||
          isStateMarker(element, computed)) && !element.matches(':disabled, [aria-disabled="true"]');
      }
      const edge = colors.parseColor(computed[`border${side}Color`]);
      // Email "bulletproof" buttons pad a link with a thick border in its own
      // surface color. That border is part of the surface, not an outline.
      const surface = colors.parseColor(computed.backgroundColor);
      if (edge && surface?.a >= 0.95 && parseFloat(computed[`border${side}Width`]) >= 4 &&
          ["r", "g", "b", "a"].every(channel => Math.abs(edge[channel] - surface[channel]) < 0.01 + (channel === "a" ? 0 : 1))) {
        if (found.bg) found[key] = found.bg;
        continue;
      }
      if (edge?.a >= .8 && (computed.width === "0px" && computed.height === "0px" ||
          computed.boxSizing === "border-box" && parseFloat(computed.width) === parseFloat(computed.borderLeftWidth) + parseFloat(computed.borderRightWidth) &&
          parseFloat(computed.height) === parseFloat(computed.borderTopWidth) + parseFloat(computed.borderBottomWidth)) &&
          parseFloat(computed[`border${side}Width`]) <= 10 && element.closest('button,a,[role="button"],[aria-expanded]') &&
          SIDES.some(([s]) => parseFloat(computed[`border${s}Width`]) > 0 && colors.parseColor(computed[`border${s}Color`])?.a === 0)) {
        const plate = backdropOf(parentOf(element), ctx);
        if (!plate.image && !staysLight(plate)) found[key] = colors.mapForeground(edge, 1);
        continue;
      }
      const border = colors.mapBorder(edge);
      if (border) found[key] = border;
      // The light outline IS the button when it has no face of its own over a
      // picture or a dark layer. Dimming it to a separator loses the button.
      if (border && edge.a >= .8 && !(surface?.a >= .08) && (mode === "oled" || mode === "soft") && computed.backgroundImage === "none" &&
          colors.chroma(edge) <= .15 && colors.luminance(edge) > .6 && element.matches('a, button, [role="button"]')) {
        const behind = backdropOf(parentAcrossShadow(element), ctx);
        if (behind.image || behind.color && colors.luminance(behind.color) < .18) found[key] = computed[`border${side}Color`];
      }
      // Small form-control boundaries need stronger contrast than decorative
      // separators. Do not make the page's ordinary borders this bright.
      if (visibleControlBoundary) {
        const paint = colors.parseColor(computed[`border${side}Color`]);
        if (paint?.a >= .08 && colors.chroma(paint) <= .15) found[key] = "rgb(160 160 168)";
      }
    }
    if (computed.outlineWidth !== "0px" && computed.outlineStyle !== "none") {
      const outline = colors.mapBorder(colors.parseColor(computed.outlineColor));
      if (outline) found.outline = outline;
    }
    if (mode === "oled" && isCornerCover(computed) && isBlankLayer(element) && !backdropOf(parentOf(element), ctx).image)
      mapPageCovers(element, computed, ctx, mode, found);
    let generatedInk = false;
    for (const pseudo of (ctx.generated(element) ? ["before", "after"] : [])) {
      const pseudoStyle = getComputedStyle(element, `::${pseudo}`);
      if (pseudoStyle.content && pseudoStyle.content !== "none" && pseudoStyle.content !== "normal") {
        generatedInk = true;
        mapSurface(pseudoStyle, `${pseudo}-`, mode, found);
        if (pseudoStyle.backgroundImage.startsWith("url(") && pseudoStyle.filter === "none" &&
            colors.parseColor(pseudoStyle.backgroundColor)?.a === 0 && /^["']{2}$/.test(pseudoStyle.content)) {
          const w = parseFloat(pseudoStyle.width), h = parseFloat(pseudoStyle.height);
          const logo = wordmarkToken.test(`${classOf(element)} ${idOf(element)}`);
          if (w >= 8 && h >= 8 && (logo ? w <= 640 && h <= 160 : w <= 56 && h <= 56 &&
              (element.closest('a,button,[role="button"]') || /icon/i.test(classOf(element))))) {
            const plate = backdropOf(element, ctx);
            if (!plate.image && !staysLight(plate) && colors.luminance(plate.color) > .5) {
              const kind = logo ? "logo" : "glyph";
              found[`${pseudo}-ink`] = `url("#oled-night-${kind}-ink")`;
              ctx.inkScopes[kind].add(element.getRootNode());
            }
          }
        }
        if (mode === "oled" && isCornerCover(pseudoStyle) && /^["']{2}$/.test(pseudoStyle.content) && !backdropOf(element, ctx).image)
          mapPageCovers(element, pseudoStyle, ctx, mode, found, pseudo);
        mapInsetChoice(element, pseudoStyle, pseudo, found);
        mapCheckStroke(element, pseudoStyle, pseudo, found);
        if ((pseudoStyle.transform !== "none" || pseudoStyle.rotate !== "none") && !childCountOf(element) &&
            !textOf(element).trim() && element.closest('button,a,[role="button"],[aria-expanded]')) {
          const w = parseFloat(pseudoStyle.width), h = parseFloat(pseudoStyle.height);
          const paint = colors.parseColor(pseudoStyle.backgroundColor);
          if (Math.min(w, h) > 0 && Math.min(w, h) <= 3 && Math.max(w, h) <= 18 && paint?.a >= .5) {
            const plate = backdropOf(element, ctx);
            const mapped = !plate.image && !staysLight(plate) && colors.mapIconPaint(paint);
            if (mapped) found[`${pseudo}-bg`] = mapped;
          }
        }
        const image = checkImage(element, pseudoStyle.backgroundImage);
        if (image) found[`${pseudo}-img`] = image;
        if (face && pseudoStyle.position === "absolute" && pseudoStyle.backgroundImage === "none" &&
            (pseudoStyle.content === '""' || pseudoStyle.content === "''") &&
            parseFloat(pseudoStyle.width) >= parseFloat(computed.width) * .9 &&
            parseFloat(pseudoStyle.height) >= parseFloat(computed.height) * .9) {
          const layer = colors.parseColor(pseudoStyle.backgroundColor);
          if (layer?.a >= .5 && colors.luminance(layer) < .08 && colors.chroma(layer) <= .3)
            found[`${pseudo}-bg`] = face;
        }
        if (mode === "oled" && pseudoStyle.position === "absolute" && !paintsInk(pseudoStyle) &&
            !pseudoStyle.content.replace(/^["']|["']$/g, "").trim() &&
            parseFloat(pseudoStyle.width) >= parseFloat(computed.width) * .7) {
          const fade = mapBackdropFade(pseudoStyle, backdropOf(element, ctx));
          if (fade) found[`${pseudo}-img`] = fade;
        }
        const thumb = switchThumb(element, pseudoStyle, ctx, true);
        if (thumb) found[`${pseudo}-bg`] = thumb;
        if (isDataFill(element, pseudoStyle, ctx, true)) {
          found[`${pseudo}-bg`] = colors.mapDataPaint(colors.parseColor(pseudoStyle.backgroundColor));
          found.data = "1";
        }
        if (isPaleSheet(element, pseudoStyle)) found[`${pseudo}-bg`] = "rgba(0, 0, 0, 0)";
        // A custom radio's generated dot is state ink, not another surface.
        // Keep its authored geometry and state; repair only a small neutral
        // filled marker on a selected, site-drawn radio/checkbox.
        if (element.matches('input[type="radio"]:checked, input[type="checkbox"]:checked, [role="radio"][aria-checked="true"], [role="checkbox"][aria-checked="true"]') &&
            (pseudoStyle.content === '\"\"' || pseudoStyle.content === "''") &&
            parseFloat(pseudoStyle.width) > 0 && parseFloat(pseudoStyle.height) > 0 &&
            parseFloat(pseudoStyle.width) <= parseFloat(computed.width) * .8 &&
            parseFloat(pseudoStyle.height) <= parseFloat(computed.height) * .8) {
          const marker = colors.parseColor(pseudoStyle.backgroundColor);
          if (marker?.a >= .5 && colors.chroma(marker) <= .15)
            found[`${pseudo}-bg`] = colors.mapForeground(marker, 1);
        }
        // Icon fonts and generated labels may set their own color, so the
        // element's mapped foreground does not necessarily reach them.
        const ink = colors.parseColor(pseudoStyle.color);
        const generatedFace = found[`${pseudo}-bg`] && colors.parseColor(pseudoStyle.backgroundColor);
        if (generatedFace?.a >= .95 && colors.luminance(generatedFace) > .6 && ink?.a >= .5 &&
            colors.luminance(ink) < .2 && colors.provenDarkColor(found[`${pseudo}-bg`]) &&
            !!pseudoStyle.content.replace(/^["']|["']$/g, "").trim() && !paintsInk(pseudoStyle)) {
          found[`${pseudo}-fg`] = colors.mapForeground(ink, 1);
        } else if (ink && ink.a >= 0.08 && colors.luminance(ink) < 0.4) {
          const backdrop = backdropOf(element, ctx);
          if (!backdrop.image && backdrop.dark !== false && colors.luminance(backdrop.color) > 0.5)
            found[`${pseudo}-fg`] = colors.mapForeground(ink, colors.textTier(ink, backdrop.color));
        }
      }
    }
    // Text over real imagery keeps its own color; everything else is
    // lightened, keeping its original primary/secondary/muted emphasis.
    const text = colors.parseColor(computed.color);
    let kept = false, lightened = false;
    if (text && text.a >= 0.08) {
      const backdrop = backdropOf(element, ctx);
      if (backdrop.image) {
        // Pin original ink too: otherwise a transparent creative inherits
        // the light foreground we applied to its surrounding page container.
        found.fg = computed.color;
        kept = true;
      } else if (backdrop.dark === false) {
        // Light surface guard: the surface behind this text stays light, so
        // lightened ink would vanish on it.
        found.fg = keptInk(computed, backdrop.face || backdrop.color, !!backdrop.face);
        kept = true;
      } else {
        let tier = colors.textTier(text, backdrop.color);
        // Light text on a light original surface is text that inherited our
        // already-lightened color (e.g. a newly streamed chat line): keep the
        // parent's emphasis instead of treating it as faint.
        if (colors.luminance(text) > 0.5 && colors.luminance(backdrop.color) > 0.5) tier = textTiers.get(parentAcrossShadow(element)) ?? 1;
        if (tier === 1 && colors.luminance(backdrop.color) > .5 && faintMark(text, colors) && repeatedMark(element, symbolKey)) tier = .4;
        if (found.field && !element.matches(':disabled, [aria-disabled="true"]')) tier = 1;
        textTiers.set(element, tier);
        found.fg = colors.mapForeground(text, tier);
        lightened = true;
        if (backdrop.canvas && colors.luminance(text) < 0.2) veilCanvas(backdrop.canvas);
      }
    }
    // A large structural wrapper with no own text or generated content needs
    // surface paint, but no inherited foreground override. Its text-bearing
    // descendants receive their own ink. Keeping the wrapper's authored ink
    // avoids invalidating the whole document when a small chunk is measured.
    // A proven simple scope keeps inherited ink so newly streamed plain text
    // can reuse it without a measured paint batch on every animation frame.
    if (!ctx.rememberInk && (largeScopes.has(element) || element === document.body || element === document.documentElement) &&
        childCountOf(element) && !element.localName.includes('-') && !generatedInk &&
        computed.display !== 'list-item' && !element.matches(CONTROL) &&
        !element.isContentEditable && !Array.from(childNodesOf(element)).some(node => node.nodeType === Node.TEXT_NODE && textOf(node).trim()))
      delete found.fg;
    if (lightened && found.fg && computed.textShadow !== "none") {
      const shade = darkTextShadow(computed.textShadow, colors);
      if (shade) found.tshadow = shade;
    }
    if (found.field && kept && text && colors.luminance(text) < .4) found.cover = "rgb(232 240 254)";
    if (found.field && found.fg && !kept) {
      const ink = colors.parseColor(computed.webkitTextFillColor);
      if (ink && ink.a >= 0.08) found.ink = colors.mapForeground(ink, textTiers.get(element) ?? 1);
      const caret = colors.parseColor(computed.caretColor);
      if (caret && caret.a >= 0.08 && colors.luminance(caret) < 0.3 && colors.chroma(caret) < 0.15) found.caret = found.fg;
      if (element.matches("input, textarea")) {
        const hint = getComputedStyle(element, "::placeholder");
        const placeholder = colors.parseColor(hint.color), fill = colors.parseColor(hint.webkitTextFillColor);
        if (placeholder?.a < .08 || fill?.a < .08) found.placeholder = "transparent";
        else if (placeholder) found.placeholder = colors.mapForeground(placeholder, .8);
      }
    }
    // An inline !important color outranks every stylesheet rule, ours too
    // (order emails force black button labels this way). Paint the text fill
    // instead. The fill inherits, so text inside such an element paints its
    // own fill too, rather than the ancestor's. A page's own fill is kept.
    if (found.fg && !found.ink && computed.webkitTextFillColor === computed.color && importantInk(element, ctx)) found.ink = found.fg;
    // SoFi's calculator uses the same muted navy for body ink and its
    // translucent resting border. Its opaque cyan focus border is separate.
    if (ctx.sofi && element.matches(".es-fields-number")) {
      for (const [side, key] of SIDES) {
        if (found[key] && computed[`border${side}Color`] === "rgba(32, 23, 71, 0.2)")
          found[key] = "rgb(110 110 118)";
      }
    }
    if (ctx.sofi && found.field && found.fg && !kept && element.closest(".es-fields-number") &&
        computed.color === "rgb(32, 23, 71)" && computed.webkitTextFillColor === computed.color &&
        !element.matches(":disabled, [aria-disabled=true]")) {
      found.ink = found.fg = "hsl(0 0% var(--oln-light, 88%))";
    }
    return found;
  }

  // Whether this element or an ancestor forces its color inline with
  // !important. Memoized per batch: a long message thread shares ancestors.
  function importantInk(element, ctx) {
    const memo = ctx.importantInk ??= new Map(), chain = [];
    let node = element, result = false;
    for (; node instanceof HTMLElement; node = parentOf(node)) {
      if (memo.has(node)) { result = memo.get(node); break; }
      chain.push(node);
      if (ownStyle(node).getPropertyPriority("color") === "important" && !ownStyle(node).getPropertyValue("-webkit-text-fill-color")) { result = true; break; }
      if (node === document.body) break;
    }
    for (const visited of chain) memo.set(visited, result);
    return result;
  }

  // Inspect only the artwork already referenced by a compact control. Never
  // insert fetched SVG into the page or change a shared symbol definition.
  // Unknown/colored artwork retains its paint. Requests are same-origin,
  // coalesced, finite and bounded; a failed asset is not retried in this run.
  function spriteTarget(svg, use) {
    const href = use.getAttribute("href") || use.getAttribute("xlink:href") || "";
    let url, id;
    try { url = new URL(href, document.baseURI); id = decodeURIComponent(url.hash.slice(1)); } catch { return null; }
    if (!id || id.length > 256) return null;
    if (href.startsWith("#")) {
      const target = svg.getRootNode().getElementById(id);
      // Parsing and client rendering can insert a button before its shared
      // symbol. Revisit only unresolved compact icons when children arrive;
      // a hidden symbol's own paint pass cannot repair its existing users.
      if (!target && localSpriteWaiters.size < 256) localSpriteWaiters.add(svg);
      else if (target) localSpriteWaiters.delete(svg);
      return target;
    }
    if (!/^https?:$/.test(url.protocol) || url.origin !== location.origin || url.username || url.password) return null;
    url.hash = "";
    const key = url.href;
    let entry = spriteDocuments.get(key);
    if (!entry) {
      if (spriteDocuments.size >= 8) return null;
      entry = { doc: null, waiting: new Set(), controller: new AbortController(), pending: true };
      spriteDocuments.set(key, entry);
      const timer = setTimeout(() => entry.controller.abort(), 3000);
      (async () => {
        try {
          const response = await fetch(key, { credentials: "same-origin", signal: entry.controller.signal, redirect: "error" });
          if (!response.ok || !/^(?:image\/svg\+xml|(?:application|text)\/xml)(?:;|$)/i.test(response.headers.get("content-type") || "")) return;
          const reader = response.body.getReader(), chunks = []; let length = 0;
          try {
            while (true) {
              const { done, value } = await reader.read(); if (done) break;
              length += value.length;
              if (length > 524288) { await reader.cancel(); return; }
              chunks.push(value);
            }
          } finally { reader.releaseLock(); }
          const bytes = new Uint8Array(length); let offset = 0;
          for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
          const text = new TextDecoder().decode(bytes);
          if (/<!DOCTYPE/i.test(text)) return;
          const doc = new DOMParser().parseFromString(text, "image/svg+xml");
          if (doc.documentElement.localName === "svg" && doc.documentElement.namespaceURI === "http://www.w3.org/2000/svg" && !doc.querySelector("parsererror,style,script") && doc.querySelectorAll("*").length <= 2048) entry.doc = doc;
        } catch {} finally {
          clearTimeout(timer); entry.pending = false;
          // Repaints advance flushEpoch while an asset is loading. Entry
          // ownership changes only on disable/re-enable, so ordinary page
          // updates must not discard a completed inspection.
          const current = active && spriteDocuments.get(key) === entry && !entry.controller.signal.aborted;
          if (current) for (const icon of entry.waiting) if (icon.isConnected) pendingTrees.add(icon);
          entry.waiting.clear();
          if (current) schedule();
        }
      })();
    }
    if (entry.pending && entry.waiting.size < 256) entry.waiting.add(svg);
    return entry.doc?.getElementById(id) || null;
  }

  function fixedSpriteInk(svg, ctx) {
    const uses = svg.querySelectorAll("use");
    if (uses.length !== 1 || svg.querySelector("path,rect,circle,ellipse,line,polyline,polygon,image,foreignObject")) return null;
    const colors = colorsApi(), surface = colors.parseColor(ctx.style(svg).backgroundColor);
    // Inverting the SVG also inverts its own CSS tile, unlike the button
    // around it. Preserve authored tiles and blending/filter effects.
    if ((surface && surface.a >= .08 && (surface.a < .95 || colors.luminance(surface) >= .12)) ||
        ctx.style(svg).mixBlendMode !== "normal" || ctx.style(svg).filter !== "none" || ctx.style(uses[0]).filter !== "none") return null;
    const use = uses[0], target = spriteTarget(svg, use);
    if (!target || target.querySelectorAll("*").length > 128) return null;
    const paints = [];
    let unknown = false;
    const resolve = (value, color, depth = 0) => {
      if (depth > 3) return null;
      if (/^currentcolor$/i.test(value)) return resolve(color, "", depth + 1);
      const variable = /^var\(\s*(--[\w-]+)\s*(?:,\s*(.*))?\)$/i.exec(value);
      if (variable) return resolve(ctx.style(svg).getPropertyValue(variable[1]).trim() || variable[2] || "", color, depth + 1);
      const hex = /^#([\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})$/i.exec(value);
      if (hex) {
        const digits = hex[1].length <= 4 ? [...hex[1]].map(c => c + c).join("") : hex[1];
        return { r: parseInt(digits.slice(0, 2), 16), g: parseInt(digits.slice(2, 4), 16), b: parseInt(digits.slice(4, 6), 16), a: digits.length === 8 ? parseInt(digits.slice(6), 16) / 255 : 1 };
      }
      value = ({ black: "rgb(0,0,0)", white: "rgb(255,255,255)", transparent: "rgba(0,0,0,0)" })[value.toLowerCase()] || value;
      return colors.parseColor(value);
    };
    const visit = (node, inherited, draw = true) => {
      if (!/^(svg|symbol|g|defs|path|rect|circle|ellipse|line|polyline|polygon|title|desc)$/.test(node.localName) || node.hasAttribute("class") ||
          ["filter", "mask", "clip-path"].some(key => node.hasAttribute(key)) ||
          Array.from(ownStyle(node) || []).some(key => !/^(display|visibility|color|fill|stroke|opacity|fill-opacity|stroke-opacity|fill-rule|clip-rule|stroke-width|stroke-linecap|stroke-linejoin|stroke-miterlimit|stroke-dasharray|stroke-dashoffset)$/.test(key))) { unknown = true; return; }
      const state = { ...inherited };
      for (const key of ["color", "fill", "stroke"]) {
        const value = (ownStyle(node)?.getPropertyValue(key) || node.getAttribute(key) || "").trim();
        if (value && value !== "inherit") { state[key] = value; if (key !== "color") state[key + "Fixed"] = !/^currentcolor$/i.test(value); }
      }
      if (draw && /^(path|rect|circle|ellipse|line|polyline|polygon)$/.test(node.localName)) for (const key of ["fill", "stroke"]) {
        if (state[key] === "none") continue;
        const color = resolve(state[key], state.color);
        if (!color) unknown = true;
        else if (color.a >= .08) {
          // A local stylesheet can override a presentation attribute. Do not
          // infer neutral artwork when its actual authored paint differs.
          const live = target.ownerDocument === document && state[key + "Fixed"] ? colors.parseColor(ctx.style(node)[key]) : null;
          if (live && ["r", "g", "b", "a"].some(channel => Math.abs(live[channel] - color[channel]) > .01)) unknown = true;
          paints.push({ color, fixed: state[key + "Fixed"] });
        }
      }
      if (draw) for (const child of node.children) visit(child, state);
      return state;
    };
    const computed = ctx.style(use);
    let state = { color: ctx.style(svg).color, fill: computed.fill, stroke: computed.stroke, fillFixed: true, strokeFixed: true };
    const ancestry = []; for (let node = parentOf(target); node && ancestry.length < 16; node = parentOf(node)) { ancestry.unshift(node); if (node.localName === "svg") break; }
    for (const node of ancestry) state = visit(node, state, false) || state;
    visit(target, state);
    if (unknown || !paints.length || paints.some(p => colors.chroma(p.color) > .1)) return null;
    return paints.find(p => p.fixed && colors.luminance(p.color) < .2)?.color || null;
  }

  function hasAuthoredIconInversion(svg, rect, ctx) {
    let inverted = false;
    for (let owner = svg, depth = 0; owner && depth < 5; owner = parentOf(owner), depth++) {
      const style = ctx.style(owner);
      if (owner !== svg) {
        // Only transparent, icon-sized wrappers participate. A filtered card
        // or page also transforms its backdrop and is a different paint seam.
        if (childCountOf(owner) !== 1 || textOf(owner).trim()) break;
        const background = colorsApi().parseColor(style.backgroundColor);
        if (background?.a > 0) break;
        const bounds = owner.getBoundingClientRect();
        if (bounds.width > rect.width + 2 || bounds.height > rect.height + 2) break;
      }
      const filter = style.filter;
      if (filter === "none") continue;
      if (!/^invert\((?:1|100%)\)$/.test(filter)) return false;
      inverted = !inverted;
    }
    return inverted;
  }

  // Small inline SVG icons with a hard-coded dark fill/stroke would vanish on
  // black. Larger SVGs are charts/illustrations: their near-white area fills
  // and gradient stops (App Store Connect sparklines) are darkened instead,
  // while colored lines and bars keep their color.
  const wideSvg = node => {
    if (node?.localName !== "svg" || !(node.getAttribute("role") === "img" || node.hasAttribute("aria-label") || node.querySelector(":scope > title"))) return false;
    const rect = node.getBoundingClientRect();
    return rect.height > 0 && rect.height <= 64 && rect.width >= 2 * rect.height && rect.width <= 420;
  };
  function soleSvg(item) {
    for (let node = item, depth = 0; node && depth < 4; node = firstChildOf(node), depth++) {
      if (node.localName === "svg") return node;
      if (childCountOf(node) !== 1) return null;
    }
    return null;
  }
  function repeatedMark(item, keyOf) {
    const previous = item.previousElementSibling, next = item.nextElementSibling;
    if (!previous && !next) return false;
    const key = keyOf(item);
    if (!key) return false;
    const left = previous && keyOf(previous) === key, right = next && keyOf(next) === key;
    return !!((left && right) || (left && keyOf(previous.previousElementSibling) === key) ||
      (right && keyOf(next.nextElementSibling) === key));
  }

  function shapeKey(shape) {
    if (shape?.localName === "path") return shape.getAttribute("d");
    if (shape?.localName === "use") return shape.getAttribute("href") || shape.getAttribute("xlink:href");
    if (shape?.localName === "polygon") return shape.getAttribute("points");
  }

  function glyphKey(item) {
    const svg = soleSvg(item);
    if (!svg) return;
    const last = svg.lastElementChild;
    if (last && (!last.previousElementSibling || last.previousElementSibling.localName === "defs"))
      return shapeKey(last);
  }

  function repeatedGlyphs(svg, rect) {
    if (rect.height > 48 || rect.width > 480) return false;
    if (rect.width >= 2.5 * rect.height && svg.childElementCount >= 3 && svg.childElementCount <= 12) {
      if (repeatedMark(svg.lastElementChild, shapeKey)) return true;
      if (!svg.hasAttribute("aria-label") || !/chart|graph|distribution/i.test(svg.getAttribute("aria-label"))) {
        const paths = Array.from(svg.children);
        if (paths.every(p => p.localName === "path")) {
          const boxes = paths.map(p => p.getBoundingClientRect());
          const first = boxes[0], step = boxes[1].left - first.left;
          if (first.width >= 6 && first.height >= 6 && first.width <= rect.height * 1.4 && step >= first.width * .85 &&
              boxes.every((b, i) => Math.abs(b.width - first.width) < 1 && Math.abs(b.height - first.height) < 1 &&
                Math.abs(b.y - first.y) < 1 && Math.abs(b.x - first.x - i * step) < 1)) return true;
        }
      }
    }
    if (rect.width > 48) return false;
    let item = svg;
    for (let depth = 0; depth < 3 && parentOf(item)?.childElementCount === 1; depth++) item = parentOf(item);
    return repeatedMark(item, glyphKey);
  }

  function symbolKey(element) {
    const text = element?.firstChild;
    return text?.nodeType === 3 && !text.nextSibling && /^\p{So}$/u.test(text.data) ? text.data : null;
  }

  function faintMark(paint, colors) {
    return paint?.a >= .5 && colors.chroma(paint) < .1 && colors.luminance(paint) > .45;
  }

  function svgBackdropRect(part, svg, rect) {
    return part.localName === "rect" && part.width.baseVal.value >= .9 * (svg.viewBox.baseVal.width || rect.width) &&
      part.height.baseVal.value >= .9 * (svg.viewBox.baseVal.height || rect.height);
  }

  function nativeIllustration(svg, ctx, colors, rect) {
    if (svg.querySelector("text, foreignObject")) return false;
    const area = rect.width * rect.height;
    let pale = 0, ink = 0;
    for (const part of svg.querySelectorAll("path, circle, rect, ellipse, polygon")) {
      if (part.closest("mask, clipPath, defs, symbol, pattern")) continue;
      const style = ctx.style(part);
      const paint = colors.parseColor(style.fill);
      if (!paint || paint.a * parseFloat(style.fillOpacity) < .5) continue;
      const light = colors.luminance(paint), chroma = colors.chroma(paint);
      const isPale = light > .6 && chroma < .25, isInk = light < .05;
      if (!(isPale && pale < .02 && !svgBackdropRect(part, svg, rect)) && !(isInk && ink < .03)) continue;
      const box = part.getBoundingClientRect();
      const cover = Math.max(0, Math.min(box.right, rect.right) - Math.max(box.left, rect.left)) *
        Math.max(0, Math.min(box.bottom, rect.bottom) - Math.max(box.top, rect.top)) / area;
      if (isPale) pale += cover; else ink += cover;
      if (pale >= .02 && ink >= .03) return true;
    }
    return false;
  }

  function inInlineLogoWall(svg) {
    let item = svg;
    for (let depth = 0; depth < 4 && parentOf(item)?.childElementCount === 1; depth++) item = parentOf(item);
    const row = parentOf(item);
    if (!row || row === document.body || row === document.documentElement) return false;
    let peers = 0, child = firstChildOf(row);
    for (let read = 0; child && read < 12; child = child.nextElementSibling, read++) {
      if (child.localName === item.localName && wideSvg(soleSvg(child)) && ++peers >= 3) return true;
    }
    return false;
  }

  function darkTextShadow(value, colors) {
    let changed = false;
    const shade = value.replace(/rgba?\([^)]*\)/g, match => {
      const color = colors.parseColor(match);
      if (!color || colors.luminance(color) <= .5) return match;
      changed = true;
      return `rgb(0 0 0 / ${color.a})`;
    });
    return changed ? shade : null;
  }

  function layeredButtonInk(svg, rect, ctx) {
    const control = svg.closest("button,[role=button]");
    if (!control || control.childElementCount < 2 || control.childElementCount > 6 ||
        parseFloat(ctx.style(control).width) > 80 || parseFloat(ctx.style(control).height) > 80) return false;
    for (let layer = firstChildOf(control); layer && !layer.contains(svg); layer = layer.nextElementSibling) {
      const style = ctx.style(layer);
      if (style.position !== "absolute" || +style.opacity < .8 || style.visibility !== "visible") continue;
      const shape = layer.querySelector("path,rect,circle");
      if (!shape) continue;
      const paint = ctx.style(shape), fill = colorsApi().parseColor(paint.fill);
      if (!fill || fill.a * paint.fillOpacity * paint.opacity < .8 || colorsApi().luminance(fill) < .32) continue;
      const box = shape.getBoundingClientRect();
      if (box.left <= rect.left && box.right >= rect.right && box.top <= rect.top && box.bottom >= rect.bottom) return true;
    }
    return false;
  }

  function clearSvgInk(svg, out) {
    out.push([svg, {}]);
    for (const child of svg.querySelectorAll(`[${MARK}]`)) out.push([child, {}]);
  }

  const codePictures = new WeakMap();
  const swatchPictures = new WeakMap();
  function mediaFace(node) {
    if (needsCodeFace(node)) return "#fff";
    if (node.localName !== "img" || !node.complete || !node.naturalWidth || node.width > 120 || node.height > 120 ||
        !node.closest('button, [role="button"], [role="radio"]') || !isProductMedia(node)) return null;
    const source = node.currentSrc || node.src;
    if (swatchPictures.get(node)?.source !== source) {
      let sample;
      try { sample = logoSample(node, source); } catch {}
      const darkCutout = sample?.solid && sample.clear > sample.total * .1 && sample.black > sample.solid * .85;
      swatchPictures.set(node, { source, face: darkCutout ? "#909090" : null });
    }
    return swatchPictures.get(node).face;
  }

  function needsCodeFace(node) {
    const tag = node.localName;
    if (tag !== "img" && tag !== "svg" && tag !== "canvas") return false;
    const box = tag === "svg" ? node.viewBox?.baseVal : node;
    if (!box || box.width !== box.height || box.width < (tag === "svg" ? 21 : 72) || box.width > 1024) return false;
    const source = tag === "img" && (node.currentSrc || node.src);
    if (tag === "img" && (!source || !node.complete || !node.naturalWidth || isProductMedia(node) ||
        !/^data:image\/(?:png|svg)|\b(?:qr|barcode|code|scan)\b/i.test(source.slice(0, 160) + " " + node.alt))) return false;
    if (source && codePictures.get(node)?.source === source) return codePictures.get(node).match;
    const path = tag === "svg" && node.querySelector("path")?.getAttribute("d");
    if (tag === "svg" && (!path || path.length < 400 || path.length > 250000 || node.querySelector("text,image") || node.getBoundingClientRect().width < 72)) return false;
    let match = false;
    try {
      const sample = document.createElement("canvas"), size = 128;
      sample.width = sample.height = size;
      const ctx = sample.getContext("2d", { willReadFrequently: true });
      ctx.imageSmoothingEnabled = false;
      if (path) {
        ctx.scale(size / box.width, size / box.height);
        ctx.translate(-box.x, -box.y);
        ctx.fill(new Path2D(path));
      } else ctx.drawImage(node, 0, 0, size, size);
      const data = ctx.getImageData(0, 0, size, size).data;
      const darkAt = (x, y) => {
        const i = (y * size + x) * 4;
        return data[i + 3] >= 128 && Math.max(data[i], data[i + 1], data[i + 2]) < 96;
      };
      const finder = (count, pad, right, bottom) => {
        const at = n => Math.floor(size * (n + pad + .5) / (count + pad * 2));
        for (let y = 0; y < 7; y++) for (let x = 0; x < 7; x++) {
          const ring = Math.max(Math.abs(x - 3), Math.abs(y - 3));
          if (darkAt(at(right ? count - 1 - x : x), at(bottom ? count - 1 - y : y)) !== (ring !== 2)) return false;
        }
        return true;
      };
      for (let count = 21; !match && count <= size; count += 4) {
        for (const pad of [0, 4, 2, 1]) {
          if (finder(count, pad, false, false) && finder(count, pad, true, false) && finder(count, pad, false, true)) { match = true; break; }
        }
      }
    } catch {}
    if (source) codePictures.set(node, { source, match });
    return match;
  }

  function decideSvg(svg, ctx, out) {
    if (preservesRobinhoodControl(svg, ctx)) return clearSvgInk(svg, out);
    const mode = modeForElement(svg, ctx);
    // Read-only indicators (for example review stars) need the same neutral
    // ink repair as clickable icons. The compact/neutral checks below still
    // preserve large illustrations and colored artwork.
    let nativeIcon = mode === "crush" && ctx.recolorLightRegions;
    if (mode !== "oled" && mode !== "soft" && !nativeIcon) return;
    const rect = svg.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    if (needsCodeFace(svg)) { out.push([svg, { bg: "#fff" }]); return; }
    if (rect.width <= 48 && rect.height <= 48 && layeredButtonInk(svg, rect, ctx)) return clearSvgInk(svg, out);
    // Icons in an image creative share its authored light/dark ink.
    let svgBackdrop = backdropOf(svg, ctx);
    if (svgBackdrop.image && !isProductMedia(svg) && ctx.style(svg).backgroundImage === "none" &&
        (rect.width <= 48 && rect.height <= 48 && svg.closest('button, a, [role="button"]') ||
          rect.width <= 640 && rect.height <= 120 && wordmarkToken.test(svg.getAttribute("class") || "") && svg.closest('a'))) {
      const control = svg.closest('button,a,[role="button"]');
      if (!control.querySelector("picture,img,video,canvas")) {
        for (let node = control, depth = 0; node && depth < 8; node = parentOf(node), depth++) {
          if (ctx.style(node).backgroundImage !== "none") break;
          const plate = originalSurface.get(node);
          if (!plate) continue;
          if (plate.dark && plate.color && colorsApi().luminance(plate.color) > .5) svgBackdrop = plate;
          break;
        }
      }
    }
    if (svgBackdrop.image && rect.width <= 32 && rect.height <= 32 && !isProductMedia(svg) &&
        /(?:^|[\s_-])icon(?:$|[\s_-])/i.test(svg.getAttribute("class") || "")) {
      for (let node = svg.parentElement, depth = 0; node && depth < 6; node = parentOf(node), depth++) {
        const panel = originalSurface.get(node);
        if (!panel) continue;
        if (panel.image && panel.darkenedBase) svgBackdrop = { color: panel.darkenedBase, dark: true };
        break;
      }
    }
    if (svgBackdrop.image) {
      if (rect.width <= 48 && rect.height <= 48 && svg.hasAttribute(MARK)) clearSvgInk(svg, out);
      if (rect.width <= 640 && rect.height <= 160 && wordmarkToken.test(`${svg.id} ${svg.getAttribute("class") || ""}`) &&
          ctx.style(svg).backgroundImage.startsWith("url(") && ctx.style(svg).filter === "none" && !isProductMedia(svg)) {
        const outside = backdropOf(svg.parentElement, ctx);
        if (!outside.image && !staysLight(outside) && colorsApi().luminance(outside.color) > .5) {
          ctx.inkScopes.logo.add(svg.getRootNode());
          out.push([svg, {"sprite-ink": 'url("#oled-night-logo-ink")'}]);
        }
      }
      return;
    }
    if (nativeIcon && svgBackdrop.dark === true && colorsApi().luminance(svgBackdrop.color) > .5) nativeIcon = false;
    const colors = colorsApi();
    // Compact wordmarks can be much wider than a square icon (including
    // animated SVG logos). Keep the same neutral-ink mapping for explicitly
    // named logos; unlabelled illustrations and larger artwork stay charts.
    let compactLogo = false, wallLogo = false;
    if (rect.width > 64 && rect.width <= MAX_WORDMARK_WIDTH && rect.height <= 160 &&
        (rect.width <= 420 && rect.height <= 64 || rect.width >= 2 * rect.height ||
          rect.width <= 120 && rect.height <= 120 && svg.matches('[itemprop~="logo"], [aria-label*="logo" i]') ||
          rect.width <= 160 && svg.closest('header a[href], [role="banner"] a[href]'))) {
      let isolated = true;
      for (let owner = svg, depth = 0; owner && depth < 5; owner = parentOf(owner), depth++) {
        if (owner !== svg && childCountOf(owner) !== 1) isolated = false;
        if (depth >= 4 && !isolated) break;
        const named = owner.matches('[itemprop~="logo"], [aria-label*="logo" i], [data-oled-night-logo]') ||
          wordmarkToken.test(`${idOf(owner)} ${owner.getAttribute("class") || ""}`) ||
          /[a-z](?:Wordmark|Logo)(?=$|[A-Z_ -])/.test(owner.getAttribute("class") || "");
        const home = owner.localName === "a" && (isolated || (depth < 3 && rect.width <= 420 && rect.height <= 64)) &&
          (owner.href === `${location.origin}/` || owner.matches('[rel~="home"], [aria-label~="home" i], .home')) &&
          textOf(owner).trim() === svg.textContent.trim();
        if (named || home) {
          compactLogo = !svg.querySelector("image, foreignObject") && !isProductMedia(svg);
          break;
        }
      }
      if (!compactLogo && rect.width <= 420 && rect.height <= 64 && rect.width >= 2 * rect.height && inInlineLogoWall(svg)) compactLogo = wallLogo = true;
    }
    if (!compactLogo && rect.width > 64 && rect.width <= MAX_WORDMARK_WIDTH && rect.height <= 72 &&
        rect.width >= 2 * rect.height && !svg.querySelector("image,foreignObject,polyline,line,text") && !isProductMedia(svg)) {
      const owner = svg.parentElement;
      compactLogo = !!owner && (owner.matches("h1,h2,h3,h4,[role=heading]") ||
        (rect.height <= 40 && /(?:^|[\s_-])title(?:[\s_-]|$)/i.test(owner.getAttribute("class") || "")) ||
        (owner.localName === "a" && childCountOf(owner) === 1 && !owner.innerText?.trim() && owner.hasAttribute("href") && !owner.hash && rect.width >= 3 * rect.height) ||
        owner.localName === "a" && (owner.href === location.origin + "/" || owner.hasAttribute("aria-label")) &&
        (childCountOf(owner) === 1 || owner.closest("h1,header,[role=banner]") !== null));
    }
    const marks = !nativeIcon && !compactLogo && !staysLight(svgBackdrop) && colors.luminance(svgBackdrop.color) > .5 && repeatedGlyphs(svg, rect);
    const icon = (rect.width <= 64 && rect.height <= 64) || compactLogo || marks ||
      (rect.width <= 300 && rect.height <= 150 && svg.childElementCount === 1 && svg.firstElementChild.localName === "use" &&
        !!svg.closest('button,[role="button"],a[href]') && !svg.querySelector("image,foreignObject"));
    if (icon && hasAuthoredIconInversion(svg, rect, ctx)) {
      // App Store dark mode already inverts its privacy/accessibility wrappers.
      // Preserve their original ink, including inherited currentColor, so our
      // SVG inversion or foreground mapping does not undo the native repair.
      for (const part of [svg, ...svg.querySelectorAll(ICON_PARTS)]) {
        const style = ctx.style(part);
        out.push([part, { fg: style.color, fill: style.fill, stroke: style.stroke }]);
      }
      return;
    }
    if (icon && !staysLight(svgBackdrop) && svg.closest('a,button,[role="button"],[role="radio"]')) {
      const fixed = fixedSpriteInk(svg, ctx);
      if (fixed) {
        const tile = colors.parseColor(ctx.style(svg).backgroundColor);
        const tiled = tile?.a >= .95, backdrop = tiled ? tile : svgBackdrop.color;
        const bg = colors.luminance(backdrop), ink = colors.luminance(fixed);
        const unreadable = (!tiled && mode !== "crush") || (bg < .2 && (Math.max(bg, ink) + .05) / (Math.min(bg, ink) + .05) < 3) || (bg > .6 && colors.chroma(backdrop) < .1);
        if (unreadable) {
          const invert = { "icon-invert": "1" };
          out.push([svg, tiled ? {} : invert], [svg.querySelector("use"), tiled ? invert : {}]);
          return;
        }
      }
    }
    // A sprite's shadow tree is not traversable here. Repair inherited
    // currentColor instead of inverting unknown artwork: explicit brand
    // fills/strokes in either local or external symbols keep their paint.
    const referencedInk = icon && svg.querySelector("use") ? colors.parseColor(ctx.style(svg).color) : null;
    const referenceFg = referencedInk?.a >= .95 && colors.chroma(referencedInk) < .1 &&
      colors.luminance(referencedInk) < .2 ? colors.mapForeground(referencedInk, 1) : null;
    if (nativeIcon) {
      if (icon && svg.querySelector("use") && !svg.querySelector("image,foreignObject")) {
        const backdrop = backdropOf(svg, ctx).color;
        const bg = colors.luminance(backdrop);
        const ink = referencedInk && colors.luminance(referencedInk);
        // Every bright backdrop becomes a dark surface, tinted ones included
        // (a yellow control maps to deep olive), so dark ink never survives it.
        const unreadable = referenceFg && ((bg < .2 && (Math.max(bg, ink) + .05) / (Math.min(bg, ink) + .05) < 3) || bg > .6 && !staysLight(svgBackdrop));
        out.push([svg, unreadable ? {fg: referenceFg} : {}]);
        return;
      }
      // Invert only wholly neutral badges: black-on-white details become
      // white-on-black together. SVG drop-shadow edges are not reliably painted
      // by every Chrome backend. Colored brands retain their authored paint.
      if (icon && !svg.querySelector('use,image,foreignObject')) {
        const plate = pseudoPlate(svg.parentElement, rect);
        const bg = colors.luminance(plate || backdropOf(svg, ctx).color);
        let neutral = true, currentColorOnly = true;
        const paints = [], currentParts = [];
        for (const part of svg.querySelectorAll(ICON_PARTS)) {
          if (part.localName === "g" || part.closest("defs, mask, clipPath, symbol")) continue;
          const s = ctx.style(part);
          for (const name of ['fill', 'stroke']) {
            const paint = s[name];
            if (paint === 'none') continue;
            const color = colors.parseColor(paint);
            // Gradients/referenced paint and translucent brand colors are not
            // evidence of a wholly neutral badge. Preserve uncertain artwork.
            if (!color || /^url\(/i.test(paint) || colors.chroma(color) > .1) neutral = false;
            if (color && color.a >= .5) paints.push(color);
            let authored = '';
            for (let node = part, depth = 0; node && depth < 16; node = parentOf(node), depth++) {
              authored = ownStyle(node)?.[name] || node.getAttribute(name) || '';
              if (authored || node === svg) break;
            }
            if (authored.toLowerCase() !== 'currentcolor' || paint !== s.color) currentColorOnly = false;
          }
          currentParts.push(part);
        }
        const logoLike = svg.closest('[itemprop~="logo"], [aria-label*="logo" i], [data-oled-night-logo]') ||
          /(?:^|[\s_-])logo(?:$|[\s_-])/i.test(`${svg.id} ${svg.getAttribute("class") || ""}`);
        const unreadable = paints.some(c => {
          const ink = colors.luminance(c);
          if (plate) return (Math.max(bg, ink) + .05) / (Math.min(bg, ink) + .05) < 3;
          // In Automatic mode a light native control inside a dark page is
          // transformed to a dark surface. Its authored backdrop is still
          // light here, so a neutral dark icon also needs inversion.
          return (bg < .2 && (Math.max(bg, ink) + .05) / (Math.min(bg, ink) + .05) < 3) ||
            (bg > .6 && ink < .2 && !logoLike && !staysLight(svgBackdrop));
        });
        // A lightened parent also lightens currentColor SVG paint. Inverting
        // that inherited ink a second time makes selected icons dark again.
        // Fixed black-on-white badges still need the whole-image inversion.
        if (compactLogo && neutral && unreadable && paints.some(c => colors.luminance(c) > .6)) {
          ctx.inkScopes.logo.add(svg.getRootNode());
          out.push([svg, {"sprite-ink": 'url("#oled-night-logo-ink")'}]);
        } else if (neutral && unreadable && currentColorOnly && paints.length) {
          const fg = colors.mapForeground(colors.parseColor(ctx.style(svg).color), 1);
          out.push([svg, {fg}], ...currentParts.map(part => [part, {fg}]));
        } else {
          // Invert native paint, rather than an ancestor's remapped currentColor.
          // Hold that measured ink while the whole neutral badge is inverted.
          const hold = part => {
            const style = ctx.style(part);
            return {fg: style.color, fill: style.fill, stroke: style.stroke};
          };
          const invert = neutral && unreadable;
          out.push([svg, invert ? {"icon-invert":"1", ...hold(svg)} : {}],
            ...currentParts.map(part => [part, invert ? hold(part) : {}]));
        }
      }
      return;
    }
    const dataChart = !icon && /chart|rating|histogram|distribution|progress|graph/i.test(svg.getAttribute("aria-label") || "");
    const use = svg.querySelector("use");
    const href = use?.getAttribute("href") || use?.getAttribute("xlink:href") || "";
    const referenced = href.startsWith("#") ? document.getElementById(href.slice(1)) : null;
    const outline = svg.getAttribute("fill") === "none" || referenced?.getAttribute("fill") === "none";
    // Pale artwork paint is a surface only on a light backdrop. On an authored
    // dark card (weather and media widgets) white paint is the ink itself.
    const darkBackdrop = !!svgBackdrop.color && svgBackdrop.color.a >= .5 && colors.luminance(svgBackdrop.color) < .2;
    const paleToDark = (color) => (!darkBackdrop && color && color.a >= 0.08 && colors.luminance(color) > 0.6 && colors.chroma(color) < 0.25
      ? colors.mapBackground(color, mode) : null);
    const keepArt = !icon && !dataChart && nativeIllustration(svg, ctx, colors, rect);
    // A drawing with several text labels is a chart or diagram even when nothing
    // names it one. Its near-black points and lines are the ink on a light plot,
    // so they must turn light with the labels. Large dark tiles stay dark: they
    // are surfaces that carry their own light text.
    const labelledPlot = !icon && !dataChart && !keepArt && !darkBackdrop && !staysLight(svgBackdrop) &&
      svg.querySelectorAll("text").length >= 3;
    const nearBlack = color => color && color.a >= .5 && colors.luminance(color) < .1;
    const plotPoint = part => {
      if (part.closest("marker")) return true;
      const box = part.getBoundingClientRect();
      return box.width <= 24 && box.height <= 24;
    };
    // Labels drawn over data carry an outline in the page color. Once the page
    // is dark a pale outline turns light text into a solid white blob.
    const labelHalo = (computed, found) => {
      const ink = colors.parseColor(computed.fill);
      const halo = ink && colors.luminance(ink) < .5 ? paleToDark(colors.parseColor(computed.stroke)) : null;
      if (halo) found.stroke = halo;
    };
    const tintedPlate = icon && !darkBackdrop && svgBackdrop.dark !== false && svgBackdrop.color?.a >= .5 &&
      colors.luminance(svgBackdrop.color) > .5 && colors.chroma(svgBackdrop.color) > .12;
    const plateInk = color => tintedPlate && color && color.a >= .08 && colors.luminance(color) < .25 && colors.chroma(color) > .15 ?
      colors.mapForeground(color, 1) : null;
    const mapInk = color => marks && faintMark(color, colors) ? colors.mapForeground(color, .4) : colors.mapIconPaint(color);
    const faceInk = color => svgBackdrop.face && color && color.a > .5 && colors.luminance(color) > .4
      ? darkInk(color) : null;
    for (const part of [svg, ...svg.querySelectorAll(icon && !marks ? ICON_PARTS : CHART_PARTS)]) {
      // Shapes inside <mask> never paint. Their brightness decides how much of
      // the masked content shows (Facebook profile photos), so a darkened white
      // mask hides the photo and a lightened black one fills a cutout.
      if (part !== svg && part.closest("mask")) continue;
      const computed = getComputedStyle(part);
      const found = {};
      if (marks && part.localName === "stop") {
        const mapped = mapInk(colors.parseColor(computed.stopColor));
        if (mapped) found.stop = mapped;
      } else if (icon) {
        // SVG backgrounds are ordinary painted surfaces. Stores commonly put
        // a white tile behind a dark outline icon; recoloring only its stroke
        // leaves a glaring white square on a darkened header.
        if (part === svg) {
          mapSurface(computed, "", mode, found);
          if (use && href && !staysLight(svgBackdrop) && computed.filter === "none" &&
              colors.parseColor(computed.backgroundColor)?.a === 0 && computed.backgroundImage === "none" &&
              computed.mixBlendMode === "normal" && !svg.querySelector("path, rect, circle, polygon, text, image")) {
            const wordmark = compactLogo && (!href.startsWith("#") || referenced && referenced.localName !== "symbol");
            const layered = !compactLogo && !marks && svg.querySelectorAll("use").length > 1 &&
              svg.closest('button, [role="button"]') && colors.luminance(svgBackdrop.color) > .5;
            const glyph = !compactLogo && !marks && !darkBackdrop && href.includes("#") &&
              !!svg.closest('nav, [role=navigation], a[href], button[aria-label], [role=button][aria-label]') &&
              (href.startsWith("#") ? referenced && (referenced.localName !== "symbol" ||
                !referenced.querySelector("[stroke], [fill]")) : /\.svg(?:\?[^#]*)?#./i.test(href));
            if (wordmark || layered || glyph) {
              const kind = wordmark ? "logo" : "glyph";
              found["sprite-ink"] = `url("#oled-night-${kind}-ink")`;
              ctx.inkScopes[kind].add(svg.getRootNode());
            }
          }
          if (referenceFg && !staysLight(svgBackdrop)) found.fg = referenceFg;
          if (outline) {
            const currentColor = colors.parseColor(computed.color);
            const ink = staysLight(svgBackdrop) ? faceInk(currentColor) : currentColor && colors.mapForeground(currentColor, 1);
            if (ink) found.fg = ink;
          }
        }
        const fillColor = colors.parseColor(computed.fill);
        const keptPlate = staysLight(svgBackdrop);
        const fill = keptPlate ? faceInk(fillColor) : mapInk(fillColor) || (wallLogo ? paleToDark(fillColor) : null) || plateInk(fillColor);
        const strokeColor = colors.parseColor(computed.stroke);
        const stroke = keptPlate ? faceInk(strokeColor) : mapInk(strokeColor) || plateInk(strokeColor);
        // A <use> referencing <symbol fill="none"> must stay unfilled. Its
        // inherited computed fill looks dark even though the authored symbol
        // deliberately draws only strokes.
        // Keep currentColor as an inherited binding. Freezing it to a mapped
        // fill on a group would hide a descendant's later authored color.
        if (fill && !(outline && (part === svg || part.localName === "use"))) {
          if (computed.fill === computed.color) { found.fg = fill; found.fill = "currentColor"; }
          else found.fill = fill;
        }
        if (stroke) {
          if (computed.stroke === computed.color) { found.fg = stroke; found.stroke = "currentColor"; }
          else found.stroke = stroke;
        }
      } else if (!dataChart && (part.localName === "text" || part.localName === "tspan") && !staysLight(svgBackdrop)) {
        const fill = colors.mapIconPaint(colors.parseColor(computed.fill));
        if (fill) found.fill = fill;
        labelHalo(computed, found);
      } else if (keepArt && part === svg) {
        found.fg = computed.color;
      } else if (part.localName === "stop") {
        const stop = keepArt ? null : paleToDark(colors.parseColor(computed.stopColor));
        if (stop) found.stop = stop;
      } else {
        const plotBackground = svgBackdropRect(part, svg, rect);
        const dataMark = dataChart && part !== svg && !plotBackground && /^(rect|path|line|polyline|circle|text)$/.test(part.localName);
        const fill = dataMark ? colors.mapDataPaint(colors.parseColor(computed.fill), svgBackdrop.color) :
          keepArt && !plotBackground ? null : paleToDark(colors.parseColor(computed.fill));
        if (fill) found.fill = fill;
        if (dataMark) {
          found.data = "1";
          const stroke = colors.mapDataPaint(colors.parseColor(computed.stroke));
          if (stroke) found.stroke = stroke;
          if (part.localName === "text") labelHalo(computed, found);
        } else if (labelledPlot && /^(rect|path|line|polyline|polygon|circle|ellipse)$/.test(part.localName)) {
          const ink = colors.parseColor(computed.fill), line = colors.parseColor(computed.stroke);
          if (nearBlack(ink) && plotPoint(part)) found.fill = colors.mapIconPaint(ink) || found.fill;
          if (nearBlack(line)) found.stroke = colors.mapIconPaint(line) || found.stroke;
        }
      }
      out.push([part, found]);
    }
    // A wordmark drawn through <use> from a local <symbol> paints with the
    // symbol's own fills (DeLonghi's navy logo). Rendered copies mirror the
    // symbol's attributes, so near-invisible dark paint is mapped there.
    // Mid-tone and bright brand colors keep their authored paint.
    if (icon && referenced?.localName === "symbol") {
      for (const part of referenced.querySelectorAll(ICON_PARTS)) {
        if (part.closest("mask")) continue;
        const computed = getComputedStyle(part), found = {};
        for (const name of ["fill", "stroke"]) {
          const paint = colors.parseColor(computed[name]);
          const mapped = paint && colors.luminance(paint) < .05 ? colors.mapIconPaint(paint) : null;
          if (mapped) found[name] = mapped;
        }
        if (found.fill || found.stroke) out.push([part, found]);
      }
    }
  }

  // Rendering-only filters can lift neutral ink without reading remote pixels.
  // Thin transparent lettering qualifies; solid neutral plates veto the lift.
  // All output stays inside SourceGraphic's alpha, so there is no outside glow.
  function ensureInkFilter(scope, kind) {
    if (scope.querySelector(`[data-oled-night-logo-filter="${kind}"]`)) return;
    const logo = kind === "logo" || kind === "block" || kind === "line";
    const ns = 'http://www.w3.org/2000/svg';
    const node = (name, attrs) => {
      const element = document.createElementNS(ns, name);
      for (const [key, value] of Object.entries(attrs)) element.setAttribute(key, value);
      return element;
    };
    const svg = node('svg', {'data-oled-night-logo-filter':kind, 'aria-hidden':'true', width:'1', height:'1'});
    svg.style.cssText = 'position:absolute;top:0;left:0;pointer-events:none;overflow:hidden';
    const filter = node('filter', {id:`oled-night-${kind}-ink`, x:'0', y:'0', width:'1', height:'1', primitiveUnits:'objectBoundingBox', 'color-interpolation-filters':'sRGB'});
    const add = (name, attrs) => filter.append(node(name, attrs));
    const source = logo ? "SourceGraphic" : "opaque";
    if (source === "opaque") add('feColorMatrix', {in:'SourceGraphic', type:'matrix', values:'1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 0 1', result:'opaque'});
    add('feColorMatrix', {in:source, type:'saturate', values:'0', result:'gray'});
    add('feBlend', {in:source, in2:'gray', mode:'difference', result:'chroma'});
    if (kind === "sprite") {
      add('feColorMatrix', {in:'chroma', type:'matrix', values:'0 0 0 0 .96 0 0 0 0 .96 0 0 0 0 .96 -5 -5 -5 0 1.12', result:'neutral'});
      add('feColorMatrix', {in:'gray', type:'matrix', values:'0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -3 0 0 0 2', result:'dark'});
      add('feComposite', {in:'neutral', in2:'dark', operator:'in', result:'lift'});
      add('feComposite', {in:'lift', in2:'SourceGraphic', operator:'atop'});
      svg.append(filter);
      (scope === document ? document.body || document.documentElement : scope).append(svg);
      return;
    }
    add('feColorMatrix', {in:'chroma', type:'matrix', values:'0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -8 -8 -8 0 1', result:'neutral'});
    add('feComposite', {in:'neutral', in2:source, operator:'in', result:'neutralPaint'});
    // A filled icon/photographic plate has a broad neutral interior. Thin ink
    // has none. Expand any surviving interior to veto the entire image lift.
    if (logo) {
      add('feMorphology', {in:'neutralPaint', operator:'erode', radius:'.04 .24', result:'plateCore'});
      add('feMorphology', {in:'plateCore', operator:'dilate', radius:'1', result:'plate'});
      // A "block" logo is a black plate with see-through lettering. It is
      // lifted too, unless the lettering is painted in a light color.
      if (kind === "block") {
        add('feColorMatrix', {in:source, type:'matrix', values:'0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1.063 3.576 .361 0 -3', result:'light'});
        add('feComposite', {in:'light', in2:source, operator:'in', result:'lightInk'});
        add('feMorphology', {in:'lightInk', operator:'dilate', radius:'1', result:'lit'});
        add('feComposite', {in:'plate', in2:'lit', operator:'in', result:'plate'});
      }
      add('feColorMatrix', {in:'plate', type:'matrix', values:'0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -1 1', result:'noPlate'});
    }
    // An opaque illustration carries its own background, including when its
    // colors leave no broad neutral plate. Only lift ink on transparent art.
    add('feColorMatrix', {in:'SourceAlpha', type:'matrix', values:'0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -1 1', result:'gaps'});
    add('feMorphology', {in:'gaps', operator:'dilate', radius:'1', result:'hasGaps'});
    add('feComposite', {in:kind === "glyph" ? source : "noPlate", in2:'hasGaps', operator:'in', result:'sparse'});
    // A photo with rounded corners has gaps too, but its middle is solid. A
    // line icon is see-through between its lines.
    if (kind === "line" || kind === "block") {
      add('feColorMatrix', {in:'SourceAlpha', type:'matrix', values:'0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 20 -19', result:'solid'});
      add('feMorphology', {in:'solid', operator:'erode', radius:'.25', result:'middle'});
      add('feMorphology', {in:'middle', operator:'dilate', radius:'1', result:'filled'});
      add('feComposite', {in:'sparse', in2:'filled', operator:'out', result:'sparse'});
    }
    add('feColorMatrix', {in:source, type:'matrix', values:'0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -1.2756 -4.2912 -.4332 0 2', result:'dark'});
    add('feComposite', {in:'dark', in2:'neutralPaint', operator:'in', result:'ink'});
    add('feComposite', {in:'ink', in2:'sparse', operator:'in', result:'eligible'});
    const ink = kind === "glyph" ? .96 : .84;
    add('feColorMatrix', {in:'eligible', type:'matrix', values:`0 0 0 0 ${ink} 0 0 0 0 ${ink} 0 0 0 0 ${ink} 0 0 0 1 0`, result:'lift'});
    // Very dark blue/burgundy ink also needs light. Limit this curve by source
    // luminance, so bright brand accents retain their original painted pixels.
    add('feColorMatrix', {in:source, type:'matrix', values:`0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 ${logo ? '-1.063 -3.576 -.361 0 2.3' : '-1.7008 -5.7216 -.5776 0 2.5'}`, result:'darkColor'});
    const peaks = node('feComponentTransfer', {in:source, result:'peaks'});
    for (const channel of ['R','G','B']) peaks.append(node('feFunc'+channel, {type:'gamma', amplitude:'1', exponent:logo ? '7' : '4', offset:'0'}));
    filter.append(peaks);
    add('feColorMatrix', {in:'peaks', type:'matrix', values:'0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -5 -5 -5 0 1.3', result:'lowPeak'});
    add('feComposite', {in:'darkColor', in2:'lowPeak', operator:'in', result:'darkInk'});
    add('feComposite', {in:'darkInk', in2:'sparse', operator:'in', result:'colorMask'});
    const brighter = node('feComponentTransfer', {in:source, result:'brighter'});
    for (const channel of ['R','G','B']) brighter.append(node('feFunc'+channel, {type:'linear', slope:logo ? '.36' : '.53', intercept:logo ? '.64' : '.47'}));
    filter.append(brighter);
    add('feComposite', {in:'brighter', in2:'colorMask', operator:'in', result:'colorLift'});
    add('feComposite', {in:'colorLift', in2:'SourceGraphic', operator:logo ? 'over' : 'atop', result:'colorBase'});
    add('feComposite', {in:'lift', in2:'colorBase', operator:logo ? 'over' : 'atop'});
    svg.append(filter);
    (scope === document ? document.body || document.documentElement : scope).append(svg);
  }

  // Customer logo walls name each file by brand only ("netflix.svg", alt
  // "Netflix"). A row of three or more SVG images, bare or each alone in a
  // wrapper, with at least two wide wordmarks among them, is that wall. Rows
  // of square glyphs (emoji, status dots), raster cutouts and lone images do
  // not qualify. Only the first 12 items are read, so long rows stay cheap.
  const svgImage = node => node?.localName === "img" && /\.svg(?:[?#]|$)/i.test(node.currentSrc || node.src);
  function inLogoWall(img) {
    if (!svgImage(img)) return false;
    for (const item of [img, img.parentElement]) {
      if (!(item && parentOf(item)) || (item !== img && item.childElementCount !== 1)) continue;
      let peers = 0, wide = 0, child = parentOf(item).firstElementChild;
      for (let read = 0; child && read < 12; child = child.nextElementSibling, read++) {
        const peer = child.localName === "img" ? child : child.childElementCount === 1 ? firstChildOf(child) : null;
        if (!svgImage(peer)) continue;
        peers++;
        const rect = peer.getBoundingClientRect();
        if (rect.height > 0 && rect.width >= 2 * rect.height) wide++;
        if (peers >= 3 && wide >= 2) return true;
      }
    }
    return false;
  }

  const inlineLogoSamples = new Map();

  function logoSample(img, source) {
    if (logoBudgetHref !== location.href) {
      logoBudgetHref = location.href;
      logoBudget = 80;
      inlineLogoSamples.clear();
    }
    const reusable = source.length <= 16384 && /^data:image\/(png|jpeg|webp);base64,/i.test(source);
    if (reusable && inlineLogoSamples.has(source)) return inlineLogoSamples.get(source);
    if (logoBudget <= 0 || !img.naturalWidth || !img.naturalHeight) return;
    logoBudget--;
    // Keep the aspect ratio and enough resolution that thin lettering survives.
    const scale = Math.min(1, 96 / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * scale)), h = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w; canvas.height = h;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    context.drawImage(img, 0, 0, w, h);
    const data = context.getImageData(0, 0, w, h).data;
    let clear = 0, solid = 0, light = 0, colorful = 0, muted = 0, black = 0;
    for (let i = 0; i < data.length; i += 4) {
      const alpha = data[i + 3];
      if (alpha < 16) { clear++; continue; }
      if (alpha < 128) continue;
      solid++;
      const max = Math.max(data[i], data[i + 1], data[i + 2]), min = Math.min(data[i], data[i + 1], data[i + 2]);
      if (max > 110 && (min > 90 || max > 200 ||
          colorsApi().luminance({r: data[i], g: data[i+1], b: data[i+2]}) >= .1)) light++;
      if (max - min > 60) colorful++;
      if (max <= 175 && min < 90) muted++;
      if (max < 110 && colorsApi().luminance({r: data[i], g: data[i+1], b: data[i+2]}) < .04) black++;
    }
    const total = w * h;
    const sample = { clear, solid, light, colorful, muted, black, total };
    if (reusable) inlineLogoSamples.set(source, sample);
    return sample;
  }

  // Sample at most 96 pixels per side when permitted. Cross-origin logos use
  // the same paint-only mask, without another request or a canvas read bypass.
  function likelyGlyph(img, ctx) {
    if (img.width > 120 || img.height > 96 || img.width < 10 || img.height < 10) return false;
    const url = img.currentSrc || img.src;
    const path = url.startsWith("data:") ? "" : url.split(/[?#]/, 1)[0];
    const label = `${img.alt} ${img.className} ${img.parentElement?.className} ${path.slice(-90)}`;
    if (/avatar|emoji|profile|portrait|flag|badge|photo|swatch|thumbnail|userpic/i.test(label) || /\p{Extended_Pictographic}/u.test(img.alt)) return false;
    const action = img.closest('a,button,[role="button"]');
    if (action && ctx.style(action).filter !== "none") return false;
    if (/(?:^|[\W_])(?:icons?|ico|picto|checkmark|check|arrow|menu|search|burger|phone|download|settings)(?:[\W_]|$)/i.test(label)) return true;
    if (/icon(?:img)?(?:$|[\s_-])/i.test(label)) return true;
    if (!action) return false;
    if (img.width <= 32 && img.height <= 32) return !!textOf(action).trim() || /\.(?:svg|png)$/i.test(path);
    return !img.alt && img.parentElement === action && /\.(?:svg|png)$/i.test(path) &&
      (childCountOf(action) === 1 || childCountOf(action) === 2 && img.width === img.height && textOf(action).trim().length <= 160);
  }

  function checkLogo(img, ctx) {
    logoSeen.set(img, img.complete ? img.currentSrc || img.src : "");
    // Studio wordmarks may be named only by their site's semantic data label.
    const labelledLogo = img.matches('[data-tt$="logo" i], [data-tt$="wordmark" i]');
    const productMedia = isProductMedia(img);
    const namedLogo = !productMedia && (labelledLogo || namedWordmark(img) || homeArtwork(img));
    // A wall logo needs readable pixels as proof; it never takes the
    // cross-origin fallback that named logos use.
    const wallLogo = !namedLogo && !productMedia && inLogoWall(img);
    // Pixel shape is supporting evidence, never permission to alter a photo.
    // Dark transparent product cutouts can look exactly like sparse black ink.
    const controlGlyph = !namedLogo && !wallLogo && !productMedia && isLabelledControlGlyph(img, ctx.style(img));
    const rowIcon = controlGlyph || (!namedLogo && !wallLogo && !productMedia && isLabelledRowIcon(img, ctx.style(img), img.currentSrc || img.src));
    const glyph = !namedLogo && !wallLogo && !productMedia && !controlGlyph && likelyGlyph(img, ctx) &&
      (img.hasAttribute(LOGO) || img.hasAttribute(LOGO_INK) || ctx.style(img).filter === "none");
    if (productMedia || (!namedLogo && !wallLogo && !rowIcon && !glyph && !isControlAsset(img, ctx.style(img), img.currentSrc || img.src))) {
      logoChecked.delete(img);
      img.removeAttribute(LOGO); img.removeAttribute(LOGO_INK); return;
    }
    const logoBackdrop = backdropOf(img, ctx);
    const onPattern = namedLogo && logoBackdrop.darkenedBase && wordmarkToken.test(`${img.alt} ${img.className}`);
    if (logoBackdrop.image ? !onPattern : staysLight(logoBackdrop)) {
      logoChecked.delete(img);
      img.removeAttribute(LOGO);
      img.removeAttribute(LOGO_INK);
      return;
    }
    if (!img.complete) return;
    const source = img.currentSrc || img.src;
    if (logoChecked.get(img) === source) return;
    if (logoChecked.has(img)) { img.removeAttribute(LOGO); img.removeAttribute(LOGO_INK); }
    logoChecked.set(img, source);
    if (onPattern || namedLogo && svgImage(img) && img.width >= 7 * img.height && img.height >= 10) {
      ensureInkFilter(img.getRootNode(), "logo");
      img.setAttribute(LOGO_INK, "");
      return;
    }
    try {
      const sample = logoSample(img, source);
      if (!sample) return;
      const { clear, solid, light, colorful, total } = sample;
      // Wall logos are wholly dark, colorless marks on transparency. Dense
      // marks (filled badges such as CapCut or M&M's) flip with the rest.
      if (wallLogo) {
        if (clear / total > 0.1 && solid / total > 0.02 && light / solid < 0.2 && colorful === 0) img.setAttribute(LOGO, "");
        return;
      }
      if (glyph && clear / total > .1 && solid && light / solid < .15 && colorful === 0 && !labelledLogo) {
        img.setAttribute(LOGO, "");
      } else if (namedLogo && clear / total > .1 && solid && light / solid < .2 && colorful === 0 &&
          ((img.width <= 48 && img.height <= 48 && wordmarkToken.test(source) && !!img.closest('a,button')) ||
           (Math.max(img.width, img.height) >= 2 * Math.min(img.width, img.height) && (solid / total < .02 || img.height > img.width)))) {
        img.setAttribute(LOGO, "");
      } else if (namedLogo && clear / total > .65 && solid && light / solid < .7 && solid / total <= .06 && img.width >= 3 * img.height) {
        ensureInkFilter(img.getRootNode(), "logo");
        img.setAttribute(LOGO_INK, "");
      } else if (clear / total > 0.3 && solid / total > 0.02) {
        // A filled app icon can have transparent rounded corners and a dark
        // face. Inverting its whole bitmap turns that face white. Reserve
        // inversion for sparse ink, not filled badges of any aspect ratio.
        const sparseInk = solid / total < (rowIcon || glyph ? 0.75 : 0.4);
        // Explicitly labelled brand assets keep their original color pixels.
        if (!labelledLogo && sparseInk && light / solid < 0.2 && colorful === 0) img.setAttribute(LOGO, "");
        else if ((namedLogo || glyph && sparseInk) && (light / solid < 0.7 || namedLogo && sparseInk && sample.muted / solid > .5)) { ensureInkFilter(img.getRootNode(), "logo"); img.setAttribute(LOGO_INK, ""); }
      }
    } catch {
      // No extra request or canvas security bypass. Only assets explicitly
      // named as logos qualify; ordinary photos and mail attachments do not.
      if (namedLogo || (controlGlyph && svgImage(img)) || (glyph && !rowIcon && img.width <= 48 && img.height <= 48 && !img.style.getPropertyValue("--oln-sprite-ink"))) { ensureInkFilter(img.getRootNode(), "logo"); img.setAttribute(LOGO_INK, ""); }
    }
  }

  function overridesIntact(element, signature = applied.get(element)) {
    if (signature === undefined) return true;
    const paint = rulePaint.get(element);
    if (paint) return paint.signature === signature && element.getAttribute(MARK) === paint.mark &&
      element.getAttribute(RULE_PAINT) === paint.token && paint.shadow === (element.getRootNode() !== document);
    const keys = (element.getAttribute(MARK) || "").split(" ").filter(Boolean);
    return keys.map(key => `${key}=${ownStyle(element).getPropertyValue(`--oln-${key}`)}`).join(";") === signature;
  }

  const signatureOf = (found) => Object.keys(found).map((key) => `${key}=${found[key]}`).join(";");

  function unchanged(element, found) {
    const signature = signatureOf(found);
    return (applied.get(element) || "") === signature && overridesIntact(element, signature);
  }

  let attributeStyles = null;
  let pageBlocksStyles = false;
  let stylePolicyReports = null;
  const notePolicyViolation = (violation) => {
    if (violation && violation.disposition === "enforce" && /^style-src/.test(violation.effectiveDirective || violation.violatedDirective || "")) pageBlocksStyles = true;
  };
  const watchStylePolicy = () => {
    if (stylePolicyReports) return;
    if (typeof ReportingObserver === "function") {
      stylePolicyReports = new ReportingObserver(reports => { for (const report of reports) notePolicyViolation(report.body); }, { types: ["csp-violation"], buffered: true });
      stylePolicyReports.observe();
    } else {
      stylePolicyReports = true;
      document.addEventListener("securitypolicyviolation", notePolicyViolation, true);
    }
  };
  const attributeStylesApply = () => {
    if (stylePolicyReports?.takeRecords) for (const report of stylePolicyReports.takeRecords()) notePolicyViolation(report.body);
    if (pageBlocksStyles) return false;
    if (attributeStyles === null) {
      const probe = document.createElement("div");
      probe.setAttribute("style", "--oln-probe: 1");
      attributeStyles = probe.style.getPropertyValue("--oln-probe").trim() === "1";
      if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => { attributeStyles = null; }, { once: true });
    }
    return attributeStyles;
  };
  const styleViews = new Map();
  function ownStyle(element) {
    if (pageBlocksStyles || attributeStyles === false) return styleOf(element);
    const text = element.getAttribute("style") || "";
    if (text.length > 1024) return styleOf(element);
    let view = styleViews.get(text);
    if (!view) {
      if (styleViews.size >= 4096) styleViews.clear();
      view = document.createElement("div").style;
      view.cssText = text;
      styleViews.set(text, view);
    }
    return view;
  }
  let inlineDraft = null;
  // RULE: page elements get inline values as style attribute text, never through element.style, which keeps each edited element slower to paint in every later frame.
  function writeInline(element, changes) {
    if (!changes.size) return;
    if (!attributeStylesApply()) {
      for (const [name, value] of changes) if (value === null) styleOf(element).removeProperty(name); else styleOf(element).setProperty(name, value);
      return;
    }
    const draft = (inlineDraft ||= document.createElement("div")).style;
    const before = element.getAttribute("style");
    draft.cssText = before || "";
    for (const [name, value] of changes) if (value === null) draft.removeProperty(name); else draft.setProperty(name, value);
    const text = draft.cssText;
    if (text !== (before || "")) element.setAttribute("style", text);
  }

  function noteLostPaint(node, previous = node) {
    const frame = document.timeline?.currentTime ?? null;
    if (missingPaint.get(previous) === frame) rulePaint.set(node, null);
    else missingPaint.set(node, frame);
  }

  function paintWithoutInlineStyle(element, found, signature, keys) {
    const shadow = element.getRootNode() !== document;
    const sheet = shadow ? shadowSheet : themeLayer();
    if (!sheet || !keys.length || signature.length > 4096) return null;
    let rules = paintRules.get(sheet);
    if (!rules) paintRules.set(sheet, rules = new Map());
    if (rules.has(signature)) return rules.get(signature);
    if (rules.size >= 128) return null;
    const token = String(rules.size);
    try {
      const index = sheet.insertRule(`[${RULE_PAINT}="${token}"] {}`, sheet.cssRules.length);
      const style = sheet.cssRules[index].style;
      for (const key of keys) style.setProperty(`--oln-${key}`, String(found[key]), "important");
      const paint = { token, signature, mark: keys.join(" "), shadow };
      rules.set(signature, paint);
      return paint;
    } catch { return null; }
  }

  function write(element, found, same = unchanged(element, found)) {
    if (element.matches(NON_RENDERED)) return;
    classSnapshots.set(element, element.getAttribute('class'));
    inlineStyles.set(element, inlineSignature(element));
    element.removeAttribute(SHARED_BG);
    if (same) return;
    restyleWrites?.add(element);
    const keys = Object.keys(found);
    const signature = signatureOf(found);
    if (rulePaint.has(element)) {
      const paint = paintWithoutInlineStyle(element, found, signature, keys);
      rulePaint.set(element, paint);
      if (paint) {
        if (element.getAttribute(RULE_PAINT) !== paint.token) element.setAttribute(RULE_PAINT, paint.token);
        if (element.getAttribute(MARK) !== paint.mark) element.setAttribute(MARK, paint.mark);
      } else {
        element.removeAttribute(RULE_PAINT);
        element.removeAttribute(MARK);
      }
      applied.set(element, paint ? signature : "");
      return;
    }
    // Most updates change one paint value. Avoid dozens of native CSSOM calls
    // for absent properties and unchanged ink. Retain the previous applied
    // keys even when a framework removes our marker or replaces style entirely.
    const previous = new Set((element.getAttribute(MARK) || "").split(" "));
    for (const part of (applied.get(element) || "").split(";")) {
      const end = part.indexOf("=");
      if (end > 0) previous.add(part.slice(0, end));
    }
    const changes = new Map();
    for (const key of previous) if (PROPS.includes(key) && !(key in found)) changes.set(`--oln-${key}`, null);
    for (const key of keys) {
      const name = `--oln-${key}`;
      if (ownStyle(element).getPropertyValue(name) !== String(found[key]) || ownStyle(element).getPropertyPriority(name))
        changes.set(name, String(found[key]));
    }
    writeInline(element, changes);
    if (keys.length) {
      const mark = keys.join(" ");
      if (element.getAttribute(MARK) !== mark) element.setAttribute(MARK, mark);
      if (element.assignedSlot) slottedMarked.add(element);
    } else if (element.hasAttribute(MARK)) element.removeAttribute(MARK);
    applied.set(element, signature);
  }

  function visit(element, list, seen) {
    if (seen.has(element)) return;
    seen.add(element);
    list.push(element);
    const root = shadowOf(element);
    if (root) {
      unresolvedShadowHosts.delete(element);
      adoptShadowRoot(root);
      walkChildren(root, list, seen);
    } else if (element.localName.includes("-")) {
      unresolvedShadowHosts.add(element);
      scheduleShadowDiscovery();
    }
  }

  // Experimental: closed roots are read through the extension-only API, so the
  // page's own functions stay native and its roots stay closed. Only custom
  // elements are asked (challenge widgets such as Turnstile lock plain <div>s),
  // and roots that hold a verification frame are never touched.
  function shadowOf(element) {
    if (element.shadowRoot) return element.shadowRoot;
    if (!settings.openClosedShadows || !element.localName.includes("-")) return null;
    let root = null;
    // Firefox exposes the root on the element; Chrome through its dom API.
    try { root = "openOrClosedShadowRoot" in element ? element.openOrClosedShadowRoot : domApi?.openOrClosedShadowRoot(element); } catch {}
    if (!root) return null;
    if (element.matches(BOT_CHECK) || root.querySelector(BOT_CHECK)) return null;
    for (const frame of root.querySelectorAll("iframe")) if (BOT_CHECK_URL.test(frameUrl(frame.src))) return null;
    return root;
  }

  function startShadowDiscoveryWalk() {
    parsedShadowCursor = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_ELEMENT, {
      acceptNode: node => node.matches(PRESERVE) || isExternalOverlay(node) || isMedia(node) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT
    });
    scheduleShadowDiscovery();
  }

  function scheduleShadowDiscovery() {
    if (!observer || document.hidden || (!unresolvedShadowHosts.size && !parsedShadowCursor) || shadowDiscoveryFrame !== null) return;
    shadowDiscoveryFrame = requestAnimationFrame(() => {
      shadowDiscoveryFrame = null;
      if (!observer || document.hidden) return;
      const count = Math.min(unresolvedShadowHosts.size, 16);
      let discovered = false;
      for (let i = 0; i < count; i++) {
        const host = unresolvedShadowHosts.values().next().value;
        unresolvedShadowHosts.delete(host);
        if (!host.isConnected) continue;
        const root = shadowOf(host);
        if (root) { pendingTrees.add(host); discovered = true; }
        else unresolvedShadowHosts.add(host);
      }
      // Parsing can attach an open root to an ordinary host after its early
      // light-DOM scan. One cursor after DOMContentLoaded discovers these
      // roots without another synchronous full-page paint or retained array.
      for (let i = 0; parsedShadowCursor && i < 96; i++) {
        const host = parsedShadowCursor.nextNode();
        if (!host) { parsedShadowCursor = null; break; }
        if (host.shadowRoot && !shadowRoots.has(host.shadowRoot) && !preservesColor(host) && !isMedia(host)) {
          pendingTrees.add(host); discovered = true;
        }
      }
      if (discovered) schedule(true);
      scheduleShadowDiscovery();
    });
  }

  function collectMedia(node, list) {
    if (node.localName === "svg") { list.icons.add(node); return; }
    if (node.localName === "canvas" && node.width === node.height && node.width >= 72 && node.width <= 1024) { list.images.add(node); return; }
    const picture = node.localName === "picture";
    const image = picture ? node.querySelector("img") : node.localName === "img" ? node : null;
    if (image) list.images.add(image);
    const box = picture ? node : image?.parentElement?.localName === "picture" ? image.parentElement : image;
    const wrapper = box ? parentOf(box) : node;
    if (wrapper?.localName.includes("-") && wrapper.childElementCount === 1 &&
        wrapper.firstElementChild.matches("img, picture") && isMedia(wrapper)) list.images.add(wrapper);
  }

  function deferFeedCard(node) {
    if (!(node.localName === "article" || node.localName === "li") ||
        parentOf(node)?.childElementCount < 48 || childCountOf(node) < 2 ||
        node.getRootNode() !== document || applied.has(node) || deferredPaint.size >= MAX_DEFERRED_PAINT ||
        node.shadowRoot || !node.querySelector("img,svg") ||
        node.querySelector("input,textarea,select,dialog,iframe,video,canvas,[popover],[aria-live],[autofocus],[style*='fixed'],[style*='sticky']")) return false;
    const box = node.getBoundingClientRect();
    if (!box.width || box.height < 32 || box.height > innerHeight ||
        box.top <= innerHeight + Math.max(innerWidth, innerHeight) && box.bottom >= -Math.max(innerWidth, innerHeight)) return false;
    if (!observePaint(node)) return false;
    deferredPaint.add(node);
    return true;
  }

  function walkChildren(root, list, seen) {
    list.images ||= new Set();
    const guard = root.querySelector(BOT_CHECK) ? PRESERVE : COLOR_CONTROL;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT, {
      acceptNode: (node) => {
        if (node.matches(guard) || node.matches(NON_RENDERED) || isExternalOverlay(node)) return NodeFilter.FILTER_REJECT;
        if (deferHiddenBranch(node, list) || deferFeedCard(node)) return NodeFilter.FILTER_REJECT;
        if (!isMedia(node)) return NodeFilter.FILTER_ACCEPT;
        collectMedia(node, list);
        return NodeFilter.FILTER_REJECT;
      }
    });
    while (walker.nextNode()) visit(walker.currentNode, list, seen);
  }

  function collect(root, list, seen) {
    if (!(root instanceof Element) || !root.isConnected || seen.has(root) || preservesColor(root) || root.closest(NON_RENDERED)) return;
    if (deferHiddenBranch(root, list)) return;
    if (root.localName === "svg") { list.icons.add(root); return; }
    // Charts often draw in stages, adding shapes to an SVG that's already on the
    // page. Re-check the outermost SVG so late-added fills get darkened too.
    if (root instanceof SVGElement) {
      let svg = root.closest("svg");
      for (let up = svg?.parentElement?.closest("svg"); up; up = parentOf(up)?.closest("svg")) svg = up;
      if (svg) list.icons.add(svg);
      return;
    }
    if (isMedia(root)) { collectMedia(root, list); return; }
    if (root.closest(MEDIA_SELECTOR)) return;
    visit(root, list, seen);
    walkChildren(root, list, seen);
  }

  function deferHiddenBranch(root, list) {
    if (isMedia(root) || (root.childElementCount < 8 && !largeScopes.has(root)) || !applied.has(root) ||
        root.getRootNode() !== document || root.localName.includes('-') ||
        (!deferredPaint.has(root) && deferredPaint.size >= MAX_DEFERRED_PAINT) ||
        getComputedStyle(root).display !== 'none') return false;
    // Unlike an offscreen rectangle, display:none proves that descendants,
    // generated paint and positioned children cannot paint. Retain only a
    // complete previous paint: new nodes and replaced overrides stay eager.
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT, {
      acceptNode: node => {
        if (node.matches(COLOR_CONTROL)) return NodeFilter.FILTER_REJECT;
        if (node.matches(MEDIA_SELECTOR)) {
          // This entire branch is display:none. Its media cannot paint either;
          // geometry and icon correction run when the branch becomes visible.
          // Do not let hidden symbol banks force a page-wide transition flush.
          return NodeFilter.FILTER_REJECT;
        }
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    let node = root;
    do {
      if (node.localName.includes('-') || node.shadowRoot || !applied.has(node) || !overridesIntact(node) ||
          inlineStyles.get(node) !== inlineSignature(node)) return false;
    } while ((node = walker.nextNode()));
    if (!observePaint(root, true)) return false;
    deferredPaint.add(root);
    return true;
  }

  // Original page background decides between recoloring a light page and
  // only crushing the greys of a page that is already dark.
  function detectDarkPage() {
    const colors = colorsApi();
    pageColor = { r: 255, g: 255, b: 255, a: 1 };
    for (const node of [document.body, document.documentElement]) {
      if (!node) continue;
      // A site fade on the root (Chakra's body background transition) can
      // still be running from our own black. Its final keyframe is the page's
      // color; reading the current frame would call a light page dark.
      const fade = node.getAnimations?.().find(animation => animation.transitionProperty === "background-color");
      const target = fade?.effect?.getKeyframes?.().at(-1)?.backgroundColor;
      const background = colors.parseColor(target || getComputedStyle(node).backgroundColor);
      if (background && background.a >= 0.5) { pageColor = background; return colors.luminance(background) < 0.2; }
    }
    return false;
  }

  // A frame document with no background of its own is left see-through, so
  // its lightened text shows over whatever the embedding page paints behind
  // it. Measured with our root paint switched off; the host check below can
  // be repeated later without measuring again.
  let frameDocumentClear = false;
  function isTransparentFrame() {
    if (isTopFrame || !document.body) return false;
    frameDocumentClear = [document.documentElement, document.body].every((node) => {
      const style = getComputedStyle(node);
      const color = colorsApi().parseColor(style.backgroundColor);
      return (!color || color.a < 0.08) && style.backgroundImage === "none";
    });
    return frameDocumentClear && frameHostDark();
  }

  // Light surface guard for frames. The embedding page never recolors iframe
  // elements or media-named embed wrappers, so paint on them stays as
  // authored behind this document (Google Travel's price survey card). The
  // frame stays see-through only while that paint is clear or proven dark;
  // otherwise it gets the normal black canvas. Surfaces above the first
  // wrapper the embedding page does recolor are its own guard's job. A
  // cross-origin host cannot be read and keeps the frame see-through.
  function frameHostDark() {
    let node;
    try { node = window.frameElement; } catch { return true; }
    const colors = colorsApi();
    for (let depth = 0; node && depth < 8; depth++) {
      const style = node.ownerDocument.defaultView.getComputedStyle(node);
      if (!colors.provenDarkImage(style.backgroundImage)) return false;
      const color = colors.parseColor(style.backgroundColor);
      if (color && color.a >= 0.5) return colors.provenDarkColor(style.backgroundColor);
      const parent = parentOf(node) || node.getRootNode().host;
      if (!parent || !isMedia(parent)) return true;
      node = parent;
    }
    return true;
  }

  // A host's light card can arrive after this frame started (a class or
  // inline style set by the embedding page's script). Watch the surfaces the
  // embedding page never recolors; only their attribute changes recheck, at
  // most once per 120 ms so an animated inline style cannot force a style
  // read per mutation.
  let frameHostWatch = null, frameHostTimer = null;
  function watchFrameHost() {
    if (isTopFrame || frameHostWatch) return;
    let node;
    try { node = window.frameElement; } catch { return; }
    if (!node) return;
    frameHostWatch = new MutationObserver(() => {
      frameHostTimer ??= setTimeout(() => { frameHostTimer = null; recheckFrameHost(); }, 120);
    });
    for (let depth = 0; node && depth < 8; depth++) {
      frameHostWatch.observe(node, { attributes: true, attributeFilter: ["class", "style"] });
      node = parentOf(node) || node.getRootNode().host;
      if (!node || !isMedia(node)) break;
    }
    addEventListener("load", recheckFrameHost, { once: true });
  }

  function recheckFrameHost() {
    if (!active || !frameDocumentClear || !document.documentElement.matches("[data-oled-night-root], [data-oled-night-light-invert]")) return;
    try { document.documentElement.toggleAttribute("data-oled-night-transparent-frame", frameHostDark()); } catch {}
  }

  function keepsNativePage(site) {
    return site === "deepen" && !darkPage;
  }

  function followPolarity(nowDark) {
    if (nowDark === null || nowDark === undefined || nowDark === darkPage) return false;
    const site = currentSiteMode();
    if (site === "recolor") return false;
    if (site !== "deepen") { enable(); return true; }
    darkPage = nowDark;
    if (keepsNativePage(site)) document.documentElement.setAttribute("data-oled-night-page", "none");
    else document.documentElement.removeAttribute("data-oled-night-page");
    syncSelection();
    return false;
  }

  function modeFor() {
    if (Settings.prefersNativeColors(hostname())) return "native";
    const appearance = resolvedAppearance(settings);
    const site = currentSiteMode();
    if (site === "recolor") return appearance;
    if (site === "deepen") return "crush";
    if (!darkPage) return appearance;
    return appearance === "oled" ? "crush" : "none";
  }

  // Ancestor batches already cover descendants, including open shadow roots.
  function covered(node, roots) {
    for (let parent = parentAcrossShadow(node); parent; parent = parentAcrossShadow(parent)) if (roots.has(parent)) return true;
    return false;
  }

  function* refreshElements(root, skipDescendants = null) {
    if (root instanceof Element) {
      if (root.matches(PRESERVE) || root.matches(NON_RENDERED) || isExternalOverlay(root)) return;
      if ((deferredPaint.has(root) || largeScopes.has(root)) && getComputedStyle(root).display === 'none') {
        if (observePaint(root, true)) deferredPaint.add(root);
        return;
      }
      yield root;
      if (isMedia(root) || skipDescendants?.(root)) return;
      const shadow = shadowOf(root);
      if (shadow) {
        unresolvedShadowHosts.delete(root);
        adoptShadowRoot(shadow);
        yield* refreshElements(shadow, skipDescendants);
      } else if (root.localName.includes('-')) {
        unresolvedShadowHosts.add(root);
        scheduleShadowDiscovery();
      }
    }
    for (let node = firstChildOf(root); node; node = node.nextElementSibling) yield* refreshElements(node, skipDescendants);
  }

  function* refreshParts(parts) {
    for (const part of parts) if (part.isConnected && !covered(part, parts)) yield* refreshElements(part);
  }

  function appendRefresh(batch, node) {
    if (isMedia(node)) collectMedia(node, batch);
    else batch.push(node);
  }

  function completeSubtrees(traversed, open) {
    const complete = new Set(traversed.filter(node => !open.has(node) && node !== document.documentElement && node !== document.body));
    return [...complete].filter(node => !complete.has(parentOf(node)) && (node.hasAttribute(MARK) || node.querySelector(`[${MARK}]`)));
  }

  function scheduleRefresh() {
    if (!observer || document.hidden || refreshFrame !== null || !refreshRoots.size) return;
    const run = (timestamp, deadline) => {
      refreshFrame = null;
      if (!observer || document.hidden) return;
      onMutations(observer.takeRecords());
      // A mutation flush can run in the same frame as this callback. Avoid a
      // second authored-style measurement before the browser has painted.
      const now = performance.now(), busy = (document.timeline && lastPaintFrame === timestamp) || now - pageUpdatedAt < 100;
      if (busy && now - (refreshWaitSince ??= now) < 1000) { scheduleRefresh(); return; }
      if (!busy) refreshWaitSince = null;
      const batch = []; batch.icons = new Set(); batch.images = new Set();
      let count = 0;
      const traversed = [], open = new Set();
      // Idle time is the budget. Each batch pays a fixed forced style recalc on
      // large documents, so tiny batches multiplied the total work: Wikipedia
      // spent about 8 s in 565 batches of 8 to 17 nodes after load.
      const budget = deadline && !deadline.didTimeout ? Math.max(6, Math.min(16, deadline.timeRemaining() - 2)) : 6;
      const bulk = [...refreshRoots.values()].some(state => state.bulk);
      const limit = bulk ? bulkBatchLimit : Math.max(24, Math.min(256, Math.round(refreshBatchLimit * budget / 6)));
      for (const [root, state] of refreshRoots) {
        if (!root.isConnected) { refreshRoots.delete(root); continue; }
        let last = null, finished = false;
        while (count < limit) {
          const next = state.cursor.next();
          if (next.done) {
            if (state.again) { state.cursor = refreshElements(root); state.again = false; }
            else if (state.parts.size) { state.cursor = refreshParts(state.parts); state.parts = new Set(); }
            else { refreshRoots.delete(root); endThemeSweep(root); }
            finished = true;
            break;
          }
          const node = next.value;
          if (!node.isConnected) continue;
          // Keep traversal bounded even when the follow-up pass skips paint.
          count++;
          last = node;
          if (state.fresh?.has(node)) continue;
          if (surfaceEpoch.get(node) === refreshEpoch && !childCountOf(node)) {
            const surface = originalSurface.get(node);
            if (surface?.color?.a === 1 && surface.mapped && surface.dark && !surface.retained && !node.matches(CONTROL)) continue;
          }
          traversed.push(node);
          appendRefresh(batch, node);
          if (state.again || state.parts.size) state.fresh.add(node);
        }
        if (!finished) for (let node = last; node; node = parentAcrossShadow(node)) open.add(node);
        if (count >= limit) break;
      }
      if (batch.length || batch.icons.size || batch.images.size) {
        const started = performance.now();
        processBatch(batch, [], batch, true, completeSubtrees(traversed, open));
        // Retained paint can wait for idle time. Adapt below the existing
        // 96-node cap so complex CSS does not consume an entire input frame.
        const elapsed = performance.now() - started;
        if (bulk) bulkBatchLimit = Math.max(64, Math.min(4096, Math.round(elapsed < 100 ? count * 2 : elapsed > 200 ? count / 2 : count)));
        else refreshBatchLimit = Math.max(8, Math.min(96, Math.round(count * 6 / Math.max(1, elapsed))));
        observer.takeRecords();
        recentBackgroundWrites.clear(); recentSharedBackgrounds.clear();
      }
      if (!refreshRoots.size) refreshWaitSince = null;
      scheduleRefresh();
    };
    refreshIdle = typeof requestIdleCallback === 'function';
    refreshFrame = refreshIdle ? requestIdleCallback(deadline => run(document.timeline?.currentTime, deadline), {timeout:100}) : requestAnimationFrame(run);
  }

  const themeSwitched = new WeakSet(), themeSweeps = new Map();
  let themeSweepListening = false;
  const sweepRange = () => [scrollY - innerHeight / 2, scrollY + innerHeight * 2];

  function sweepInto(root, add, rest) {
    const [top, bottom] = sweepRange(), y = scrollY, margin = innerHeight, far = new Set();
    for (const node of refreshElements(root, node => far.has(node))) {
      const rect = node.getBoundingClientRect();
      if (!rect.width && !rect.height) continue;
      const entry = [rect.top + y, rect.bottom + y, node];
      if (entry[1] >= top && entry[0] <= bottom) { add(node); continue; }
      if (entry[1] < top - margin || entry[0] > bottom + margin) { far.add(node); entry.push(true); }
      rest.push(entry);
    }
  }

  function startThemeSweep(root, add) {
    const rest = [];
    sweepInto(root, add, rest);
    if (rest.length) themeSweeps.set(root, rest); else themeSweeps.delete(root);
    if (themeSweeps.size && !themeSweepListening) { themeSweepListening = true; document.addEventListener("scroll", sweepTheme, { capture: true, passive: true }); }
  }

  function endThemeSweep(root) {
    themeSweeps.delete(root);
    if (!themeSweeps.size && themeSweepListening) { themeSweepListening = false; document.removeEventListener("scroll", sweepTheme, { capture: true }); }
  }

  function sweepTheme() {
    if (!observer) return;
    const [top, bottom] = sweepRange();
    const batch = []; batch.icons = new Set(); batch.images = new Set();
    for (const [root, entries] of themeSweeps) {
      if (!root.isConnected || ![...refreshRoots.keys()].some(owner => owner === root || owner.contains(root))) { endThemeSweep(root); continue; }
      const rest = [];
      for (const entry of entries) {
        if (entry[1] < top || entry[0] > bottom) rest.push(entry);
        else if (entry[2].isConnected && entry[3]) sweepInto(entry[2], node => appendRefresh(batch, node), rest);
        else if (entry[2].isConnected) appendRefresh(batch, entry[2]);
      }
      if (rest.length) themeSweeps.set(root, rest); else endThemeSweep(root);
    }
    if (!batch.length && !batch.icons.size && !batch.images.size) return;
    onMutations(observer.takeRecords(), false);
    processBatch(batch, [], batch, true);
    observer.takeRecords();
    recentBackgroundWrites.clear(); recentSharedBackgrounds.clear();
  }

  function queueRefresh(root) {
    for (const [owner, state] of refreshRoots) {
      if (owner === root || owner.contains(root)) {
        // Finish the current traversal before revisiting already-read nodes.
        // Frequent sticky-header classes must not starve the end of the page.
        // The unread tail will already see this change. Remember its nodes
        // weakly so the follow-up pass only repaints what can still be stale.
        state.fresh = new WeakSet();
        refreshEpoch++;
        if (owner === root) { state.again = true; state.parts.clear(); }
        else if (!state.again) state.parts.add(root);
        scheduleRefresh(); return true;
      }
      if (root.contains(owner)) refreshRoots.delete(owner);
    }
    if (refreshRoots.size >= MAX_PENDING_OBSERVED_PAINT) return false;
    refreshEpoch++;
    refreshRoots.set(root, { cursor: refreshElements(root), again: false, parts: new Set(), fresh: null });
    scheduleRefresh();
    return true;
  }

  function process(trees, selves, eager = false) {
    // Schedule known large scopes before collecting their descendants. Walking
    // the entire article just to choose a small chunk was itself synchronous
    // navigation work, especially in Firefox. Explicit inserted/changed small
    // scopes remain eager even when a large ancestor also changed.
    const large = !eager && trees.filter(node => node.isConnected && largeScopes.has(node) && classSnapshots.has(node));
    if (large?.length && large.length + refreshRoots.size <= MAX_PENDING_OBSERVED_PAINT) {
      const roots = new Set(large), refresh = large.filter(node => !covered(node, roots));
      const head = []; head.icons = new Set(); head.images = new Set();
      const seen = new Set();
      const add = node => { if (!seen.has(node)) { seen.add(node); appendRefresh(head, node); } };
      for (const root of refresh) {
        // Several mutation deliveries can precede the same paint. The old
        // dark surface is still intact: do not measure its leading subtree
        // repeatedly in that frame. Explicit new content and changed controls
        // are processed separately below; the retained cursor still converges.
        const frame = document.timeline?.currentTime;
        if (frame != null && retainedHeadFrames.get(root) === frame) continue;
        if (frame != null) retainedHeadFrames.set(root, frame);
        let count = 0;
        // Retained sections already have readable dark paint. Recheck their
        // leading surface promptly, then yield ordinary descendants to the
        // bounded idle cursor. An eager 96-owner head could combine several
        // flyout updates into a >150 ms input frame. Actual new content and
        // native fields/selected states below still receive immediate repair.
        for (const node of refreshElements(root)) { add(node); if (++count === 32) break; }
        for (const node of root.querySelectorAll('input, select, textarea, [aria-selected="true"], [aria-checked="true"], [aria-pressed="true"]'))
          if (!preservesColor(node)) add(node);
        if (themeSwitched.has(root)) { themeSwitched.delete(root); startThemeSweep(root, add); }
      }
      for (const root of refresh) queueRefresh(root);
      process(trees.filter(node => !roots.has(node)), selves, eager);
      if (head.length || head.icons.size || head.images.size) processBatch(head, [], head, true);
      return;
    }
    const roots = new Set(trees.filter(node => node.isConnected));
    trees = [...roots].filter(node => !covered(node, roots));
    selves = [...new Set(selves)].filter(node => node.isConnected && !roots.has(node) && !covered(node, roots));
    const list = [];
    list.icons = new Set();
    list.images = new Set();
    const seen = new Set();
    for (const node of trees) collect(node, list, seen);
    if(list.length > 512) {
      const sizes = new Map();
      for(let i=list.length-1;i>=0;i--) {
        const node=list[i], size=(sizes.get(node)||1);
        const parent=parentAcrossShadow(node);if(parent) sizes.set(parent,(sizes.get(parent)||1)+size);
      }
      // A delivery may insert many small sibling roots under a previously
      // scanned parent. Include those uncollected common parents as well.
      for (const [node, size] of sizes) if (size>512)
        for (let ancestor = node; ancestor && !largeScopes.has(ancestor); ancestor = parentAcrossShadow(ancestor)) {
          largeScopes.add(ancestor);
          // Parser hydration can grow a layout after its first small scan.
          // Retire its unnecessary inherited ink now, without collecting or
          // repainting unrelated siblings. Otherwise every later native-style
          // read on this ancestor restyles the entire newly large section.
          if (!seen.has(ancestor) && !selves.includes(ancestor)) selves.push(ancestor);
        }
    }
    for (const node of selves) {
      if (!seen.has(node) && node.isConnected && !isMedia(node) && !node.closest(MEDIA_SELECTOR) && !preservesColor(node)) { seen.add(node); list.push(node); }
    }
    if (!list.length && !list.icons.size && !list.images.size) return;
    processBatch(list, trees, selves);
  }

  // Skip empty generated-paint reads only when the complete, small authored
  // scope proves there are no before/after selectors. Re-scan each batch:
  // insertRule and adoptedStyleSheets can change without a DOM mutation.
  // Unreadable, imported, large and slotted scopes retain the conservative path.
  function hasAuthoredRules(root, feature) {
    let count = 0;
    const selectors = [];
    const inspect = rules => {
      if (rules.length > 256 - count) return true;
      for (const rule of rules) {
        if (++count > 256 || rule.type === 3) return true;
        if (feature === "viewport" && (rule.type === 7 || (rule.style && Array.from(rule.style).some(property =>
          /^(?:position|transform|translate|rotate|scale|margin(?:-.+)?|float|animation(?:-.+)?|text-indent)$/.test(property) ||
          (property === "display" && rule.style.display === "contents"))))) return true;
        if (feature === "generated") {
          if (/:before\b|:after\b/i.test(rule.selectorText || "")) return true;
        } else if (rule.style?.getPropertyValue("transition-duration") || rule.style?.getPropertyValue("transition-delay") || rule.style?.getPropertyValue("transition")) {
          // An unrelated menu animation must not force a pre-measurement
          // computed-style pass on every streamed mail row. This remains a
          // per-batch CSSOM inspection; uncertain scopes stay conservative.
          const selector = rule.selectorText;
          if (!selector || /::part|::slotted/i.test(selector)) return true;
          selectors.push(selector.replace(/::?(?:before|after)\b/g, ""));
        }
        if (rule.cssRules && inspect(rule.cssRules)) return true;
      }
      return false;
    };
    try {
      const sheets = root === document ? [...document.styleSheets] :
        [...root.querySelectorAll('style, link[rel~="stylesheet"]')].map(node => node.sheet);
      sheets.push(...root.adoptedStyleSheets);
      // Count first across the complete scope. Gmail loads small module sheets
      // before its large theme sheet; inspecting those prefixes still wastes
      // work when the complete proof is already known to exceed the budget.
      let topLevelCount = 0;
      for (const sheet of sheets) {
        if (!sheet) return true;
        if (sheet === shadowSheet || sheet.ownerNode?.id?.startsWith("oled-night-")) continue;
        // Loading already recorded this sheet as unreadable. Repeating a
        // SecurityError cannot strengthen a bounded proof, and is costly
        // across the retained refresh cursor in Firefox.
        if (sheetSnapshots.get(sheet.ownerNode)?.opaque?.sheet === sheet) return true;
        topLevelCount += sheet.cssRules.length;
        if (topLevelCount > 256) return true;
      }
      for (const sheet of sheets) {
        if (!sheet) return true; // An authored sheet is still loading.
        if (sheet === shadowSheet || sheet.ownerNode?.id?.startsWith("oled-night-")) continue;
        if (inspect(sheet.cssRules)) return true;
      }
      return feature === "generated" ? false : selectors.join(",");
    } catch { return true; }
  }

  // This deliberately accepts only a complete, small, simple authored scope.
  // Conditional/imported/unreadable sheets, generated content, selector state
  // and descendant rules keep native measurement. A fingerprint invalidates
  // older snapshots even for CSSOM edits that have no DOM mutation.
  function simplePaintScope() {
    const uncertain = () => {
      if (compiledPaintScope?.dynamicToken) {
        document.getElementById('oled-night-row-paint')?.remove();
        delete compiledPaintScope.dynamicToken;
        sharedBackgroundScope = null;
      }
      return null;
    };
    const authored = [], fingerprint = [];
    const rules = [], sheetRules = [];
    let count = 0, length = 0, mayAnimate = false, movingPaint = false;
    try {
      for (const sheet of [...document.styleSheets, ...document.adoptedStyleSheets]) {
        if (sheet === shadowSheet || sheet.ownerNode?.id?.startsWith("oled-night-")) continue;
        if (!sheet || sheet.disabled || sheet.media?.length) return uncertain();
        if (sheetSnapshots.get(sheet.ownerNode)?.opaque?.sheet === sheet) return uncertain();
        const nativeRules = sheet.cssRules;
        count += nativeRules.length;
        if (count > 256) return uncertain();
        sheetRules.push(nativeRules);
      }
      count = 0;
      for (const nativeRules of sheetRules) {
        for (const rule of nativeRules) {
          if (++count > 256 || rule.type !== 1 || rule.cssRules?.length) return uncertain();
          const text = rule.cssText;
          length += text.length;
          if (length > 32768) return uncertain();
          fingerprint.push(text);
          authored.push(rule);
        }
      }
      const key = fingerprint.join("\n");
      if (key === simpleScopeFingerprint && compiledPaintScope) return compiledPaintScope;
      for (const rule of authored) {
          const selectors = rule.selectorText?.split(",").map(selector => selector.trim());
          if (!selectors?.every(selector => /^(?:[a-z][\w-]*|\*)?(?:\.[\w-]+)*$/i.test(selector))) return uncertain();
          const properties = Array.from(rule.style);
          for (const property of properties) {
            if (/^(?:transition|animation)(?:-|$)/.test(property)) mayAnimate = true;
            if (/^(?:position|transform|translate|rotate|scale|margin(?:-.+)?|float|animation(?:-.+)?|text-indent)$/.test(property) ||
                (property === "display" && rule.style.display === "contents")) movingPaint = true;
          }
          const backgroundOnly = properties.every(property => property === 'background-color' ||
            (property.startsWith('background-') && (rule.style.getPropertyValue(property) === 'initial' ||
              rule.style.getPropertyValue(property) === backgroundDefaults.get(property))) ||
            (property === 'background-image' && rule.style.backgroundImage === 'none'));
          const background = colorsApi().parseColor(rule.style.backgroundColor);
          for (const selector of selectors) {
            const classes = selector.match(/\.[\w-]+/g) || [];
            rules.push({selector,classes,backgroundOnly,background,
              ink:rule.style.color,inkColor:colorsApi().parseColor(rule.style.color),
              resetsInk:!!rule.style.getPropertyValue('all'),
              inkPriority:[rule.style.getPropertyPriority('color') === 'important' ? 1 : 0,0,classes.length,/^[a-z]/i.test(selector) ? 1 : 0],
              priority:[
              rule.style.getPropertyPriority('background-color') === 'important' ? 1 : 0,
              classes.length, /^[a-z]/i.test(selector) ? 1 : 0]});
          }
      }
      if (key !== simpleScopeFingerprint) { uncertain(); simpleScopeFingerprint = key; simpleScopeEpoch++; }
      // Temporary sheets can disappear before an offscreen row is revisited.
      // Reuse its ink proof only when the complete authored CSS is identical.
      // Keep four bounded fingerprints; snapshots retain only numeric IDs.
      let identity = simpleScopeIdentities.get(key);
      if (identity === undefined) {
        identity = ++simpleScopeIdentity;
        if (simpleScopeIdentities.size >= 4) simpleScopeIdentities.delete(simpleScopeIdentities.keys().next().value);
      } else simpleScopeIdentities.delete(key);
      simpleScopeIdentities.set(key, identity);
      // Cache only compiled strings/colors. Every call still checks the full
      // CSSOM fingerprint, including insertRule and adopted sheet changes.
      compiledPaintScope = { epoch: simpleScopeEpoch, identity, rules, mayAnimate, movingPaint };
      return compiledPaintScope;
    } catch { return uncertain(); }
  }

  function plainDocumentContext(node, cache = new Map()) {
    if (node.getRootNode() !== document) return false;
    const path = [];
    let safe = true;
    for (let parent = node; parent; parent = parentOf(parent)) {
      if (cache.has(parent)) { safe = cache.get(parent); break; }
      path.push(parent);
      if (parent.localName.includes('-') || parent.assignedSlot || parent.hasAttribute('part')) { safe = false; break; }
      // Closed ordinary hosts hide slot styles from document.styleSheets and
      // assignedSlot. Ask only whether a root exists; never inspect or style
      // an unknown root (including verification widgets). Cache this boolean
      // only for this delivery: attachShadow need not mutate the document.
      try {
        if ('openOrClosedShadowRoot' in parent) { if (parent.openOrClosedShadowRoot) { safe = false; break; } }
        else if (domApi?.openOrClosedShadowRoot) { if (domApi.openOrClosedShadowRoot(parent)) { safe = false; break; } }
        else { safe = false; break; }
      } catch { safe = false; break; }
    }
    for (const parent of path) cache.set(parent, safe);
    return safe;
  }

  // Find the nearest winning absolute ink in a complete simple scope. This
  // also covers a bold child inheriting an already-native span's ink. Stop
  // when an outside override hides that source, or native/unknown CSS wins.
  function hasNativeInkSource(node, ink, scope) {
    if (!scope || scope.mayAnimate || !ink) return false;
    for (; node; node = inheritanceParent(node)) {
      if (ownStyle(node).getPropertyValue('all')) return false;
      let color = null, priority = null, value = '';
      if (ownStyle(node).color) {
        value = ownStyle(node).color; color = colorsApi().parseColor(value);
        priority = [ownStyle(node).getPropertyPriority('color') === 'important' ? 1 : 0,1,0,0];
      }
      for (const rule of scope.rules) {
        if ((!rule.ink && !rule.resetsInk) || !node.matches(rule.selector)) continue;
        if (rule.resetsInk) return false;
        const higher = !priority || rule.inkPriority.some((part,index) =>
          part > priority[index] && rule.inkPriority.slice(0,index).every((before,i) => before === priority[i]));
        const equal = priority && rule.inkPriority.every((part,index) => part === priority[index]);
        if (higher || equal) { priority = rule.inkPriority; color = rule.inkColor; value = rule.ink; }
      }
      if (color) return ['r','g','b','a'].every(key => (color[key] ?? 1) === (ink[key] ?? 1));
      if (priority ? !/^(inherit|unset)$/i.test(value.trim()) :
          !/^(html|body|div|section|main|article|header|footer|nav|aside|ul|ol|li|p|span|b|strong|em|i|small|h[1-6])$/.test(node.localName)) return false;
    }
    return false;
  }

  function inheritsPlainInk(node, scope, contexts) {
    if (!scope || scope.mayAnimate || node.hasAttribute(MARK) || childCountOf(node) || ownStyle(node).length ||
        !/^(p|span|b|strong|em|i|small)$/.test(node.localName) || !plainDocumentContext(node, contexts) ||
        !parentOf(node)?.getAttribute(MARK)?.split(' ').includes('fg') || !overridesIntact(parentOf(node))) return false;
    if (scope.rules.some(rule => node.matches(rule.selector))) return false;
    // Complete document CSS, no matching rule and no hidden slot scope:
    // these ordinary text tags inherit ink. Native controls, explicit styles,
    // nested/conditional rules and unknown scopes still get measured.
    originalSurface.set(node, null);
    applied.set(node, '');
    inlineStyles.set(node, '');
    nativeInk.delete(node);
    textTiers.set(node, textTiers.get(parentOf(node)) ?? 1);
    return true;
  }

  function primeSharedBackgrounds(scope) {
    if (!scope || scope.mayAnimate) return;
    const mode = modeFor(), key = `${scope.epoch}:${mode}`;
    if (sharedBackgroundScope === key || !['oled', 'soft'].includes(mode)) return;
    const sheet = themeLayer();
    if (!sheet) return;
    const colors = colorsApi();
    const candidates = new Map();
    let simpleBackgrounds = true;
    for (const {background} of scope.rules) if (background) {
      if (background.a !== 1 || colors.chroma(background) >= .1 || colors.luminance(background) < .8) { simpleBackgrounds = false; break; }
      candidates.set(`${background.r},${background.g},${background.b}`, background);
      if (candidates.size > 2) { simpleBackgrounds = false; break; }
    }
    scope.inkCandidates = simpleBackgrounds ? candidates : new Map();
    const oldRows = document.getElementById('oled-night-row-paint');
    if (simpleBackgrounds && candidates.size) {
      scope.dynamicToken = `c${scope.epoch}`;
      const rows = oldRows || document.createElement('style'); rows.id = 'oled-night-row-paint';
      const on = `:is([${MARK}], #oled-night-color-priority#oled-night-color-priority#oled-night-color-priority#oled-night-color-priority):not([${MEASURE}], [${MEASURE}] *):not([${MEASURE_SELF}])`;
      rows.textContent = `@layer ${LAYER}{${scope.rules.filter(rule => rule.background).map(rule =>
        `${rule.selector}[${SHARED_BG}="${scope.dynamicToken}"][${MARK}~="bg"]${on}${rule.priority[0] ? ':is(*, #oled-night-important-bg-priority)' : ''}{background-color:${colors.mapBackground(rule.background, mode)} !important}`).join('\n')}}`;
      if (!oldRows) (document.head || document.documentElement).append(rows);
    } else oldRows?.remove();
    for (const {background} of scope.rules) {
      if (background?.a !== 1 || colors.chroma(background) >= .1 || colors.luminance(background) < .8) continue;
      const paint = colors.mapBackground(background, mode);
      if (sharedBackgrounds.has(paint) || sharedBackgrounds.size >= 128) continue;
      const token = String(sharedBackgrounds.size);
      const on = `:is([${MARK}], #oled-night-color-priority#oled-night-color-priority#oled-night-color-priority#oled-night-color-priority):not([${MEASURE}], [${MEASURE}] *):not([${MEASURE_SELF}])`;
      try {
        // Shared immutable declarations let the browser reuse matched paint.
        // Prime outside animation updates; never create rules in the fast path.
        sheet.insertRule(`[${SHARED_BG}="${token}"][${MARK}~="bg"]${on} { background-color: ${paint} !important; }`, sheet.cssRules.length);
        sharedBackgrounds.set(paint, token);
      } catch {} // CSSOM unavailable: retain ordinary inline paint.
    }
    sharedBackgroundScope = key;
  }

  function processBatch(list, trees, selves, ancestorMeasurement = false, subtreeRoots = null) {
    measuredElements += list.length + (list.icons?.size || 0) + (list.images?.size || 0);
    const arrivedSheets = [];
    for (const [link, pending] of unavailableSheets) {
      if (!link.isConnected) { unavailableSheets.delete(link); continue; }
      if (pending.applied || !pending.elements) continue;
      if (link.sheet) { arrivedSheets.push(pending); continue; }
      for (const node of list) pending.elements.add(node);
      for (const node of list.icons || []) pending.elements.add(node);
      for (const node of list.images || []) pending.elements.add(node);
      if (pending.elements.size > 4096) pending.elements = null;
    }
    // Ordinary already-styled buttons/menus need no scope analysis. Pay for
    // this proof only for repeated containers or unstyled text leaves.
    const mayReusePaint = list.some(node => paintContainers.has(node) ||
      (firstChildOf(node) && hasMoreChildren(parentOf(node), 31) && node.getRootNode() === document) ||
      (!node.hasAttribute(MARK) && /^(p|span|b|strong|em|i|small)$/.test(node.localName) &&
        parentOf(node)?.getAttribute(MARK)?.split(' ').includes('fg')));
    const paintScope = mayReusePaint ? simplePaintScope() : null;
    primeSharedBackgrounds(paintScope);
    const documentContexts = new Map();
    if (list.icons.size) deferDistantIcons(list.icons);
    const paintList = eagerPaintList(list, trees).filter(node => !inheritsPlainInk(node, paintScope, documentContexts));
    if (!paintList.length && !list.images.size && !list.icons.size) return;
    // Media readiness changes the local copy's underlay, not the authored
    // colors of every layout ancestor. Read its native inheritance chain,
    // without recomputing and rewriting those unrelated layout decisions.
    if (paintList.some(node => mediaCopyMeasurements.has(node))) ancestorMeasurement = true;
    for (const element of paintList) if (deferredPaint.has(element)) forgetDeferredPaint(element);
    const paintTrees = trees.filter(node => !deferredPaint.has(node));
    // Already-styled elements hide their original colors behind our overrides.
    // Read original colors with our overrides switched off (no paint happens in
    // between, so nothing flickers). A subtree switch restyles every descendant,
    // which is expensive on large pages, so when no re-read override is inherited
    // switch off just those elements. Inherited overrides (text, fill, stroke)
    // restyle their subtree either way, so they keep one switch per root.
    const measured = [], measuredSelf = [], measuredPseudo = [], calm = [], calmSelf = new Set();
    const retainedAncestors = new Map();
    const inheritanceRoots = [...paintList, ...list.icons];
    const marked = [...paintList, ...list.images].filter((element) => element.isConnected && element.hasAttribute(MARK));
    const markedSet = new Set(marked);
    const insideSubtreeRoot = element => !!subtreeRoots?.some(root => root === element || root.contains(element));
    const freshNonInheritedSurface = element => !!subtreeRoots && surfaceEpoch.get(element) === refreshEpoch &&
      originalSurface.has(element) && !INHERITED_KEYS.test(element.getAttribute(MARK) || "");
    let inheritsMappedInk = false;
    let foregroundOnly = true;
    if (!ancestorMeasurement) {
      // A shallow hover or mutation batch can inherit our mapped foreground
      // from an unchanged ancestor outside the batch. Measure that authored
      // inheritance chain too, or each pass can promote muted text to primary.
      const ancestors = new Set();
      for (const element of inheritanceRoots) {
        for (let parent = inheritanceParent(element); parent && !ancestors.has(parent); parent = inheritanceParent(parent)) {
          ancestors.add(parent);
          if (!markedSet.has(parent) && INHERITED_KEYS.test(parent.getAttribute(MARK) || "")) {
            inheritsMappedInk = true;
            if ((parent.getAttribute(MARK) || "").split(" ").some(key => key !== "fg" && INHERITED_KEYS.test(key))) {
              foregroundOnly = false;
              break;
            }
          }
        }
        if (!foregroundOnly) break;
      }
    }
    const includeAncestors = () => {
      const ancestors = new Set(), added = [];
      for (const element of inheritanceRoots) for (let parent = inheritanceParent(element); parent; parent = inheritanceParent(parent)) {
        if (ancestors.has(parent)) break;
        ancestors.add(parent);
        if (freshNonInheritedSurface(parent)) continue;
        const surface = originalSurface.get(parent);
        if ((surface?.retained || surface?.dark === false) && surface.color) retainedAncestors.set(parent, surface);
        originalSurface.delete(parent);
        if (parent.hasAttribute(MARK) && !markedSet.has(parent) && !insideSubtreeRoot(parent)) {
          measuredSelf.push(parent); calmSelf.add(parent); added.push(parent);
        }
      }
      return added;
    };
    // Form fields have (almost) no subtree, so their inherited overrides are cheap to switch.
    const deep = (element) => INHERITED_KEYS.test(element.getAttribute(MARK)) && !element.matches("input, textarea, select");
    if (ancestorMeasurement || (marked.length <= MANY_MARKED && !marked.some(deep))) {
      for (const element of marked) {
        if (insideSubtreeRoot(element)) continue;
        const keys = element.getAttribute(MARK);
        measuredSelf.push(element);
        if (PSEUDO_KEYS.test(keys)) measuredPseudo.push(element);
        if (!ancestorMeasurement && INHERITED_KEYS.test(keys)) calm.push(element); else calmSelf.add(element);
      }
      if (ancestorMeasurement) {
        // Measure the real authored inheritance chain without disabling the
        // overrides on unrelated siblings. The page keeps its previous dark
        // paint between chunks; each chunk reads current, rather than cached,
        // ancestor colors and backdrops, including across shadow boundaries.
        for (const root of subtreeRoots || []) if (root.isConnected) { measured.push(root); calm.push(root); }
        includeAncestors();
      }
    } else {
      // A shallow ancestor reread must never turn off every descendant's
      // overrides. A small click path can include the entire results layout.
      // Keep subtree switches for actual subtree work, and own-element
      // switches for ancestors whose hover/focus state needs rechecking.
      const roots = paintTrees.filter((node) => node instanceof Element && node.isConnected);
      for (const node of roots) if (node.hasAttribute(MARK) || node.querySelector(`[${MARK}]`)) measured.push(node);
      calm.push(...roots);
      for (const node of selves) {
        if (!node.hasAttribute(MARK)) continue;
        measuredSelf.push(node);
        if (PSEUDO_KEYS.test(node.getAttribute(MARK))) measuredPseudo.push(node);
        calmSelf.add(node);
      }
      // "[measure] *" cannot see into shadow trees, so switch those off at their top level too.
      for (const element of paintList) if (element.parentNode?.host) {
        calm.push(element);
        // A transparent shadow wrapper can contain styled controls. Outside
        // subtree guards do not cross this boundary; measure their native
        // paint too, or crush mode alternately removes and reapplies black.
        if (element.hasAttribute(MARK) || element.querySelector(`[${MARK}]`)) measured.push(element);
      }
    }
    for (const icon of list.icons) {
      if (!icon.isConnected) continue;
      calm.push(icon);
      if (icon.hasAttribute(MARK) || icon.querySelector(`[${MARK}]`)) measured.push(icon);
    }
    // Most streaming rows have no transitions. Adding/removing subtree-wide
    // transition guards still invalidates styles across those rows twice per
    // batch. Keep the guards only when this batch can actually animate; old
    // pseudo overrides retain the conservative path for generated transitions.
    const transitionScopes = new Map(), styles = new Map();
    const computedStyle = node => {
      let computed = styles.get(node);
      if (!computed) { computed = nativeStyle(node); styles.set(node, computed); }
      return computed;
    };
    const timedTransition = style => {
      const duration = style.transitionDuration, delay = style.transitionDelay;
      if (duration === "0s" && delay === "0s") return false;
      const durations = duration.split(","), delays = delay.split(",");
      return durations.some((duration, index) => Math.max(0, parseFloat(duration) || 0) + (parseFloat(delays[index % delays.length]) || 0) > 0);
    };
    const mayTransition = node => {
      // A complete authored scope with no transition declarations needs no
      // pre-measurement computed-style pass. Reinspect each batch for CSSOM
      // changes; inline transitions and native/cross-scope controls stay read.
      const root = node.getRootNode();
      const uncertain = node.assignedSlot || node.hasAttribute("part") || node.localName.includes("-") ||
        /^(q|input|button|select|textarea|progress|meter)$/.test(node.localName) ||
        ownStyle(node).transition || ownStyle(node).transitionDuration;
      if (!uncertain) {
        if (!transitionScopes.has(root)) transitionScopes.set(root, hasAuthoredRules(root, "transition"));
        const rules = transitionScopes.get(root);
        if (!rules) return false;
        if (typeof rules === "string") {
          try { if (!node.matches(rules)) return false; } catch {} // Unknown selectors retain the native read.
        }
      }
      return timedTransition(computedStyle(node));
    };
    const needsCalm = list.icons.size > 0 || [...paintList, ...list.images].some(node =>
      PSEUDO_KEYS.test(node.getAttribute(MARK) || "") || mayTransition(node));
    if (!needsCalm) { calm.length = 0; calmSelf.clear(); }
    const calmRoots = new Set(calm);
    const underCalm = node => {
      for (let ancestor = node; ancestor; ancestor = parentOf(ancestor)) if (calmRoots.has(ancestor)) return true;
      return false;
    };
    // Suppress paint transitions without canceling the page's layout motion.
    // Retain list timing/delays; commas inside cubic-bezier() are not separators.
    const motion = [];
    if (needsCalm) for (const node of new Set([...paintList, ...list.images])) {
      const style = computedStyle(node);
      if (!timedTransition(style)) {
        if (!PSEUDO_KEYS.test(node.getAttribute(MARK) || '')) calmSelf.delete(node);
        continue;
      }
      const split = value => value.split(/,(?![^()]*\))/).map(part => part.trim());
      const properties = split(style.transitionProperty), durations = split(style.transitionDuration);
      const easing = split(style.transitionTimingFunction), delays = split(style.transitionDelay);
      const retained = []; let colorTransition = false;
      properties.forEach((property, index) => {
        if (Math.max(0, parseFloat(durations[index % durations.length]) || 0) + (parseFloat(delays[index % delays.length]) || 0) <= 0) return;
        if (COLOR_TRANSITION.test(property)) colorTransition = true;
        const props = property === "all" ? ["opacity", "transform", "translate", "rotate", "scale", "height", "width", "max-height", "max-width", "min-height", "min-width", "top", "right", "bottom", "left", "grid-template-rows", "grid-template-columns", "clip-path"] : [property];
        for (const prop of props) if (prop !== "none" && !COLOR_TRANSITION.test(prop)) retained.push(`${prop} ${durations[index % durations.length]} ${easing[index % easing.length]} ${delays[index % delays.length]}`);
      });
      if (colorTransition && !underCalm(node)) calmSelf.add(node);
      else if (!PSEUDO_KEYS.test(node.getAttribute(MARK) || '')) calmSelf.delete(node);
      // A layout-only ancestor needs no color guard. Writing the inherited
      // motion variable there would invalidate its whole article subtree.
      if (retained.length && !rulePaint.has(node) && (calmSelf.has(node) || underCalm(node))) {
        motion.push([node, retained.join(", ")]);
      }
    }
    // Finish every transition read before setting guards. Interleaving these
    // writes with computed-style reads repeatedly flushes unrelated page CSS.
    for (const [node, transition] of motion) {
      writeInline(node, new Map([["--oln-motion", transition]]));
      node.setAttribute(MOTION, "");
    }
    // A page sheet missing at startup is now applied: read the page color it
    // sets before deciding this batch, so its later load event need not
    // restart the whole document. A flip is left to the next flush.
    // A batch that returned early above decided nothing; the next one does this.
    const ownPolarity = arrivedSheets.length > 0 && !batchPolarity;
    if (ownPolarity) batchPolarity = { dark: null };
    else if (arrivedSheets.length) batchPolarity.dark = null;
    for (const pending of arrivedSheets) pending.applied = true;
    const measuresPolarity = batchPolarity && batchPolarity.dark === null;
    if (measuresPolarity) {
      document.documentElement.setAttribute(MEASURE_ROOT, "");
      for (const node of [document.documentElement, document.body]) if (node && !measuredSelf.includes(node)) measuredSelf.push(node);
    }
    for (const node of calm) node.setAttribute(NOANIM, "");
    for (const node of calmSelf) node.setAttribute(NOANIM_SELF, "");
    for (const node of measured) node.setAttribute(MEASURE, "");
    for (const node of measuredSelf) node.setAttribute(MEASURE_SELF, "");
    // Slotted overrides answer from inside the component's sheet, where
    // neither the element switch nor "[measure] *" applies.
    for (const node of slottedMarked) {
      if (!node.isConnected) { slottedMarked.delete(node); continue; }
      if (measuredPseudo.includes(node)) continue;
      let switched = measuredSelf.includes(node);
      for (let parent = node; !switched && measured.length && parent; parent = parentOf(parent) || parent.getRootNode().host) switched = measured.includes(parent);
      if (switched) measuredPseudo.push(node);
    }
    for (const node of measuredPseudo) node.setAttribute(MEASURE_PSEUDO, "");
    if (measuresPolarity) {
      batchPolarity.dark = detectDarkPage();
      document.documentElement.toggleAttribute("data-oled-night-transparent-frame", isTransparentFrame());
      if (ownPolarity) {
        if (batchPolarity.dark !== darkPage) { polarityDirty = true; schedule(); }
        batchPolarity = null;
      }
    }
    const generatedScopes = new Map();
    const ctx = {
      mode: modeFor(),
      rememberInk: !!paintScope && !paintScope.mayAnimate,
      // Explicit "Deepen blacks only" keeps the user's native light content.
      recolorLightRegions: currentSiteMode() !== "deepen",
      pageColor,
      gmail: document.documentElement.getAttribute("data-oled-night-site") === "gmail",
      robinhood: document.documentElement.getAttribute("data-oled-night-site") === "robinhood",
      sofi: document.documentElement.getAttribute("data-oled-night-site") === "sofi",
      backdrop: new Map(),
      inkScopes: { sprite: new Set(), logo: new Set(), glyph: new Set() },
      retainedAncestors,
      media: new Map(),
      generated: element => {
        // Native quotes/controls and slotted content may use UA or another
        // scope's generated paint; never infer those from this scope's sheets.
        if (element.assignedSlot || element.hasAttribute('part') || element.localName.includes('-') || /^(q|input|button|select|textarea|progress|meter)$/.test(element.localName)) return true;
        const root = element.getRootNode();
        if (!generatedScopes.has(root)) generatedScopes.set(root, hasAuthoredRules(root, "generated"));
        return generatedScopes.get(root);
      },
      style: computedStyle
    };
    for (const node of [...list.icons, ...list.images])
      if (parentOf(node)?.localName.includes("-") && !ctx.style(node).display) awaitingSlot.add(node);
    if (inheritsMappedInk) {
      // Primary ink and independently owned native ink can stay local on a
      // light native backdrop. Switching a page wrapper's foreground for a
      // secondary-colored leaf would restyle every unrelated message twice.
      for (const element of inheritanceRoots) {
        const surface = originalSurface.get(element);
        if (surface?.dark === false && surface.color) retainedAncestors.set(element, surface);
        originalSurface.delete(element);
      }
      const colors = colorsApi();
      const inkScope = foregroundOnly ? paintScope || simplePaintScope() : null;
      const stableInk = foregroundOnly && inheritanceRoots.every(element => {
        const primary = textTiers.get(element) === 1;
        if (!primary && (!inkScope || inkScope.mayAnimate)) return false;
        if (ctx.generated(element)) return false;
        const ink = colors.parseColor(ctx.style(element).color), backdrop = backdropOf(element, ctx);
        if (!ink || backdrop.image || colors.luminance(backdrop.color) <= .5) return false;
        return (primary && colors.chroma(ink) < .1 && colors.luminance(ink) > .5) ||
          (plainDocumentContext(element, documentContexts) && hasNativeInkSource(element, ink, inkScope));
      });
      if (!stableInk) {
        for (const node of includeAncestors()) {
          node.setAttribute(NOANIM_SELF, "");
          node.setAttribute(MEASURE_SELF, "");
        }
        styles.clear();
        ctx.backdrop.clear();
      }
    }
    const decisions = paintList.map((element) => decide(element, ctx));
    settleShownHiddenPaint(paintList, trees);
    for (const root of trees) rememberHiddenPaint(root);
    const iconDecisions = [];
    for (const icon of list.icons) if (icon.isConnected) decideSvg(icon, ctx, iconDecisions);
    const recolor = ctx.mode === "oled" || ctx.mode === "soft";
    const imageDecisions = [];
    const logoCandidates = [], directImages = [];
    if (recolor || (ctx.mode === "crush" && ctx.recolorLightRegions)) {
      for (const img of list.images) {
        if (!img.isConnected) continue;
        const computed = ctx.style(img);
        // Automatic mode recolors light product tiles even on a native dark
        // page. Their photos must stop multiplying against the darkened tile
        // too; document polarity does not determine image visibility.
        const found = DARKENING_BLENDS.test(computed.mixBlendMode) ? { blend: "normal" } : {};
        const face = mediaFace(img);
        if (face) {
          imageDecisions.push([img, { bg: face }]);
          if (img.localName === "img") directImages.push(img);
          continue;
        }
        if (img.localName !== "img") { imageDecisions.push([img, found]); continue; }
        const rect = img.getBoundingClientRect();
        const opacity = Number(computed.opacity);
        const matte = smallImageMatte(img, rect, computed, ctx);
        const fadedAction = !matte && opacity >= .4 && opacity < .9 && img.width <= 48 && img.height <= 48 &&
          computed.filter === "none" && img.alt && img.closest('a, button, [role="button"]') &&
          !isProductMedia(img) && likelyGlyph(img, ctx) && !namedWordmark(img);
        if (matte) {
          if (matte === "seal")
            found.img = "radial-gradient(closest-side, #eef0f2 96%, transparent 100%)";
          else found.bg = "#e2e5e9";
        } else if (computed.maskImage?.startsWith("url(") && rect.width <= 64 && rect.height <= 64 && !isProductMedia(img)) {
          const behind = backdropOf(img.parentElement, ctx);
          const paint = !behind.image && !staysLight(behind) && colorsApi().mapIconPaint(colorsApi().parseColor(computed.backgroundColor));
          if (paint) found.bg = paint;
        } else if (computed.filter === "none" && (fadedAction || remoteRowGlyph(img, rect) ||
            rect.width <= 48 && rect.height <= 48 && img.crossOrigin === null && !img.alt && !isProductMedia(img) &&
            /^https?:/i.test(img.currentSrc) && !img.currentSrc.startsWith(location.origin + "/") &&
            likelyGlyph(img, ctx) && !isControlAsset(img, computed, img.currentSrc))) {
          const backdrop = backdropOf(img, ctx);
          const light = !backdrop.image && colorsApi().luminance(backdrop.color);
          if (!backdrop.image && !staysLight(backdrop) && (light > .5 || light < .08)) {
            found["sprite-ink"] = 'url("#oled-night-glyph-ink")';
            ctx.inkScopes.glyph.add(img.getRootNode());
          }
        } else if (isControlAsset(img, computed, img.currentSrc || img.src)) found["asset-icon"] = "1";
        if (img.alt?.trim() && rect.width >= 12 && rect.height >= 12 && rect.width <= 48 && rect.height <= 48 &&
            opacity >= 0.12 && opacity <= 0.35) {
          const backdrop = backdropOf(img, ctx);
          if (!backdrop.image && colorsApi().luminance(backdrop.color) > 0.65) found["faded-icon"] = "1";
        }
        imageDecisions.push([img, found]);
        const picture = img.parentElement?.localName === "picture" ? img.parentElement : null;
        if (picture && DARKENING_BLENDS.test(ctx.style(picture).mixBlendMode)) imageDecisions.push([picture, { blend: "normal" }]);
        if (matte || fadedAction && found["sprite-ink"]) directImages.push(img);
        else if (rect.width >= 12 && rect.height >= (rect.width >= 64 ? 8 : 12) &&
            (rect.width <= 420 && rect.height <= 160 || rect.height <= 240 && rect.width <= MAX_WORDMARK_WIDTH && namedWordmark(img))) logoCandidates.push(img);
        else logoSeen.set(img, img.complete ? img.currentSrc || img.src : "");
      }
    }
    for (const node of measured) node.removeAttribute(MEASURE);
    for (const node of measuredSelf) node.removeAttribute(MEASURE_SELF);
    for (const node of measuredPseudo) node.removeAttribute(MEASURE_PSEUDO);
    if (measuresPolarity) document.documentElement.removeAttribute(MEASURE_ROOT);
    const writes = [...paintList.map((element, index) => [element, decisions[index]]), ...iconDecisions, ...imageDecisions];
    // Elements about to gain, lose or change an override also skip transitions.
    const changed = new Set();
    for (const [element, found] of writes) {
      if (unchanged(element, found)) continue;
      changed.add(element);
      if (!needsCalm && !PSEUDO_KEYS.test(Object.keys(found).join(" "))) continue;
      if (!calmSelf.has(element) && !underCalm(element) &&
          !PSEUDO_KEYS.test(Object.keys(found).join(' '))) continue;
      if (calmSelf.has(element) || element.closest(`[${NOANIM}]`)) continue;
      const keys = `${element.getAttribute(MARK) || ""} ${Object.keys(found).join(" ")}`;
      if (INHERITED_KEYS.test(keys)) { calm.push(element); calmRoots.add(element); } else calmSelf.add(element);
      element.setAttribute(INHERITED_KEYS.test(keys) ? NOANIM : NOANIM_SELF, "");
    }
    for (const [element, found] of writes) write(element, found, !changed.has(element));
    // Register only repeated, fully styled container rows, never every leaf.
    for (const [node, found] of writes) if (firstChildOf(node) && hasMoreChildren(parentOf(node), 31) &&
      node.hasAttribute(MARK) && !rulePaint.has(node) && node.getRootNode() === document && !node.localName.includes("-")) {
      if (!paintContainers.has(node) && paintContainers.size < MAX_OBSERVED_PAINT) {
        paintContainers.add(node);
        observePaint(node);
      }
      if (paintContainers.has(node) && paintScope && !paintScope.mayAnimate && plainDocumentContext(node, documentContexts)) {
        const inkProof = new Set();
        // The same two bounded neutral ink proofs are useful before the first
        // animated selection, not only after it. Prime once while every leaf
        // is already freshly painted; never collect rows during interaction.
        if (!paintScope.inkCandidates) {
          const candidates = new Map(), colors = colorsApi();
          for (const {background} of paintScope.rules) if (background?.a === 1 &&
              colors.chroma(background) < .1 && colors.luminance(background) >= .8 && candidates.size < 2)
            candidates.set(`${background.r},${background.g},${background.b}`, background);
          paintScope.inkCandidates = candidates;
        }
        if (inlineStyles.get(node) === '') for (const [key, background] of paintScope.inkCandidates)
          if (backgroundInkCompatible(node, background)) inkProof.add(key);
        const source = originalSurface.get(node)?.color, colors = colorsApi();
        const declarative = !!paintScope.dynamicToken && inkProof.size === paintScope.inkCandidates.size && inkProof.size > 0 &&
          source?.a === 1 && colors.chroma(source) < .1 && colors.luminance(source) >= .8 && found.bg === colors.mapBackground(source, ctx.mode);
        const sharedToken = declarative ? paintScope.dynamicToken : undefined;
        if (declarative) {
          node.setAttribute(SHARED_BG, sharedToken);
          if (recentSharedBackgrounds.size < 2048) recentSharedBackgrounds.set(node, sharedToken);
        }
        containerPaint.set(node, {found: { ...found }, classes: node.getAttribute("class") || "", scopeEpoch: paintScope.epoch, scopeIdentity: paintScope.identity, inkProof, declarative, sharedToken});
      }
      else containerPaint.delete(node);
    }
    for (const [kind, scopes] of Object.entries(ctx.inkScopes)) for (const scope of scopes) ensureInkFilter(scope, kind);
    for (const img of directImages) {
      img.removeAttribute(LOGO);
      img.removeAttribute(LOGO_INK);
      logoChecked.delete(img);
      logoSeen.set(img, img.complete ? img.currentSrc || img.src : "");
    }
    for (const img of logoCandidates) checkLogo(img, ctx);
    // Commit the new colors with transitions still off, then restore them.
    const first = calm[0] || calmSelf.values().next().value;
    if (first) getComputedStyle(first).color;
    for (const node of calm) node.removeAttribute(NOANIM);
    for (const node of calmSelf) node.removeAttribute(NOANIM_SELF);
    for (const [node] of motion) { node.removeAttribute(MOTION); writeInline(node, new Map([["--oln-motion", null]])); }
    for (const node of paintList) {
      mediaCopyMeasurements.delete(node);
      if (typedFields.has(node)) textFieldPaint.set(node, textFieldSnapshot(node));
    }
    lastPaintFrame = document.timeline?.currentTime ?? null;
  }

  // Re-reads the page's original polarity with only the page background and
  // the root elements' own overrides switched off; everything else stays styled.
  function remeasurePolarity(full = schemeSensitive) {
    const root = document.documentElement, roots = [root, document.body].filter(Boolean);
    // A site can set an explicit light scheme after our first pass. A shallow
    // measurement still sees our forced dark scheme and mislabels its page dark.
    if (root.style.colorScheme.trim().toLowerCase() === "light") full = true;
    if (full) root.setAttribute(MEASURE, "");
    else { root.setAttribute(MEASURE_ROOT, ""); for (const node of roots) node.setAttribute(MEASURE_SELF, ""); }
    const dark = detectDarkPage();
    const transparent = isTransparentFrame();
    root.removeAttribute(MEASURE);
    root.removeAttribute(MEASURE_ROOT);
    for (const node of roots) node.removeAttribute(MEASURE_SELF);
    root.toggleAttribute("data-oled-night-transparent-frame", transparent);
    return dark;
  }

  function flush() {
    flushScheduled = false;
    flushMicrotask = false;
    flushHandle = null;
    if (!observer) { pendingTrees.clear(); pendingSelf.clear(); pendingFieldChecks.clear(); return; }
    // Capture handlers queue us before the site's own event handler. Include
    // its DOM writes even when our microtask precedes observer delivery.
    onMutations(observer.takeRecords(), false);
    if (pendingFieldChecks.size) checkTypedFields();
    if (polarityDirty) {
      polarityDirty = false;
      // Native light/dark() colors still need the full scheme switch. Ordinary
      // root changes share the batch's original-style read instead of forcing
      // two complete style recalculations before one paint.
      if (schemeSensitive || document.documentElement.style.colorScheme.trim().toLowerCase() === "light") {
        const nowDark = remeasurePolarity();
        if (followPolarity(nowDark)) return;
      } else batchPolarity = { dark: null };
    }
    const trees = [...pendingTrees].filter(node => !deferNonRendered(node));
    const selves = [...pendingSelf];
    pendingTrees.clear();
    pendingSelf.clear();
    const rechecks = [...sheetRechecks];
    sheetRechecks.clear();
    if (restyleChecks.size) restyleWrites = new Set();
    try { process(trees, selves); }
    finally { if (restyleWrites) proveRestyles(); }
    const nowDark = batchPolarity?.dark;
    batchPolarity = null;
    if (followPolarity(nowDark)) return;
    // Elements decided before a page sheet existed were decided again on
    // their own, with the page color it sets. The record holds every element
    // decided before then, so a changed page color needs no whole-document
    // walk; a changed decision can stale its own subtree. Descendant
    // backdrops stop at <html>/<body>, so those two stay self-only.
    for (const [node, before] of rechecks)
      if (node.isConnected && node !== document.documentElement && node !== document.body && recheckSignature(node) !== before) pendingTrees.add(node);
    if (pendingTrees.size) schedule();
    observer.takeRecords();
    recentBackgroundWrites.clear();
    recentSharedBackgrounds.clear();
  }

  // Batch mutations before the next paint. Idle callbacks run after painting,
  // allowing newly inserted white sections to flash for up to 250 ms.
  function schedule(beforePaint = false) {
    // Mutations inside a frame callback cannot wait for another rAF: the
    // browser paints their native surface in the current frame. Batch at the
    // microtask checkpoint instead, after the site's synchronous updates.
    // Parser-inserted scripts can cause hundreds of mutation checkpoints in
    // one frame. Keep their work in the shared pre-paint frame callback while
    // parsing, instead of flushing styles between each small markup fragment.
    // Other callbacks, including animation frames before DOMContentLoaded,
    // still need the same-frame microtask repair.
    if (beforePaint && !document.hidden) {
      if (flushScheduled && flushMicrotask) return;
      if (flushHandle !== null) {
        if (flushTimer) clearTimeout(flushHandle); else cancelAnimationFrame(flushHandle);
      }
      flushHandle = null;
      flushScheduled = true;
      flushMicrotask = true;
      const epoch = ++flushEpoch;
      queueMicrotask(() => {
        if (epoch !== flushEpoch) return;
        // Parser tasks between frames can share a pre-paint callback. Changes
        // within a loading page's animation frame still paint immediately.
        const loadingBetweenFrames = document.readyState === "loading" && !loadingPaintFrame;
        const frame = document.timeline?.currentTime;
        if (frame !== repairFrame) { repairFrame = frame; frameRepairs = 0; }
        if (loadingBetweenFrames || ++frameRepairs > 8) {
          flushScheduled = false;
          flushMicrotask = false;
          schedule();
        } else flush();
      });
      return;
    }
    if (flushScheduled) return;
    flushScheduled = true;
    flushTimer = document.hidden;
    flushHandle = flushTimer ? setTimeout(flush, 16) : requestAnimationFrame(flush);
  }

  // Ignore compositor-only animation churn, but retain all other declarations
  // and page custom properties: they can change inherited colors indirectly.
  function inlineSignature(element) {
    if (!element.hasAttribute("style")) return "";
    const style = ownStyle(element);
    if (!style) return "";
    const parts = [];
    for (let i = 0; i < style.length; i++) {
      const name = style[i];
      if (name === "opacity" && mediaCopies.has(element)) {
        const opacity = style.opacity;
        if (parseFloat(opacity) < (opacity.endsWith("%") ? 10 : .1)) parts.push("opacity:hidden");
      }
      if (name.startsWith("--oln-") || name.startsWith("--oled-night-") || ["transform", "translate", "rotate", "scale", "opacity", "will-change"].includes(name)) continue;
      parts.push(name + ":" + style.getPropertyValue(name) + "!" + style.getPropertyPriority(name));
    }
    return parts.sort().join(";");
  }

  // Hover/focus/active and native field states do not necessarily mutate the DOM.
  // Read their final styles before the next paint, only along the changed path
  // and inside the nearest control, rather than traversing the entire page.
  function onInteraction(event) {
    if (!observer || handledInteractions.has(event)) return;
    handledInteractions.add(event);
    const path = event.composedPath().filter(node => node instanceof Element);
    if (path.some(isExternalOverlay)) return;
    if (/^pointer(?:over|out)$/.test(event.type)) {
      const index = path.findIndex(node => paintContainers.has(node));
      if (index >= 0 && !path.some(node => node.matches(CONTROL)) && path.slice(0, index + 1).every(node =>
          /^(div|span|b|strong|em|i|small)$/.test(node.localName) && !node.assignedSlot && !node.hasAttribute('part'))) {
        const snapshot = containerPaint.get(path[index]), scope = snapshot && simplePaintScope();
        // Plain repeated rows with a completely inspected scope have no
        // authored hover rules or native control states. Pointer crossings
        // cannot change their paint. Actual DOM/style changes still invalidate
        // and repaint through the observer, including later event handlers.
        if (scope && !scope.mayAnimate && snapshot.scopeEpoch === scope.epoch) return;
      }
    }
    const nativeSelect = path.find(node => node.localName === "select");
    // The browser owns the open popup. Its static option rules are already
    // installed; synchronous select event restyles delay native opening.
    // A real focus change still repaints the select's authored focus ring,
    // read at the next frame after the popup has opened.
    if (nativeSelect) {
      if (/^focus(?:in|out)$/.test(event.type)) {
        const focused = nativeSelect.matches(":focus");
        if (focused !== focusedSelects.has(nativeSelect)) {
          if (focused) focusedSelects.add(nativeSelect); else focusedSelects.delete(nativeSelect);
          pendingSelf.add(nativeSelect);
          schedule();
        }
      }
      return;
    }
    const found = path.find(node => node.matches(CONTROL) ||
      (node.hasAttribute('contenteditable') && node.isContentEditable));
    const control = found && found !== document.body && found !== document.documentElement ? found : null;
    const editing = control?.isContentEditable &&
      (control.hasAttribute('contenteditable') || control.getAttribute('role') === 'textbox') &&
      /^(?:key|input$)/.test(event.type);
    const textField = control && !control.isContentEditable && !control.childElementCount && (control.localName === 'textarea' ||
      (control.localName === 'input' && ['text', 'search', 'email', 'url', 'tel', 'password'].includes(control.type)));
    const textInput = event.isTrusted && /^(?:key|input$)/.test(event.type) && control && (editing || textField);
    if (textInput) {
      // Native text events run in an input task, before the next paint. Share
      // one frame with their synchronous DOM writes instead of measuring
      // keydown, input, keyup and a second interaction pass independently.
      // Keep the flag through the site's mutation delivery, then clear it
      // before unrelated tasks or animation callbacks can change paint.
      nativeTextInputTurn = true;
      pageUpdatedAt = performance.now();
      const epoch = ++nativeTextInputEpoch;
      queueMicrotask(() => queueMicrotask(() => {
        if (epoch === nativeTextInputEpoch) nativeTextInputTurn = false;
      }));
    }
    if (control) interactionSurfaces.add(control);
    if (textField) typedFields.add(control);
    if (textField && textInput) {
      pendingFieldChecks.set(control, path.slice(path.indexOf(control) + 1));
      schedule(false);
      return;
    }
    // Existing background AND ink overrides protect the current paint. Native
    // dark mode may own only a background; new native focus ink then needs the
    // immediate pass too. Fully protected leaf controls stay coalesced.
    const currentPaint = !textInput && (!!control?.childElementCount || path.some(node =>
      node !== document.body && node !== document.documentElement &&
      !['bg','fg'].every(key => node.getAttribute(MARK)?.split(' ').includes(key))));
    // attachShadow() on an already-scanned host is not a DOM mutation. Discover
    // those roots from the native event path before painting the first hover.
    // A new root needs its whole component scanned once; subsequent interactions
    // keep the existing bounded path. Sites can also replace adopted sheets
    // without a mutation, so restore our sheet on each affected root's path.
    for (const node of event.composedPath()) {
      if (!(node instanceof ShadowRoot) || preservesColor(node.host) || isMedia(node.host)) continue;
      const discovered = !shadowRoots.has(node);
      adoptShadowRoot(node);
      if (discovered) queueInteraction(node.host, true, currentPaint);
    }
    const stop = firstUnchanged(event, path, control);
    // Pointer crossings: elements whose authored state rules are known and
    // cannot repaint them need no recheck. Their DOM/class changes still
    // arrive through the observer.
    const rules = /^pointer(?:over|out)$/.test(event.type) && shadowRoots.size <= 64 ? stateRules() : null;
    const analyzed = new Set();
    let rest = false;
    for (const node of path) {
      if (node === document.body || node === document.documentElement) break;
      if (node === stop) rest = true;
      const state = statePaint(node, rules);
      if (state) {
        analyzed.add(node);
        if (rest && !state.has) continue;
        if (state.self || state.tree) queueInteraction(node, state.tree, currentPaint);
        for (const target of state.targets) queueInteraction(target, true, currentPaint);
        continue;
      }
      if (rest) settleSelf.add(node); else queueInteraction(node, false, currentPaint);
    }
    // Descendant rules of changed elements (".row:hover .label") need their subtree.
    const controlChanged = control && (!stop || path.indexOf(control) < path.indexOf(stop));
    // A row whose state rules were analyzed above already queued exactly what
    // its state can repaint. Otherwise the whole row is rechecked once: a
    // pointer crossing has already changed :hover when this runs, so the
    // repeat at the next frame doubled the work for every row crossed while
    // hovering or scrolling a list (Gmail rows).
    const group = path.find(node => node.matches(STATE_GROUP));
    const groupTree = group && !analyzed.has(group) && (!stop || path.indexOf(group) < path.indexOf(stop));
    if (editing) {
      // Rich replies can include thousands of quoted nodes. Keystrokes change
      // the selection's text, not every quoted message. DOM/style mutations
      // still repair their actual targets; broad state selectors settle once
      // typing pauses, rather than restarting a whole-editor scan per key.
      const selection = control.getRootNode().getSelection?.() || document.getSelection();
      for (const endpoint of [selection?.anchorNode, selection?.focusNode]) {
        let node = endpoint instanceof Element ? endpoint : (endpoint && parentOf(endpoint));
        for (; node && node !== control && control.contains(node); node = parentOf(node))
          queueInteraction(node, false, currentPaint);
      }
      settleTrees.add(control);
    } else if (controlChanged && !analyzed.has(control)) queueInteraction(control, true, currentPaint);
    else if (controlChanged) { /* analyzed above */ }
    else {
      // Non-semantic triggers and plain text hover must not promote the
      // entire page layout to a subtree reread. Ancestor state is checked
      // shallowly above; actual DOM/class changes still queue their subtree.
      if (path[0] && path[0] !== stop && path[0] !== document.body && path[0] !== document.documentElement && !analyzed.has(path[0])) {
        const roots = largeScopes.has(path[0]) ? interactionPaintRoots(path[0]) : null;
        if (roots) {for (const root of roots) queueInteraction(root, true, currentPaint)}
        // An unanalyzable large layout still gets its own state rechecked.
        // Re-reading its entire subtree for each pointer crossing made
        // scrolling and hovering long articles stall for seconds.
        else if (largeScopes.has(path[0])) queueInteraction(path[0], false, currentPaint);
        // Inside a row that is rechecked whole below, the subtree is covered.
        else if (!groupTree || !group.contains(path[0])) queueInteraction(path[0], true, currentPaint);
      }
      if (control && !analyzed.has(control)) settleTrees.add(control);
    }
    // A hidden native checkbox can paint its state in an associated sibling
    // label. That label is outside the input's event path and subtree.
    if ((event.type === "input" || event.type === "change") &&
        control?.matches('input[type="checkbox"]')) {
      for (const label of control.labels || []) queueInteraction(label, true, currentPaint);
      if (parentOf(control)) queueInteraction(parentOf(control), true, currentPaint);
    }
    if ((event.type === "input" || event.type === "change") && control?.matches('input[type="radio"]')) {
      const group = control.name ? Array.prototype.filter.call(control.getRootNode().querySelectorAll('input[type="radio"]'),
        radio => radio.name === control.name && radio.form === control.form).slice(0, 64) : [control];
      for (const radio of group) if (radio.parentElement) queueInteraction(radio.parentElement, true, currentPaint);
    }
    if (groupTree) queueInteraction(group, true, currentPaint && !/^pointer(?:over|out)$/.test(event.type));
    // Native focus/hover can change inside a frame callback. Waiting for the
    // next rAF exposes its pale state in the current paint. Repair at this
    // microtask checkpoint, then recheck only this path at the next boundary:
    // a later site microtask can edit CSSOM without any observed DOM write.
    schedule(currentPaint);
    if (currentPaint && interactionFrame === null) interactionFrame = requestAnimationFrame(() => {
      interactionFrame = null;
      if (!observer) return;
      for (const node of interactionSelf) if (node.isConnected) pendingSelf.add(node);
      for (const node of interactionTrees) if (node.isConnected) pendingTrees.add(node);
      interactionSelf.clear();
      interactionTrees.clear();
      schedule(true);
    });
    if (settleSelf.size || settleTrees.size) {
      clearTimeout(settleTimer);
      settleTimer = setTimeout(settle, SETTLE_MS);
    }
  }

  function hasDescendantShadow(node) {
    if (node.getRootNode() !== document) return true;
    for (const root of shadowRoots) if (root.host === node || node.contains(root.host)) return true;
    // Hosts without a readable root have no shadow paint to invalidate yet.
    // Discovery scans the entire component when its root becomes available.
    return false;
  }

  function interactionPaintRoots(node) {
    if (hasDescendantShadow(node)) return null;
    const roots = new Set(); let count = 0;
    const inspect = rules => {for (const rule of rules) {
      if (++count > 8192 || rule.type === 3) throw Error('Unknown interaction scope');
      if (rule.selectorText && /:(?:hover|focus(?:-visible|-within)?|active)\b/.test(rule.selectorText)) {
        for (const selector of rule.selectorText.split(/,(?![^()]*\))/)) {
          if (/:has\(|::part|::slotted|&/.test(selector)) throw Error('Unknown state subject');
          const parts = selector.trim().split(/\s+/);
          for (let i=0;i<parts.length;i++) {
            if (!/:(?:hover|focus(?:-visible|-within)?|active)\b/.test(parts[i])) continue;
            if (/[>+~]/.test(parts[i])) throw Error('Combined state selector');
            // A bare state selector (":focus-visible", ":hover > x") leaves an
            // empty compound, which matches any element.
            const prefix = parts.slice(0,i+1).join(' ').replace(/:not\(:(?:hover|focus(?:-visible|-within)?|active)\)/g,'').replace(/:(?:hover|focus(?:-visible|-within)?|active)\b/g,'').replace(/(^|\s)(?=\s|$)/g,'$1*');
            if (!node.matches(prefix)) continue;
            if (i === parts.length-1) {
              // The node's own state rule. The element itself is rechecked on
              // the event path; only inherited paint reaches its descendants.
              const style = rule.style;
              if (!style || style.color || style.caretColor || style.fill || style.stroke ||
                  style.getPropertyValue('-webkit-text-fill-color') || [...style].some(name => name.startsWith('--')) ||
                  /\b(?:all|inherit)\b/.test(style.cssText)) throw Error('Inherited state paint');
              continue;
            }
            const tail=parts.slice(i+1).join(' ').replace(/::?(?:before|after)\b/g,'');
            if (/^[>+~]/.test(tail)) throw Error('Relative state selector');
            for (const target of node.querySelectorAll(tail)) {
              roots.add(target); if (roots.size > 64) throw Error('Broad state paint');
            }
          }
        }
      }
      if (rule.cssRules) inspect(rule.cssRules);
    }};
    try {
      for (const sheet of [...document.styleSheets,...document.adoptedStyleSheets]) {
        if (sheet === shadowSheet || sheet.ownerNode?.id?.startsWith('oled-night-')) continue;
        inspect(sheet.cssRules);
      }
      return [...roots];
    } catch {return null;}
  }

  // Compiled authored state rules (:hover/:focus/:active) per stylesheet.
  // Pointer crossings over plain text then skip elements no state rule can
  // repaint. Each skipped recheck re-read the inherited ink chain, which
  // restyled every element of a long article (about 140 ms per move).
  const stateRuleCache = new WeakMap();
  const STATE_PSEUDO = /(?<!\\):(?:hover|focus(?:-visible|-within)?|active)\b/;
  const STATE_PAINT = /color|background|border|fill|stroke|shadow|outline|filter|opacity|image|mask|^all$/;
  const STATE_INK = /^(?:color|caret-color|fill|stroke|-webkit-text-fill-color|all)$/;
  function splitCompounds(selector) {
    const compounds = [], combinators = [];
    let depth = 0, current = '', pending = null, escaped = false;
    for (const char of selector.trim()) {
      if (escaped) { current += char; escaped = false; continue; }
      if (char === '\\') { current += char; escaped = true; continue; }
      if (char === '(' || char === '[') depth++;
      else if (char === ')' || char === ']') depth--;
      if (!depth && /[\s>+~]/.test(char)) {
        if (current) { compounds.push(current); combinators.push(pending ?? ' '); current = ''; pending = null; }
        if (char !== ' ' && !/\s/.test(char)) pending = char;
        continue;
      }
      current += char;
    }
    if (current) { compounds.push(current); combinators.push(pending ?? ' '); }
    combinators[0] = '';
    return {compounds, combinators};
  }
  // A required id, class or tag of the state compound, so a pointer move
  // tests only rules that can match. Escapes and functional pseudo-classes
  // stay universal rather than risk a wrong bucket.
  function stateKey(compound) {
    if (compound.includes('\\')) return '*';
    let flat = compound.replace(/\[[^\]]*\]/g, '');
    for (let previous = ''; previous !== flat;) { previous = flat; flat = flat.replace(/\([^()]*\)/g, ''); }
    const id = flat.match(/#([\w-]+)/), cls = flat.match(/\.([\w-]+)/), tag = flat.match(/^([a-zA-Z][\w-]*)/);
    return id ? `#${id[1]}` : cls ? `.${cls[1]}` : tag ? tag[1].toLowerCase() : '*';
  }
  function closingParen(text, open) {
    for (let depth = 0, i = open; i < text.length; i++) {
      if (text[i] === '\\') { i++; continue; }
      if (text[i] === '(') depth++;
      else if (text[i] === ')' && !--depth) return i;
    }
    throw Error('Unbalanced state selector');
  }
  function nestedSelectors(selectorText, parents) {
    const parts = selectorText.split(/,(?![^()]*\))/).map(part => part.trim()).filter(Boolean);
    if (!parents) return parts;
    const selectors = [];
    for (const part of parts) for (const parent of parents) {
      if (!part.includes('&')) selectors.push(`${parent} ${part}`);
      else if (part.startsWith('&') && part.indexOf('&', 1) < 0) selectors.push(parent + part.slice(1));
      else selectors.push(part.replaceAll('&', `:is(${parent})`));
    }
    if (selectors.length > 64) throw Error('Broad nested state rules');
    return selectors;
  }
  const STATE_ANCESTOR = {hover: ':hover', active: ':active', focus: ':focus-within', 'focus-visible': ':focus-within', 'focus-within': ':focus-within'};
  function hasStateVariants(selector) {
    let variants = [{selector, has: false, sibling: false}];
    for (let guard = 0; guard < 8; guard++) {
      const next = [];
      let changed = false;
      for (const variant of variants) {
        const text = variant.selector;
        let at = -1;
        for (let from = 0; (from = text.indexOf(':has(', from)) >= 0; from++) {
          if (STATE_PSEUDO.test(text.slice(from + 5, closingParen(text, from + 4)))) { at = from; break; }
        }
        if (at < 0) { next.push(variant); continue; }
        changed = true;
        const end = closingParen(text, at + 4), argument = text.slice(at + 5, end);
        const sibling = argument.split(/,(?![^()]*\))/).some(part => /^\s*[+~]/.test(part));
        const states = new Set([...argument.matchAll(/(?<!\\):(hover|focus(?:-visible|-within)?|active)\b/g)].map(match => STATE_ANCESTOR[match[1]]));
        for (const state of states) next.push({selector: text.slice(0, at) + state + text.slice(end + 1), has: true, sibling: variant.sibling || sibling});
      }
      variants = next;
      if (!changed) return variants;
      if (variants.length > 16) throw Error('Broad state selector');
    }
    throw Error('Deep state selector');
  }
  // What a state rule's declarations repaint. Reading them is the slowest part
  // of analyzing a sheet, so only rules that could match a hovered element pay.
  const statePaints = new WeakMap();
  function statePaintOf(rule) {
    let known = statePaints.get(rule);
    if (!known) {
      const style = rule.style, names = style ? [...style] : [];
      const all = !style || /\b(?:inherit|all)\b/.test(style.cssText) || names.some(name => name.startsWith('--'));
      known = {
        paint: all || names.some(name => !name.startsWith('text-decoration') && STATE_PAINT.test(name)),
        ink: all || names.some(name => STATE_INK.test(name) || /^(?:background|filter|backdrop-filter|opacity|mix-blend-mode)/.test(name))
      };
      statePaints.set(rule, known);
    }
    return known;
  }
  function compileStateRule(rule, selectors, entries) {
    for (const written of selectors) {
      if (!STATE_PSEUDO.test(written)) continue;
      if (/::part|::slotted|:scope\b|&/.test(written)) throw Error('Unknown state subject');
      for (const {selector, has, sibling: hasSibling} of hasStateVariants(written)) {
        const {compounds, combinators} = splitCompounds(selector);
        for (let i = 0; i < compounds.length; i++) {
          if (!STATE_PSEUDO.test(compounds[i])) continue;
          const prefix = compounds.slice(0, i + 1).map((part, index) => {
            const bare = part.replace(/(?<!\\):not\(:(?:hover|focus(?:-visible|-within)?|active)\)/g, '')
              .replace(/(?<!\\):(?:hover|focus(?:-visible|-within)?|active)\b/g, '').replace(/(?<!\\)::?(?:before|after|marker|placeholder)\b/g, '');
            return `${index ? combinators[index] : ''} ${bare || '*'}`;
          }).join('').trim();
          const key = stateKey(compounds[i]);
          if (hasSibling) { entries.push({prefix, key, sibling: true}); continue; }
          if (i === compounds.length - 1) { entries.push({prefix, key, rule, has}); continue; }
          if (/[+~]/.test(combinators[i + 1])) { entries.push({prefix, key, sibling: true}); continue; }
          const tail = compounds.slice(i + 1).map((part, index) => `${combinators[i + 1 + index]} ${part}`).join('')
            .replace(/(?<!\\)::?(?:before|after|marker|placeholder)\b/g, '').trim();
          if (/[+~]/.test(tail)) { entries.push({prefix, key, sibling: true}); continue; }
          entries.push({prefix, key, rule, tail, has});
        }
      }
    }
  }
  // Analyzing a sheet can stop at a deadline and continue later: sites ship
  // tens of thousands of state rules, about 200 ms of work in one piece.
  function advanceStateRules(job, deadline) {
    try {
      for (let count = 1; job.stack.length; count++) {
        if (count % 32 === 0 && performance.now() >= deadline) return false;
        const level = job.stack[job.stack.length - 1], rule = level.rules[level.index++];
        if (!rule) { job.stack.pop(); continue; }
        if (rule.type === 3) throw Error('Unknown imported state rules');
        const selectors = rule.selectorText != null ? nestedSelectors(rule.selectorText, level.parents) :
          level.parents && rule.style ? level.parents : null;
        if (selectors) compileStateRule(rule, selectors, job.entries);
        if (rule.cssRules?.length) job.stack.push({rules: rule.cssRules, index: 0, parents: rule.selectorText != null ? selectors : level.parents});
      }
    } catch { job.entries = null; job.stack.length = 0; }
    return true;
  }
  let stateRuleSet = null;
  // Without a deadline the analysis is always finished. With one, undefined
  // means unfinished work, and a sheet whose text is still unknown ends it.
  function stateRules(deadline = Infinity) {
    // Unknown sheets (cross-origin, @import, nesting, :has) are cached as
    // unknown too, so a page that cannot be analyzed pays one scan per change.
    const ahead = deadline !== Infinity, sheets = [];
    for (const sheet of [...document.styleSheets, ...document.adoptedStyleSheets]) {
      if (sheet === shadowSheet || sheet.ownerNode?.id?.startsWith('oled-night-')) continue;
      let rules = null;
      try { rules = sheet.cssRules; } catch { rules = ahead ? fetchedSheets.get(sheet) : fetchedSheetRules(sheet); }
      if (rules === 'pending') rules = null;
      // A constructed sheet replaced in place can keep its list and length.
      sheets.push([sheet, rules, rules?.length, rules?.[0], rules?.[rules.length - 1]]);
    }
    if (stateRuleSet && stateRuleSet.sheets.length === sheets.length &&
        sheets.every((sheet, index) => sheet.every((value, part) => value === stateRuleSet.sheets[index][part]))) return stateRuleSet.entries;
    let entries = [];
    for (const state of sheets) {
      const [sheet, rules] = state;
      if (!rules && ahead) return null;
      let job = stateRuleCache.get(sheet);
      if (!job || state.some((value, part) => value !== job.state[part])) {
        job = {state, entries: rules ? [] : null, stack: rules ? [{rules, index: 0, parents: null}] : []};
        stateRuleCache.set(sheet, job);
      }
      if (!advanceStateRules(job, deadline)) return undefined;
      if (!job.entries) { entries = null; break; }
      entries.push(job.entries);
    }
    let index = null;
    if (entries) {
      index = new Map();
      for (const own of entries) for (const entry of own) {
        const same = index.get(entry.key);
        if (same) same.push(entry); else index.set(entry.key, [entry]);
      }
    }
    stateRuleSet = {sheets, entries: index};
    return index;
  }
  // Analyze the page's state rules while it is idle, so the first pointer
  // crossing after a load or a stylesheet change finds the answer ready.
  let stateRulesWarmup = null;
  function warmStateRules() {
    if (!observer || stateRulesWarmup !== null || shadowRoots.size > 64) return;
    const run = deadline => {
      stateRulesWarmup = null;
      if (!observer) return;
      const budget = deadline && !deadline.didTimeout ? Math.max(4, Math.min(12, deadline.timeRemaining() - 2)) : 6;
      if (stateRules(performance.now() + budget) === undefined) warmStateRules();
    };
    stateRulesWarmup = typeof requestIdleCallback === 'function' ? requestIdleCallback(run, {timeout: 1000}) : setTimeout(run, 50);
  }
  // What a state change on this element can repaint: null when unknown.
  function statePaint(node, entries) {
    if (!entries || node.getRootNode() !== document || node.shadowRoot || node.localName.includes('-') ||
        /^(?:button|input|textarea|select|option|summary|details)$/.test(node.localName) ||
        node.isContentEditable || hasDescendantShadow(node)) return null;
    const found = {self: false, tree: false, has: false, targets: new Set()};
    const keys = ['*', node.localName.toLowerCase()];
    if (idOf(node)) keys.push(`#${idOf(node)}`);
    for (const name of node.classList) keys.push(`.${name}`);
    const candidates = [];
    for (const key of keys) for (const entry of entries.get(key) || []) {
      if (entry.rule && !statePaintOf(entry.rule).paint) continue;
      // An unindexed broad sheet stays on the conservative path.
      if (candidates.push(entry) > 512) return null;
    }
    try {
      for (const entry of candidates) {
        if (!node.matches(entry.prefix)) continue;
        if (entry.sibling) return null;
        if (entry.has) found.has = true;
        if (entry.tail) {
          for (const target of node.querySelectorAll(`:scope ${entry.tail}`)) {
            found.targets.add(target);
            if (found.targets.size > 64) return null;
          }
        // Own state paint: ink inherits and a new backdrop changes the
        // readable ink of every descendant, so both recheck the subtree.
        } else { found.self = true; if (statePaintOf(entry.rule).ink) found.tree = true; }
      }
    } catch { return null; }
    return found;
  }

  function queueInteraction(node, tree = false, recheck = false) {
    (tree ? pendingTrees : pendingSelf).add(node);
    if (recheck) (tree ? interactionTrees : interactionSelf).add(node);
  }

  // Moving between elements changes :hover/:focus-within only below the common
  // ancestor; typing changes state only up to the field's control. Everything
  // above is rechecked once interaction pauses (e.g. :has() rules).
  function textFieldSnapshot(control) {
    let state = "";
    for (const selector of TEXT_FIELD_STATES) {
      try { state += control.matches(selector) ? "1" : "0"; } catch { state += "-"; }
    }
    const computed = getComputedStyle(control), placeholder = getComputedStyle(control, "::placeholder");
    return [state, computed.backgroundColor, computed.backgroundImage, computed.color, computed.borderTopColor, computed.borderRightColor,
      computed.borderBottomColor, computed.borderLeftColor, computed.boxShadow, computed.caretColor, placeholder.color].join("|");
  }

  function checkTypedFields() {
    for (const [control, ancestors] of pendingFieldChecks) {
      if (!control.isConnected || textFieldPaint.get(control) === textFieldSnapshot(control)) continue;
      queueInteraction(control, true);
      for (const node of ancestors) if (node !== document.body && node !== document.documentElement) settleSelf.add(node);
      clearTimeout(settleTimer);
      settleTimer = setTimeout(settle, SETTLE_MS);
    }
    pendingFieldChecks.clear();
  }

  function firstUnchanged(event, path, control) {
    if (/^key|^input$|^change$/.test(event.type)) {
      const top = control || path[0];
      return path[path.indexOf(top) + 1] || null;
    }
    const other = event.relatedTarget;
    if (!/^(pointerover|pointerout|focusin|focusout)$/.test(event.type) || !(other instanceof Element)) return null;
    const around = new Set();
    for (let node = other; node; node = parentAcrossShadow(node)) around.add(node);
    return path.find(node => around.has(node)) || null;
  }

  function settle() {
    settleTimer = null;
    if (!observer) { settleSelf.clear(); settleTrees.clear(); return; }
    for (const node of settleSelf) if (node.isConnected) pendingSelf.add(node);
    for (const node of settleTrees) if (node.isConnected) pendingTrees.add(node);
    settleSelf.clear();
    settleTrees.clear();
    schedule();
  }

  function isPageSheet(node) {
    return node instanceof Element && node.matches('style, link[rel~="stylesheet"]') && !idOf(node).startsWith("oled-night-");
  }

  // A picture whose box cannot hold the text beside it never decided that
  // text's ink, unless it was once large enough to.
  function resizedCopies(media, copies) {
    if (!media.matches("img, video")) return copies;
    const coverable = coverableCopies(media, copies, new Set());
    return new Set([...copies].filter(copy => coverable.has(copy) || coveredCopies.has(copy)));
  }

  function coverableCopies(media, copies, unsized = copies) {
    const underlay = media.getBoundingClientRect();
    if (!underlay.width || !underlay.height) return unsized;
    const coverable = new Set();
    for (const copy of copies) {
      if (!copy.isConnected) { copies.delete(copy); continue; }
      const frame = parentOf(copy)?.getBoundingClientRect();
      if (!frame || (underlay.width >= frame.width * 0.7 && underlay.height >= frame.height * 0.7)) coverable.add(copy);
    }
    return coverable;
  }

  function queueMediaCopies(copies) {
    for (const copy of copies) {
      if (!copy.isConnected) { copies.delete(copy); continue; }
      pendingTrees.add(copy);
      mediaCopyMeasurements.add(copy);
    }
  }

  // Scripted animations rewrite an inline size, position or custom property
  // every frame. The same properties of one element that keep changing without
  // changing any decision wait for one shared pass every RESTYLE_MS. Anything
  // that names a color or other paint is still decided before the next frame,
  // and so is a layer that repaints itself, unless it is off screen.
  function restyledProperties(target) {
    const before = new Set((inlineStyles.get(target) || "").split(";")), after = new Set(inlineSignature(target).split(";"));
    const names = new Set();
    for (const [part, other] of [...[...before].map(part => [part, after]), ...[...after].map(part => [part, before])]) {
      if (!part || other.has(part)) continue;
      const end = part.indexOf(":"), name = part.slice(0, end);
      if (!/^(?:--[\w-]+|(?:min-|max-)?(?:width|height|inline-size|block-size)|top|right|bottom|left|inset(?:-[a-z-]+)?|margin(?:-[a-z-]+)?|padding(?:-[a-z-]+)?|clip-path|stroke-dash(?:array|offset))$/.test(name)) return null;
      if (name.startsWith("--") && CSS.supports("color", part.slice(end + 1, part.lastIndexOf("!")).trim())) return null;
      names.add(name);
    }
    return names;
  }

  function deferRestyle(target) {
    if (target === document.documentElement || target === document.body || !overridesIntact(target)) return false;
    const now = performance.now(), names = restyledProperties(target);
    let state = restyles.get(target);
    if (!names || !state || now - state.at > RESTYLE_MS) restyles.set(target, state = { proofs: new Map(), at: now, painted: false });
    state.at = now;
    if (!names) return false;
    if (names.size && [...names].every(name => state.proofs.get(name) >= RESTYLE_PROOFS) && (!state.painted || offscreen(target))) {
      lagRestyle(target);
      return true;
    }
    restyleChecks.set(target, names);
    return false;
  }

  function lagRestyle(target) {
    laggingRestyles.add(target);
    restyleTimer ??= setTimeout(flushRestyles, RESTYLE_MS);
  }

  // Lazy loaders walk every image through several state classes, most of them
  // before it is scrolled into view.
  function deferImageClass(target) {
    if (target.localName !== "img" || !applied.has(target) || !overridesIntact(target) || !offscreen(target)) return false;
    classSnapshots.set(target, target.getAttribute("class"));
    lagRestyle(target);
    return true;
  }

  function offscreen(target) {
    const box = target.getBoundingClientRect();
    return box.bottom < -PAINT_OVERFLOW || box.top > innerHeight + PAINT_OVERFLOW ||
      box.right < -PAINT_OVERFLOW || box.left > innerWidth + PAINT_OVERFLOW;
  }

  function flushRestyles() {
    restyleTimer = null;
    if (!observer) { laggingRestyles.clear(); return; }
    for (const target of laggingRestyles) {
      if (!target.isConnected) continue;
      restyleChecks.set(target, new Set());
      pendingTrees.add(target);
      const copies = mediaCopies.get(target);
      if (copies) queueMediaCopies(copies);
    }
    laggingRestyles.clear();
    schedule();
  }

  function proveRestyles() {
    const writes = restyleWrites;
    restyleWrites = null;
    for (const [target, names] of restyleChecks) {
      const state = restyles.get(target), copies = mediaCopies.get(target);
      if (!state) continue;
      if (largeScopes.has(target) || writes.size > 256 || [...writes].some(node =>
        (node === target ? target.childElementCount || target.shadowRoot : target.contains(node)) ||
        copies?.has(node) || node.getRootNode() !== target.getRootNode())) { state.proofs.clear(); continue; }
      if (writes.has(target)) state.painted = true;
      for (const name of names) state.proofs.set(name, (state.proofs.get(name) || 0) + 1);
    }
    restyleChecks.clear();
  }

  // Image loads do not bubble or cross shadow boundaries; each managed root
  // listens in the capture phase. Only images first seen with another source
  // or before loading are queued; other loads cost one map lookup.
  function onSlotChange(event) {
    if (!observer) return;
    let arrived = false;
    for (const element of event.target.assignedElements({ flatten: true })) {
      if (awaitingSlot.delete(element)) { pendingTrees.add(element); arrived = true; }
    }
    if (arrived) schedule(true);
  }

  function onImageLoad(event) {
    const img = event.target;
    if (!observer || img?.localName !== "img") return;
    const seen = logoSeen.get(img);
    if (seen === undefined || seen === (img.currentSrc || img.src)) return;
    pendingTrees.add(img);
    schedule();
  }

  function onSheetLoad(event) {
    if (!observer) return;
    const copies = mediaCopies.get(event.target);
    if (copies) { queueMediaCopies(event.target.matches("img, video") ? coverableCopies(event.target, copies) : copies); schedule(); }
    if (!isPageSheet(event.target)) return;
    queuePageSheet(event.target, true, event.isTrusted);
    schedule();
  }

  function backgroundInkCompatible(node, background) {
    const colors = colorsApi(), branch = [node], walker = document.createTreeWalker(node, NodeFilter.SHOW_ELEMENT);
    while (walker.nextNode() && branch.length <= 16) branch.push(walker.currentNode);
    if (branch.length > 16) return false;
    for (const item of branch) {
      const ink = nativeInk.get(item), signature = applied.get(item), keys = (item.getAttribute(MARK) || '').split(' ');
      const foreground = signature?.match(/(?:^|;)fg=([^;]+)(?:;|$)/)?.[1];
      if (!ink || item.shadowRoot || item.matches(MEDIA_SELECTOR) || !/^(div|span|b|strong|em|i|small)$/.test(item.localName) ||
          (item !== node && originalSurface.get(item)) || keys.some(key => !['bg','fg','bt','br','bb','bl'].includes(key)) ||
          foreground !== colors.mapForeground(ink, colors.textTier(ink, background))) return false;
    }
    return true;
  }

  function fastBackgroundState(node, scopes) {
    if (!scopes.has('mode')) scopes.set('mode', modeFor());
    if (!scopes.has('contexts')) scopes.set('contexts', new Map());
    const mode = scopes.get('mode'), snapshot = containerPaint.get(node);
    if (!["oled", "soft"].includes(mode) || !paintContainers.has(node) || !snapshot ||
        !plainDocumentContext(node, scopes.get('contexts')) || inlineStyles.get(node) !== "") return false;
    // A snapshot survives only when the complete observer delivery contains
    // no external style, marker or shared-paint edit on this branch. Reuse that
    // integrity proof rather than rebuilding CSS signatures for every row.
    if (!scopes.has(document)) scopes.set(document, simplePaintScope());
    const scope = scopes.get(document);
    if (!scope || scope.mayAnimate || (snapshot.scopeEpoch !== scope.epoch && snapshot.scopeIdentity !== scope.identity)) return false;
    const current = node.getAttribute("class") || "";
    if (snapshot.classes === current) { forgetDeferredPaint(node); return true; }
    // Simple-scope selectors depend only on tag/classes. Repeated rows share
    // this bounded transition proof; CSSOM fingerprint changes replace scope.
    // Descendant ink and override integrity still need their own node proof.
    const key = snapshot.classes.length + current.length <= 1024 ?
      JSON.stringify([node.namespaceURI, node.localName, snapshot.classes, current]) : null;
    const transitions = scope.transitions || (scope.transitions = new Map());
    let background = key === null ? undefined : transitions.get(key);
    if (background === undefined) {
      const oldClasses = new Set(snapshot.classes.split(/\s+/)), newClasses = new Set(current.split(/\s+/));
      const changed = new Set([...oldClasses, ...newClasses].filter(name => oldClasses.has(name) !== newClasses.has(name)));
      let affected = false, safe = true, winner = null;
      background = null;
      for (const { selector, classes, backgroundOnly, background: paint, priority } of scope.rules) {
        if (classes.some(name => changed.has(name.slice(1)))) {
          if (!backgroundOnly) { safe = false; break; }
          affected = true;
        }
        if (paint && node.matches(selector) && (!winner || priority[0] > winner[0] || (priority[0] === winner[0] &&
            (priority[1] > winner[1] || (priority[1] === winner[1] && priority[2] >= winner[2]))))) {
          winner = priority; background = paint;
        }
      }
      if (!affected || !safe) background = null;
      if (key !== null && transitions.size < 128) transitions.set(key, background);
    }
    const colors = colorsApi(), source = originalSurface.get(node)?.color, found = snapshot.found;
    const light = color => color?.a === 1 && colors.chroma(color) < 0.1 && colors.luminance(color) >= 0.8;
    if (!light(background) || !light(source) || (snapshot.effectivePaint || found.bg) !== colors.mapBackground(source, mode)) return false;
    const proofKey = `${background.r},${background.g},${background.b}`;
    if (!snapshot.inkProof?.has(proofKey)) {
    if (!backgroundInkCompatible(node, background)) return false;
    // The observer invalidates the whole snapshot before descendant mutations,
    // including style/marker edits. Do not reread every leaf's CSS declaration
    // block while proving an unchanged branch on a background-only transition.
    // Retain only two proven neutral backgrounds, never a DOM subtree or an
    // unbounded color history. Unknown colors still check every leaf.
    if (!snapshot.inkProof) snapshot.inkProof = new Set();
    if (snapshot.inkProof.size < 2) snapshot.inkProof.add(proofKey);
    }
    // This proof needs only an attribute write, without layout or native-style
    // reads. Re-observing offscreen rows costs more: IntersectionObserver must
    // track their geometry on every frame until they approach the viewport.
    // Apply cheap paint immediately; defer only the expensive measured path.
    forgetDeferredPaint(node);
    // Only the neutral container background changed; every descendant keeps
    // exactly its existing ink tier. No temporary subtree style switch.
    originalSurface.set(node, { color: background });
    const next = { ...found, bg: colors.mapBackground(background, mode) };
    if (snapshot.declarative && snapshot.sharedToken === scope.dynamicToken) {
      // Native class matching selects the mapped background in the same style
      // pass. Repeated selection needs no second DOM attribute/style write.
      containerPaint.set(node, {...snapshot, effectivePaint: next.bg, classes: current});
      return true;
    }
    const sharedToken = sharedBackgrounds.get(next.bg);
    if (sharedToken !== undefined) {
      if (node.getAttribute(SHARED_BG) !== sharedToken) {
        node.setAttribute(SHARED_BG, sharedToken);
        if (recentSharedBackgrounds.size < 2048) recentSharedBackgrounds.set(node, sharedToken);
      }
      containerPaint.set(node, {found, effectivePaint: next.bg, sharedToken, classes: current,
        scopeEpoch: scope.epoch, scopeIdentity: scope.identity, inkProof: snapshot.inkProof});
      return true;
    }
    node.removeAttribute(SHARED_BG);
    // The proof above already verified every override and native declaration.
    // Only this background can differ. Avoid rereading/rebuilding every other
    // inline property, and recognize this exact write on observer delivery.
    if (found.bg !== next.bg || ownStyle(node).getPropertyPriority('--oln-bg')) {
      writeInline(node, new Map([['--oln-bg', next.bg]]));
      applied.set(node, signatureOf(next));
      if (recentBackgroundWrites.size < 2048) recentBackgroundWrites.set(node, node.getAttribute('style'));
    }
    containerPaint.set(node, { found: next, classes: current, scopeEpoch: scope.epoch, scopeIdentity: scope.identity, inkProof: snapshot.inkProof });
    return true;
  }

  function changesOnlyInteractionBehavior(style) {
    const properties = Array.from(style || []);
    // Scroll target offsets affect the destination of native scrolling, not
    // layout boxes or authored paint. Keep real top/padding/geometry rules.
    // z-index only reorders painted boxes; no decision here reads it, and a
    // banner's `.mw-body { z-index: auto }` must not refresh a whole article.
    return properties.length > 0 && properties.every(property =>
      /^(?:z-index|pointer-events|cursor|touch-action|(?:-(?:webkit|moz)-)?user-select|overscroll-behavior(?:-[xy])?|scroll-behavior|scroll-(?:padding|margin)(?:-(?:top|right|bottom|left|block|inline)(?:-(?:start|end))?)?)$/.test(property));
  }

  // A sticky-header class on the page does not necessarily restyle its article.
  // Narrow only with a complete readable CSSOM proof. Unknown selectors,
  // imports, shadow scopes and inherited root paint retain the full scan.
  function requestSheetText(sheet) {
    const done = text => {
      if (typeof text !== 'string' || /@import/i.test(text)) { fetchedSheets.set(sheet, null); return; }
      try { const parsed = new CSSStyleSheet(); parsed.replaceSync(text); fetchedSheets.set(sheet, parsed.cssRules); warmStateRules(); }
      catch { fetchedSheets.set(sheet, null); }
    };
    fetchedSheets.set(sheet, 'pending');
    const message = {type: 'oled-night-sheet-text', href: sheet.href};
    try {
      if (globalThis.browser) chrome.runtime.sendMessage(message).then(done, () => done(null));
      else chrome.runtime.sendMessage(message, text => { void chrome.runtime.lastError; done(text); });
    } catch { done(null); }
  }

  function fetchedSheetRules(sheet) {
    if (!fetchedSheets.has(sheet)) {
      if (sheet.ownerNode?.localName !== 'link' || !/^https?:/.test(sheet.href || '') || sheetTextRequests >= 16) fetchedSheets.set(sheet, null);
      else { sheetTextRequests++; requestSheetText(sheet); }
    }
    const rules = fetchedSheets.get(sheet);
    return rules === 'pending' ? null : rules;
  }

  function shadowContextFree(scopes) {
    if (!scopes.has('shadowContext')) {
      let count = 0;
      const inspect = rules => {
        for (const rule of rules) {
          if (++count > 8192 || rule.type === 3 || rule.selectorText?.includes(':host-context')) return false;
          if (rule.cssRules && !inspect(rule.cssRules)) return false;
        }
        return true;
      };
      let free = true;
      try {
        for (const root of shadowRoots) {
          for (const sheet of [...root.styleSheets, ...root.adoptedStyleSheets]) {
            if (sheet === shadowSheet || sheet.ownerNode?.id?.startsWith('oled-night-')) continue;
            if (!inspect(sheet.cssRules)) { free = false; break; }
          }
          if (!free) break;
        }
      } catch { free = false; }
      scopes.set('shadowContext', free);
    }
    return scopes.get('shadowContext');
  }

  function classPaintRoots(node, scopes) {
    if (node !== document.body && node !== document.documentElement && !largeScopes.has(node)) return null;
    const previous = classSnapshots.get(node), current = node.getAttribute('class');
    if (previous === undefined) return null;
    if (previous === current) return [];
    const before = new Set((previous || '').split(/\s+/).filter(Boolean)), after = new Set((current || '').split(/\s+/).filter(Boolean));
    const changed = [...new Set([...before, ...after])].filter(name => before.has(name) !== after.has(name));
    if (changed.some(name => !/^[\w-]+$/.test(name))) return null;
    const documentRoot = node === document.documentElement || node === document.body;
    if (documentRoot ? [...shadowRoots].some(root => root.host === node) || !shadowContextFree(scopes) : hasDescendantShadow(node)) return null;
    if (!scopes.has('classRules')) {
      const selectors = []; let count = 0, valid = true;
      const inspect = rules => {
        // A flat sheet larger than the remaining proof budget cannot succeed.
        // Reject it before materializing thousands of CSSOM rule wrappers on
        // every search-field or sticky-header class change.
        if (rules.length > 8192 - count) { valid = false; return; }
        for (const rule of rules) {
          if (++count > 8192 || rule.type === 3) { valid = false; return; }
          if (rule.selectorText) selectors.push(rule);
          if (rule.cssRules) inspect(rule.cssRules);
          if (!valid) return;
        }
      };
      const sheetRules = [];
      let topLevelCount = 0;
      try {
        for (const sheet of [...document.styleSheets, ...document.adoptedStyleSheets]) {
          if (sheet === shadowSheet || sheet.ownerNode?.id?.startsWith('oled-night-')) continue;
          if (!sheet) { valid = false; break; }
          let rules;
          try { rules = sheet.cssRules; }
          catch (error) { rules = error.name === 'SecurityError' ? fetchedSheetRules(sheet) : null; }
          if (!rules) { valid = false; if (fetchedSheets.get(sheet) === 'pending') continue; break; }
          topLevelCount += rules.length;
          if (topLevelCount > 8192) { valid = false; break; }
          sheetRules.push(rules);
        }
        if (valid) for (const rules of sheetRules) { inspect(rules); if (!valid) break; }
      } catch { valid = false; }
      scopes.set('classRules', valid ? selectors : null);
    }
    const selectors = scopes.get('classRules'); if (!selectors) return null;
    const affected = changed.length ? new RegExp('\\.(?:' + changed.join('|') + ')(?![\\w-])') : /$a/;
    const roots = new Set(), oldProbe = document.createElement(node.localName), newProbe = document.createElement(node.localName);
    if (previous !== null) oldProbe.setAttribute('class',previous);
    if (current !== null) newProbe.setAttribute('class',current);
    for (const rule of selectors) {
      const text = rule.selectorText;
      // Most rules cannot depend on this changed class. Inspect declarations
      // only for possible dependencies; reading every unrelated declaration
      // made repeated flyout class changes synchronous page-wide CSSOM work.
      if (!affected.test(text) && !text.includes('\\') && !/\[\s*class\b/i.test(text)) continue;
      if (changesOnlyInteractionBehavior(rule.style)) continue;
      if (text.includes('\\')) {
        // Utility sheets contain many escaped names such as .lg\:flex.
        // Unrelated names do not invalidate this proof. Decode only to detect
        // a possible dependency; affected escaped selectors stay conservative.
        const decoded = text.replace(/\\(?:([0-9a-f]{1,6})[\t\n\f\r ]?|([^\n\r\f]))/gi, (_, hex, char) => {
          const code = hex && parseInt(hex, 16);
          return hex ? String.fromCodePoint(code > 0 && code <= 0x10ffff ? code : 0xfffd) : char;
        });
        if (affected.test(decoded) || /\[\s*class\b/i.test(decoded)) return null;
      }
      // Unrelated substring/prefix class selectors cannot invalidate this
      // proof when their truth value is identical before and after the edit.
      for (const attribute of text.match(/\[\s*class\b[^\]]*\]/gi) || []) {
        try { if (oldProbe.matches(attribute) !== newProbe.matches(attribute)) return null; }
        catch { return null; }
      }
      if (!affected.test(text)) continue;
      for (const selector of text.split(/,(?![^()]*\))/)) {
        if (!affected.test(selector)) continue;
        // Only a plain ancestor compound followed by a descendant selector:
        // no :has(), sibling effects, nesting, or changed subject state.
        const parts = selector.trim().split(/\s+/), index = parts.findLastIndex(part => affected.test(part));
        // Only this node's class changed, so a plain descendant-chain ancestor
        // compound must match one of its unchanged ancestors. When one cannot
        // (an editor's absent .ve-loading state), the selector matches nothing
        // before or after this edit. Later ancestor class edits are observed
        // and proven separately. An ancestor whose class changed in this same
        // delivery is proven against this node's new class, so neither proof
        // would see the old match: keep the conservative path then.
        const leading = parts.slice(0, Math.max(index, 0)), batch = scopes.get('classTargets');
        if (index > 0 && batch && ![...batch].some(other => other !== node && other.contains(node)) && leading.every(part => !affected.test(part) && /^(?:(?:html|body|:root)?(?:\.[\w-]+|:not\(\.[\w-]+\))+|html|body|:root)$/.test(part))) {
          try { if (leading.some(part => !parentOf(node)?.closest(part))) continue; }
          catch { return null; }
        }
        if (index < 0 || index === parts.length - 1 || !parts.slice(0,index+1).every(part => /^(?:(?:html|body|:root)?(?:\.[\w-]+|:not\(\.[\w-]+\))+|html|body|:root)$/.test(part))) return null;
        const suffix = parts.slice(index+1).join(' ');
        if (/^[>+~]|:has\(|&|::part|::slotted/.test(suffix)) return null;
        const tail = suffix.replace(/::?(?:before|after)\b/g, '');
        try { for (const target of node.querySelectorAll(tail)) { roots.add(target); if (roots.size > 64) return null; } }
        catch { return null; }
      }
    }
    return [...roots];
  }

  // Resolve a nested rule against its parent, so native CSS nesting stays a
  // bounded list of elements. A bare & outside a rule means the root, and an
  // & inside an attribute value is text: both stay uncertain.
  function resolvedSelector(text, parent) {
    if (/:host|::part|::slotted|\[[^\]]*&/.test(text) || !parent && text.includes('&')) throw Error('Uncertain selector scope');
    return parent ? nestedSelectors(text, [`:is(${parent})`]).join(', ') : text;
  }
  const withoutPseudoElements = selector => selector.replace(/::?(?:before|after|placeholder)\b/g, '');

  // `broad` marks a list that needs the page polarity checked again.
  function pageSheetSelectors(node) {
    if (!node.sheet) return node.isConnected ? [] : null;
    let count = 0, length = 0, keyframes = false; const selectors = [];
    const add = selector => {
      if ((length += selector.length) > 131072) throw Error('Uncertain selector scope');
      selectors.push(withoutPseudoElements(selector));
    };
    const inspect = (rules, parent) => {for(const rule of rules) {
      if (++count > 2048 || rule.type === 3) throw Error('Unbounded or indirect sheet');
      // A font face defines glyphs for a family name. It applies no color and
      // no selector; nothing here reads fonts. Other global definitions such
      // as @property can set colors and keep the conservative path below.
      if (rule.type === 5) continue;
      if (rule.type === 7) {
        // Popup modules append opacity/transform entry keyframes repeatedly.
        // These properties remain native, just like compositor-only inline
        // writes. They introduce no paint consumer to find across unrelated,
        // possibly unreadable sheets. Color/geometry/custom-property animation
        // definitions still require the conservative consumer search below.
        for (const frame of rule.cssRules) {
          if (++count > 2048) throw Error('Unbounded keyframe definition');
          if (Array.from(frame.style).some(property =>
            !/^(?:opacity|transform|translate|rotate|scale|will-change|animation-timing-function)$/.test(property))) keyframes = true;
        }
        continue;
      }
      let subject = parent;
      if (rule.selectorText) {
        subject = resolvedSelector(rule.selectorText, parent);
        // Event hit testing does not alter any color, image, geometry or
        // generated paint we measure. A late tooltip module often sets this
        // on every citation child; rereading those children is wasted work.
        if (rule.style.length && !changesOnlyInteractionBehavior(rule.style)) add(subject);
        if (parent) selectors.broad = true;
      } else if (!rule.cssRules) {
        // Declarations written after a nested rule belong to its parent.
        if (!parent || !rule.style) throw Error('Global stylesheet definition');
        if (!changesOnlyInteractionBehavior(rule.style)) add(parent);
      }
      if(rule.cssRules) inspect(rule.cssRules, subject);
    }};
    try {
      inspect(node.sheet.cssRules);
      if (count > 512 || length > 32768) selectors.broad = true;
      // Keyframe definitions affect animation subjects, rather than every
      // article node. Include every authored animation declaration, including
      // variables and inactive states; uncertain scopes retain the full scan.
      if (keyframes) {
        let total = 0;
        const animations = (rules, parent) => {for (const rule of rules) {
          if (++total > 8192 || rule.type === 3) throw Error('Unknown animation scope');
          // A new keyframe definition can affect animation names/shorthands.
          // Global duration/iteration resets (often in reduced-motion rules)
          // introduce no animation subject and must not promote this to a
          // page-wide scan.
          const subject = rule.selectorText ? resolvedSelector(rule.selectorText, parent) : parent;
          if (subject && rule.style && rule.type !== 7 && Array.from(rule.style).some(p => /^(?:-webkit-)?animation(?:-name)?$/.test(p))) {
            selectors.push(withoutPseudoElements(subject));
          }
          if (rule.type !== 7 && rule.cssRules) animations(rule.cssRules, subject);
        }};
        for (const sheet of [...document.styleSheets, ...document.adoptedStyleSheets]) {
          if (sheet === shadowSheet || sheet.ownerNode?.id?.startsWith('oled-night-')) continue;
          animations(sheet.cssRules);
        }
        selectors.push('[style*="animation" i]');
      }
      return selectors;
    } catch {return null;}
  }

  // The elements a sheet newly added to the document can restyle, or null when
  // that is not known or is most of the page.
  function sheetTargets(node) {
    const selectors = pageSheetSelectors(node), targets = new Set();
    if (!selectors) return null;
    try {
      for (const selector of new Set(selectors)) for (const target of document.querySelectorAll(selector)) {
        if (target === document.body || target === document.documentElement || targets.size >= 200) return null;
        targets.add(target);
      }
    } catch { return null; }
    return targets;
  }

  function pageSheetFingerprint(node) {
    try {
      if (!node.isConnected || !node.sheet) return null;
      const parts = []; let length = 0;
      for (const rule of node.sheet.cssRules) {
        const text = rule.cssText; length += text.length;
        if (length > 262144) return null;
        parts.push(text);
      }
      return parts.join('\n') + '\n' + node.sheet.disabled + '\n' + node.media;
    } catch { return null; }
  }

  function opaqueSheetState(node) {
    if (!node.isConnected || node.localName !== 'link' || !node.sheet) return null;
    const sheet = node.sheet;
    try { void sheet.cssRules; return null; }
    catch (error) { if (error.name !== 'SecurityError') return null; }
    // Opaque linked rules cannot be edited through page CSSOM. Retain sheet
    // identity and mutable media/disabled state for duplicate notifications.
    // Native load completion still takes the conservative path below: pending
    // imports can finish after the parent sheet first becomes available.
    try {
      return {sheet, key:JSON.stringify([
        ...['rel','href','media','type','title','crossorigin','integrity','referrerpolicy','disabled'].map(name=>node.getAttribute(name)),
        node.disabled, sheet.disabled, sheet.media.mediaText
      ])};
    } catch { return null; }
  }

  function recheckSignature(node) {
    return JSON.stringify([node.getAttribute(MARK), node.getAttribute('style'), applied.get(node) ?? null,
      originalSurface.get(node) ?? null, textTiers.get(node) ?? null, nativeInk.get(node) ?? null]);
  }

  function queuePageSheet(node, loaded = false, nativeLoad = false) {
    warmStateRules();
    if (node.isConnected && node.getRootNode() === document) learnThemeAttributes([node.sheet]);
    const before = sheetSnapshots.get(node), scope = node.isConnected ? node.getRootNode() : before?.scope;
    // Every decision runs in its own task after mutation delivery, and enable()
    // and adoptShadowRoot() record the sheets already present. A sheet first
    // seen disconnected was inserted and removed between two deliveries, so no
    // decision ever saw it (a banner inserts and removes styles while building).
    if (!node.isConnected && before === undefined) { unavailableSheets.delete(node); return; }
    const opaque = opaqueSheetState(node);
    if (loaded && !nativeLoad && opaque && before?.opaque?.sheet === opaque.sheet && before.opaque.key === opaque.key) return;
    if (scope instanceof ShadowRoot) {
      if (node.isConnected) sheetSnapshots.set(node,{selectors:null,fingerprint:null,opaque,scope}); else sheetSnapshots.delete(node);
      pendingTrees.add(scope.host);
      return;
    }
    // A style element's load event follows its text mutation. Compare the
    // complete bounded CSSOM, not just selectors: declaration-only edits must
    // invalidate paint. Large readable sheets retain the conservative path;
    // opaque linked sheets use the identity and state proof above.
    const fingerprint = pageSheetFingerprint(node);
    if (loaded && fingerprint !== null && before?.fingerprint === fingerprint) return;
    const after = node.isConnected ? pageSheetSelectors(node) : [];
    const previous = before?.selectors;
    if(node.isConnected) sheetSnapshots.set(node,{selectors:after,fingerprint,opaque,scope}); else sheetSnapshots.delete(node);
    const full = () => {polarityDirty = true;pendingTrees.add(document.documentElement)};
    const pending = unavailableSheets.get(node);
    if (!node.isConnected) unavailableSheets.delete(node);
    else if (node.localName === 'link' && !node.sheet) {
      // Only a sheet missing since before the first measurement has a
      // complete record. Content decided before a later link was inserted
      // is not in it, so that sheet keeps the whole-document path.
      if (!measuredElements && (!pending || pending.applied)) unavailableSheets.set(node, {elements: new Set(), applied: false});
      else if (measuredElements && pending?.applied) unavailableSheets.delete(node);
    }
    // A linked sheet observed before its CSSOM existed. Every batch since
    // then either measured with the sheet applied or recorded its elements.
    // Its native load is redundant for the former: decide only the recorded
    // elements again. Imports can finish after the parent sheet exists, and
    // an unreadable or overflowing record keeps the whole-document path.
    else if (pending && loaded && nativeLoad && previous?.length === 0) {
      unavailableSheets.delete(node);
      let direct = pending.elements !== null;
      try { if (direct) for (const rule of node.sheet.cssRules) if (rule.type === 3) { direct = false; break; } }
      catch { direct = false; }
      if (direct) {
        polarityDirty = true;
        for (const element of pending.elements) {
          if (!element.isConnected) continue;
          if (isMedia(element) || element.closest(MEDIA_SELECTOR) || preservesColor(element)) { pendingTrees.add(element); continue; }
          if (!sheetRechecks.has(element)) sheetRechecks.set(element, recheckSignature(element));
          pendingSelf.add(element);
        }
        return;
      }
    }
    // Document selectors cannot pierce a shadow boundary. Matching hosts are
    // scanned with their roots; ::part/:host/::slotted remain uncertain above.
    if (after === null || previous === null) {full();return;}
    const roots = new Set();
    try {for(const selector of new Set([...(previous || []),...(after || [])])) {
      for(const target of document.querySelectorAll(selector)) {
        roots.add(target); if(roots.size > 2048 || target === document.body || target === document.documentElement) {full();return;}
      }
    }} catch {full();return;}
    if (roots.size && (previous?.broad || after?.broad)) polarityDirty = true;
    for(const root of roots) pendingTrees.add(root);
  }

  // Dark Reader's documented opt-out. Running both left its grey
  // (#181a1b) painted over our black; while we style the page it stands down.
  function lockDarkReader(on) {
    const head = document.head;
    if (typeof head?.querySelector !== "function") return;
    const lock = head.querySelector(`meta[name="darkreader-lock"][${MARK}-lock]`);
    if (!on) { lock?.remove(); return; }
    if (lock || head.querySelector('meta[name="darkreader-lock"]')) return;
    const meta = document.createElement("meta");
    meta.name = "darkreader-lock";
    meta.setAttribute(`${MARK}-lock`, "");
    document.head.append(meta);
  }

  function watchRootTheme() {
    themeObserver?.disconnect();
    themeObserver = new MutationObserver((records) => {
      if (!observer) return;
      if (records.some(({ attributeName: name, target, oldValue }) => !OBSERVE.attributeFilter.includes(name) &&
          !name.startsWith(MARK) && THEME_ATTRIBUTE.test(name) && oldValue !== target.getAttribute(name))) {
        polarityDirty = true;
        pendingTrees.add(document.documentElement);
        schedule();
      }
    });
    for (const node of [document.documentElement, document.body]) if (node) themeObserver.observe(node, { attributes: true, attributeOldValue: true });
  }

  function onMutations(records, scheduleBatch = true) {
    if (layerOrder) ensureLayerOrder();
    const ownBackgrounds = recentBackgroundWrites;
    recentBackgroundWrites = new Map();
    const ownShared = recentSharedBackgrounds;
    recentSharedBackgrounds = new Map();
    // A later page write changes the complete attribute and must be processed.
    // Only our still-identical color write is redundant. This map lives for
    // one delivery, is bounded, and is cleared on disable/flush as well.
    records = records.filter(record => record.type !== 'attributes' || record.attributeName !== 'style' ||
      !ownBackgrounds.has(record.target) || ownBackgrounds.get(record.target) !== record.target.getAttribute('style'));
    records = records.filter(record => record.type !== 'attributes' || record.attributeName !== SHARED_BG ||
      !ownShared.has(record.target) || ownShared.get(record.target) !== record.target.getAttribute(SHARED_BG));
    // Navigation scripts often close every menu on every scroll/focus event,
    // assigning aria-expanded=false even to already-closed controls. Compare
    // the first old value with the final value for this delivery before any
    // invalidation or controlled-menu traversal. Real transitions still queue
    // both the trigger and its menu; changes to other attributes stay visible.
    const stateChanges = new Map();
    records = records.filter(record => {
      if (record.type !== 'attributes' || (record.attributeName !== 'class' && !stateAttribute(record.attributeName))) return true;
      let names = stateChanges.get(record.target);
      if (!names) stateChanges.set(record.target, names = new Set());
      if (names.has(record.attributeName)) return false;
      names.add(record.attributeName);
      return record.oldValue !== record.target.getAttribute(record.attributeName);
    });
    if (!records.length) return;
    const seenAttributes = new Map();
    const backgroundScopes = new Map();
    const changedRoots = new Set();
    const removed = [];
    const invalidatedAncestors = new Set();
    backgroundScopes.set('classTargets', new Set(records.filter(record => record.attributeName === 'class').map(record => record.target)));
    // Inspect the complete delivery first: a descendant edit and a row's class
    // toggle can arrive together in either order. Never reuse an earlier ink
    // proof after external styles, content, attributes or children changed.
    for (const record of records) {
      let node = record.target;
      if (record.type === "attributes") {
        if (["style", MARK].includes(record.attributeName) && overridesIntact(node) &&
            inlineSignature(node) === (inlineStyles.get(node) || "")) continue;
        if (record.attributeName === "class" && paintContainers.has(node)) node = parentAcrossShadow(node);
      } else if (!(node instanceof Element)) node = parentOf(node);
      for (; node && !invalidatedAncestors.has(node); node = parentAcrossShadow(node)) {
        invalidatedAncestors.add(node); containerPaint.delete(node);
      }
    }
    const deferredRestyles = new Map();
    const checkedSheets = new Set();
    // One component insert reports every nested wrapper as added. The CSSOM
    // cannot change within a delivery, so one look at each sheet is enough.
    const checkSheet = sheet => {
      if (checkedSheets.has(sheet)) return;
      checkedSheets.add(sheet);
      queuePageSheet(sheet);
    };
    for (const record of records) {
      const target = record.target;
      if (record.attributeName === "class" && deferImageClass(target)) continue;
      if (record.attributeName === "style" && !deferredRestyles.has(target))
        deferredRestyles.set(target, inlineSignature(target) !== (inlineStyles.get(target) || "") && deferRestyle(target));
      const copies = mediaCopies.get(target);
      if (copies && (record.type === "childList" || record.attributeName === "class" ||
          (record.attributeName === "style" && !deferredRestyles.get(target) && inlineSignature(target) !== (inlineStyles.get(target) || "")))) {
        queueMediaCopies(resizedCopies(target, copies));
      }
      const scope = target.getRootNode();
      if (scope instanceof ShadowRoot && shadowRoots.has(scope)) changedRoots.add(scope);
      // Class/state records were already deduplicated above. Avoid allocating
      // another per-row set for every animated background transition.
      if (record.type === "attributes" && record.attributeName !== 'class' && !stateAttribute(record.attributeName)) {
        let names = seenAttributes.get(target);
        if (!names) seenAttributes.set(target, names = new Set());
        if (names.has(record.attributeName)) continue;
        names.add(record.attributeName);
      }
      if (isPageSheet(target) || (record.type === "characterData" && isPageSheet(parentOf(target)))) {
        checkSheet(isPageSheet(target) ? target : parentOf(target));
      } else if (record.type === "childList") {
        removed.push(...record.removedNodes);
        if (record.removedNodes.length === 1 && record.addedNodes.length === 1) {
          const previous = record.removedNodes[0], next = record.addedNodes[0];
          if (applied.get(previous) && !previous.isConnected && next instanceof Element &&
              next.localName === previous.localName && !applied.has(next) && !next.hasAttribute(MARK)) noteLostPaint(next, previous);
        }
        for(const node of [...record.addedNodes,...record.removedNodes]) {
          if(isPageSheet(node)) checkSheet(node);
          else if(node instanceof Element) for(const sheet of node.querySelectorAll('style, link[rel~="stylesheet"]')) if(isPageSheet(sheet)) checkSheet(sheet);
        }
        for (const node of record.addedNodes) if (node.nodeType === Node.ELEMENT_NODE) pendingTrees.add(node);
        // A retired structural foreground may gain or lose direct text.
        // Recheck its owner only, as with an editor's local text changes.
        if (target instanceof Element &&
            (target.isContentEditable || largeScopes.has(target) || target === document.body || target === document.documentElement) &&
            [...record.addedNodes, ...record.removedNodes].some(node => node.nodeType === Node.TEXT_NODE))
          pendingSelf.add(target);
      } else if (record.type === "characterData" && parentOf(target) &&
          (parentOf(target).isContentEditable || largeScopes.has(parentOf(target)) ||
            parentOf(target) === document.body || parentOf(target) === document.documentElement)) {
        pendingSelf.add(parentOf(target));
      } else if (record.attributeName === SHARED_BG) {
        pendingTrees.add(target);
      } else if (record.attributeName === "class" || stateAttribute(record.attributeName)) {
        if (record.attributeName === 'class') {
          const roots = classPaintRoots(target, backgroundScopes);
          classSnapshots.set(target, target.getAttribute('class'));
          if (roots) {
            for (const node of roots) pendingTrees.add(node);
            if (roots.includes(document.body) || roots.includes(document.documentElement)) polarityDirty = true;
            if (target === document.body || target === document.documentElement) startShadowDiscoveryWalk();
            continue;
          }
        }
        // Sites often switch their own theme with a class on <html>/<body>.
        if (target === document.documentElement || target === document.body) polarityDirty = true;
        // Class changes can restyle the whole subtree through descendant selectors.
        if (record.attributeName === "class" && fastBackgroundState(target, backgroundScopes)) continue;
        if (themeAttributes.has(record.attributeName)) themeSwitched.add(target);
        pendingTrees.add(target);
        // Expanded controls commonly reveal a sibling menu. Its existing
        // descendants can acquire a new surface without their own mutation.
        if (record.attributeName === "aria-expanded") {
          const controlled = target.getAttribute("aria-controls");
          const menu = controlled && target.getRootNode().getElementById?.(controlled);
          if (menu) pendingTrees.add(menu);
          else if (parentOf(target) && parentOf(target) !== document.body && parentOf(target) !== document.documentElement && childCountOf(parentOf(target)) <= 20) pendingTrees.add(parentOf(target));
        }
      } else if (!overridesIntact(target)) {
        if (record.attributeName === "style" && applied.get(target) && target.hasAttribute(MARK) &&
            !rulePaint.has(target) && !target.getAttribute("style")?.includes("--oln-")) noteLostPaint(target);
        // Frameworks can replace style/attributes without changing any page
        // color property. The cached decision is not proof it is still applied.
        pendingTrees.add(target);
      } else if (record.attributeName === "style") {
        const signature = inlineSignature(target);
        if (!deferredRestyles.get(target) && signature !== (inlineStyles.get(target) || "")) {
          inlineStyles.set(target, signature);
          if (target === document.documentElement || target === document.body) polarityDirty = true;
          // Custom properties and inherited ink can restyle descendants.
          pendingTrees.add(target);
        }

      }
    }
    // Navigation and virtualized lists discard entire component trees. Release
    // our strong references on that mutation, including in background tabs,
    // rather than waiting for the sheet health timer or frame polling.
    if (removed.length) releaseDetachedComponents(removed);
    if (localSpriteWaiters.size && records.some(record => record.type === 'childList')) {
      for (const svg of localSpriteWaiters) {
        if (!svg.isConnected) { localSpriteWaiters.delete(svg); continue; }
        const use = svg.querySelector('use'), href = use?.getAttribute('href') || use?.getAttribute('xlink:href') || '';
        let id; try { id = decodeURIComponent(href.slice(1)); } catch { localSpriteWaiters.delete(svg); continue; }
        if (!href.startsWith('#')) { localSpriteWaiters.delete(svg); continue; }
        if (svg.getRootNode().getElementById(id)) { localSpriteWaiters.delete(svg); pendingTrees.add(svg); }
      }
    }
    for (const root of changedRoots) if (shadowRoots.has(root)) ensureShadowSheet(root);
    if (scheduleBatch && (pendingTrees.size || pendingSelf.size || polarityDirty)) {
      schedule(!nativeTextInputTurn);
      pageUpdatedAt = performance.now();
    }
  }

  const ACCENT = `input[${MARK}~="bg"], textarea[${MARK}~="bg"], select[${MARK}~="bg"], button[${MARK}~="bg"] { accent-color: #66a3ff; }`;
  const propertyRules = () => PROPS.map(key => `@property --oln-${key} { syntax: "*"; inherits: false; }`).join("\n");

  // The document copy is wrapped in the theme layer, which holds neither
  // @property rules nor unforced declarations; a shadow root gets all of it.
  function overrideRules(layered = false) {
    // Use ID-level specificity without requiring an ID on page elements.
    // Multi-class + tag !important selection rules must not beat our colors.
    // Consent widgets chain up to three IDs with !important (OneTrust's
    // "#banner #group button#handler"), so every priority token repeats four
    // IDs. Color, profile and logo tokens rise together to keep their order.
    // The outer marker still scopes every override; measurement still opts out.
    const on = `:is([${MARK}], #oled-night-color-priority#oled-night-color-priority#oled-night-color-priority#oled-night-color-priority):not([${MEASURE}], [${MEASURE}] *):not([${MEASURE_SELF}])`;
    const onPseudo = `:is([${MARK}], #oled-night-color-priority#oled-night-color-priority#oled-night-color-priority#oled-night-color-priority):not([${MEASURE}], [${MEASURE}] *):not([${MEASURE_PSEUDO}])`;
    const slotted = `:is([${MARK}], #oled-night-color-priority#oled-night-color-priority#oled-night-color-priority#oled-night-color-priority):not([${MEASURE}]):not([${MEASURE_PSEUDO}])`;
    return `
      /* Each paint variable belongs to its marked element (and its pseudos).
         Inheriting thousands of unused values makes updates invalidate and
         retain style data throughout unrelated descendants. Theme controls
         such as --oln-strength still inherit. Generated-paint variables must
         also reach their originating element's before/after/placeholder. */
      ${layered ? "" : propertyRules()}
      [${MARK}~="bg"]${on} { background-color: var(--oln-bg) !important; }
      [${MARK}~="img"]${on} { background-image: var(--oln-img) !important; }
      [${MARK}~="shadow"]${on} { box-shadow: var(--oln-shadow) !important; }
      [${MARK}~="fg"]${on} { color: var(--oln-fg) !important; }
      [${MARK}~="tshadow"]${on} { text-shadow: var(--oln-tshadow) !important; }
      [${MARK}~="ink"]${on} { -webkit-text-fill-color: var(--oln-ink) !important; }
      [${MARK}~="caret"]${on} { caret-color: var(--oln-caret) !important; }
      /* A component can force its slotted children's colors with !important
         from inside its shadow tree (Microsoft store buttons). For important
         declarations the inner tree outranks every outer rule and the style
         attribute, so only the copy of this sheet adopted by that shadow
         root can answer. These selectors match nothing in the document.
         Like other pseudo-element rules they use the narrow pseudo switch. */
      ${[["fg", "color"], ["ink", "-webkit-text-fill-color"], ["bg", "background-color"], ["bt", "border-top-color"], ["br", "border-right-color"],
        ["bb", "border-bottom-color"], ["bl", "border-left-color"]].map(([key, property]) =>
        `:host(:not([${MEASURE}])) ::slotted([${MARK}~="${key}"]${slotted}) { ${property}: var(--oln-${key}) !important; }`).join(" ")}
      [${MARK}~="placeholder"]${onPseudo}::placeholder { --oln-placeholder: inherit !important; color: var(--oln-placeholder) !important; -webkit-text-fill-color: var(--oln-placeholder) !important; }
      [${MARK}~="field"]${on} { color-scheme: dark !important; }
      /* Native popup paint may use white for transparent <option> rows even
         when the closed select inherits a dark color scheme (Chrome/Windows).
         Give unmodified rows a real dark surface and readable text. */
      select[${MARK}~="field"] :is(option, optgroup):not([${MARK}~="bg"]):not([${MEASURE}], [${MEASURE}] *):not([${MEASURE_SELF}]) { background-color: #18181c !important; }
      select[${MARK}~="field"] option:checked:not([${MARK}~="bg"]):not([${MEASURE}], [${MEASURE}] *):not([${MEASURE_SELF}]) { background-color: #1b3c60 !important; }
      select[${MARK}~="field"] :is(option, optgroup):not([${MARK}~="fg"]):not([${MEASURE}], [${MEASURE}] *):not([${MEASURE_SELF}]) { color: hsl(0 0% var(--oln-light, 88%)) !important; }
      select[${MARK}~="field"] :is(option, optgroup):not([${MEASURE}], [${MEASURE}] *):not([${MEASURE_SELF}]) { -webkit-text-fill-color: currentColor !important; }
      [${MARK}~="field"]${on}:is(:autofill, :-webkit-autofill) { -webkit-text-fill-color: var(--oln-fg, #ddd) !important; caret-color: var(--oln-fg, #ddd) !important; box-shadow: 0 0 0 1000px var(--oln-bg, transparent) inset, 0 0 0 1000px var(--oln-cover, #101014) inset !important; }
      [${MARK}~="bt"]${on} { border-top-color: var(--oln-bt) !important; }
      [${MARK}~="br"]${on} { border-right-color: var(--oln-br) !important; }
      [${MARK}~="bb"]${on} { border-bottom-color: var(--oln-bb) !important; }
      [${MARK}~="bl"]${on} { border-left-color: var(--oln-bl) !important; }
      [${MARK}~="outline"]${on} { outline-color: var(--oln-outline) !important; }
      [${MARK}~="fill"]${on} { fill: var(--oln-fill) !important; }
      [${MARK}~="stroke"]${on} { stroke: var(--oln-stroke) !important; }
      [${MARK}~="stop"]${on} { stop-color: var(--oln-stop) !important; }
      [${MARK}~="blend"]${on} { mix-blend-mode: normal !important; }
      /* Small, meaningful icons faded for a light page need some contrast
         after their surrounding light surface becomes black. */
      img[${MARK}~="faded-icon"]${on} { opacity: 0.65 !important; filter: drop-shadow(0 0 1px #888) !important; }
      [${MARK}~="asset-icon"]${on}:where(:not([${LOGO}], [${LOGO_INK}])) { filter: drop-shadow(0 0 0.75px #ddd) drop-shadow(0 0 0.75px #ddd) !important; }
      img[${MARK}~="asset-icon"][${LOGO}]${on} { filter: invert(1) hue-rotate(180deg) drop-shadow(0 0 0.75px #ddd) !important; }
      [${MARK}~="icon-invert"]${on} { filter: invert(1) !important; }
      [${MARK}~="sprite-ink"]${on} { filter: var(--oln-sprite-ink) !important; }
      img[${LOGO_INK}]:is(*, #oled-night-logo-priority#oled-night-logo-priority#oled-night-logo-priority#oled-night-logo-priority):not([${MEASURE}], [${MEASURE}] *):not([${MEASURE_SELF}]) { filter: url("#oled-night-logo-ink") !important; }
      [${NOANIM}], [${NOANIM}] *, [${NOANIM}]::before, [${NOANIM}]::after, [${NOANIM}] *::before, [${NOANIM}] *::after { transition: none !important; }
      [${NOANIM_SELF}], [${NOANIM_SELF}]::before, [${NOANIM_SELF}]::after { transition: none !important; }
      [${NOANIM}][${MOTION}], [${NOANIM}] [${MOTION}], [${NOANIM_SELF}][${MOTION}] { transition: var(--oln-motion) !important; }
      [${MARK}~="before-bg"]${onPseudo}::before { --oln-before-bg: inherit !important; background-color: var(--oln-before-bg) !important; }
      [${MARK}~="before-ink"]${onPseudo}::before { --oln-before-ink: inherit !important; filter: var(--oln-before-ink) !important; }
      [${MARK}~="after-ink"]${onPseudo}::after { --oln-after-ink: inherit !important; filter: var(--oln-after-ink) !important; }
      [${MARK}~="before-img"]${onPseudo}::before { --oln-before-img: inherit !important; background-image: var(--oln-before-img) !important; }
      [${MARK}~="before-shadow"]${onPseudo}::before { --oln-before-shadow: inherit !important; box-shadow: var(--oln-before-shadow) !important; }
      [${MARK}~="before-fg"]${onPseudo}::before { --oln-before-fg: inherit !important; color: var(--oln-before-fg) !important; }
      [${MARK}~="after-bg"]${onPseudo}::after { --oln-after-bg: inherit !important; background-color: var(--oln-after-bg) !important; }
      [${MARK}~="after-img"]${onPseudo}::after { --oln-after-img: inherit !important; background-image: var(--oln-after-img) !important; }
      ${["before", "after"].map(pseudo => `[${MARK}~="${pseudo}-edge"]${onPseudo}::${pseudo} { --oln-${pseudo}-edge: inherit !important; border-color: var(--oln-${pseudo}-edge) !important; }`).join("\n")}
      [${MARK}~="after-shadow"]${onPseudo}::after { --oln-after-shadow: inherit !important; box-shadow: var(--oln-after-shadow) !important; }
      [${MARK}~="after-fg"]${onPseudo}::after { --oln-after-fg: inherit !important; color: var(--oln-after-fg) !important; }
      ${["before", "after"].map(pseudo => `[${MARK}~="${pseudo}-tick"]${onPseudo}::${pseudo} {
        --oln-${pseudo}-tick: inherit !important; border-color: var(--oln-${pseudo}-tick) !important;
      }`).join(" ")}
      ${["before", "after"].map(pseudo => `[${MARK}~="${pseudo}-choice"]${onPseudo}::${pseudo} {
        --oln-${pseudo}-choice: inherit !important; border-color: #000 !important; outline-color: var(--oln-${pseudo}-choice) !important;
      }`).join(" ")}
      input[${MARK}~="bg"], textarea[${MARK}~="bg"], select[${MARK}~="bg"], button[${MARK}~="bg"] { color-scheme: dark !important; }
      ${layered ? "" : ACCENT + selectionRules("")}
    `;
  }

  const EARLY_HOLD_MS = 2000;
  // Painted before the page has any content, so a white page never flashes.
  function installEarly() {
    // A transparent embed must be allowed to show the host's backdrop.
    // Its paint cannot be classified before <body> and stylesheets exist.
    if (!isTopFrame) return;
    if (Settings.prefersNativeColors(hostname())) return;
    // Wait for the parsed form/provider on auth URLs before touching the page.
    if (AUTH_PATH.test(location.pathname)) return;
    if (colorsApi().usesNativeChatTheme(hostname())) {
      // Either document-start script can run first. As soon as both are
      // present the browser has the saved color, without a storage round trip.
      globalThis.applyOledChatStartup = () => {
        const color = globalThis.oledChatStartupSurface;
        if (!color || earlyChatSheet) return;
        earlyChatSheet = new CSSStyleSheet();
        earlyChatSheet.replaceSync(`@layer ${LAYER} { ${EMPTY_CHAT}, ${EMPTY_CHAT} body { background-color: ${color} !important; } }`);
        document.adoptedStyleSheets = [...document.adoptedStyleSheets, earlyChatSheet];
      };
      globalThis.applyOledChatStartup();
      return;
    }
    if (document.getElementById("oled-night-early")) return;
    const early = document.createElement("style");
    early.id = "oled-night-early";
    const ground = "html, body { background: #000 !important; color-scheme: dark !important; }";
    early.textContent = `${ground} html body { opacity: 0 !important; }`;
    (document.head || document.documentElement).appendChild(early);
    setTimeout(() => { if (early.isConnected) early.textContent = ground; }, EARLY_HOLD_MS);
  }

  function removeEarly() {
    document.getElementById("oled-night-early")?.remove();
    delete globalThis.applyOledChatStartup;
    if (earlyChatSheet) {
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter(item => item !== earlyChatSheet);
      earlyChatSheet = null;
    }
  }

  function styleAmazonSearch(root) {
    root.setAttribute("data-oled-night-amazon-search", "");
    const amazon = 'html[data-oled-night-amazon-search]:is(*, #oled-night-profile-priority#oled-night-profile-priority#oled-night-profile-priority#oled-night-profile-priority)';
    const style = document.getElementById("oled-night-sheet");
    style.appendChild(document.createTextNode(`@layer ${LAYER} {
      ${amazon} {
        --oln-amazon-ink: hsl(0 0% var(--oln-light, 88%));
        --oln-amazon-muted: hsl(0 0% max(40%, calc(var(--oln-light, 88%) - 16%)));
        --oln-amazon-panel: color-mix(in srgb, var(--oled-night-page) calc(var(--oln-strength, .72) * 100%), #414247);
        /* Amazon's shared color tokens. The page leaves them undefined, so newer
           widgets (same-day carousel, recommendation decks) use light fallbacks. */
        --aok-sfs-color-page-primary-normal-bg: var(--oled-night-page);
        --aok-sfs-color-page-secondary-normal-bg: var(--oln-amazon-panel);
        --aok-sfs-color-page-primary-normal-fg: var(--oln-amazon-ink);
        --aok-sfs-color-page-secondary-normal-fg: var(--oln-amazon-muted);
        --aok-sfs-color-page-primary-normal-border: #424449;
        --aok-sfs-color-page-secondary-normal-border: #424449;
        --aok-sfs-color-link-normal-fg: #8fc5ff;
        --aok-sfs-color-interaction-selected-content-hover-bg: #303137;
        --aok-sfs-color-interaction-unselected-normal-bg: var(--oln-amazon-panel);
        --aok-sfs-color-interaction-unselected-normal-fg: var(--oln-amazon-ink);
      }
      /* Badges ("Amazon Exclusive") keep a fixed white face; keep their ink dark. */
      ${amazon} .a-badge { --aok-sfs-color-page-primary-normal-fg: #0f1111; --aok-sfs-color-page-secondary-normal-fg: #565959; }
      ${amazon} body, ${amazon} :is(#search, #a-page, .s-result-item, .puis-card-container, .s-card-container, .s-desktop-content, .s-navigation-indent-1, .a-box, .a-box-inner, .a-cardui, .a-section.a-text-center, .a-popover-inner, .a-popover-wrapper, .s-desktop-toolbar,
          /* White color swatch row behind the "+18 other colors" link. */ .s-color-swatch-container) {
        background-color: var(--oled-night-page) !important; color: var(--oln-amazon-ink) !important;
      }
      ${amazon} :is(#search h1, #search h2, #search h3, .a-color-base, .a-price, .a-list-item, .a-dropdown-prompt, .a-expander-prompt, .a-expander-header) { color: var(--oln-amazon-ink) !important; }
      ${amazon} :is(.a-color-secondary, .a-color-tertiary, .a-price.a-text-price, .a-size-small.a-color-base) { color: var(--oln-amazon-muted) !important; }
      ${amazon} :is(#search, .a-popover-inner, #sac-autocomplete-results-container) a:not(.a-button-text) { color: #8fc5ff !important; }
      ${amazon} :is(#search, .a-popover-inner) a:not(.a-button-text):hover { color: #c5e1ff !important; }
      ${amazon} :is(input:not([type]), input[type=text], input[type=search], select, option, .a-button-dropdown, .a-dropdown-container .a-button-inner, .a-expander-header, .a-popover-header, .s-pagination-item, .s-suggestion-container, .s-suggestion, .nav-flyout, .nav-flyout-content, .autocomplete-results-container, #nav-search-bar-form .nav-fill) {
        background-color: var(--oln-amazon-panel) !important; color: var(--oln-amazon-ink) !important;
      }
      ${amazon} :is(.s-suggestion:hover, .a-dropdown-link:hover, .s-pagination-item:hover, .a-expander-header:hover) { background-color: #303137 !important; }
      /* .a-button-normal: white size filter toggles, whose labels carry the forced light ink. */
      ${amazon} :is(.s-background-color-platinum, .puis-status-badge-container, .a-button-base, .a-button-base .a-button-inner, .a-button-normal, .a-button-normal .a-button-inner,
          .nav-assistant, .shortcut-help-container, .nav-search-field, .nav-search-scope, .nav-search-facade, .hmenu, .hmenu-item, .s-carousel-button) {
        color: var(--oln-amazon-ink) !important; background-color: var(--oln-amazon-panel) !important;
      }
      ${amazon} :is(.a-button-base .a-button-text, .a-button-normal .a-button-text, .nav-search-label, .nav-signin-tooltip-footer, .nav-flyout .nav-text, .nav-flyout .nav-title) { color: var(--oln-amazon-ink) !important; }
      ${amazon} :is(.nav-flyout a.nav-a, .nav-assistant-link) { color: #8fc5ff !important; }
      ${amazon} :is(.nav-assistant-heading, .shortcut-help-text) { color: var(--oln-amazon-ink) !important; }
      ${amazon} :is(.s-image, .s-image-square-aspect img, .s-product-image-container img) { mix-blend-mode: normal !important; }
      ${amazon} :is(.a-button-primary, .a-button-primary .a-button-text, .a-button-primary .a-button-inner, .a-button-primary .a-icon, #nav-search-submit-text) { color: #0f1111 !important; }
      ${amazon} :is(.a-box, .puis-card-border, .s-pagination-item, .a-divider-normal) { border-color: #424449 !important; }
      /* Parts that hard-code their own colors: the Prime "FREE delivery" line,
         the sort dropdown label, sponsored carousel cards, the "Narrow your
         search" tiles, recommendation decks and the cart sidebar. */
      ${amazon} :is(.a-icon-prime-with-text, .a-button-dropdown .a-button-text, .a-dropdown-label) { color: var(--oln-amazon-ink) !important; }
      /* Link-styled text that is not itself a link ("One-time purchase"). */
      ${amazon} #search .a-color-link { color: #8fc5ff !important; }
      /* "Crazy-good finds" carousel: a white info panel under each product. */
      ${amazon} #search .haul-puis-widget-product-info-container > .a-section { background-color: var(--oled-night-page) !important; }
      ${amazon} :is(#search .a-carousel-card > div, #ewc-compact-body, .ewc-compact-head, .ewc-item .ewc-item-quantity, .ewc-multi-cart-dropdown) {
        background-color: var(--oled-night-page) !important; color: var(--oln-amazon-ink) !important;
      }
      ${amazon} :is(.scx-stt-tile-container, .a-cardui-deck) { background-color: var(--oln-amazon-panel) !important; color: var(--oln-amazon-ink) !important; }
      ${amazon} .scx-stt-tile-container :is(span, a, div) { color: var(--oln-amazon-ink) !important; }
      /* Same-day delivery carousel ("Delivered in 39 minutes"): a beige wrapper
         around its header, and text parts named only in module classes. */
      ${amazon} #search [id^="CardInstance"] .a-section:has(> [class*="HeaderContainer"]) { background-color: var(--oln-amazon-panel) !important; }
      ${amazon} #search [id^="CardInstance"] :is([class*="ProductName"], [class*="RatingValue"], [class*="DeliveryText"], [class*="DeliveryText"] span, [class*="DeliveryTitle"], [class*="DeliveryTitle"] :not([class*="inutes"])) { color: var(--oln-amazon-ink) !important; }
      ${amazon} #search [id^="CardInstance"] [class*="ReviewCount"] { color: var(--oln-amazon-muted) !important; }
      ${amazon} #search [id^="CardInstance"] [class*="ShopNowText"] { color: #8fc5ff !important; }
      ${amazon} .nav-assistant .plus-sign-color { color: var(--oln-amazon-ink) !important; }
      /* Cart sidebar body. Its quantity stepper keeps its white face and dark
         icons, so it gets dark ink instead of the inherited light ink. */
      ${amazon} #nav-flyout-ewc .nav-flyout-body { background-color: var(--oled-night-page) !important; color: var(--oln-amazon-ink) !important; }
      ${amazon} #nav-flyout-ewc :is(.a-stepper-inner-container, .a-stepper-inner-container *) { color: #0f1111 !important; }
      ${amazon} :is(#search [class*="_discountText"], #nav-flyout-ewc .a-color-price) { color: #ff7a8a !important; }
      ${amazon} .ewc-scroller::-webkit-scrollbar-track { background: var(--oled-night-page) !important; }
    }`));
  }

  function startInvertAssist() {
    const UNFLIP = "data-oled-night-unflip", KEEP = "data-oled-night-keep-flip", SCRIM = "data-oled-night-scrim", LIFT = "data-oled-night-invert-ink";
    const colors = colorsApi(), queue = new Set();
    const vector = (source) => /^data:image\/svg|\.svg(?:[?#"')]|$)|image\/svg/i.test(source || "");
    const logo = (img) => /logo|wordmark|brand/i.test(`${img.id} ${img.className} ${img.alt} ${img.currentSrc || img.src}`) ||
      !!img.closest('header, [role="banner"], a[href="/"]');
    const darkNeutral = (color) => color && colors.luminance(color) < .1 && colors.chroma(color) < .05;
    const canvasDark = () => {
      for (const node of [document.body, document.documentElement]) {
        const fill = node && colors.parseColor(getComputedStyle(node).backgroundColor);
        if (fill && fill.a >= .5) return colors.luminance(fill) < .2;
      }
      return false;
    };
    let darkCanvas = false, needsLogoFilter = false;
    const visit = (element) => {
      if (element.localName === "img") {
        const src = element.currentSrc || element.src;
        const svg = vector(src);
        const keep = svg && logo(element);
        element.toggleAttribute(KEEP, keep);
        const liftInk = !keep && !darkCanvas && ((!svg && homeArtwork(element)) ||
          (namedWordmark(element) && element.width <= MAX_WORDMARK_WIDTH && element.height <= 160)) && !isProductMedia(element);
        needsLogoFilter ||= liftInk;
        element.toggleAttribute(LIFT, liftInk);
        return;
      }
      if (element.hasAttribute(SCRIM) || /^(script|style|link|meta|head|svg|path)$/.test(element.localName)) return;
      const style = getComputedStyle(element), image = style.backgroundImage;
      if (image.includes("url(")) {
        element.toggleAttribute(UNFLIP, !vector(image) && !childCountOf(element) && !textOf(element).trim() &&
          element.offsetWidth >= 24 && element.offsetHeight >= 24);
      } else if (!darkCanvas && image.includes("gradient(")) {
        const stops = (image.match(/rgba?\([^)]*\)/g) || []).map(token => colors.parseColor(token));
        if (stops.length && stops.every(stop => stop && (stop.a === 0 || darkNeutral(stop))) && stops.some(stop => stop.a < 1)) {
          writeInline(element, new Map([["--oln-scrim-img", image.replace(/rgba?\([^)]*\)/g, token => `rgba(255, 255, 255, ${colors.parseColor(token).a})`)]]));
          element.setAttribute(SCRIM, "img");
        }
      }
      const fill = colors.parseColor(style.backgroundColor);
      if (!darkCanvas && fill && fill.a >= .15 && fill.a < .95 && darkNeutral(fill)) {
        writeInline(element, new Map([["--oln-scrim", `rgba(255, 255, 255, ${fill.a})`]]));
        element.setAttribute(SCRIM, element.hasAttribute(SCRIM) ? "img bg" : "bg");
      }
    };
    let frame = 0;
    const flush = () => {
      frame = 0;
      darkCanvas = canvasDark();
      needsLogoFilter = false;
      for (const node of queue) {
        if (!node.isConnected || (queue.size > 1 && covered(node, queue))) continue;
        visit(node);
        for (const child of node.querySelectorAll("*")) visit(child);
      }
      if (needsLogoFilter) ensureInkFilter(document, "logo");
      queue.clear();
    };
    const observer = new MutationObserver(records => {
      for (const record of records) {
        if (record.type === "childList") { for (const node of record.addedNodes) if (node.nodeType === Node.ELEMENT_NODE) queue.add(node); }
        else if (!record.attributeName?.startsWith("data-oled-night")) queue.add(record.target);
      }
      if (queue.size && !frame) frame = setTimeout(flush, 16);
    });
    observer.observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "style", "src", "srcset"] });
    queue.add(document.documentElement);
    frame = setTimeout(flush, 0);
    return () => {
      observer.disconnect();
      clearTimeout(frame);
      for (const element of document.querySelectorAll(`[${UNFLIP}], [${KEEP}], [${SCRIM}], [${LIFT}]`)) {
        for (const name of [UNFLIP, KEEP, SCRIM, LIFT]) element.removeAttribute(name);
        writeInline(element, new Map([["--oln-scrim", null], ["--oln-scrim-img", null]]));
      }
    };
  }

  // Firefox ignores SVG filters on the root element, so it keeps Automatic.
  const filtersRoot = () => !CSS.supports("-moz-appearance", "none");
  // Inverting turns white into pure black, so Soft Dark recolors instead.
  function invertsLightPage(site) {
    return settings.lightInvert && resolvedAppearance(settings) !== "soft" && filtersRoot() && !darkPage && !sceneCanvas?.isConnected && !protectedPlayer?.isConnected && (site === "global" || site === "on") && !colorsApi().usesNativeSafeMode(hostname());
  }

  // The page's filter covers its videos too, whatever they carry themselves, so
  // a page that plays a protected one is recolored instead of inverted.
  function watchProtectedVideo() {
    const look = event => {
      if (event.target?.localName !== "video" || event.type !== "encrypted" && !event.target.mediaKeys) return;
      protectedPlayer = event.target;
      enable();
    };
    for (const type of VIDEO_EVENTS) document.addEventListener(type, look, true);
    return () => { for (const type of VIDEO_EVENTS) document.removeEventListener(type, look, true); };
  }

  function startLightInvert() {
    const vector = (img) => /^data:image\/svg|\.svg(?:[?#]|$)|image\/svg/i.test(img.currentSrc || img.src);
    const branded = (img) => /logo|wordmark|brand/i.test(`${img.id} ${img.className} ${img.alt} ${img.currentSrc || img.src}`) || !!img.closest('header, [role="banner"], a[href="/"]');
    // A colorful drawing is a picture, not ink: it keeps its own colors. So
    // does a colored logo, except that its black lettering is lifted.
    const drawings = new Map();
    const kindOf = (img) => {
      const source = img.currentSrc || img.src;
      if (!drawings.has(source)) {
        if (!img.complete) return "picture";
        let sample = null;
        try { sample = logoSample(img, source); } catch {}
        const colorful = sample?.solid ? sample.colorful / sample.solid : 0;
        const lowInk = sample?.clear > sample?.total * .1 && sample.muted > sample.solid * .8 && sample.light < sample.solid * .1;
        drawings.set(source, colorful <= (branded(img) ? .05 : .4) ? "ink" : lowInk || sample.black / sample.solid > .02 ? "mixed" : "picture");
      }
      return drawings.get(source);
    };
    const foreign = (img) => { try { return !img.crossOrigin && /^https?:/.test(img.currentSrc) && new URL(img.currentSrc).origin !== location.origin; } catch { return false; } };
    // A small see-through picture with thin dark lines is an icon. The pixels
    // of another site's picture cannot be read, so for a small one in a
    // labelled link the filter itself looks for thin dark lines.
    const lineIcons = new Map();
    const lineIcon = (img) => {
      const source = img.currentSrc || img.src;
      if (!img.complete || img.width < 12 || img.height < 12 || img.width > 96 || img.height > 96 || foreign(img)) return false;
      if (!lineIcons.has(source)) {
        let sample = null;
        try { sample = logoSample(img, source); } catch {}
        lineIcons.set(source, sample || null);
      }
      const sample = lineIcons.get(source);
      return !!sample?.solid && (sample.solid < sample.total * .5 && sample.black > sample.solid * .1 ||
        sample.clear > sample.total * .2 && sample.black > sample.solid * .95 && labelled(img.closest('a, [role="link"]')));
    };
    const labelled = (link) => !!link && !!(link.textContent.trim() || link.getAttribute("aria-label"));
    const mark = (img) => vector(img) && (branded(img) || img.height < 120) && !isProductMedia(img);
    // Black words in a see-through picture, such as a scanned notice.
    const inkWords = new Map();
    const inkPicture = (img) => {
      const source = img.currentSrc || img.src;
      if (!img.complete || img.height < 12 || img.height >= 120 || img.width < img.height || /\.jpe?g/i.test(source) || foreign(img)) return false;
      if (!inkWords.has(source)) {
        inkWords.set(source, false);
        // Thin letters fade away in a small copy, so the height stays large.
        if (inkWords.size <= 60 && img.naturalWidth) try {
          const scale = Math.min(1, 64 / img.naturalHeight), canvas = document.createElement("canvas");
          canvas.width = Math.max(1, Math.min(1280, img.naturalWidth * scale));
          canvas.height = Math.max(1, img.naturalHeight * scale);
          const context = canvas.getContext("2d", { willReadFrequently: true });
          context.drawImage(img, 0, 0, img.naturalWidth * scale, canvas.height);
          const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
          let solid = 0, black = 0, inky = 0, colorful = 0;
          for (let i = 0; i < data.length; i += 4) {
            if (data[i + 3] < 128) continue;
            solid++;
            const max = Math.max(data[i], data[i + 1], data[i + 2]);
            if (max < 40) black++;
            else if (max < 110) inky++;
            else if (max - Math.min(data[i], data[i + 1], data[i + 2]) > 60) colorful++;
          }
          inkWords.set(source, solid > 0 && solid * 8 < data.length && black > solid * .4 && black + inky > solid * .7 && colorful <= solid * .05);
        } catch {}
      }
      return inkWords.get(source);
    };
    // A short embedded picture of one pale color stands in for a photo that has
    // not arrived. It is a plain surface, so it goes dark with the page.
    const standIns = new Map();
    const standIn = (img) => {
      const source = img.currentSrc || img.src;
      if (source.length > 30000 || !/^data:image\/(?!svg)/i.test(source) || !img.complete || !img.naturalWidth) return false;
      if (!standIns.has(source)) {
        if (standIns.size >= 200) standIns.clear();
        let plain = false;
        try {
          const canvas = document.createElement("canvas");
          canvas.width = canvas.height = 12;
          const context = canvas.getContext("2d", { willReadFrequently: true });
          context.drawImage(img, 0, 0, 12, 12);
          const { data } = context.getImageData(0, 0, 12, 12), { flat } = describePixels(data);
          plain = !!flat && ["r", "g", "b"].every((name, channel) => data.every((value, i) => i % 4 !== channel || Math.abs(value - flat[name]) <= 4));
        } catch {}
        standIns.set(source, plain);
      }
      return standIns.get(source);
    };
    // An embedded picture with nothing in it only lends its box to its own
    // ground, and a mask cuts that ground into an icon.
    const blanks = new Map();
    const cutIcon = (img) => {
      const source = img.currentSrc || img.src;
      if (source.length > 2000 || !/^data:image\/(?!svg)/i.test(source) || !img.complete || !img.naturalWidth) return false;
      if (!blanks.has(source)) {
        if (blanks.size >= 200) blanks.clear();
        let blank = false;
        try {
          const canvas = document.createElement("canvas");
          canvas.width = canvas.height = 12;
          const context = canvas.getContext("2d", { willReadFrequently: true });
          context.drawImage(img, 0, 0, 12, 12);
          blank = context.getImageData(0, 0, 12, 12).data.every((value, i) => i % 4 !== 3 || !value);
        } catch {}
        blanks.set(source, blank);
      }
      if (!blanks.get(source) || img.width > 64 || img.height > 64) return false;
      const computed = getComputedStyle(img);
      return computed.maskImage.startsWith("url(") && computed.backgroundImage === "none";
    };
    return globalThis.OledNightLightInvert.start({
      colors: colorsApi(), layer: LAYER, preserve: COLOR_CONTROL, surfaceOf: computed => surfaceInfo(computed, colorsApi().gradientBody), writeInline, standIn, mediaFace,
      staysFlipped: (img) => mark(img) && kindOf(img) === "ink" || !vector(img) && (standIn(img) || cutIcon(img) || inkPicture(img) && !isProductMedia(img)),
      needsLift: (img) => mark(img) && kindOf(img) === "mixed" || !vector(img) && (homeArtwork(img) || namedWordmark(img) && img.width <= MAX_WORDMARK_WIDTH && img.height <= 160 || lineIcon(img)) && !isProductMedia(img),
      needsLineLift: (img) => !vector(img) && foreign(img) && img.width >= 12 && img.height >= 12 && img.width <= 160 && img.height <= 160 &&
        !/\.jpe?g/i.test(img.currentSrc) && labelled(img.closest('a, button, [role="button"], [href]')) && !isProductMedia(img),
      addLiftFilter: (kind) => ensureInkFilter(document, kind),
      isDarkPage: detectDarkPage, onDarkPage: enable, sheetTargets,
      onScene: (canvas) => { sceneCanvas = canvas; enable(); }
    });
  }

  function startNativeChat() {
    // A sheet owned by the document survives ChatGPT replacing its root or
    // reconciling its head. Keep the app's authored light theme and controls.
    const surface = resolvedAppearance(settings) === "soft" ? "#101014" : "#000";
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(`@layer ${LAYER} {
      /* Native ChatGPT tokens (current app shell and legacy web UI). Only its
         dark theme's base surfaces change: code, dialogs, controls, selection,
         photographic media and inherited native ink retain their own palette. */
      html:is([data-theme="dark"], .dark) {
        --app-color-background-surface: ${surface} !important;
        --app-color-background-surface-under: ${surface} !important;
        --main-surface-primary: ${surface} !important;
        --bg-primary: ${surface} !important;
      }
      html:is([data-theme="dark"], .dark),
      html:is([data-theme="dark"], .dark) body {
        background-color: ${surface} !important;
      }
      /* ChatGPT's file preview draws spreadsheet cells on a canvas and keeps a
         light grid even in the dark theme, marking it data-popcorn-dark-mode="false".
         Canvas pixels cannot be recolored, so invert only that grid (hue-rotate
         keeps the selection blue). Its own dark mode and the light theme stay native. */
      html:is([data-theme="dark"], .dark) [data-testid="popcorn-viewport-host"][data-popcorn-dark-mode="false"] {
        filter: invert(1) hue-rotate(180deg) !important;
      }
      /* DOCX and PDF file previews render as white paper pages (PDF pages on
         canvas) in the dark theme too. Invert the page; flip DOCX images back. */
      html:is([data-theme="dark"], .dark) :is(.codex-docx-preview, [data-artifact-pdf-page="true"]),
      html:is([data-theme="dark"], .dark) .codex-docx-preview :is(img, picture, video, canvas, object, embed) {
        filter: invert(1) hue-rotate(180deg) !important;
      }
      html[data-oled-night-dim] :is(img, video):where(:not([${PROTECTED}])) { filter: brightness(0.78) !important; }
      html :focus-visible { outline-color: #66a3ff !important; }
    }`);

    let root, previousTheme, rememberedDark, savedDark;
    let starting = isTopFrame && !AUTH_PATH.test(location.pathname);
    let guardIndex = -1, guardColor, stopped = false, storageReady = false;
    const markers = {"data-oled-night-root": "", "data-oled-night-chatgpt": "",
      "data-oled-night-page": "none", "data-oled-night-mode": "native", "data-oled-night-version": VERSION};
    const watch = new MutationObserver(() => sync());

    function sync(recheck = false) {
      if (stopped || !document.documentElement) return;
      if (!document.adoptedStyleSheets.includes(sheet)) {
        document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
      }
      if (root !== document.documentElement) {
        root = document.documentElement;
        previousTheme = undefined;
        watch.disconnect();
        watch.observe(document, {childList: true});
        watch.observe(root, {attributes: true, attributeFilter: ["class", "data-theme", ...Object.keys(markers)]});
      }
      let restored = false;
      for (const [key, value] of Object.entries(markers)) {
        if (root.getAttribute(key) === value) continue;
        root.setAttribute(key, value);
        restored = true;
      }
      if (restored) {
        root.style.setProperty("--oled-night-page", surface);
        applyTuning();
      }
      if (!isTopFrame) return;
      const theme = root.matches('.dark, [data-theme="dark"]') ? "dark" :
        root.matches('.light, [data-theme="light"]') ? "light" : "";
      if (!recheck && previousTheme === theme) return;
      previousTheme = theme;
      // The loading screen can advertise light immediately before mounting
      // a dark app. Only an actual chat page can replace the saved preference.
      if (theme && document.querySelector('main, [role="main"]')) {
        rememberedDark = theme === "dark";
        if (storageReady && savedDark !== rememberedDark) {
          savedDark = rememberedDark;
          chrome.storage.local.set({oledChatDark: savedDark}).catch(() => {});
        }
      } else if (theme === "dark") rememberedDark = true;
      const nextColor = starting && (rememberedDark ?? (globalThis.oledChatStartupSurface || prefersDark())) ? surface : null;
      if (guardColor === nextColor) return;
      guardColor = nextColor;
      if (guardIndex >= 0) sheet.deleteRule(guardIndex);
      guardIndex = guardColor ? sheet.insertRule(`@layer ${LAYER} { ${EMPTY_CHAT}, ${EMPTY_CHAT} body { background-color: ${guardColor} !important; } }`, sheet.cssRules.length) : -1;
    }
    globalThis.applyOledChatStartup = () => sync(true);
    sync();
    if (isTopFrame) chrome.storage.local.get("oledChatDark").then(value => {
      if (stopped) return;
      storageReady = true;
      savedDark = value.oledChatDark;
      rememberedDark ??= savedDark;
      sync(true);
    }).catch(() => {});
    // A light page without a main landmark must not keep the startup color.
    let finishTimer;
    function loaded() {
      sync(true);
      finishTimer = setTimeout(() => { starting = false; sync(true); }, 5000);
    }
    if (isTopFrame) {
      if (document.readyState === "complete") loaded();
      else addEventListener("load", loaded, {once: true});
    }
    return () => {
      stopped = true;
      watch.disconnect();
      clearTimeout(finishTimer);
      removeEventListener("load", loaded);
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter(item => item !== sheet);
    };
  }

  const SELECTION = "data-oled-night-selection";
  let selectedScope = null;
  function syncSelection() {
    if (document.documentElement.getAttribute("data-oled-night-page") === "none") {
      stopSelection();
      return;
    }
    document.addEventListener("selectionchange", updateSelection);
    updateSelection();
  }

  function stopSelection() {
    document.removeEventListener("selectionchange", updateSelection);
    selectedScope?.removeAttribute(SELECTION);
    selectedScope = null;
  }

  function updateSelection() {
    const selection = document.getSelection();
    const range = selection?.rangeCount && !selection.isCollapsed && selection.getRangeAt(0);
    const node = range && range.commonAncestorContainer;
    const scope = node instanceof Element ? node : (node && parentOf(node)) || null;
    if (scope === selectedScope) return;
    selectedScope?.removeAttribute(SELECTION);
    selectedScope = scope;
    selectedScope?.setAttribute(SELECTION, "");
  }

  function selectionRules(root) {
    const paint = "background-color: #1769c9 !important; color: white !important; -webkit-text-fill-color: white !important; text-shadow: none !important;";
    const scope = root ? `${root}:not([data-oled-night-page="none"])` : ":host";
    return `${scope}::selection, ${scope} :is(input, textarea, [${SELECTION}], [${SELECTION}] *)::selection { ${paint} }
      ${scope} ::-moz-selection { ${paint} }`;
  }

  function installSheet() {
    if (document.getElementById("oled-night-sheet")) return;
    const root = `html[data-oled-night-root]:is(*, #oled-night-profile-priority#oled-night-profile-priority#oled-night-profile-priority#oled-night-profile-priority):not([${MEASURE}])`;
    const surface = `${root}:not([${MEASURE_ROOT}])`;
    const sheet = document.createElement("style");
    sheet.id = "oled-night-sheet";
    sheet.textContent = `
      ${propertyRules()}
      @layer ${LAYER} {
      ${root}:not([data-oled-night-page="none"]), ${root}:not([data-oled-night-page="none"]) body { color-scheme: dark !important; }
      ${surface}:not([data-oled-night-page="none"]), ${surface}:not([data-oled-night-page="none"]) body { background: var(--oled-night-page, #000) !important; }
      /* With a background on the root, body paints its own as a box, above
         z-index: -1 content. Its own stacking context keeps a section photo
         placed there (AlphaSense's closing banner) in front of that box, as
         it was while the page's body color still propagated to the canvas. */
      ${root}:not([data-oled-night-page="none"]) body { isolation: isolate !important; }
      /* Measuring the page's own color swaps our black out for one style read.
         A site fade on the root (Chakra's body background transition) would
         otherwise start from our black, and a light page would read as dark. */
      html[data-oled-night-root]:is([${MEASURE}], [${MEASURE_ROOT}]), html[data-oled-night-root]:is([${MEASURE}], [${MEASURE_ROOT}]) body { transition: none !important; }
      ${surface}[data-oled-night-transparent-frame]:not([data-oled-night-page="none"]), ${surface}[data-oled-night-transparent-frame]:not([data-oled-night-page="none"]) body { background: transparent !important; }
      ${root}[data-oled-night-transparent-frame]:not([data-oled-night-page="none"]), ${root}[data-oled-night-transparent-frame]:not([data-oled-night-page="none"]) body { color-scheme: light dark !important; }
      ${overrideRules(true)}
      html[data-oled-night-root] :focus-visible { outline-color: #66a3ff !important; }
      ${root}[data-oled-night-site="sofi-help"]:is([data-oled-night-mode="oled"], [data-oled-night-mode="soft"]) :has(> input[type="search"]:focus-visible) {
        outline: 2px solid #66a3ff !important; outline-offset: 2px !important;
      }
      ${selectionRules(root)}
      html[data-oled-night-root][data-oled-night-dim]:not([data-oled-night-invert], [data-oled-night-light-invert]) :is(img, video):where(:not([${PROTECTED}])) { filter: brightness(0.78) !important; }
      html[data-oled-night-root]:not([data-oled-night-invert]) canvas[data-oled-night-veil] { filter: brightness(0.3) !important; }
      html[data-oled-night-invert] { filter: invert(1) hue-rotate(180deg) !important; background: #fff !important; }
      html[data-oled-night-root]:not([data-oled-night-invert]) img[${LOGO}] { filter: invert(1) hue-rotate(180deg) !important; }
      html[data-oled-night-root]:not([data-oled-night-invert]) img[${LOGO_INK}] { filter: url("#oled-night-logo-ink") !important; }
      /* Analytics paints SVG labels independently of HTML color. Lift only
         its axis and legend ink, leaving the data series and swatches intact. */
      ${root}[data-oled-night-site="google-analytics"]:is([data-oled-night-mode="oled"], [data-oled-night-mode="soft"]) :is(ga-line-chart, ga-bar-chart, pie-chart) :is(.x-axis, .y-axis, .legend) :is(text, tspan):not([${MEASURE}], [${MEASURE}] *):not([${MEASURE_SELF}]) {
        fill: hsl(0 0% var(--oln-light, 88%)) !important;
      }
      /* This map is a light Google Maps canvas. Filter the map pixels alone;
         its controls, attribution, and unrelated canvases keep normal paint. */
      ${root}[data-oled-night-site="google-analytics"]:is([data-oled-night-mode="oled"], [data-oled-night-mode="soft"]) ga-geo-chart-simple canvas:not([${MEASURE}], [${MEASURE}] *):not([${MEASURE_SELF}]) {
        filter: invert(1) hue-rotate(180deg) !important;
      }
      /* Docs pages and Sheets cell grids draw their paper and ink together.
         Filter the bitmap on display so the document keeps its source pixels. */
      ${root}[data-oled-night-site="google-docs"]:is([data-oled-night-mode="oled"], [data-oled-night-mode="soft"]) :is(canvas.kix-canvas-tile-content, .grid-container > [id$="-grid-table-container"] > canvas):not([data-oled-night-preserve-colors], [data-oled-night-preserve-colors] *):not([${MEASURE}], [${MEASURE}] *):not([${MEASURE_SELF}]) {
        filter: invert(1) hue-rotate(180deg) brightness(var(--oln-light, 88%)) !important;
      }
      /* Discord paints the unread and selected marks as small backgrounds
         inside its focusable server tree. Their opacity and size carry state. */
      ${root}[data-oled-night-site="discord"] [data-list-id="guildsnav"][role="tree"] [aria-hidden="true"] > span:is([class^="item_"], [class*=" item_"])[${MARK}~="bg"]:not([${MEASURE}], [${MEASURE}] *):not([${MEASURE_SELF}]) {
        background-color: hsl(0 0% var(--oln-light, 88%)) !important;
      }
      /* Apple's auth widget paints autofill with an inset shadow and explicit
         text-fill, independently of color. Cover UA autofill/preview paint in
         every input state; keep a separate focus outline visible. */
      ${root}[data-oled-night-site="apple-auth"]:not([data-oled-night-page="none"]):not([data-oled-night-invert]) .form-textbox :is(input.form-textbox-input, textarea.form-textarea) {
        background-color: var(--oled-night-page, #000) !important;
        color: hsl(0 0% var(--oln-light, 88%)) !important;
        -webkit-text-fill-color: hsl(0 0% var(--oln-light, 88%)) !important;
        caret-color: hsl(0 0% var(--oln-light, 88%)) !important;
        box-shadow: inset 0 0 0 1000px var(--oled-night-page, #000) !important;
      }
      ${root}[data-oled-night-site="apple-auth"]:not([data-oled-night-page="none"]):not([data-oled-night-invert]) .form-textbox :is(input.form-textbox-input, textarea.form-textarea):focus-visible {
        outline: 2px solid #66a3ff !important;
        outline-offset: -2px !important;
      }
      /* Amazon's monochrome disclosure/close sprites do not inherit text color.
         Limit the filter to these controls: the same sheet contains colored art. */
      ${root}[data-oled-night-site="amazon"]:not([data-oled-night-page="none"]):not([data-oled-night-invert]) :is(.a-expander-header .a-icon-section-expand, .a-expander-header .a-icon-section-collapse, .a-popover .a-icon-close, #nav-bell .nav-bell-icon, #abn-hamburger-menu .abn-hm-icon) {
        filter: brightness(0) invert(1) !important;
      }
      ${root}[data-oled-night-site="amazon"]:not([data-oled-night-page="none"]):not([data-oled-night-invert]) .a-expander-header :is(.a-icon-extender-expand, .a-icon-extender-collapse) {
        border-color: currentColor !important;
      }
      /* Amazon's white Compare SVG sits over darkened product cards. Reduce
         only the collapsed icon glare; restore full contrast when expanded. */
      ${root}[data-oled-night-site="amazon"]:not([data-oled-night-page="none"]):not([data-oled-night-invert]) .copilot-compare-on-image-button.cp-comparison-button-animated-collapsed {
        filter: brightness(0.72) !important;
      }
      /* Amazon's home cards and lower deck are white tiles over a pale page, so
         generic OLED mapping turns most of the page raised grey. Match the
         search fast path instead: true black cards with a visible outline. */
      html[data-oled-night-root][data-oled-night-site="amazon"][data-oled-night-mode="oled"]:not([data-oled-night-page="none"]):not([data-oled-night-invert]):is(*, #oled-night-profile-priority#oled-night-profile-priority#oled-night-profile-priority#oled-night-profile-priority) :is(.a-cardui, #gwm-Deck-btf, #gw-layout, .gw-card-layout) {
        background-color: var(--oled-night-page) !important;
      }
      html[data-oled-night-root][data-oled-night-site="amazon"][data-oled-night-mode="oled"]:not([data-oled-night-page="none"]):not([data-oled-night-invert]):is(*, #oled-night-profile-priority#oled-night-profile-priority#oled-night-profile-priority#oled-night-profile-priority) .a-cardui {
        outline: 1px solid #2c2d33 !important; outline-offset: -1px !important;
      }
      /* RES adds a light toolbar even on native-dark Reddit. Do not recolor
         unrelated white content or invert images elsewhere on the page. */
      ${root}[data-oled-night-site="reddit"]:not([data-oled-night-page="none"]):not([data-oled-night-invert]) .res-floater-belowNavbar {
        background-color: var(--oled-night-page, #000) !important;
        color: hsl(0 0% var(--oln-light, 88%)) !important;
        border: 1px solid #38383e !important;
      }
      ${root}[data-oled-night-site="reddit"]:not([data-oled-night-page="none"]):not([data-oled-night-invert]) .res-floater-belowNavbar :is(a, span, button) {
        color: hsl(0 0% var(--oln-light, 88%)) !important;
      }
      ${root}[data-oled-night-site="reddit"]:not([data-oled-night-page="none"]):not([data-oled-night-invert]) .res-floater-belowNavbar #RESAccountSwitcherIcon {
        filter: invert(1) !important;
      }
      /* Gmail: on black, unread (tr.zE) and read (tr.yO) rows only differ by
         font weight. Mark unread with an accent bar and full-brightness text,
         and step read rows down to the muted text level. */
      ${root}[data-oled-night-site="gmail"] tr.zA.zE { box-shadow: inset 3px 0 0 #8ab4f8 !important; }
      /* Gmail's dark theme paints the whole inbox and reader as one 80% grey
         rounded panel. It is the page canvas, not a raised card: make it black
         and keep a faint edge so the panel still reads against the sidebar. */
      ${root}[data-oled-night-site="gmail"][data-oled-night-mode="crush"]:not([data-oled-night-invert]) .bkK > .nH {
        background-color: #000 !important; box-shadow: 0 0 0 1px rgb(255 255 255 / .09) !important;
      }
      /* Gmail shows authored HTML mail on its own light canvas. Inheriting our
         dark color scheme resolves system colors such as WindowText to white,
         hiding whole paragraphs in mail with a white background. */
      ${root}[data-oled-night-site="gmail"]:not([data-oled-night-page="none"]):not([data-oled-night-invert]) .a3s {
        color-scheme: light !important;
      }
      ${root}[data-oled-night-site="gmail"]:not([data-oled-night-page="none"]):not([data-oled-night-invert]) :is(.ajR, .ajV)[role="button"] img.ajT { filter: brightness(0) invert(1) !important; opacity: .85 !important; }
      ${root}[data-oled-night-site="gmail"] tr.zA.zE td, ${root}[data-oled-night-site="gmail"] tr.zA.zE td * { color: hsl(0 0% var(--oln-light, 88%)) !important; }
      ${root}[data-oled-night-site="gmail"] tr.zA.yO td, ${root}[data-oled-night-site="gmail"] tr.zA.yO td * { color: hsl(0 0% max(40%, calc(var(--oln-light, 88%) * 0.66))) !important; }
      html[data-oled-night-invert] :is(img, video, iframe, embed, object) { filter: invert(1) hue-rotate(180deg) !important; }
      html[data-oled-night-invert] [data-oled-night-unflip] { filter: invert(1) hue-rotate(180deg) !important; }
      html[data-oled-night-invert] img[data-oled-night-keep-flip] { filter: none !important; }
      html[data-oled-night-invert] img[data-oled-night-invert-ink] { filter: url("#oled-night-logo-ink") invert(1) hue-rotate(180deg) !important; }
      html[data-oled-night-invert] [data-oled-night-scrim~="bg"] { background-color: var(--oln-scrim) !important; }
      html[data-oled-night-invert] [data-oled-night-scrim~="img"] { background-image: var(--oln-scrim-img) !important; }
      /* Amazon's dark line-art UI icons are drawn for its light bar. Flipping
         them back with the photos left a dark bell on the inverted dark bar. */
      html[data-oled-night-invert][data-oled-night-site="amazon"] :is(#nav-bell .nav-bell-icon, #abn-hamburger-menu img) { filter: none !important; }
      html[data-oled-night-root][data-oled-night-youtube] body,
      html[data-oled-night-root][data-oled-night-youtube] ytd-app,
      /* #content is also the transparent play overlay on Music thumbnails.
         Paint only known page canvases, never every repeated internal ID. */
      html[data-oled-night-root][data-oled-night-youtube] ytd-app > #content,
      html[data-oled-night-root][data-oled-night-youtube] ytd-page-manager > #content,
      html[data-oled-night-root][data-oled-night-youtube] ytmusic-app-layout > #content,
      html[data-oled-night-root][data-oled-night-youtube] ytd-page-manager { background-color: var(--oled-night-page) !important; }
      html[data-oled-night-root][data-oled-night-youtube] ytd-app {
        --yt-spec-text-primary: var(--oled-night-youtube-primary) !important;
        --yt-spec-text-secondary: var(--oled-night-youtube-secondary) !important;
      }
      html[data-oled-night-root][data-oled-night-youtube] yt-live-chat-app {
        background-color: var(--oled-night-page) !important;
        --yt-live-chat-background-color: var(--oled-night-page) !important;
        --yt-live-chat-header-background-color: var(--oled-night-page) !important;
        --yt-live-chat-primary-text-color: var(--oled-night-youtube-primary) !important;
        --yt-live-chat-secondary-text-color: var(--oled-night-youtube-secondary) !important;
      }
      /* YouTube Music paints its canvas, guide, header, player page and player
         bar from its own --ytmusic-* tokens (#030303 and #212121), which the
         --yt-* palette never reaches. Raised menus and dialogs keep #212121. */
      html[data-oled-night-root][data-oled-night-youtube] {
        --ytmusic-background: var(--oled-night-page) !important;
        --ytmusic-nav-bar: var(--oled-night-page) !important;
        --ytmusic-detail-header: var(--oled-night-page) !important;
        --ytmusic-player-page-background: var(--oled-night-page) !important;
        --ytmusic-player-bar-background: var(--oled-night-page) !important;
        --ytmusic-general-background-c: var(--oled-night-page) !important;
        --ytmusic-color-black4: var(--oled-night-page) !important;
      }
      }
      ${ACCENT}
      ${root}:not([data-oled-night-page="none"]) { scrollbar-color: rgb(58 58 66) transparent; }
    `;
    (document.head || document.documentElement).appendChild(sheet);
    layerRepairs = 0;
    ensureLayerOrder();
  }

  // The layer statement must come before every page stylesheet, including one
  // a page later inserts at the top of its head. Bounded, in case a page
  // insists on being first.
  function ensureLayerOrder() {
    const parent = document.head || document.documentElement;
    if (layerOrder?.parentNode === parent) {
      let node = layerOrder.previousElementSibling;
      while (node && (idOf(node)?.startsWith("oled-night-") ||
          !(node.localName === "style" || (node.localName === "link" && /\bstylesheet\b/i.test(node.rel || ""))))) node = node.previousElementSibling;
      if (!node) return;
    }
    if (layerRepairs++ >= 40) return;
    if (!layerOrder) {
      layerOrder = document.createElement("style");
      layerOrder.id = "oled-night-layer-order";
      layerOrder.textContent = `@layer ${LAYER};`;
    }
    parent.prepend(layerOrder);
  }

  function themeLayer() {
    const rules = document.getElementById("oled-night-sheet")?.sheet?.cssRules;
    if (rules) for (const rule of rules) if (rule.name === LAYER && rule.cssRules) return rule;
    return null;
  }

  function disable() {
    cancelTuning();
    stopSelection();
    if (frameHostWatch) {
      frameHostWatch.disconnect();
      frameHostWatch = null;
      clearTimeout(frameHostTimer);
      frameHostTimer = null;
      removeEventListener("load", recheckFrameHost);
    }
    for (const entry of spriteDocuments.values()) { entry.controller.abort(); entry.waiting.clear(); }
    spriteDocuments.clear();
    localSpriteWaiters.clear();
    stopNativeChat?.();
    stopNativeChat = null;
    stopInvertAssist?.();
    stopInvertAssist = null;
    stopLightInvert?.();
    stopLightInvert = null;
    stopYouTubeTheme?.();
    stopYouTubeTheme = null;
    document.removeEventListener("load", onSheetLoad, true);
    document.removeEventListener("loadeddata", onSheetLoad, true);
    document.removeEventListener("load", onImageLoad, true);
    for (const type of VIDEO_EVENTS) document.removeEventListener(type, onVideoState, true);
    for (const video of document.querySelectorAll(`[${PROTECTED}]`)) video.removeAttribute(PROTECTED);
    for (const type of INTERACTION_EVENTS) document.removeEventListener(type, onInteraction, true);
    if (flushHandle !== null) {
      if (flushTimer) clearTimeout(flushHandle); else cancelAnimationFrame(flushHandle);
    }
    flushHandle = null;
    flushScheduled = false;
    flushMicrotask = false;
    flushEpoch++;
    repairFrame = null;
    frameRepairs = 0;
    clearTimeout(settleTimer);
    settleTimer = null;
    clearTimeout(restyleTimer);
    restyleTimer = null;
    laggingRestyles.clear();
    restyleChecks.clear();
    restyles = new WeakMap();
    settleSelf.clear();
    settleTrees.clear();
    if (interactionFrame !== null) cancelAnimationFrame(interactionFrame);
    interactionFrame = null;
    nativeTextInputTurn = false;
    nativeTextInputEpoch++;
    refreshWaitSince = null;
    interactionSelf.clear();
    interactionTrees.clear();
    parsedShadowCursor = null;
    inlineStyles = new WeakMap();
    active = false;
    clearInterval(challengeTimer);
    challengeTimer = null;
    clearInterval(shadowHealthTimer);
    shadowHealthTimer = null;
    document.removeEventListener("visibilitychange", repairShadowSheets);
    document.removeEventListener("visibilitychange", scheduleShadowDiscovery);
    document.removeEventListener("visibilitychange", scheduleRefresh);
    if (shadowDiscoveryFrame !== null) cancelAnimationFrame(shadowDiscoveryFrame);
    shadowDiscoveryFrame = null;
    if (refreshFrame !== null) {
      if (refreshIdle) cancelIdleCallback(refreshFrame); else cancelAnimationFrame(refreshFrame);
    }
    refreshFrame = null;
    if (stateRulesWarmup !== null) {
      if (typeof cancelIdleCallback === 'function') cancelIdleCallback(stateRulesWarmup); else clearTimeout(stateRulesWarmup);
    }
    stateRulesWarmup = null;
    refreshBatchLimit = 32; bulkBatchLimit = 256;
    refreshRoots.clear();
    for (const root of [...themeSweeps.keys()]) endThemeSweep(root);
    parsingSurfaces.clear();
    basePaints.clear();
    unresolvedShadowHosts.clear();
    observer?.disconnect();
    observer = null;
    themeObserver?.disconnect();
    themeObserver = null;
    lockDarkReader(false);
    viewportObserver?.disconnect();
    viewportObserver = null;
    deferredPaint.clear();
    observedPaint.clear();
    hiddenWatch?.disconnect();
    hiddenSight?.disconnect();
    hiddenWatch = hiddenSight = null;
    hiddenPaint.clear();
    hiddenHiders.clear();
    paintContainers.clear();
    pendingTrees.clear();
    pendingSelf.clear();
    applied = new WeakMap();
    missingPaint = new WeakMap();
    rulePaint = new WeakMap();
    containerPaint = new WeakMap();
    nativeInk = new WeakMap();
    recentBackgroundWrites.clear();
    recentSharedBackgrounds.clear();
    sharedBackgrounds.clear();
    sharedBackgroundScope = null;
    document.getElementById('oled-night-row-paint')?.remove();
    simpleScopeFingerprint = null;
    compiledPaintScope = null;
    simpleScopeEpoch = 0;
    simpleScopeIdentities.clear();
    simpleScopeIdentity = 0;
    originalSurface = new WeakMap();
    mediaCopies = new WeakMap();
    coveredCopies = new WeakSet();
    canvasPaint = new WeakMap();
    canvasVisits = new WeakMap();
    canvasWatch?.disconnect(); canvasWatch = null;
    for (const canvas of [...veiledCanvases]) unveilCanvas(canvas);
    mediaCopyMeasurements = new WeakSet();
    textTiers = new WeakMap();
    removeEarly();
    const root = document.documentElement;
    for (const name of ["data-oled-night-root", "data-oled-night-youtube", "data-oled-night-chatgpt", "data-oled-night-page", "data-oled-night-transparent-frame", "data-oled-night-dim", "data-oled-night-invert", "data-oled-night-site", "data-oled-night-mode"]) root.removeAttribute(name);
    root.removeAttribute("data-oled-night-amazon-search");
    for (const name of ["--oled-night-page", "--oled-night-youtube-primary", "--oled-night-youtube-secondary", "--oln-light", "--oln-strength"]) root.style.removeProperty(name);
    document.getElementById("oled-night-sheet")?.remove();
    layerOrder?.remove();
    layerOrder = null;
    inlineLogoSamples.clear();
    logoChecked = new WeakMap();
    logoSeen = new WeakMap();
    logoBudget = 80;
    for (const scope of [document, ...shadowRoots]) {
      for (const resource of scope.querySelectorAll('[data-oled-night-logo-filter]')) resource.remove();
      if (scope !== document) { for (const type of INTERACTION_EVENTS) scope.removeEventListener(type, onInteraction, true); scope.removeEventListener("load", onImageLoad, true); scope.removeEventListener("slotchange", onSlotChange, true); }
      for (const node of scope.querySelectorAll(`[${MEASURE}], [${NOANIM}], [${MEASURE_SELF}], [${NOANIM_SELF}], [${MEASURE_PSEUDO}], [${MEASURE_ROOT}], [${LOGO}], [${LOGO_INK}], [${SHARED_BG}]`)) {
        for (const name of [MEASURE, NOANIM, MEASURE_SELF, NOANIM_SELF, MEASURE_PSEUDO, MEASURE_ROOT, LOGO, LOGO_INK, SHARED_BG]) node.removeAttribute(name);
      }
      for (const element of scope.querySelectorAll(`[${MARK}]`)) {
        element.removeAttribute(MARK);
        if (element.hasAttribute(RULE_PAINT)) { element.removeAttribute(RULE_PAINT); continue; }
        writeInline(element, new Map(PROPS.map(key => [`--oln-${key}`, null])));
      }
      if (scope !== document && shadowSheet) {
        try { scope.adoptedStyleSheets = scope.adoptedStyleSheets.filter((sheet) => sheet !== shadowSheet); } catch {}
      }
    }
    shadowRoots.clear();
    shadowSheet = null;
    styleViews.clear();
    inlineDraft = null;
    handledInteractions = new WeakSet();
    focusedSelects = new WeakSet();
  }

  const clamp = (value, min, max) => Math.max(min, Math.min(max, Number(value) || 0));

  // Brightness/contrast live in two root custom properties that every mapped
  // color references (custom properties also inherit into shadow trees).
  function applyTuning() {
    const host = hostname(), tuning = Settings.tuningFor(settings, host);
    const root = document.documentElement.style;
    const brightness = clamp(tuning.brightness, 40, 100);
    root.setProperty("--oln-light", `${brightness}%`);
    root.setProperty("--oln-strength", String(clamp(tuning.contrast, 0, 100) / 100));
    if (tuning.dimImages) {
      for (const video of document.getElementsByTagName("video")) markProtectedVideo(video);
      document.documentElement.setAttribute("data-oled-night-dim", "");
    }
    else document.documentElement.removeAttribute("data-oled-night-dim");
    // Only YouTube consumes this inherited palette. Other pages should not
    // carry unused values through every descendant during brightness changes.
    if (colorsApi().usesNativeSafeMode(host)) {
      root.setProperty("--oled-night-youtube-primary", `hsl(0 0% ${brightness}%)`);
      root.setProperty("--oled-night-youtube-secondary", `hsl(0 0% ${Math.max(40, brightness - 18)}%)`);
    } else {
      root.removeProperty("--oled-night-youtube-primary");
      root.removeProperty("--oled-night-youtube-secondary");
    }
  }

  function enable() {
    disable();
    if (isCaptchaProtectedAuth()) { active = true; return; }
    // A design editor's UI and canvas share color-bearing elements. Preserve
    // the entire document even for explicit recolor/invert overrides.
    if (Settings.prefersNativeColors(hostname())) { active = true; return; }
    if (isChallengePage()) {
      removeEarly();
      active = true;
      // Some challenges (press-and-hold, overlays) reveal the page in place.
      challengeTimer = setInterval(() => { if (!isChallengePage()) enable(); }, 1500);
      return;
    }
    const site = currentSiteMode();
    // Read the page's own background before any of our rules paint over it.
    const transparentFrame = isTransparentFrame();
    const nativeChat = colorsApi().usesNativeChatTheme(hostname());
    darkPage = !nativeChat && !colorsApi().usesNativeSafeMode(hostname()) && detectDarkPage();
    if (!nativeChat || site === "invert") installSheet();
    active = true;
    const root = document.documentElement;
    root.setAttribute("data-oled-night-root", "");
    root.setAttribute("data-oled-night-version", VERSION);
    if (transparentFrame) root.setAttribute("data-oled-night-transparent-frame", "");
    watchFrameHost();
    const profile = colorsApi().siteProfile(location.hostname) || colorsApi().siteProfile(hostname());
    if (profile) root.setAttribute("data-oled-night-site", profile);
    applyTuning();
    // Canvas-drawn apps (Sheets, Figma) can't be recolored element by element:
    // invert the whole page and flip real imagery back.
    if (site === "invert") {
      root.setAttribute('data-oled-night-mode', 'invert');
      root.setAttribute("data-oled-night-invert", "");
      root.setAttribute("data-oled-night-page", "none");
      stopInvertAssist ||= startInvertAssist();
      return;
    }
    // ChatGPT owns a complete native palette. Long streaming conversations must
    // never enter per-element measurement, mutation or interaction processing.
    // CSS follows its authored theme; light mode and raised surfaces stay native.
    if (nativeChat) {
      stopNativeChat = startNativeChat();
      return;
    }
    if (settings.lightInvert) protectedPlayer = Array.prototype.find.call(document.getElementsByTagName("video"), video => video.mediaKeys) || protectedPlayer;
    if (invertsLightPage(site)) {
      // Some pages have rules of their own for our recoloring, keyed to this
      // name. An inverted page is not recolored, so those would be flipped.
      root.removeAttribute("data-oled-night-root");
      root.setAttribute('data-oled-night-mode', 'invert');
      root.setAttribute("data-oled-night-page", "none");
      // A page that fades its own background starts that fade from our black
      // loading cover, and black shows as white once the page is flipped.
      for (const element of [root, document.body]) {
        for (const fade of element?.getAnimations() || []) {
          if (fade.transitionProperty === "background-color" || fade.transitionProperty === "color") fade.finish();
        }
      }
      const stopWatching = watchProtectedVideo(), stop = startLightInvert();
      stopLightInvert = () => { stopWatching(); stop?.(); };
      return;
    }
    const mode = modeFor();
    root.setAttribute('data-oled-night-mode', mode);
    if (mode === "none" || keepsNativePage(site)) root.setAttribute("data-oled-night-page", "none");
    root.style.setProperty("--oled-night-page", mode === "soft" ? "#101014" : "#000");
    // Search pages hydrate thousands of repeated result, filter and ad nodes.
    // Style their shared retail components through the cascade, including cards
    // inserted after load. Explicit site treatments retain their usual engine.
    if (isTopFrame && /^(?:www\.)?amazon\./i.test(location.hostname) && colorsApi().isAmazonStore(location.hostname) && /^\/s\/?$/.test(location.pathname) &&
        (site === "global" || site === "on") && (mode === "oled" || mode === "soft")) {
      styleAmazonSearch(root);
      return;
    }
    // YouTube watch pages hydrate incrementally. Apply its native color palette
    // through CSS only; never traverse or mutate its custom elements/player.
    if (colorsApi().usesNativeSafeMode(hostname())) {
      root.setAttribute("data-oled-night-youtube", "");
      stopYouTubeTheme = globalThis.OledNightYouTube.start();
      return;
    }
    syncSelection();
    // Observer first so shadow roots found during the first pass get watched too.
    // A page background that follows color-scheme reads differently under our
    // forced dark scheme; such pages keep the full switch for polarity checks.
    const original = pageColor;
    remeasurePolarity(false);
    schemeSensitive = ["r", "g", "b", "a"].some((channel) => pageColor[channel] !== original[channel]);
    pageColor = original;
    watchStylePolicy();
    observer = new MutationObserver(onMutations);
    unavailableSheets.clear();
    for(const node of document.querySelectorAll('style, link[rel~="stylesheet"]')) if(isPageSheet(node)) {
      sheetSnapshots.set(node,{selectors:pageSheetSelectors(node),fingerprint:pageSheetFingerprint(node),opaque:opaqueSheetState(node),scope:document});
      if (!measuredElements && node.localName === 'link' && !node.sheet) unavailableSheets.set(node, {elements: new Set(), applied: false});
    }
    learnThemeAttributes([...document.styleSheets]);
    observer.observe(root, observeOptions());
    watchRootTheme();
    lockDarkReader(modeFor() !== "native");
    document.addEventListener("visibilitychange", scheduleShadowDiscovery);
    document.addEventListener("visibilitychange", scheduleRefresh);
    document.addEventListener("load", onSheetLoad, true);
    document.addEventListener("loadeddata", onSheetLoad, true);
    document.addEventListener("load", onImageLoad, true);
    for (const type of VIDEO_EVENTS) document.addEventListener(type, onVideoState, true);
    for (const type of INTERACTION_EVENTS) document.addEventListener(type, onInteraction, true);
    if (settingsChanging && document.body && document.getElementsByTagName("*").length > LARGE_ENABLE_ELEMENTS) {
      largeScopes.add(root);
      classSnapshots.set(root, root.getAttribute("class"));
      themeSwitched.add(root);
      retainedHeadFrames.delete(root);
      process([root], [], false);
      const state = refreshRoots.get(root);
      if (state) state.bulk = true;
    } else process([root], [], true);
    observer.takeRecords();
    warmStateRules();
  }

  let scheduleTimer = null;
  const structureKey = (config) => `${resolvedAppearance(config)}|${Settings.siteMode(config, hostname())}|${config.openClosedShadows}|${config.lightInvert}`;

  function cancelTuning() {
    clearTimeout(tuningTimer);
    tuningTimer = null;
  }

  function previewTuning() {
    // A fixed window merges rapid input without postponing feedback throughout
    // a drag. Read the latest merged settings when the window ends. Updating
    // inherited color variables for each message forces redundant full-tree
    // style recalculations between input tasks on large pages.
    if (tuningTimer === null) tuningTimer = setTimeout(() => {
      tuningTimer = null;
      if (active) applyTuning();
    }, 16);
  }

  // Turning the extension off, updating it or reloading it cuts this copy off
  // from the browser but leaves it running, with its paint, in every open tab.
  // It lets go when the page is seen again or when a new copy takes over.
  let released = false;
  const RELEASE = "oled-night-release";
  function release() {
    if (released || chrome.runtime?.id) return;
    released = true;
    clearTimeout(scheduleTimer);
    disable();
    document.documentElement.removeAttribute("data-oled-night-version");
    removeEventListener("visibilitychange", release, true);
    removeEventListener(RELEASE, release);
    removeEventListener("focus", release);
    removeEventListener("pageshow", release);
  }

  function applySettings(config, preview = false) {
    if (released) return;
    revision += 1;
    if (!preview) cancelTuning();
    const previous = settings;
    settings = Settings.normalize(config);
    clearTimeout(scheduleTimer);
    const wait = Settings.msUntilScheduleChange(settings.schedule);
    if (wait !== null) scheduleTimer = setTimeout(() => applySettings(settings), wait + 500);
    const enabled = isEnabled(settings);
    if (!enabled) { disable(); return; }
    // Native chat can protect the empty canvas as soon as settings arrive.
    if (!domReady && !(isTopFrame && colorsApi().usesNativeChatTheme(hostname()) && currentSiteMode() !== "invert")) return;
    // A body may appear before the auth form and its CAPTCHA bootstrap. Do not
    // enable from the asynchronous settings callback until parsing finishes.
    if (AUTH_PATH.test(location.pathname) && document.readyState === "loading") return;
    if (isCaptchaProtectedAuth()) { if (!active || observer) enable(); return; }
    // Slider moves, per-site tuning and image dimming only retune variables; no page re-scan.
    if (active && structureKey(previous) === structureKey(settings)) {
      if (!Settings.prefersNativeColors(hostname())) {
        if (preview && observer) previewTuning();
        else applyTuning();
      }
      return;
    }
    enable();
  }

  // Diagnostic snapshot for "Report a broken site": what the extension decided
  // and which visible text still reads poorly. Only short text labels are kept.
  function report() {
    const colors = colorsApi();
    const lowContrast = [];
    const lowContrastGraphics = [];
    const up = (node) => parentOf(node) || node.parentNode?.host || null;
    const shownBg = (el) => {
      for (let n = el; n; n = up(n)) {
        const c = colors.parseColor(getComputedStyle(n).backgroundColor);
        if (c && c.a >= 0.5) return c;
      }
      return { r: 0, g: 0, b: 0, a: 1 };
    };
    const describe = (el) => {
      const cls = typeof classOf(el) === "string" ? classOf(el).trim().split(/\s+/).filter(Boolean).slice(0, 3) : [];
      return el.localName + (idOf(el) ? `#${idOf(el)}` : "") + (cls.length ? `.${cls.join(".")}` : "");
    };
    const scan = (root) => {
      for (const el of root.querySelectorAll("*")) {
        if (lowContrast.length >= 40) return;
        if (el.shadowRoot) scan(el.shadowRoot);
        if (lowContrastGraphics.length < 40 && el.getAttribute(MARK)?.split(" ").includes("data")) {
          const rect = el.getBoundingClientRect();
          const style = getComputedStyle(el);
          if (rect.width && rect.height && rect.bottom >= 0 && rect.top <= innerHeight && style.visibility === "visible" && +style.opacity > 0) {
            const svg = el instanceof SVGElement;
            const pseudo = el.getAttribute(MARK).includes("before-bg") ? "::before" : el.getAttribute(MARK).includes("after-bg") ? "::after" : null;
            const paint = colors.parseColor(pseudo ? getComputedStyle(el,pseudo).backgroundColor : svg ? (style.fill === "none" ? style.stroke : style.fill) : style.backgroundColor);
            const bg = shownBg(pseudo ? el : up(el));
            if (paint) {
              const alpha = paint.a * +style.opacity;
              const seen = {r:paint.r*alpha+bg.r*(1-alpha),g:paint.g*alpha+bg.g*(1-alpha),b:paint.b*alpha+bg.b*(1-alpha)};
              const a = colors.luminance(seen), b = colors.luminance(bg);
              const ratio = (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
              if (ratio < 3) lowContrastGraphics.push({element:describe(el),ratio:+ratio.toFixed(2),mark:el.getAttribute(MARK)});
            }
          }
        }
        const field = el.matches("input, textarea, select") || el.isContentEditable;
        if (!field && ![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
        const rect = el.getBoundingClientRect();
        if (!rect.width || rect.bottom < 0 || rect.top > innerHeight) continue;
        const style = getComputedStyle(el);
        if (style.visibility !== "visible" || +style.opacity === 0) continue;
        const ink = style.getPropertyValue("-webkit-text-fill-color") || style.color;
        const fg = colors.parseColor(ink), bg = shownBg(el);
        if (!fg || fg.a < 0.08) continue;
        const alpha = fg.a * +style.opacity;
        const blended = { r: fg.r * alpha + bg.r * (1 - alpha), g: fg.g * alpha + bg.g * (1 - alpha), b: fg.b * alpha + bg.b * (1 - alpha) };
        const a = colors.luminance(blended), b = colors.luminance(bg);
        const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        if (ratio < 3) {
          lowContrast.push({ element: describe(el), inShadow: !!el.getRootNode().host, text: field ? "[field content omitted]" : [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join(" ").trim().slice(0, 30),
            color: ink, background: `rgb(${bg.r}, ${bg.g}, ${bg.b})`, ratio: +ratio.toFixed(2), mark: el.getAttribute(MARK) });
        }
      }
    };
    if (active) scan(document);
    return {
      extension: "OLED Night", version: VERSION, host: hostname(), when: new Date().toISOString(), userAgent: navigator.userAgent,
      active, siteMode: currentSiteMode(), mode: active ? document.documentElement.getAttribute('data-oled-night-mode') || modeFor() : "off", darkPage, pageColor,
      settings: { appearance: settings.appearance, ...Settings.tuningFor(settings, hostname()), schedule: settings.schedule },
      counts: { styled: document.querySelectorAll(`[${MARK}]`).length, shadowRoots: shadowRoots.size, deferredPaint: deferredPaint.size, observedPaint: observedPaint.size, paintContainers: paintContainers.size, refreshRoots: refreshRoots.size, frames: document.querySelectorAll("iframe").length },
      // Only each frame's origin and state are recorded, never its address path or content.
      frames: [...document.querySelectorAll("iframe")].slice(0, 20).map((frame) => {
        const rect = frame.getBoundingClientRect();
        let origin = "", reachable = false, darkened = null;
        try { origin = new URL(frame.src || "about:blank", location.href).origin; } catch {}
        try {
          const root = frame.contentDocument?.documentElement;
          if (root) { reachable = true; darkened = root.matches("[data-oled-night-root], [data-oled-night-light-invert]"); }
        } catch {}
        return { origin, size: `${Math.round(rect.width)}x${Math.round(rect.height)}`, reachable, darkened };
      }),
      lowContrast, lowContrastGraphics
    };
  }


  // A new copy is also put into open tabs by the background script. A page that
  // loads at that moment gets it from the browser too, and must run it once.
  if (globalThis.oledNightDocument === document) return;
  globalThis.oledNightDocument = document;

  const untouched = frameIsUntouched();
  if (untouched === true) return;
  if (untouched === "tiny") {
    const grow = () => {
      if (innerWidth < 80 || innerHeight < 16) return;
      removeEventListener("resize", grow);
      domReady = document.readyState !== "loading";
      boot();
    };
    addEventListener("resize", grow);
    return;
  }
  boot();

  function boot() {
  if (document.documentElement?.hasAttribute?.("data-oled-night-version")) dispatchEvent(new Event(RELEASE));
  globalThis.addEventListener?.("visibilitychange", release, true);
  globalThis.addEventListener?.(RELEASE, release);
  globalThis.addEventListener?.("focus", release);
  globalThis.addEventListener?.("pageshow", release);
  installEarly();
  // Start as soon as <body> exists rather than after the whole document has
  // loaded, so heavy pages don't show their own white panels first. The page's
  // light/dark character is re-checked once its styles have fully loaded.
  if (!domReady) {
    const start = () => {
      if (domReady) return;
      domReady = true;
      bodyWatch.disconnect();
      if (!active && isEnabled(settings) && revision > 0 && !AUTH_PATH.test(location.pathname)) enable();
    };
    const bodyWatch = new MutationObserver(() => { if (document.body) start(); });
    bodyWatch.observe(document.documentElement, { childList: true });
    if (document.body) start();
    document.addEventListener("DOMContentLoaded", () => {
      start();
      if (AUTH_PATH.test(location.pathname) && isEnabled(settings)) enable();
      // Challenge markers usually arrive after <body> opens, when darkening
      // already began; enable() now leaves the parsed challenge alone.
      if (active && isChallengePage()) enable();
      else if (active && observer) {
        // Only short native cards measured during parsing need another layout
        // decision. A whole-document refresh here competes with inbox input
        // and background row updates after a large page has already loaded.
        for (const node of parsingSurfaces) if (node.isConnected) pendingTrees.add(node);
        parsingSurfaces.clear();
        polarityDirty = true; schedule();
        startShadowDiscoveryWalk();
      }
    }, { once: true });
    addEventListener("load", () => { if (active) { polarityDirty = true; schedule(); warmStateRules(); } }, { once: true });
  }
  if (globalThis.browser) chrome.storage.sync.get(DEFAULTS).then(applySettings);
  else chrome.storage.sync.get(DEFAULTS, applySettings);
  const applyChangedSettings = (config, preview = false) => {
    settingsChanging = true;
    try { applySettings(config, preview); } finally { settingsChanging = false; }
  };
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "sync") return;
    if (globalThis.browser) chrome.storage.sync.get(DEFAULTS).then(config => applyChangedSettings(config));
    else chrome.storage.sync.get(DEFAULTS, config => applyChangedSettings(config));
  });
  try {
    matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => applySettings(settings));
  } catch {}
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message?.type === "oled-night-status") {
      if (!isTopFrame) return;
      const mode = active ? document.documentElement.getAttribute('data-oled-night-mode') || modeFor() : "off";
      sendResponse({ active, darkPage, mode: mode !== "native" && active && currentSiteMode() === "invert" ? "invert" : mode, version: VERSION });
      return;
    }
    if (message?.type === "oled-night-report") {
      if (!isTopFrame) return;
      sendResponse(report());
      return;
    }
    if (message?.type !== "oled-night-preview") return;
    applyChangedSettings({ ...settings, ...message.patch }, true);
    if (isTopFrame) sendResponse({ ok: true, revision });
  });
  }
})();
