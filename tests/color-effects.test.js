const assert = require("node:assert/strict");
require("../color-utils.js");
const colors = global.OledNightColors;

// Alpha is preserved so scrims and fades stay translucent.
assert.equal(colors.mapBackground(colors.parseColor("rgba(0, 0, 0, 0.5)"), "oled"), "rgb(0 0 0 / 0.5)");
assert.match(colors.mapBackground(colors.parseColor("rgba(255, 255, 255, 0.8)"), "oled"), /^rgb\(calc\([\d.]+ \+ [\d.]+ \*.* \/ 0\.8\)$/);

// White-to-transparent fades become a near-black surface with the same alpha.
const fade = colors.mapGradient("linear-gradient(rgba(255, 255, 255, 0), rgb(255, 255, 255))", "oled");
assert.match(fade, /^linear-gradient\(rgba\(255, 255, 255, 0\), rgb\(calc\([\d.]+ \+ [\d.]+ \*/);
assert.equal(colors.mapGradient("url(\"a.png\"), linear-gradient(red, blue)", "oled"), null);
assert.equal(colors.mapGradient("none", "oled"), null);

// Older Amazon pages (the "Continue shopping" check) paint pale buttons and
// white divider fades with prefixed gradients, which Chrome keeps prefixed.
for (const prefixed of [
  "-webkit-linear-gradient(top, rgb(247, 223, 165), rgb(240, 193, 75))",
  "-webkit-gradient(linear, 0% 0%, 0% 100%, from(rgb(247, 223, 165)), to(rgb(240, 193, 75)))",
  "-webkit-repeating-linear-gradient(left, rgb(255, 255, 255), rgba(255, 255, 255, 0) 50%)",
]) {
  const mapped = colors.mapGradient(prefixed, "oled");
  assert.ok(mapped, `prefixed gradient adapts: ${prefixed}`);
  assert.ok(!/rgb\((?:247|255), /.test(mapped), `no pale stop survives: ${mapped}`);
}

// A decorative image layer must not prevent the surrounding surface gradients
// from adapting. Image URLs, including CSS-looking data and punctuation, stay
// byte-for-byte intact.
const texture = 'url("data:image/svg+xml,<svg fill=\'rgb(255, 255, 255)\'>(texture, only)</svg>")';
const studio = 'linear-gradient(0deg, rgba(241, 174, 187, 0.01) 0%, rgba(241, 174, 187, 0.01) 100%), linear-gradient(rgba(0, 0, 0, 0.01), rgba(0, 0, 0, 0.02)), linear-gradient(111deg, rgb(254, 254, 254), rgb(252, 252, 252)), ' + texture;
const studioMapped = colors.mapGradient(studio, "oled");
assert.ok(studioMapped, "TikTok Studio surface gradients adapt beside a texture image");
assert.ok(studioMapped.endsWith(texture), "the texture URL remains exact");
assert.ok(!studioMapped.includes('rgb(254, 254, 254)'));
assert.ok(studioMapped.startsWith(studio.slice(0, studio.indexOf('linear-gradient(111deg'))));
const imageFirst = texture + ', linear-gradient(rgb(255, 255, 255), rgb(250, 250, 250))';
assert.ok(colors.mapGradient(imageFirst, 'oled').startsWith(texture + ', linear-gradient(rgb(calc('));
assert.equal(colors.mapGradient(texture, 'oled'), null);
const imageSet = 'image-set(url("photo,a.png") 1x, url("photo(b).png") 2x)';
assert.ok(colors.mapGradient(imageSet + ', radial-gradient(rgb(255, 255, 255), rgb(250, 250, 250))', 'oled').startsWith(imageSet + ', radial-gradient(rgb(calc('));
assert.equal(colors.mapGradient('image-set(linear-gradient(rgb(255, 255, 255), rgb(250, 250, 250)) 1x)', 'oled'), null);
console.log('layered surfaces: 8 assertions passed');

// White glows become dim; dark shadows are untouched.
assert.match(colors.mapShadow("rgb(255, 255, 255) 0px -16px 16px 0px", "oled"), /^rgb\(calc\([\d.]+ \+ [\d.]+ \*/);
assert.equal(colors.mapShadow("rgba(0, 0, 0, 0.3) 0px 1px 2px 0px", "oled"), null);
assert.equal(colors.mapShadow("none", "oled"), null);

// Gradient backdrop reports the lightest opaque stop.
assert.deepEqual(colors.gradientBackdrop("linear-gradient(rgb(0, 0, 0), rgb(250, 250, 250))"), { r: 250, g: 250, b: 250, a: 1 });

// A gradient that only draws a line leaves the text on what is behind it.
for (const line of [
  "linear-gradient(rgba(0, 0, 0, 0) calc(100% - 2px), rgb(140, 14, 22) 0px)",
  "linear-gradient(to top, rgb(140, 14, 22) 2px, rgba(0, 0, 0, 0) 2px)",
  "linear-gradient(90deg, rgb(140, 14, 22) 0px, rgb(140, 14, 22) 4px, rgba(0, 0, 0, 0) 4px)",
  "linear-gradient(rgba(0, 0, 0, 0) 92%, rgb(20, 40, 120) 92%)",
]) assert.equal(colors.gradientSurface(line), null, line);
for (const fill of [
  "linear-gradient(rgb(140, 14, 22), rgb(140, 14, 22))",
  "linear-gradient(rgba(0, 0, 0, 0) 60%, rgb(140, 14, 22) 60%)",
  "linear-gradient(rgba(0, 0, 0, 0), rgb(140, 14, 22))",
  "linear-gradient(rgba(0, 0, 0, 0), rgb(140, 14, 22) 50%, rgba(0, 0, 0, 0))",
  "linear-gradient(rgb(140, 14, 22) 2px, rgb(140, 14, 22) 90%)",
  "linear-gradient(rgba(0, 0, 0, 0) 1em, rgb(140, 14, 22) 1em)",
  "radial-gradient(rgb(140, 14, 22) 5%, rgba(0, 0, 0, 0) 5%)",
  "linear-gradient(rgba(0, 0, 0, 0) 95%, rgb(1, 2, 3) 95%), linear-gradient(rgb(140, 14, 22), rgb(140, 14, 22))",
]) assert.deepEqual(colors.gradientSurface(fill), { r: 140, g: 14, b: 22, a: 1 }, fill);

// The page filter asks what most of a gradient looks like, not its lightest tone.
const DARK_HERO = "linear-gradient(rgb(29, 29, 33) 0px, rgb(29, 29, 33) 25%, rgb(20, 95, 228) 70%, rgb(153, 190, 255) 100%)";
assert.ok(colors.luminance(colors.gradientBody(DARK_HERO)) < .2);
assert.ok(colors.luminance(colors.gradientSurface(DARK_HERO)) > .5);
const CORNER_GLOW = "radial-gradient(at 100% 0%, rgba(255, 244, 150, .5), rgba(0, 0, 0, 0) 50%)";
const DARK_WASH = "linear-gradient(rgba(12, 14, 16, .01), rgb(12, 14, 16) 85%)";
assert.ok(colors.luminance(colors.gradientSurface(DARK_WASH + ", " + CORNER_GLOW)) < .1);
assert.ok(colors.luminance(colors.gradientSurface(CORNER_GLOW + ", linear-gradient(rgb(240, 240, 245), rgb(230, 230, 235))")) > .7);
assert.ok(colors.luminance(colors.gradientBody("linear-gradient(90deg, rgb(255, 255, 255), rgb(240, 244, 250) 80%, rgb(20, 30, 60))")) > .7);
assert.ok(colors.luminance(colors.gradientBody("radial-gradient(circle at 20% 0%, rgb(10, 10, 20), rgb(20, 20, 40), rgb(200, 220, 255))")) < .2);
assert.equal(colors.gradientBody("linear-gradient(rgba(0, 0, 0, 0), rgba(0, 0, 0, 0.3))"), null);
// A pale glow in one corner is not what the box looks like, but a shade that fades to black is still dark.
assert.equal(colors.gradientBody("radial-gradient(150% 140% at 22% 0%, rgba(0, 0, 0, 0) 65%, rgba(209, 244, 112, 0.6) 80%, rgba(209, 244, 112, 0.8) 100%)"), null);
assert.ok(colors.luminance(colors.gradientBody("linear-gradient(rgba(0, 0, 0, 0) 60%, rgb(0, 0, 0))")) < .1);
assert.equal(colors.gradientBody("radial-gradient(at 100% 100%, rgb(53, 94, 52), rgba(53, 94, 52, 0) 40%)"), null);
// A gradient twice as large as its box shows only the part at its position.
const TWO_HALVES = "linear-gradient(rgb(16, 32, 57) 0px, rgb(16, 32, 57) 50%, rgb(255, 255, 255) 50%, rgb(255, 255, 255) 100%)";
assert.ok(colors.luminance(colors.gradientBody(TWO_HALVES, { backgroundSize: "100% 200%", backgroundPosition: "0% 0%" })) < .1);
assert.ok(colors.luminance(colors.gradientBody(TWO_HALVES, { backgroundSize: "100% 200%", backgroundPosition: "0% 100%" })) > .9);
const SIDES = "linear-gradient(to right, rgb(16, 32, 57) 50%, rgb(255, 255, 255) 50%)";
assert.ok(colors.luminance(colors.gradientBody(SIDES, { backgroundSize: "200% 100%", backgroundPosition: "0% 0%" })) < .1);
assert.ok(colors.luminance(colors.gradientBody(SIDES, { backgroundSize: "200%", backgroundPosition: "100% 0%" })) > .9);
assert.deepEqual(colors.gradientBody("conic-gradient(rgb(0, 0, 0) 10deg, rgb(250, 250, 250))"), { r: 250, g: 250, b: 250, a: 1 });
assert.equal(colors.parseColor("rgb(1 2 3 / 50%)").a, 0.5);
console.log("color-effects: 11 assertions passed");

// Modern color syntaxes that Chrome returns from getComputedStyle.
const near = (c, r, g, b) => Math.abs(c.r - r) <= 2 && Math.abs(c.g - g) <= 2 && Math.abs(c.b - b) <= 2;
assert.deepEqual(colors.parseColor("color(srgb 0 0 0)"), { r: 0, g: 0, b: 0, a: 1 });
assert.ok(near(colors.parseColor("color(srgb 0.235294 0.239216 0.243137)"), 60, 61, 62));
assert.equal(colors.parseColor("color(srgb 1 1 1 / 0.5)").a, 0.5);
assert.ok(near(colors.parseColor("oklch(1 0 0)"), 255, 255, 255));
assert.ok(near(colors.parseColor("oklch(0.628 0.2577 29.23)"), 255, 0, 0));
assert.ok(near(colors.parseColor("oklab(0 0 0)"), 0, 0, 0));
assert.ok(near(colors.parseColor("lab(100 0 0)"), 255, 255, 255));
assert.ok(near(colors.parseColor("lab(54.29 80.82 69.91)"), 255, 0, 0));
assert.ok(near(colors.parseColor("lch(54.29 106.84 40.85)"), 255, 0, 0));
assert.equal(colors.parseColor("rgb(10, 20, 30)").b, 30);
assert.ok(colors.mapForeground(colors.parseColor("color(srgb 0 0 0)"), 88));
assert.match(colors.mapGradient("linear-gradient(color(srgb 1 1 1 / 0), color(srgb 1 1 1))", "oled"), /^linear-gradient\(color\(srgb 1 1 1 \/ 0\), rgb\(calc\([\d.]+ \+ [\d.]+ \*/);
console.log("modern-colors: 12 assertions passed");

// 0.5.0: emphasis tiers, tints, colored borders, icons, dark-page crush.
const white = { r: 255, g: 255, b: 255, a: 1 };
assert.equal(colors.textTier(colors.parseColor("rgb(32, 33, 36)"), white), 1);
assert.equal(colors.textTier(colors.parseColor("rgb(95, 99, 104)"), white), 0.82);
assert.equal(colors.textTier(colors.parseColor("rgb(154, 160, 166)"), white), 0.66);
assert.equal(colors.textTier(white, colors.parseColor("rgb(26, 115, 232)")), 1);
assert.match(colors.mapBackground(colors.parseColor("rgb(232, 240, 254)"), "oled"), /^hsl\(\d+ 35% calc\(6%/);
assert.match(colors.mapBorder(colors.parseColor("rgb(26, 115, 232)")), /^hsl\(\d+ \d+% 55%\)$/);
assert.match(colors.mapIconPaint(colors.parseColor("rgb(95, 99, 104)")), /var\(--oln-light/);
assert.equal(colors.mapIconPaint(colors.parseColor("rgb(26, 115, 232)")), null);
assert.equal(colors.mapBackground(colors.parseColor("rgb(30, 31, 34)"), "crush"), "#000000");
assert.equal(colors.mapBackground(colors.parseColor("rgb(43, 45, 49)"), "crush"), null);
assert.equal(colors.mapBackground(colors.parseColor("rgb(88, 101, 242)"), "crush"), null);
assert.equal(colors.mapShadow("rgb(255, 255, 255) 0px 0px 4px 0px", "crush"), null);
console.log("v0.5 mapping: 12 assertions passed");
assert.equal(colors.mapBackground(colors.parseColor("rgb(19, 23, 34)"), "crush"), "#000000");
console.log("navy crush: 1 assertion passed");
assert.equal(colors.siteProfile("mail.google.com"), "gmail");
assert.equal(colors.siteProfile("google.com"), "");
console.log("site profiles: 2 assertions passed");

for (const host of ["idmsa.apple.com", "appleid.apple.com", "appstoreconnect.apple.com"]) assert.equal(colors.siteProfile(host), "apple-auth");
for (const host of ["reddit.com", "www.reddit.com", "old.reddit.com"]) assert.equal(colors.siteProfile(host), "reddit");
for (const host of ["notreddit.com", "reddit.com.example.org", "idmsa.apple.com.example.org"]) assert.equal(colors.siteProfile(host), "");
// Google Calendar's barely blue fields stay near-neutral instead of navy.
assert.match(colors.mapBackground(colors.parseColor("rgb(240, 244, 249)"), "oled"), /^hsl\(\d+ 15% calc\(6%/);
assert.match(colors.mapBackground(colors.parseColor("rgb(233, 238, 246)"), "oled"), /^hsl\(\d+ 21% calc\(6%/);

// A zero-offset, zero-blur hairline shadow is a border drawn as a ring
// (utility "ring-1", borderless design-system fields). It must stay a
// visible boundary on a dark surface, like a mapped border.
const ringEdge = 'rgb(255 255 255 / calc(12% + 18% * var(--oln-strength, 0.72)))';
assert.equal(colors.mapShadow('hsl(none 0% 4.31373% / 0.1) 0px 0px 0px 1px inset', 'oled'), ringEdge + ' 0px 0px 0px 1px inset');
assert.equal(colors.mapShadow('rgba(0, 0, 0, 0.2) 0px 0px 0px 1px', 'soft'), ringEdge + ' 0px 0px 0px 1px');
assert.equal(colors.mapShadow('rgb(209, 213, 219) 0px 0px 0px 1px inset', 'oled'), ringEdge + ' 0px 0px 0px 1px inset');
assert.equal(colors.mapShadow('rgb(209, 213, 219) 0px 0px 0px 2px inset, rgba(0, 0, 0, 0.05) 0px 1px 2px 0px', 'oled'), ringEdge + ' 0px 0px 0px 2px inset, rgba(0, 0, 0, 0.05) 0px 1px 2px 0px');
// Rings that are not neutral boundaries keep their existing treatment.
assert.equal(colors.mapShadow('rgb(212, 60, 60) 0px 0px 0px 1px inset', 'oled'), null);
assert.equal(colors.mapShadow('rgba(0, 0, 0, 0.05) 0px 0px 0px 1px', 'oled'), null);
assert.equal(colors.mapShadow('rgba(0, 0, 0, 0.1) 0px 0px 0px 6px', 'oled'), null);
assert.equal(colors.mapShadow('rgba(0, 0, 0, 0.2) 0px 0px 0px 1px', 'crush'), null);
assert.match(colors.mapShadow('rgb(255, 255, 255) 0px 0px 0px 2px', 'oled'), /^rgb\(calc\([\d.]+ \+ [\d.]+ \*/);
assert.match(colors.mapShadow('rgb(249, 249, 247) 0px 0px 0px 1px inset, rgb(44, 132, 219) 0px 0px 0px 1px', 'oled'), /^rgb\(calc\([\d.]+ \+ [\d.]+ \*.*\) 0px 0px 0px 1px inset, rgb\(44, 132, 219\) 0px 0px 0px 1px$/);
// A translucent light ring cannot be a page-matched gap ring. Dark-themed
// design systems use it as the field boundary, so it stays a boundary.
assert.equal(colors.mapShadow('rgba(217, 237, 255, 0.25) 0px 0px 0px 1px inset', 'oled'), ringEdge + ' 0px 0px 0px 1px inset');
assert.match(colors.mapShadow('rgba(255, 255, 255, 0.2) 0px 0px 0px 1px inset, rgba(255, 255, 255, 0.2) 0px 1px 1px 0px inset, rgba(0, 0, 0, 0.7) 0px -1px 1px 0px inset', 'oled'),
  /^rgb\(255 255 255 \/ calc\(12% \+ 18% \* var\(--oln-strength, 0\.72\)\)\) 0px 0px 0px 1px inset, rgb\(calc\([\d.]+ \+ [\d.]+ \*.*\/ 0\.2\) 0px 1px 1px 0px inset, rgba\(0, 0, 0, 0\.7\) 0px -1px 1px 0px inset$/);
assert.match(colors.mapShadow('rgba(255, 255, 255, 0.8) 0px 0px 0px 2px', 'oled'), /^rgb\(calc\([\d.]+ \+ [\d.]+ \*/);
console.log('Hairline ring shadows map to visible boundaries');
