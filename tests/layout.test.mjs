import test from 'node:test';
import assert from 'node:assert/strict';
import { LAYOUTS, PRESETS, cell, centered, fileName, frameProblem, monitorAt, overlaps, parseSize, rgb, same } from '../src/layout.js';

const main = { x: 0, y: 0, w: 3840, h: 2160 }, side = { x: -1920, y: 300, w: 1920, h: 1080 };
const area = { x: 480, y: 180, w: 2880, h: 1800 };

test('sizes are read in the ways people write them', () => {
  for (const t of ['2880x1800', ' 2880 X 1800 ', '2880×1800', '2880, 1800', '2880 1800', '2880x1800px']) assert.deepEqual(parseSize(t), { w: 2880, h: 1800 }, t);
  for (const t of ['', '2880', '0x10', '99999x10', '10x20x30', '-5x5']) assert.equal(parseSize(t), null, t);
  for (const p of PRESETS) assert.ok(parseSize(p), p);
});

test('centers on any monitor, also at negative positions', () => {
  assert.deepEqual(centered({ w: 2880, h: 1800 }, main), area);
  assert.deepEqual(centered({ w: 1001, h: 500 }, side), { x: -1461, y: 590, w: 1001, h: 500 });
});

test('finds the monitor of a rect', () => {
  assert.equal(monitorAt(area, [main, side]), 0);
  assert.equal(monitorAt({ x: -1000, y: 400, w: 100, h: 100 }, [main, side]), 1);
  assert.equal(monitorAt({ x: -5000, y: 0, w: 10, h: 10 }, [main, side]), 1);
});

test('says why a frame does not fit', () => {
  assert.equal(frameProblem(area, main), null);
  assert.deepEqual(frameProblem(area, side), ['tooBig', '1920 × 1080']);
  assert.deepEqual(frameProblem({ ...area, x: 1000 }, main), ['partOutside']);
});

test('cells fill the frame to the pixel', () => {
  assert.deepEqual(cell(area, 'full'), area);
  for (const [w, h, gap] of [[2880, 1800, 0], [1001, 777, 0], [1001, 777, 13], [1920, 1080, 24]]) {
    const a = { x: -7, y: 5, w, h }, c = (n) => cell(a, n, gap);
    const [l, r, t, b, br] = ['left', 'right', 'top', 'bottom', 'bottomRight'].map(c);
    assert.equal(l.x, a.x + gap);
    assert.equal(r.x - (l.x + l.w), gap);
    assert.equal(r.x + r.w, a.x + w - gap);
    assert.equal(b.y - (t.y + t.h), gap);
    assert.equal(b.y + b.h, a.y + h - gap);
    assert.deepEqual(br, { x: r.x, y: b.y, w: r.w, h: b.h });
    assert.ok(Math.abs(l.w - r.w) <= 1 && Math.abs(t.h - b.h) <= 1);
    const quarters = ['topLeft', 'topRight', 'bottomLeft', 'bottomRight'].map(c);
    quarters.forEach((p, i) => quarters.forEach((q, j) => assert.equal(overlaps(p, q), i === j)));
  }
  assert.equal(Object.keys(LAYOUTS).length, 9);
});

test('small helpers', () => {
  assert.ok(same(area, { ...area }) && !same(area, { ...area, x: 0 }));
  assert.equal(fileName(new Date(2026, 0, 31, 18, 5, 9), area), 'FrameFit 2026-01-31 18.05.09 2880x1800.png');
  assert.deepEqual(rgb('#7d8cff'), [125, 140, 255]);
});
