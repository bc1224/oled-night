(function (scope) {
  "use strict";

  // Chrome reports computed colors as rgb()/rgba(), but sites using modern
  // color spaces (oklch, color-mix, display-p3...) come back as color(srgb ...),
  // oklch(), oklab(), lab() or lch(). Relative color syntax keeps its authored
  // function, so hsl(from ...) is reported as "hsl(none 0% 4% / 0.1)" and
  // hwb(from ...) as hwb(). All of them must be understood.
  const COLOR_TOKEN = /(?:rgba?|hsla?|hwb|color|oklch|oklab|lch|lab)\([^()]*\)/gi;
  const COLOR_FN = /^\s*(rgba?|hsla?|hwb|color|oklch|oklab|lch|lab)\(([^()]*)\)\s*$/i;

  const clamp01 = (value) => Math.max(0, Math.min(1, value));
  const encode = (linear) => {
    const v = clamp01(linear);
    return v <= 0.0031308 ? 12.92 * v : (1.055 * (v ** (1 / 2.4))) - 0.055;
  };
  const decode = (channel) => (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);

  function num(token, percentScale = 1) {
    if (token === undefined || token === "none") return 0;
    const value = parseFloat(token);
    if (Number.isNaN(value)) return 0;
    return token.endsWith("%") ? (value / 100) * percentScale : value;
  }

  // Percentages may be written with or without their sign in hsl()/hwb().
  const percent = (token) => (String(token || "").endsWith("%") ? num(token, 1) : num(token) / 100);
  function hueDegrees(token) {
    const value = num(token), unit = String(token || "").toLowerCase();
    return unit.endsWith("turn") ? value * 360 : unit.endsWith("grad") ? value * 0.9 : unit.endsWith("rad") ? (value * 180) / Math.PI : value;
  }

  function hslColor(h, s, l, a) {
    const hue = ((h % 360) + 360) % 360, sat = clamp01(s), light = clamp01(l);
    const m = sat * Math.min(light, 1 - light);
    const channel = (n) => {
      const k = (n + (hue / 30)) % 12;
      return Math.round((light - (m * Math.max(-1, Math.min(k - 3, 9 - k, 1)))) * 255);
    };
    return { r: channel(0), g: channel(8), b: channel(4), a };
  }

  function hwbToRgb(h, white, black, a) {
    const w = clamp01(white), k = clamp01(black);
    if (w + k >= 1) { const grey = Math.round((w / (w + k)) * 255); return { r: grey, g: grey, b: grey, a }; }
    const pure = hslColor(h, 1, 0.5, a), mix = (value) => Math.round((((value / 255) * (1 - w - k)) + w) * 255);
    return { r: mix(pure.r), g: mix(pure.g), b: mix(pure.b), a };
  }

  function fromLinear(r, g, b, a) {
    return { r: Math.round(encode(r) * 255), g: Math.round(encode(g) * 255), b: Math.round(encode(b) * 255), a };
  }

  function oklabToRgb(L, A, B, alpha) {
    const l = (L + (0.3963377774 * A) + (0.2158037573 * B)) ** 3;
    const m = (L - (0.1055613458 * A) - (0.0638541728 * B)) ** 3;
    const s = (L - (0.0894841775 * A) - (1.2914855480 * B)) ** 3;
    return fromLinear(
      (4.0767416621 * l) - (3.3077115913 * m) + (0.2309699292 * s),
      (-1.2684380046 * l) + (2.6097574011 * m) - (0.3413193965 * s),
      (-0.0041960863 * l) - (0.7034186147 * m) + (1.7076147010 * s),
      alpha
    );
  }

  function labToRgb(L, A, B, alpha) {
    const fy = (L + 16) / 116, fx = fy + (A / 500), fz = fy - (B / 200);
    const inv = (t) => (t ** 3 > 216 / 24389 ? t ** 3 : ((116 * t) - 16) / (24389 / 27));
    const x = 0.96422 * inv(fx), y = L > 8 ? inv(fy) : L / (24389 / 27), z = 0.82521 * inv(fz);
    return fromLinear(
      (3.1341359569958707 * x) - (1.6173863321612538 * y) - (0.4906619460083532 * z),
      (-0.978795502912089 * x) + (1.916254567259524 * y) + (0.03344273116131949 * z),
      (0.07195537988411677 * x) - (0.2289768264158322 * y) + (1.405386058324125 * z),
      alpha
    );
  }

  // Color values repeat across hundreds of rows. Cache pure conversions, not
  // DOM state, so hover, late stylesheets and field resets still get re-read.
  // Bound caches to avoid growth on animations with continuously changing colors.
  const parsedColors = new Map();
  function parseColor(value) {
    const key = String(value || "");
    if (parsedColors.has(key)) return parsedColors.get(key);
    const color = parseColorUncached(key);
    if (parsedColors.size >= 512) parsedColors.clear();
    parsedColors.set(key, color && Object.freeze(color));
    return color;
  }

  function parseColorUncached(value) {
    const match = String(value || "").match(COLOR_FN);
    if (!match) return null;
    const fn = match[1].toLowerCase();
    const [body, alphaPart] = match[2].split("/");
    const parts = body.trim().split(/[\s,]+/).filter(Boolean);
    let alphaToken = alphaPart?.trim();
    if (!alphaToken && /^(?:rgb|hsl)a?$/.test(fn)) alphaToken = parts[3];
    const a = alphaToken === undefined ? 1 : clamp01(num(alphaToken, 1));
    if (fn === "rgb" || fn === "rgba") {
      if (parts.length < 3) return null;
      return { r: num(parts[0], 255), g: num(parts[1], 255), b: num(parts[2], 255), a };
    }
    if (fn === "hsl" || fn === "hsla") {
      if (parts.length < 3) return null;
      return hslColor(hueDegrees(parts[0]), percent(parts[1]), percent(parts[2]), a);
    }
    if (fn === "hwb") {
      if (parts.length < 3) return null;
      return hwbToRgb(hueDegrees(parts[0]), percent(parts[1]), percent(parts[2]), a);
    }
    if (fn === "color") {
      const space = (parts.shift() || "").toLowerCase();
      const [r, g, b] = parts.map((part) => num(part, 1));
      if (space === "srgb-linear") return fromLinear(r, g, b, a);
      // display-p3, rec2020, etc. are treated as sRGB: close enough to judge lightness.
      return { r: Math.round(clamp01(r) * 255), g: Math.round(clamp01(g) * 255), b: Math.round(clamp01(b) * 255), a };
    }
    if (fn === "oklab") return oklabToRgb(num(parts[0], 1), num(parts[1], 0.4), num(parts[2], 0.4), a);
    if (fn === "oklch") {
      const h = (num(parts[2]) * Math.PI) / 180, c = num(parts[1], 0.4);
      return oklabToRgb(num(parts[0], 1), c * Math.cos(h), c * Math.sin(h), a);
    }
    if (fn === "lab") return labToRgb(num(parts[0], 100), num(parts[1], 125), num(parts[2], 125), a);
    if (fn === "lch") {
      const h = (num(parts[2]) * Math.PI) / 180, c = num(parts[1], 150);
      return labToRgb(num(parts[0], 100), c * Math.cos(h), c * Math.sin(h), a);
    }
    return null;
  }

  const lightnessCache = new WeakMap();
  function luminance(color) {
    if (Object.isFrozen(color) && lightnessCache.has(color)) return lightnessCache.get(color);
    const value = computeLuminance(color);
    if (Object.isFrozen(color)) lightnessCache.set(color, value);
    return value;
  }

  function hslToRgb(h, s, l) {
    const a = s * Math.min(l, 1 - l);
    const f = (n) => { const k = (n + h / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); };
    return { r: f(0), g: f(8), b: f(4) };
  }

  function computeLuminance({ r, g, b }) {
    const linear = [r, g, b].map((value) => {
      return decode(value / 255);
    });
    return (0.2126 * linear[0]) + (0.7152 * linear[1]) + (0.0722 * linear[2]);
  }

  function rgbToHsl({ r, g, b }) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h = 0, s = 0;
    const l = (max + min) / 2;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === r) h = ((g - b) / d) + (g < b ? 6 : 0);
      else if (max === g) h = ((b - r) / d) + 2;
      else h = ((r - g) / d) + 4;
      h *= 60;
    }
    return { h, s, l };
  }

  function liftControlFace(color) {
    const { h, s, l } = rgbToHsl(color);
    const { r, g, b } = hslToRgb(h, s, Math.min(.9, 1 - l));
    return `rgb(${r} ${g} ${b})`;
  }

  // A light control kept on dark surroundings, without full-white glare.
  function softenControlFace(color) {
    const { h, s, l } = rgbToHsl(color);
    const { r, g, b } = hslToRgb(h, s, Math.min(.9, l));
    return `rgb(${r} ${g} ${b})`;
  }

  // Keep the source alpha so fades, scrims, and frosted surfaces stay translucent.
  function withAlpha(color, alpha) {
    if (alpha >= 1) return color;
    const a = Math.round(alpha * 1000) / 1000;
    if (color === "#000000") return `rgb(0 0 0 / ${a})`;
    return color.replace(/\)$/, ` / ${a})`);
  }

  // Mapped colors reference two page-level custom properties instead of baked
  // numbers, so the Brightness and Contrast sliders only have to update those:
  //   --oln-light     text lightness (40%..100%)
  //   --oln-strength  surface contrast (0..1)
  const STRENGTH = "var(--oln-strength, 0.72)";
  const LIGHT = "var(--oln-light, 88%)";
  const level = (base, span) => `calc(${base} + ${span} * ${STRENGTH})`;
  const grey = (base, span, blueShift) => `rgb(${level(base, span)} ${level(base, span)} ${level(base + blueShift, span)})`;

  // How colorful a color looks (0 = grey). Unlike HSL saturation, pale tints
  // such as #e8f0fe score low, so they don't turn into loud dark blocks.
  function chroma({ r, g, b }) {
    return (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
  }

  // Modes: "oled" / "soft" recolor a light page; "crush" only pushes the dark
  // greys of an already-dark page to true black; "none" changes nothing.
  function mapBackground(color, mode, gradientStop = false, labelled = gradientStop) {
    if (!color || color.a < 0.08 || mode === "none") return null;
    const hsl = rgbToHsl(color);
    const lum = luminance(color);
    const c = chroma(color);
    // Only the darkest surfaces (page and deep panels, including navy-tinted
    // ones) go to true black, so lighter cards keep their outline.
    if (mode === "crush") return c < 0.1 && lum < 0.02 ? withAlpha("#000000", color.a) : null;
    // Vivid dark controls (royal navy checkout buttons) keep their hue too;
    // collapsing them to near black hides the button against the page.
    if (c > 0.12 && (lum > 0.08 || (c > 0.3 && lum > 0.02))) {
      // Flat saturated controls stay dark enough for their text. Gradients
      // also retain the light/dark difference between authored color stops.
// Orange through lime carries several times the luminance of blue or
      // red at the same lightness; without extra depth light text on those
      // bands stays just under readable contrast (yellow category chips).
      const bright = Math.max(0, 1 - Math.max(0, Math.abs(hsl.h - 62) - 18) / 25);
      const hue = Math.round(hsl.h), saturation = Math.round(Math.min(hsl.s, 0.82) * 100);
      let base = gradientStop ? Math.round(7 + 30 * hsl.l) : Math.round(16 - 5 * bright);
      // Gradient stops keep their authored order, but no stop may get so light
      // that a light label fails 4.5:1 at full contrast (pale yellow buttons).
      if (labelled) while (base > 7 && luminance(hslToRgb(hue, saturation / 100, (base + 10) / 100)) > 0.12) base--;
      return withAlpha(`hsl(${hue} ${saturation}% calc(${base}% + 10% * ${STRENGTH}))`, color.a);
    }
    // Pale tints (info/alert/selected rows) keep a hint of their hue, scaled
    // by how tinted they are. Barely blue fields (Google Calendar's #f0f4f9)
    // become a near-neutral dark grey, not a block of navy.
    if (c > 0.03 && lum > 0.3) {
      const saturation = Math.min(35, Math.round(c * 420));
      return withAlpha(`hsl(${Math.round(hsl.h)} ${saturation}% calc(6% + 5% * ${STRENGTH}))`, color.a);
    }
    if (mode === "soft") {
      if (lum > 0.82) return withAlpha("rgb(16 16 20)", color.a);
      if (lum > 0.24) return withAlpha(grey(22, 6, 4), color.a);
      return withAlpha("rgb(13 13 17)", color.a);
    }
    // The document itself is forced to true black. White cards above a pale
    // page need a raised near-black surface or their edges disappear entirely.
    if (lum < 0.025) return withAlpha("#000000", color.a);
    if (lum > 0.3) {
      const flip = Math.min(32, Math.round(255 * (1 - hsl.l)));
      return withAlpha(grey(+(flip * .28).toFixed(2), flip, Math.min(2, flip / 8)), color.a);
    }
    return withAlpha(grey(7, 11, 3), color.a);
  }

  // Text keeps its original emphasis: how strongly it contrasted with the
  // surface it sat on decides primary (1), secondary (0.82) or muted (0.66).
  function textTier(text, backdrop) {
    if (!text) return 1;
    const base = backdrop || { r: 255, g: 255, b: 255 };
    const a = text.a ?? 1;
    const seen = { r: (text.r * a) + (base.r * (1 - a)), g: (text.g * a) + (base.g * (1 - a)), b: (text.b * a) + (base.b * (1 - a)) };
    const x = luminance(seen), y = luminance(base);
    const ratio = (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
    // Light text on a colored/dark surface (button labels, badges) is primary.
    if (x > y && (ratio >= 3 || (x > 0.8 && chroma(base) > 0.12))) return 1;
    return ratio >= 9 ? 1 : ratio >= 4.5 ? 0.82 : 0.66;
  }

  function mapForeground(color, tier = 1) {
    if (!color || color.a < 0.08) return null;
    const hsl = rgbToHsl(color);
    const colored = chroma(color) > 0.15;
    const saturation = colored ? Math.round(Math.min(hsl.s, 0.72) * 100) : 0;
    // Colored text (links, prices, errors) sits a little below neutral text.
    const factor = colored ? 0.86 : tier;
    const lightness = factor === 1 ? LIGHT : `max(40%, calc(${LIGHT} * ${factor}))`;
    return `hsl(${Math.round(hsl.h)} ${saturation}% ${lightness})`;
  }

  // Neutral borders become faint white; colored ones (active tab, focus,
  // error) keep their hue so the state they signal stays visible.
  function mapBorder(color) {
    if (!color || color.a < 0.08) return null;
    if (chroma(color) > 0.15) {
      const hsl = rgbToHsl(color);
      return `hsl(${Math.round(hsl.h)} ${Math.round(Math.min(hsl.s, 0.8) * 100)}% 55%)`;
    }
    return `rgb(255 255 255 / calc(12% + 18% * ${STRENGTH}))`;
  }

  // Dark monochrome icon strokes/fills become text-colored; colored icons stay.
  function mapBrandBand(color, lightInk) {
    if (!color || color.a < 0.95 || chroma(color) <= 0.3) return null;
    const lum = computeLuminance(color);
    if (lum < 0.08 || lum > 0.5) return null;
    if (!lightInk) return `rgb(${color.r} ${color.g} ${color.b})`;
    const hsl = rgbToHsl(color);
    let rgb = color;
    for (let l = hsl.l; l > 0 && computeLuminance(rgb) > 0.183; l -= 0.005) rgb = hslToRgb(hsl.h, hsl.s, l);
    return `rgb(${rgb.r} ${rgb.g} ${rgb.b})`;
  }

  function mapIconPaint(color) {
    // Dark brand ink (navy wordmarks and icons) vanishes on black like neutral
    // ink does. Lighten it with its hue; mid-tone brand colors keep their paint
    // once they reach 3:1 against true black (luminance 0.10).
    if (!color || color.a < 0.08 || luminance(color) > 0.25 || (chroma(color) > 0.15 && luminance(color) >= 0.1)) return null;
    return mapForeground(color, 1);
  }

  // A data mark must contrast with its dark track, rather than become another
  // panel. Keep hue and alpha, with a lightness floor independent of text dimming.
  const TINT_CONTRAST = 1.5;
  function mapDataPaint(color, plot = null) {
    if (!color || color.a < 0.08) return null;
    const hsl = rgbToHsl(color);
    if (chroma(color) > 0.15) {
      if (luminance(color) > 0.3) return withAlpha(`rgb(${color.r} ${color.g} ${color.b})`, color.a);
      return withAlpha(`hsl(${Math.round(hsl.h)} ${Math.round(hsl.s * 100)}% 72%)`, color.a);
    }
    if (plot && plot.a >= 0.5 && luminance(plot) > 0.5) {
      const seen = { r: color.r * color.a + plot.r * (1 - color.a), g: color.g * color.a + plot.g * (1 - color.a), b: color.b * color.a + plot.b * (1 - color.a) };
      const a = luminance(seen), b = luminance(plot);
      const native = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      if (native < TINT_CONTRAST) {
        const v = Math.round(255 * encode(0.05 * native - 0.05));
        return `rgb(${v} ${v} ${v})`;
      }
    }
    return withAlpha('rgb(190 190 190)', color.a);
  }

  // Top-level comma-separated background layers.
  function imageLayers(text) {
    const layers = [];
    let start = 0, depth = 0, quote = "";
    for (let i = 0; i < text.length; i++) {
      const char = text[i];
      if (char === "\\") { i++; continue; }
      if (quote) { if (char === quote) quote = ""; continue; }
      if (char === '"' || char === "'") { quote = char; continue; }
      if (char === "(") depth++;
      else if (char === ")") depth--;
      else if (char === "," && depth === 0) { layers.push(text.slice(start, i)); start = i + 1; }
    }
    layers.push(text.slice(start));
    return layers;
  }

  // Adapt gradient layers independently. A sibling image/texture keeps its
  // exact URL and layer position, including any color-like text inside it.
  // anyLayer also adapts paint layers in forms not listed here (image-set()
  // or cross-fade() around a gradient); the light surface guard uses it.
  function mapGradient(value, mode, labelled = true, anyLayer = false) {
    const text = String(value || "");
    if (!/gradient\(/i.test(text)) return null;
    let changed = false;
    const out = imageLayers(text).map(layer => {
      // Chrome keeps -webkit- prefixed gradients prefixed in computed style
      // (older Amazon buttons and divider fades), including -webkit-gradient().
      if (anyLayer ? /url\(/i.test(layer) : !/^\s*(?:-webkit-)?(?:(?:repeating-)?(?:linear|radial|conic)-)?gradient\(/i.test(layer)) return layer;
      return layer.replace(COLOR_TOKEN, token => {
        const mapped = mapBackground(parseColor(token), mode, true, labelled);
        if (!mapped) return token;
        changed = true;
        return mapped;
      });
    }).join(",");
    return changed ? out : null;
  }

  // A shadow layer with no offset, no blur and a one or two pixel spread is a
  // border drawn as a ring (utility "ring-1", borderless design-system fields).
  function isRingLayer(layer, token) {
    const lengths = layer.replace(token, "").match(/-?[\d.]+(?:e-?\d+)?(?=px)/gi);
    if (!lengths || lengths.length !== 4) return false;
    const [x, y, blur, spread] = lengths.map(Number);
    return x === 0 && y === 0 && blur === 0 && spread > 0 && spread <= 2;
  }

  // Light shadows/glows (e.g. white fades above chat composers) become dark.
  // Neutral rings become the same faint edge as a mapped border: left dark
  // (or darkened with the surface) they would erase a field's only outline.
  // Opaque near-white rings are gaps that match the page (stacked avatars,
  // focus insets) and colored rings signal state; both keep their treatment.
  // A translucent light ring cannot match a page: it is the boundary a
  // dark-themed component draws on its own dark surface.
  function mapShadow(value, mode, lightSurface = false) {
    const text = String(value || "");
    if (!text || text === "none" || mode === "crush" || mode === "none") return null;
    let changed = false;
    const out = imageLayers(text).map((layer) => layer.replace(COLOR_TOKEN, (token) => {
      const color = parseColor(token);
      if (!color || color.a < 0.08) return token;
      if (chroma(color) <= 0.15 && (luminance(color) <= 0.9 || color.a < 0.6) && isRingLayer(layer, token)) {
        changed = true;
        return mapBorder(color);
      }
      if (luminance(color) < 0.35) {
        if (!lightSurface || chroma(color) > 0.15 || /\binset\b/.test(layer)) return token;
        changed = true;
        return `rgba(255, 255, 255, ${+color.a.toFixed(3)})`;
      }
      changed = true;
      return mapBackground(color, mode);
    })).join(",");
    return changed ? out : null;
  }

  // A dark drop shadow is invisible once its surface and page are both near
  // black. Replace it with a faint light edge plus a glow sized to the
  // original lift, so the surface itself stays black. Only plain dark outer
  // shadows qualify; light or inset shadows are not converted.
  function liftShadow(value) {
    const text = String(value || "");
    if (!text || text === "none") return null;
    let reach = 0, drop = 0, found = false;
    for (const layer of text.split(/,(?![^(]*\))/)) {
      if (/\binset\b/.test(layer)) return null;
      const color = parseColor((layer.match(COLOR_TOKEN) || [])[0] || "");
      if (!color) return null;
      if (luminance(color) >= 0.35) return null;
      if (color.a < 0.05) continue;
      const [x = 0, y = 0, blur = 0, spread = 0] = (layer.replace(COLOR_TOKEN, "").match(/-?[\d.]+px/g) || []).map(parseFloat);
      found = true;
      reach = Math.max(reach, blur + Math.max(0, spread) + Math.abs(x));
      drop = Math.max(drop, y);
    }
    if (!found) return null;
    const edge = "0 0 0 1px rgb(255 255 255 / .09)";
    if (reach < 6) return edge;
    return `${edge}, 0 ${Math.min(4, Math.round(drop))}px ${Math.min(24, Math.max(8, Math.round(reach * 1.5)))}px rgb(255 255 255 / .035)`;
  }

  // Light surface guard. Light ink reaches 4.5:1 only on paint at or below
  // this luminance (seen over black). A paint counts as dark when it is clear,
  // measured dark, or one of our own mapped colors (they carry --oln-strength
  // or are pure black). Anything unread is not proven.
  const DARK_PAINT = 0.13;
  function provenDarkColor(value) {
    const text = String(value || "").trim();
    if (!text || text === "transparent" || /--oln-strength/.test(text)) return true;
    const hex = /^#([\da-f]{6})$/i.exec(text);
    const color = hex ? { r: parseInt(hex[1].slice(0, 2), 16), g: parseInt(hex[1].slice(2, 4), 16), b: parseInt(hex[1].slice(4), 16), a: 1 } : parseColor(text);
    if (!color) return false;
    return color.a < 0.08 || luminance({ r: color.r * color.a, g: color.g * color.a, b: color.b * color.a }) <= DARK_PAINT;
  }

  // Every paint layer of a background image is dark: each color it holds is
  // proven dark, and a paint layer whose colors cannot be read is not proven.
  // url() layers are imagery, which the backdrop classification judges.
  function provenDarkImage(value) {
    const text = String(value || "");
    if (!text.trim() || text.trim() === "none") return true;
    return imageLayers(text).every(layer => {
      if (/url\(/i.test(layer) || !layer.trim() || layer.trim() === "none") return true;
      const tokens = [...(layer.match(COLOR_TOKEN) || []), ...(layer.match(/#[\da-f]{6}\b/gi) || [])];
      if (!tokens.length && !/--oln-strength/.test(layer)) return false;
      return tokens.every(provenDarkColor);
    });
  }

  // Worst case (lightest) opaque-ish color in a gradient, used as a text backdrop.
  function gradientBackdrop(value) {
    let lightest = null;
    for (const token of String(value || "").match(COLOR_TOKEN) || []) {
      const color = parseColor(token);
      if (color && color.a >= 0.5 && (!lightest || luminance(color) > luminance(lightest))) lightest = color;
    }
    return lightest;
  }

  // A gradient can draw nothing but a thin line: an underline, an accent down
  // one side, a grid. It is no surface for the text of its box. Lengths count
  // against a short box, so a line in pixels has to be thin there as well.
  const LINE_SHARE = .2, SHORT_BOX = 24;

  function gradientStops(inside) {
    const stops = [];
    for (const part of imageLayers(inside)) {
      const token = (part.match(COLOR_TOKEN) || [])[0], color = token && parseColor(token);
      if (!color) {
        if (stops.length) return null;
        continue;
      }
      const at = part.replace(token, "").trim();
      const spots = at ? at.match(/calc\([^()]*\)|\S+/gi).map(stopShare) : [null];
      if (spots.some(Number.isNaN)) return null;
      for (const spot of spots) stops.push({ color, clear: color.a < .08, at: spot });
    }
    if (stops.length < 2) return null;
    stops[0].at ??= 0;
    stops.at(-1).at ??= 1;
    // A stop without a place sits evenly between its neighbors, and one placed
    // before the one ahead of it moves up to it.
    let last = stops[0].at;
    for (let index = 1; index < stops.length; index++) {
      if (stops[index].at === null) {
        const next = stops.findIndex((stop, i) => i > index && stop.at !== null);
        stops[index].at = last + (Math.max(last, stops[next].at) - last) / (next - index + 1);
      }
      last = stops[index].at = Math.max(last, stops[index].at);
    }
    return stops;
  }

  function drawsLine(layer) {
    const inside = /^\s*(?:repeating-)?linear-gradient\((.*)\)\s*$/is.exec(layer)?.[1];
    const stops = inside && gradientStops(inside);
    if (!stops) return false;
    let last = 0, painted = stops[0].clear ? 0 : Math.max(0, stops[0].at);
    for (const [index, stop] of stops.entries()) {
      const at = Math.min(1, Math.max(last, stop.at));
      if (index && !(stop.clear && stops[index - 1].clear)) painted += at - last;
      last = at;
    }
    if (!stops.at(-1).clear) painted += 1 - last;
    return painted > 0 && painted <= LINE_SHARE;
  }

  function stopShare(text) {
    const sum = /^calc\(\s*(-?[\d.]+)%\s*([+-])\s*([\d.]+)px\s*\)$/i.exec(text);
    if (sum) return parseFloat(sum[1]) / 100 + (sum[2] === "-" ? -1 : 1) * parseFloat(sum[3]) / SHORT_BOX;
    const plain = /^(-?[\d.]+)(px|%)$/i.exec(text);
    return plain ? parseFloat(plain[1]) / (plain[2] === "%" ? 100 : SHORT_BOX) : NaN;
  }

  // What a gradient puts behind the text of its box, if anything.
  function gradientSurface(value) {
    const layers = imageLayers(String(value || "")).filter(layer => !drawsLine(layer));
    if (layers.length > 1) {
      const surfaces = layers.filter(layer => !/^\s*(?:repeating-)?radial-gradient/i.test(layer) || gradientBody(layer));
      if (surfaces.length) return gradientBackdrop(surfaces.join(","));
    }
    return gradientBackdrop(layers.join(","));
  }

  // The color in the middle of a gradient's tones: what most of its box looks
  // like. One light corner does not make a dark hero a light surface.
  const SAMPLES = 24, bodies = new Map();
  function gradientBody(value, computed) {
    const text = String(value || ""), size = computed?.backgroundSize || "auto", sized = /%/.test(size) && !/^100% 100%$|,/.test(size);
    const key = sized ? `${text} ${size} ${computed.backgroundPosition}` : text;
    if (bodies.has(key)) return bodies.get(key);
    let body = null, faint = false, round = false;
    for (const layer of imageLayers(text)) {
      if (drawsLine(layer)) continue;
      const inside = /^\s*(?:repeating-)?(?:linear|radial)-gradient\((.*)\)\s*$/is.exec(layer)?.[1];
      const stops = inside && gradientStops(inside), seen = [];
      if (!stops) { faint = false; break; }
      const [start, share] = sized ? shownPart(inside, computed) : [0, 1];
      for (let index = 0; index < SAMPLES; index++) {
        const at = start + (index + .5) / SAMPLES * share, after = stops.findIndex(stop => stop.at > at);
        const to = after < 0 ? stops.at(-1) : stops[after], from = after > 0 ? stops[after - 1] : to;
        const mix = to.at > from.at ? (at - from.at) / (to.at - from.at) : 0, color = {};
        for (const part of ["r", "g", "b", "a"]) color[part] = from.color[part] + (to.color[part] - from.color[part]) * mix;
        if (color.a >= .5) seen.push(color);
      }
      if (seen.length * 2 < SAMPLES) { faint = true; round ||= /^\s*(?:repeating-)?radial/i.test(layer); continue; }
      faint = false;
      body = seen.sort((a, b) => luminance(a) - luminance(b))[seen.length >> 1];
      break;
    }
    body ||= gradientSurface(text);
    // A glow in a corner leaves most of the box see-through, whatever its color.
    // A straight shade that fades to black counts, because it is there for the
    // words on it.
    if (faint && body && (round || luminance(body) > .18)) body = null;
    if (bodies.size > 500) bodies.clear();
    bodies.set(key, body);
    return body;
  }

  // Where a straight gradient larger than its box starts and how much of it
  // shows. Buttons and bars slide such a gradient to change color.
  function shownPart(inside, computed) {
    const head = imageLayers(inside)[0].trim(), way = head.search(COLOR_TOKEN) >= 0 ? "to bottom" : head;
    const flat = /^(?:to (?:left|right)|90deg|270deg)$/.test(way), back = /^(?:to (?:left|top)|0deg|270deg)$/.test(way);
    if (!flat && !/^(?:to (?:top|bottom)|0deg|180deg)$/.test(way)) return [0, 1];
    const pick = text => { const parts = text.trim().split(/\s+/); return flat ? parts[0] : parts[1]; };
    const size = pick(computed.backgroundSize), spot = pick(computed.backgroundPosition || "0% 0%");
    if (!/^[\d.]+%$/.test(size || "") || !(parseFloat(size) > 100)) return [0, 1];
    const share = 100 / parseFloat(size), at = /%$/.test(spot || "") ? Math.min(1, Math.max(0, parseFloat(spot) / 100)) : 0;
    const start = at * (1 - share);
    return [back ? 1 - share - start : start, share];
  }

  function isProtectedMediaTag(tagName) {
    const tag = String(tagName || "").toLowerCase();
    return ["img", "picture", "video", "canvas", "svg", "iframe", "object", "embed", "shreddit-player", "shreddit-async-loader", "shreddit-media-lightbox", "zoomable-img"].includes(tag)
      || (tag.includes("-") && /(?:player|media|video|image|picture|gallery|carousel|lightbox|embed|canvas)/.test(tag));
  }

  function usesNativeSafeMode(hostname) {
    return /(^|\.)youtube\.com$/i.test(String(hostname || ""));
  }

  function usesNativeChatTheme(hostname) {
    return /^(?:www\.)?chatgpt\.com$|^chat\.openai\.com$/i.test(String(hostname || ""));
  }

  // Amazon storefronts share one page system across country domains.
  function isAmazonStore(hostname) {
    return /(^|\.)amazon\.(?:com|ca|co\.uk|de|fr|it|es|nl|se|pl|com\.be|com\.au|com\.mx|com\.br|co\.jp|in|sg|ae|sa|eg|com\.tr)$/i.test(String(hostname || ""));
  }

  // Sites with a small hand-tuned profile on top of the generic recoloring.
  function siteProfile(hostname) {
    const host = String(hostname || "").toLowerCase();
    if (host === "mail.google.com") return "gmail";
    if (host === "analytics.google.com") return "google-analytics";
    if (host === "docs.google.com") return "google-docs";
    if (host === "discord.com") return "discord";
    if (host === "robinhood.com" || host === "www.robinhood.com") return "robinhood";
    if (host === "support.sofi.com") return "sofi-help";
    if (host === "www.sofi.com") return "sofi";
    if (isAmazonStore(host)) return "amazon";
    if (/^(idmsa|appleid|appstoreconnect)\.apple\.com$/.test(host)) return "apple-auth";
    if (/(^|\.)reddit\.com$/.test(host)) return "reddit";
    return "";
  }

  scope.OledNightColors = { siteProfile, isAmazonStore, parseColor, luminance, chroma, textTier, mapBrandBand, mapIconPaint, mapDataPaint, mapBackground, mapForeground, mapBorder, mapGradient, mapShadow, liftShadow, liftControlFace, softenControlFace, gradientSurface, gradientBody, gradientBackdrop, provenDarkColor, provenDarkImage, isProtectedMediaTag, usesNativeSafeMode, usesNativeChatTheme };
})(globalThis);
