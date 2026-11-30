import { test } from 'node:test';
import assert from 'node:assert/strict';
import { douglasPeucker, simplifyRing, roundRing, roundCoord, makeProjection, simplifyPolygon, signedArea, polygonAreaM2 } from '../scripts/lib/geo.js';

test('douglasPeucker drops points within tolerance and keeps those beyond', () => {
  const line = [[0, 0], [5, 0.5], [10, 0], [15, 3], [20, 0]];
  assert.deepEqual(douglasPeucker(line, 1), [[0, 0], [10, 0], [15, 3], [20, 0]]);
  assert.deepEqual(douglasPeucker(line, 2.5), [[0, 0], [15, 3], [20, 0]]);
  assert.deepEqual(douglasPeucker(line, 5), [[0, 0], [20, 0]]);
  assert.deepEqual(douglasPeucker(line, 0.1), line);
});

test('douglasPeucker keeps endpoints and tolerates tiny input', () => {
  assert.deepEqual(douglasPeucker([[0, 0], [1, 1]], 10), [[0, 0], [1, 1]]);
  assert.deepEqual(douglasPeucker([], 1), []);
});

test('simplifyRing removes a 1 m bump at 2 m tolerance, keeps a 5 m one', () => {
  const sq = b => [[0, 0], [50, 0], [100, 0], [100, 100], [50, 100 + b], [0, 100], [0, 0]];
  assert.equal(simplifyRing(sq(1), 2).length, 5);
  assert.equal(simplifyRing(sq(5), 2).length, 6);
});

test('simplifyRing returns null when the ring collapses', () => {
  assert.equal(simplifyRing([[0, 0], [10, 0.1], [20, 0], [0, 0]], 5), null);
});

test('roundRing rounds to 5 decimals, removes duplicates, closes', () => {
  const r = roundRing([[-82.9000001, 40.1000002], [-82.9000002, 40.1000001], [-82.89, 40.1], [-82.89, 40.11], [-82.9000001, 40.1000002]], 5);
  assert.deepEqual(r, [[-82.9, 40.1], [-82.89, 40.1], [-82.89, 40.11], [-82.9, 40.1]]);
  assert.equal(roundRing([[0, 0], [0.000001, 0], [0, 0.000001], [0, 0]], 5), null);
  assert.equal(Object.is(roundCoord(-0.000001, 5), 0), true);
});

test('simplifyPolygon works in meters and winds outer rings counter-clockwise', () => {
  const proj = makeProjection(40.1);
  // ~110 m square drawn clockwise, with a ~0.5 m wobble on one side.
  const cw = [[-82.9, 40.1], [-82.9, 40.101], [-82.8995, 40.101], [-82.89949999, 40.10049], [-82.8995, 40.1], [-82.9, 40.1]];
  const out = simplifyPolygon([cw], { toleranceM: 2, decimals: 5, proj });
  assert.ok(out[0].length < cw.length);
  assert.ok(signedArea(out[0]) > 0, 'outer ring counter-clockwise');
  const before = polygonAreaM2([cw], proj), after = polygonAreaM2(out, proj);
  assert.ok(Math.abs(after - before) / before < 0.02);
});

test('simplification is deterministic and reduces a dense circle', () => {
  const proj = makeProjection(40.1);
  const ring = [];
  for (let i = 0; i < 200; i++) { const t = (i / 200) * 2 * Math.PI; ring.push([-82.9 + 0.01 * Math.cos(t), 40.1 + 0.01 * Math.sin(t)]); }
  ring.push(ring[0]);
  const a = simplifyPolygon([ring], { toleranceM: 2, decimals: 5, proj });
  const b = simplifyPolygon([ring], { toleranceM: 2, decimals: 5, proj });
  assert.deepEqual(a, b);
  assert.ok(a[0].length < 150);
});
