(function (scope) {
  "use strict";

  const chrome = scope.browser || scope.chrome;
  const fixes = scope.OledNightFixes;
  if (scope.OledNightPicker?.isOpen()) { scope.OledNightPicker.restart(); return; }
  if (!fixes?.available?.()) return;

  const HOST_ID = "oled-night-picker";
  const FRAMES = "iframe, frame, object, embed";
  const MAX_OUTLINES = 60;
  const EVENTS = ["pointerdown", "pointerup", "pointermove", "pointerover", "pointerout", "mousedown", "mouseup", "mousemove", "mouseover", "mouseout",
    "click", "dblclick", "auxclick", "contextmenu", "touchstart", "touchmove", "touchend", "keydown", "keyup", "keypress"];
  const NAMES = {
    a: "Link", button: "Button", img: "Image", picture: "Image", canvas: "Image", video: "Video", svg: "Icon", p: "Paragraph", span: "Text", label: "Label",
    h1: "Heading", h2: "Heading", h3: "Heading", h4: "Heading", h5: "Heading", h6: "Heading", li: "List item", ul: "List", ol: "List", table: "Table",
    tr: "Table row", td: "Table cell", th: "Table cell", input: "Field", textarea: "Field", select: "Menu", nav: "Navigation", header: "Header",
    footer: "Footer", main: "Main content", article: "Article", section: "Section", aside: "Sidebar", form: "Form", code: "Code", pre: "Code",
  };
  const STYLE = `
    :host { color-scheme: dark; }
    * { box-sizing: border-box; }
    [hidden] { display: none !important; }
    .shield { position: fixed; inset: 0; cursor: crosshair; }
    .shield.chosen { cursor: default; }
    .outline { position: fixed; left: 0; top: 0; border: 2px solid #b8aaff; border-radius: 3px; box-shadow: 0 0 0 1px #000, inset 0 0 0 1px #000; pointer-events: none; }
    .panel { position: fixed; left: 50%; bottom: 16px; width: min(400px, calc(100vw - 24px)); max-height: calc(100vh - 32px); overflow: auto; transform: translateX(-50%);
      padding: 14px; border: 1px solid #45434f; border-radius: 12px; background: #0c0c0f; color: #f2f1f7; box-shadow: 0 8px 30px #000c;
      font: 400 14px/1.4 system-ui, -apple-system, "Segoe UI", sans-serif; text-align: left; cursor: default; }
    .panel.top { top: 16px; bottom: auto; }
    .head { display: flex; align-items: flex-start; gap: 12px; }
    .words { flex: 1; min-width: 0; }
    .title { margin: 0; font-size: 15px; font-weight: 650; }
    .detail, .note { margin: 2px 0 0; color: #b9b7c4; font-size: 13px; }
    .note { margin-top: 10px; color: #f2f1f7; }
    .row { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
    .stack { display: grid; gap: 6px; margin-top: 12px; }
    button { min-height: 36px; padding: 6px 12px; border: 1px solid #45434f; border-radius: 8px; background: #1b1a21; color: #f2f1f7; font: inherit; cursor: pointer; }
    button:hover { background: #282631; }
    button:disabled { opacity: .45; cursor: default; }
    button:focus-visible, input:focus-visible { outline: 2px solid #b8aaff; outline-offset: 2px; }
    .stack button { min-height: 40px; text-align: left; }
    .stack button[aria-pressed="true"] { border-color: #b8aaff; background: #2c2747; box-shadow: inset 0 0 0 1px #b8aaff; }
    .stack button[aria-pressed="true"]::after { content: "✓" / ""; float: right; color: #b8aaff; font-weight: 700; }
    .primary { border-color: #a99cff; background: #a99cff; color: #0c0c0f; font-weight: 650; }
    .primary:hover { background: #b8aaff; }
    .plain { border-color: transparent; background: transparent; color: #c9c0ff; }
    .all { display: flex; align-items: center; gap: 8px; margin-top: 12px; font-size: 13px; cursor: pointer; }
    .all input { width: 18px; height: 18px; margin: 0; accent-color: #a99cff; }
  `;

  const make = (tag, props = {}, children = []) => {
    const element = document.createElement(tag);
    for (const [name, value] of Object.entries(props)) {
      if (name in element && name !== "role") element[name] = value;
      else element.setAttribute(name, value);
    }
    element.append(...children);
    return element;
  };
  const button = (action, label, className = "") => make("button", { type: "button", "data-action": action, textContent: label, className });

  let trusts = (event) => event.isTrusted;
  let host = null;
  let root = null;
  let parts = null;
  let view = "pick";
  let target = null;
  let described = null;
  let choice = null;
  let point = null;
  let moved = false;
  let trail = [];
  let frame = 0;
  let busy = false;
  let lastFocus = null;

  function build() {
    host = document.createElement("div");
    host.id = HOST_ID;
    host.setAttribute("popover", "manual");
    for (const [name, value] of Object.entries({
      all: "initial", position: "fixed", inset: "0", width: "100vw", height: "100vh", "max-width": "none", "max-height": "none", margin: "0", padding: "0",
      border: "0", background: "transparent", overflow: "visible", display: "block", "pointer-events": "auto", "z-index": "2147483647",
    })) host.style.setProperty(name, value, "important");
    root = host.attachShadow({ mode: "open" });
    const all = make("input", { type: "checkbox", checked: true, "data-action": "all" });
    parts = {
      shield: make("div", { className: "shield" }),
      outlines: make("div"),
      title: make("p", { className: "title" }),
      detail: make("p", { className: "detail", "data-selection": "", role: "status" }),
      note: make("p", { className: "note", role: "status", hidden: true }),
      move: button("move", "Move", "plain"),
      all,
      allText: make("span"),
      choices: make("div", { className: "stack" }, Object.entries(fixes.CHOICES).map(([name, label]) => {
        const item = button(name, label);
        item.dataset.choice = name;
        item.setAttribute("aria-pressed", "false");
        return item;
      })),
      sizes: make("div", { className: "row" }, [button("larger", "Larger area"), button("smaller", "Smaller area")]),
      save: button("save", "Save fix", "primary"),
      again: button("again", "Pick again"),
      done: button("done", "Done", "primary"),
      report: button("report", "Report this too"),
      undo: button("undo", "Undo"),
      reset: button("reset", "Reset fixes on this site"),
      cancel: button("cancel", "Cancel"),
    };
    parts.allRow = make("label", { className: "all" }, [all, parts.allText]);
    parts.panel = make("div", { className: "panel", role: "dialog", "aria-label": "Fix something on this page", tabIndex: -1 }, [
      make("div", { className: "head" }, [make("div", { className: "words" }, [parts.title, parts.detail]), parts.move]),
      parts.sizes, parts.allRow, parts.choices, parts.note,
      make("div", { className: "row" }, [parts.save, parts.done, parts.again, parts.report, parts.undo, parts.reset, parts.cancel]),
    ]);
    root.append(make("style", { textContent: STYLE }), parts.shield, parts.outlines, parts.panel);
    const modals = document.querySelectorAll("dialog:modal");
    (modals[modals.length - 1] || document.documentElement).append(host);
    try { host.showPopover(); } catch {}
  }

  const parentOf = (element) => element.assignedSlot || element.parentElement || element.parentNode?.host || null;
  const scoped = () => (parts.all.checked || !described?.one ? described?.all : described.one);

  function usable(element) {
    const found = element && !element.matches(FRAMES) ? fixes.describe(element) : null;
    return found;
  }

  function elementAt({ x, y }) {
    let found = null;
    for (let within = document; within;) {
      const next = within.elementsFromPoint(x, y).find((element) => element !== host && element !== found && element.getRootNode() === within);
      if (!next) break;
      found = next;
      within = next.shadowRoot;
    }
    for (let icon = found?.closest("svg"); icon; icon = icon.parentElement?.closest("svg")) found = icon;
    return found;
  }

  function aim(element, keepTrail = false) {
    if (element === target) return;
    if (!keepTrail) trail = [];
    target = element;
    described = usable(element);
    if (view === "choose" && choice) preview();
    render();
  }

  function childOf(element) {
    if (trail.length) return trail.pop();
    const children = [...(element.shadowRoot?.children || []), ...(element.matches("svg") ? [] : element.children)];
    return children.find((child) => child.getClientRects().length && usable(child)) || null;
  }

  function step(direction) {
    if (!target) { aim(elementAt({ x: innerWidth / 2, y: innerHeight / 2 })); return; }
    if (direction === "parent") {
      let next = parentOf(target);
      while (next && next !== document.body && !usable(next)) next = parentOf(next);
      if (!next || !usable(next)) return;
      trail.push(target);
      aim(next, true);
    } else if (direction === "child") {
      const next = childOf(target);
      if (next?.isConnected) aim(next, true);
    } else {
      let next = target;
      do next = direction === "next" ? next.nextElementSibling : next.previousElementSibling;
      while (next && !(next.getClientRects().length && usable(next)));
      if (next) aim(next);
    }
    target?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }

  function preview() {
    const result = described && choice ? fixes.preview(scoped(), choice) : fixes.preview(null);
    parts.save.disabled = !result?.changed;
    note(choice && !result?.changed ? "That makes no difference here. Try another choice or a larger area." : "");
  }

  function note(message) {
    parts.note.textContent = message;
    parts.note.hidden = !message;
  }

  function show(next, message = "") {
    const focused = root.activeElement;
    view = next;
    if (view !== "choose") { choice = null; fixes.preview(null); }
    if (view === "pick") { target = described = null; trail = []; moved = !!point; }
    note(message);
    render();
    if (focused && !focused.getClientRects().length) (view === "choose" ? parts.choices : parts.panel).querySelector("button:not([hidden]):not([data-action=move])")?.focus();
  }

  function render() {
    const picking = view === "pick", choosing = view === "choose", finished = view === "saved";
    const count = described?.all.count || 0;
    parts.shield.classList.toggle("chosen", !picking);
    parts.title.textContent = picking ? "Click what looks wrong" : choosing ? "What should change?" : "Saved on this device";
    const name = target && (NAMES[target.localName] || "Area");
    if (finished) parts.detail.textContent = `${fixes.saved()} saved ${fixes.saved() === 1 ? "fix" : "fixes"} on this site`;
    else if (!target) parts.detail.textContent = "Or use the arrow keys and Enter. Escape exits.";
    else if (target.matches(FRAMES)) parts.detail.textContent = "Embedded content can't be fixed yet";
    else if (!described) parts.detail.textContent = "Pick something smaller than the whole page";
    else parts.detail.textContent = `${name}, ${Math.round(target.getBoundingClientRect().width)} × ${Math.round(target.getBoundingClientRect().height)}${count > 1 ? `, ${count} matching items` : ""}`;
    parts.sizes.hidden = parts.choices.hidden = parts.save.hidden = !choosing;
    parts.allRow.hidden = !choosing || !described?.one;
    parts.allText.textContent = `Change all ${count} matching items`;
    parts.again.hidden = picking;
    parts.again.textContent = finished ? "Fix something else" : "Pick again";
    parts.done.hidden = parts.report.hidden = !finished;
    parts.report.disabled = !fixes.saved();
    parts.cancel.hidden = finished;
    parts.undo.hidden = choosing || (picking && !fixes.canUndo());
    parts.undo.disabled = !fixes.canUndo();
    parts.reset.hidden = choosing || !fixes.saved();
    for (const item of parts.choices.children) item.setAttribute("aria-pressed", String(item.dataset.choice === choice));
  }

  function draw() {
    if (!host) return;
    frame = requestAnimationFrame(draw);
    if (view === "pick" && moved && point) { moved = false; aim(elementAt(point)); }
    if (target && !target.isConnected) show("pick", view === "choose" ? "The page changed. Pick it again." : "");
    const others = view === "saved" || !described ? [] : scoped().elements.filter((element) => element !== target);
    const boxes = view === "saved" || !described ? [] : [target, ...others].slice(0, MAX_OUTLINES);
    while (parts.outlines.childElementCount > boxes.length) parts.outlines.lastElementChild.remove();
    while (parts.outlines.childElementCount < boxes.length) parts.outlines.append(make("div", { className: "outline" }));
    boxes.forEach((element, index) => {
      const box = element.getBoundingClientRect();
      const css = `transform: translate(${box.left - 2}px, ${box.top - 2}px); width: ${box.width + 4}px; height: ${box.height + 4}px;`;
      const outline = parts.outlines.children[index];
      if (outline.dataset.box !== css) { outline.dataset.box = css; outline.style.cssText = css; }
    });
  }

  function select(focus = false) {
    if (!described) return;
    parts.all.checked = true;
    choice = null;
    show("choose");
    parts.save.disabled = true;
    const box = target.getBoundingClientRect(), panel = parts.panel.getBoundingClientRect();
    if (box.bottom > panel.top && box.top < panel.bottom && box.right > panel.left && box.left < panel.right)
      parts.panel.classList.toggle("top", box.top + box.bottom > innerHeight);
    if (focus) parts.choices.firstElementChild.focus();
  }

  async function report() {
    let answer = null;
    try { answer = await chrome.runtime.sendMessage({ type: "oled-night-fix-report", host: fixes.host() }); } catch {}
    if (!host) return;
    if (answer?.opened) close();
    else note(answer?.ready ? "Open the OLED Night popup to check the report. Nothing is sent until you choose to." : "The report could not be started. Use Report in the OLED Night popup.");
  }

  async function act(action) {
    if (busy) return;
    if (Object.hasOwn(fixes.CHOICES, action)) { choice = choice === action ? null : action; preview(); render(); return; }
    if (action === "cancel" || action === "done") { close(); return; }
    if (action === "move") { parts.panel.classList.toggle("top"); return; }
    if (action === "larger" || action === "smaller") { step(action === "larger" ? "parent" : "child"); return; }
    if (action === "again") { show("pick"); return; }
    busy = true;
    try {
      if (action === "report") await report();
      if (action === "save") {
        const ok = await fixes.save();
        if (host) { if (ok) show("saved"); else note("This fix could not be saved."); }
      }
      if (action === "undo" || action === "reset") {
        const ok = await fixes[action]();
        if (host) { note(!ok ? "That could not be changed." : action === "undo" ? "Undone." : "Fixes on this site removed. Undo brings them back."); render(); }
      }
    } finally { busy = false; }
  }

  function moveFocus(back) {
    const items = [...parts.panel.querySelectorAll("button, input")].filter((item) => !item.disabled && item.getClientRects().length);
    const at = items.indexOf(root.activeElement);
    items[at < 0 ? (back ? items.length - 1 : 0) : (at + (back ? -1 : 1) + items.length) % items.length]?.focus();
  }

  function onKey(event) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    event.stopImmediatePropagation();
    const inside = root.activeElement;
    if (["PageUp", "PageDown", "Home", "End"].includes(event.key)) return;
    if (inside && ["Enter", " "].includes(event.key)) return;
    event.preventDefault();
    if (event.type !== "keydown") return;
    if (event.key === "Escape") close();
    else if (event.key === "Tab") moveFocus(event.shiftKey);
    else if (view === "saved") return;
    else if (event.key === "ArrowUp") step("parent");
    else if (event.key === "ArrowDown") step("child");
    else if (event.key === "ArrowLeft") step("previous");
    else if (event.key === "ArrowRight") step("next");
    else if (event.key === "Enter" && view === "pick") select(true);
  }

  function onEvent(event) {
    if (!host || !trusts(event)) return;
    if (event.type.startsWith("key")) { onKey(event); return; }
    const path = event.composedPath();
    event.stopImmediatePropagation();
    if (path.includes(parts.panel)) {
      if (event.type === "click") {
        const control = path.find((node) => node.dataset?.action);
        if (control?.dataset.action === "all") queueMicrotask(() => { if (!host) return; if (choice) preview(); render(); });
        else if (control && !control.disabled) act(control.dataset.action);
      }
      return;
    }
    if (event.cancelable && !event.type.startsWith("touch")) event.preventDefault();
    if (view !== "pick") return;
    if (event.type === "pointermove" || event.type === "mousemove") { point = { x: event.clientX, y: event.clientY }; moved = true; }
    if (event.type === "click" && event.button === 0) {
      moved = false;
      point = { x: event.clientX, y: event.clientY };
      const under = elementAt(point);
      if (!(trail.length && trail[0] === under)) aim(under);
      select();
    }
  }

  function onWheel(event) {
    if (!host || !trusts(event) || event.ctrlKey || event.composedPath().includes(parts.panel)) return;
    moved = !!point;
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? innerHeight : 1;
    for (let node = elementAt({ x: event.clientX, y: event.clientY }); node && node !== document.body && node !== document.documentElement; node = parentOf(node)) {
      const style = getComputedStyle(node);
      const vertical = event.deltaY && node.scrollHeight > node.clientHeight && /auto|scroll/.test(style.overflowY);
      const sideways = event.deltaX && node.scrollWidth > node.clientWidth && /auto|scroll/.test(style.overflowX);
      if (!vertical && !sideways) continue;
      const before = [node.scrollLeft, node.scrollTop];
      node.scrollBy({ left: event.deltaX * unit, top: event.deltaY * unit, behavior: "instant" });
      if (node.scrollLeft !== before[0] || node.scrollTop !== before[1]) { event.preventDefault(); return; }
    }
  }

  const onScroll = () => { if (point) moved = true; };

  function open() {
    build();
    lastFocus = document.activeElement;
    for (const type of EVENTS) addEventListener(type, onEvent, { capture: true, passive: false });
    addEventListener("wheel", onWheel, { capture: true, passive: false });
    addEventListener("scroll", onScroll, true);
    fixes.attach(api);
    show("pick");
    if (lastFocus?.matches?.(FRAMES)) parts.panel.focus({ preventScroll: true });
    frame = requestAnimationFrame(draw);
  }

  function close() {
    if (!host) return;
    cancelAnimationFrame(frame);
    for (const type of EVENTS) removeEventListener(type, onEvent, { capture: true });
    removeEventListener("wheel", onWheel, { capture: true });
    removeEventListener("scroll", onScroll, true);
    const held = !!root.activeElement;
    host.remove();
    host = root = parts = target = described = null;
    fixes.detach(api);
    if (held && lastFocus?.isConnected) lastFocus.focus?.({ preventScroll: true });
    lastFocus = null;
  }

  const api = {
    isOpen: () => !!host?.isConnected,
    restart: () => show("pick"),
    close,
    changed() {},
    set trusts(value) { trusts = value; },
  };
  scope.OledNightPicker = api;
  open();
})(globalThis);
