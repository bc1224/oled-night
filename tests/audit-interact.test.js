import test from 'node:test';
import assert from 'node:assert/strict';
import {slowFindings} from './audit/checks.mjs';

test('flags an interaction whose main-thread work OLED Night multiplies on every run', () => {
  const found = slowFindings('type', [8126, 9333, 7330], [2222, 2640, 1871]);
  assert.equal(found.length, 1);
  assert.equal(found[0].check, 'slow type');
  assert.match(found[0].detail, /8126 ms.*2222 ms/);
});

test('ignores a small added cost', () => {
  assert.deepEqual(slowFindings('type', [1167, 1152, 1210], [930, 774, 880]), []);
});

test('ignores runs whose ranges overlap, which is machine noise rather than OLED Night', () => {
  assert.deepEqual(slowFindings('hover', [900, 4200, 950], [3900, 800, 870]), []);
});

test('needs at least two runs in each state', () => {
  assert.deepEqual(slowFindings('type', [9000], [1000]), []);
});
