const assert = require('node:assert/strict');
const data = {};
globalThis.chrome = { storage: { local: {
  get: async key => (key in data ? { [key]: structuredClone(data[key]) } : {}),
  set: async values => { Object.assign(data, structuredClone(values)); },
  remove: async key => { delete data[key]; },
} } };
require('../page-fixes.js');
require('../report-utils.js');
const fixes = globalThis.OledNightFixes, report = globalThis.OledNightReport;
const fix = { id: 'a', tag: 'article', choice: 'darken', path: ['.promo-card'], count: 3, at: 1 };

assert.deepEqual(Object.keys(fixes.CHOICES), ['original', 'readable', 'darken']);
assert.equal(fixes.start, undefined, 'the page engine stays out of extension pages');

for (const name of ['promo-card', 'mainNav', 'sidebar', 'product_title', 'col-2']) assert.ok(fixes.steadyName(name), name);
for (const name of ['css-1x2y3z', 'item-48213', 'is-active', 'btn-hover', 'sc-bdVaJa1', 'a', 'has:colon', '', null]) assert.ok(!fixes.steadyName(name), String(name));

assert.equal(fixes.matchLimit(1), 5);
assert.equal(fixes.matchLimit(3), 50);
assert.equal(fixes.matchLimit(40), 400);

assert.deepEqual(fixes.normalize([fix]), [fix]);
for (const bad of [undefined, null, {}, 'x', [null], [{ ...fix, choice: 'invert' }], [{ ...fix, choice: 'toString' }], [{ ...fix, path: [] }], [{ ...fix, path: '.a' }], [{ ...fix, path: [1] }], [{ ...fix, path: ['x'.repeat(601)] }]])
  assert.deepEqual(fixes.normalize(bad), [], JSON.stringify(bad));
assert.equal(fixes.normalize(Array(80).fill(fix)).length, 50);
assert.equal(fixes.normalize([{ ...fix, count: 1e9 }])[0].count, 200);

const rows = fixes.reportDetails([{ ...fix, path: ['#account-PRIVATE'], state: 'applied' }]);
assert.deepEqual(rows, [{ choice: 'darken', tag: 'article', count: 3, state: 'applied' }]);

const raw = { host: 'example.com', version: '0.6.122', mode: 'oled', active: true };
assert.ok(!('fixes' in report.scrub(raw)), 'reports without fixes keep their previous shape');
assert.ok(!('fixes' in report.scrub({ ...raw, fixes: [] })));
const shared = report.scrub({ ...raw, fixes: [{ ...fix, path: ['#account-PRIVATE'], id: 'PRIVATE', text: 'PRIVATE', state: 'applied' }, { choice: 'PRIVATE' }, { choice: 'darken', tag: 'x-PRIVATE', count: Infinity, state: 'PRIVATE' }] });
assert.deepEqual(shared.fixes[0], { choice: 'darken', tag: 'article', count: 3, state: 'applied' });
assert.equal(shared.fixes.length, 2);
assert.ok(!/PRIVATE/.test(JSON.stringify(shared)));

(async () => {
  await fixes.store('example.com', [fix]);
  assert.deepEqual(Object.keys(data), ['oledFixes:example.com']);
  assert.deepEqual(await fixes.read('example.com'), [fix]);
  assert.deepEqual(await fixes.read('other.example'), []);
  await fixes.store('example.com', []);
  assert.deepEqual(data, {}, 'resetting a site leaves nothing behind');
  console.log('PASS page fixes validate saved data, stay per site and share only allowlisted report details');
})().catch(error => { console.error(error); process.exitCode = 1; });
