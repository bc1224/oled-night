const assert = require("node:assert/strict");
require("../color-utils.js");
const colors = global.OledNightColors;
assert.deepEqual(colors.parseColor("rgba(255, 0, 12, 0.5)"), { r: 255, g: 0, b: 12, a: 0.5 });
assert.match(colors.mapBackground(colors.parseColor("rgb(255,255,255)"), "oled"), /^rgb\(calc\([\d.]+ \+ [\d.]+ \*/);
assert.notEqual(colors.mapBackground(colors.parseColor("rgb(255,255,255)"), "oled"), colors.mapBackground(colors.parseColor("rgb(242,242,242)"), "oled"));
assert.equal(colors.mapBackground(colors.parseColor("rgba(0,0,0,0)"), "oled"), null);
assert.equal(colors.liftControlFace(colors.parseColor("rgb(0,0,0)")), "rgb(230 230 230)");
const flat = (c) => colors.mapBackground(colors.parseColor(c), "oled").replace(/var\(--oln-strength, 0\.72\)/g, "0.72");
const level = (c) => Function(`return ${flat(c).match(/calc\(([^)]*)\)/)[1]}`)();
assert.equal(level("rgb(255,255,255)"), 0);
assert.ok(level("rgb(247,247,247)") > level("rgb(255,255,255)") && level("rgb(229,229,229)") > level("rgb(247,247,247)"));
assert.equal(colors.mapShadow("rgba(0, 0, 0, 0.1) 0px 2px 4px 0px", "oled", true), "rgba(255, 255, 255, 0.1) 0px 2px 4px 0px");
assert.equal(colors.mapShadow("rgba(0, 0, 0, 0.1) 0px 2px 4px 0px", "oled"), null);
assert.equal(colors.mapShadow("rgba(0, 0, 0, 0.1) 0px 2px 4px 0px inset", "oled", true), null);
assert.equal(colors.liftControlFace(colors.parseColor("rgb(31,22,69)")), "rgb(195 186 233)");
assert.match(colors.mapBackground(colors.parseColor("rgb(0,120,255)"), "oled"), /^hsl\(.*var\(--oln-strength/);
assert.equal(colors.mapForeground(colors.parseColor("rgb(15,15,15)")), "hsl(0 0% var(--oln-light, 88%))");
assert.equal(colors.mapForeground(colors.parseColor("rgb(240,240,240)")), "hsl(0 0% var(--oln-light, 88%))");
assert.match(colors.mapForeground(colors.parseColor("rgb(0,90,200)")), /calc\(var\(--oln-light, 88%\) \* 0\.86\)/);
assert.match(colors.mapBackground(colors.parseColor("rgb(80,80,80)"), "oled"), /var\(--oln-strength/);
assert.equal(colors.mapBorder(colors.parseColor("rgb(40,40,40)")), "rgb(255 255 255 / calc(12% + 18% * var(--oln-strength, 0.72)))");
assert.equal(colors.isProtectedMediaTag("shreddit-player"), true);
assert.equal(colors.isProtectedMediaTag("example-gallery-carousel"), true);
assert.equal(colors.isProtectedMediaTag("div"), false);
assert.equal(colors.usesNativeSafeMode("youtube.com"), true);
assert.equal(colors.usesNativeSafeMode("www.youtube.com"), true);
assert.equal(colors.usesNativeSafeMode("music.youtube.com"), true);
assert.equal(colors.usesNativeSafeMode("notyoutube.com"), false);
assert.equal(colors.usesNativeSafeMode("reddit.com"), false);
for(const host of ['chatgpt.com','www.chatgpt.com','chat.openai.com']) assert.equal(colors.usesNativeChatTheme(host),true);
for(const host of ['notchatgpt.com','chatgpt.com.example.org','openai.com','youtube.com']) assert.equal(colors.usesNativeChatTheme(host),false);
console.log("color-utils: 17 assertions passed");
const cachedColor = colors.parseColor('rgb(12, 34, 56)');
assert.ok(Object.isFrozen(cachedColor));
assert.strictEqual(colors.parseColor('rgb(12, 34, 56)'), cachedColor);
const mutableColor = {r:0,g:0,b:0,a:1};
const darkLuminance = colors.luminance(mutableColor);
mutableColor.r=mutableColor.g=mutableColor.b=255;
assert.ok(colors.luminance(mutableColor)>darkLuminance);
for(let i=0;i<600;i++) colors.parseColor(`rgba(12,34,56,${i/600})`);
assert.deepEqual(colors.parseColor('rgb(12, 34, 56)'),cachedColor);
assert.equal(colors.parseColor('invalid'),null);
console.log('Color cache preserves correctness after eviction and mutable inputs');

assert.equal(colors.siteProfile('robinhood.com'), 'robinhood');
assert.equal(colors.siteProfile('www.robinhood.com'), 'robinhood');
assert.equal(colors.siteProfile('robinhood.com.example'), '');
assert.equal(colors.siteProfile('www.sofi.com'), 'sofi');
assert.equal(colors.siteProfile('support.sofi.com'), 'sofi-help');
assert.equal(colors.siteProfile('test.sofi.com'), '');
assert.equal(colors.siteProfile('www.amazon.com'), 'amazon');
assert.equal(colors.siteProfile('amazon.com.evil.example'), '');
for (const host of ['www.amazon.ca', 'www.amazon.co.uk', 'www.amazon.de', 'www.amazon.co.jp', 'www.amazon.com.au']) assert.equal(colors.siteProfile(host), 'amazon', host);
for (const host of ['amazon.ca.evil.example', 'notamazon.ca', 'www.amazon.example']) assert.equal(colors.siteProfile(host), '', host);
assert.equal(colors.siteProfile('analytics.google.com'), 'google-analytics');
assert.equal(colors.siteProfile('ANALYTICS.GOOGLE.COM'), 'google-analytics');
assert.equal(colors.siteProfile('analytics.google.com.evil.example'), '');
assert.equal(colors.siteProfile('maps.google.com'), '');
assert.equal(colors.siteProfile('docs.google.com'), 'google-docs');
assert.equal(colors.siteProfile('discord.com'), 'discord');
assert.equal(colors.siteProfile('notdiscord.com'), '');
assert.equal(colors.siteProfile('DOCS.GOOGLE.COM'), 'google-docs');
assert.equal(colors.siteProfile('docs.google.com.evil.example'), '');
// Dark drop shadows that vanish on black become a faint light edge, scaled
// to the original lift. Inset, light or tiny shadows are left to other rules.
{
  const lift = colors.liftShadow("rgba(0, 0, 0, 0.15) 0px 2px 10px 0px");
  assert.match(lift, /^0 0 0 1px rgb\(255 255 255 \/ \.09\), 0 2px 15px rgb\(255 255 255 \/ \.035\)$/);
  assert.equal(colors.liftShadow("rgba(0, 0, 0, 0.2) 0px 1px 2px 0px"), "0 0 0 1px rgb(255 255 255 / .09)");
  assert.equal(colors.liftShadow("rgba(0, 0, 0, 0.3) 0px 2px 4px 0px inset"), null);
  assert.equal(colors.liftShadow("rgb(200, 200, 200) 0px 2px 10px 0px"), null);
  assert.equal(colors.liftShadow("rgba(0, 0, 0, 0.02) 0px 2px 10px 0px"), null);
  assert.equal(colors.liftShadow("none"), null);
  assert.match(colors.liftShadow("rgba(0,0,0,.1) 0px 1px 3px 0px, rgba(0,0,0,.2) 0px 20px 60px -10px"), /, 0 4px 24px rgb\(255 255 255 \/ \.035\)$/);
}
// Dark brand ink (navy icons and wordmarks) would vanish on black; lighten it
// with its hue. Mid-tone brand colors keep their authored paint.
{
  const navy = colors.mapIconPaint(colors.parseColor("rgb(8, 33, 65)"));
  assert.ok(navy, "dark navy icon paint is mapped");
  assert.equal(colors.mapIconPaint(colors.parseColor("rgb(200, 30, 40)")), null);
  // A vivid dark control keeps its hue instead of collapsing to near black.
  assert.match(colors.mapBackground(colors.parseColor("rgb(10, 38, 140)"), "oled"), /^hsl\(22\d /);
  assert.equal(colors.mapBackground(colors.parseColor("rgb(8, 33, 65)"), "oled"), "#000000");
}

// Relative color syntax keeps its authored function in computed style:
// hsl(from #0b0b0b h s l / 10%) is reported as "hsl(none 0% 4.31373% / 0.1)".
assert.deepEqual(colors.parseColor('hsl(none 0% 4.31373% / 0.1)'), { r: 11, g: 11, b: 11, a: 0.1 });
assert.deepEqual(colors.parseColor('hsl(210 50% 40%)'), { r: 51, g: 102, b: 153, a: 1 });
assert.deepEqual(colors.parseColor('hsla(120deg, 100%, 50%, 0.5)'), { r: 0, g: 255, b: 0, a: 0.5 });
assert.deepEqual(colors.parseColor('hwb(0 0% 0%)'), { r: 255, g: 0, b: 0, a: 1 });
assert.deepEqual(colors.parseColor('hwb(none 20% 20% / 0.25)'), { r: 204, g: 51, b: 51, a: 0.25 });
assert.equal(colors.mapBorder(colors.parseColor('hsl(none 0% 4.31373% / 0.2)')), 'rgb(255 255 255 / calc(12% + 18% * var(--oln-strength, 0.72)))');
console.log('Relative-color hsl()/hwb() computed values are understood');
{
  const teal = colors.parseColor("rgb(0, 162, 199)");
  const kept = colors.parseColor(colors.mapBrandBand(teal, true));
  assert.ok(colors.luminance(kept) <= 0.183 && colors.luminance(kept) > 0.15, "a brand band under white text keeps its hue at 4.5:1");
  assert.ok(kept.b > kept.r + 100, "the band stays teal");
  assert.equal(colors.mapBrandBand(teal, false), "rgb(0 162 199)");
  assert.equal(colors.mapBrandBand(colors.parseColor("rgb(255, 212, 0)"), true), null);
  assert.equal(colors.mapBrandBand(colors.parseColor("rgb(230, 230, 230)"), true), null);
  assert.equal(colors.mapBrandBand(colors.parseColor("rgb(10, 38, 140)"), true), null);
}
