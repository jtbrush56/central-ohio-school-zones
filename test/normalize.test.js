import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  checkSchema, normalizeFeatures, mergeBySchool, dissolveRows, simplifyRows, assertNoOverlaps,
  toFeatureCollection, buildOutlines, ValidationError,
} from '../scripts/lib/normalize.js';

const fx = JSON.parse(readFileSync(new URL('./fixtures/zones.json', import.meta.url), 'utf8'));
const opts = { districtId: '3904504', fieldMap: fx.fieldMap, levels: ['ES', 'MS', 'HS'] };
const norm = (features = fx.features) => normalizeFeatures(features, opts);

test('normalize trims, joins address, maps to schema', () => {
  const rows = norm();
  assert.equal(rows[0].school, 'Alpha ES');
  assert.equal(rows[0].school_address, '1 Main St, 43081');
  assert.equal(rows[3].school_url, '');
  assert.equal(rows[0].district_id, '3904504');
});

test('level_map renames levels', () => {
  const f = structuredClone(fx.features.slice(0, 1));
  f[0].properties.Type = 'Elementary';
  const rows = normalizeFeatures(f, { ...opts, levelMap: { Elementary: 'ES' } });
  assert.equal(rows[0].level, 'ES');
});

test('merge combines parts of the same school', () => {
  const merged = mergeBySchool(norm());
  assert.equal(merged.length, 3);
  assert.equal(merged.find(r => r.school === 'Alpha ES').polygons.length, 2);
});

test('merge rejects parts that disagree', () => {
  const f = structuredClone(fx.features);
  f[2].properties.Street = '99 Other St';
  assert.throws(() => mergeBySchool(norm(f)), /disagree on school_address/);
});

test('empty results fail loudly', () => {
  assert.throws(() => norm([]), ValidationError);
  assert.throws(() => norm(null), /no features/);
});

test('level_default fills a missing level field', () => {
  const f = fx.features.map(x => ({ ...x, properties: { ...x.properties, [fx.fieldMap.level]: '' } }));
  const rows = normalizeFeatures(f, { ...opts, levelDefault: 'ES' });
  assert.ok(rows.every(r => r.level === 'ES'));
});

test('missing school, unknown level, bad geometry fail', () => {
  const f = structuredClone(fx.features);
  f[0].properties.NAME = '  ';
  assert.throws(() => norm(f), /no school name/);
  const g = structuredClone(fx.features);
  g[0].properties.Type = 'XX';
  assert.throws(() => norm(g), /unexpected level/);
  const h = structuredClone(fx.features);
  h[0].geometry = { type: 'Point', coordinates: [0, 0] };
  assert.throws(() => norm(h), /unsupported geometry/);
  const n = structuredClone(fx.features);
  n[0].geometry = null;
  assert.throws(() => norm(n), /no geometry/);
});

test('schema change is detected', () => {
  checkSchema(fx.layerFields, fx.fieldMap);
  const renamed = fx.layerFields.map(f => (f.name === 'Type' ? { name: 'Kind' } : f));
  assert.throws(() => checkSchema(renamed, fx.fieldMap), /schema changed, missing field\(s\) Type/);
});

test('output is sorted by level then school and independent of input order', () => {
  const a = simplifyRows(mergeBySchool(norm()), { toleranceM: 2, decimals: 5 });
  const b = simplifyRows(mergeBySchool(norm([...fx.features].reverse())), { toleranceM: 2, decimals: 5 });
  assert.deepEqual(a.map(r => r.school), ['Alpha ES', 'Beta ES', 'Gamma HS']);
  assert.equal(JSON.stringify(toFeatureCollection(a)), JSON.stringify(toFeatureCollection(b)));
  assert.deepEqual(Object.keys(toFeatureCollection(a).features[0].properties), ['district_id', 'level', 'school', 'school_address', 'school_url']);
});

test('overlap check: touching zones and different levels pass', () => {
  const rows = simplifyRows(mergeBySchool(norm()), { toleranceM: 2, decimals: 5 });
  // Alpha and Beta share an edge; Gamma (HS) covers both but is another level.
  assertNoOverlaps(rows, { toleranceM: 2 });
});

test('overlap check: tolerates sliver, rejects real overlap, honors known overlaps', () => {
  const sq = (x0, x1) => [[[-82.9 + x0, 40.1], [-82.9 + x0, 40.11], [-82.9 + x1, 40.11], [-82.9 + x1, 40.1], [-82.9 + x0, 40.1]]];
  const mk = (school, x0, x1) => ({ level: 'ES', school, polygons: [sq(x0, x1)] });
  // 0.00001 deg of longitude is about 0.85 m: a sliver along a ~1.1 km shared edge.
  assertNoOverlaps([mk('A', 0, 0.01), mk('B', 0.00999, 0.02)], { toleranceM: 2 });
  const real = [mk('A', 0, 0.01), mk('B', 0.005, 0.02)];
  assert.throws(() => assertNoOverlaps(real, { toleranceM: 2 }), /overlapping zones.*A x B/s);
  const known = [{ level: 'ES', schools: ['B', 'A'], max_area_m2: 1e6 }];
  assertNoOverlaps(real, { toleranceM: 2, known });
  assert.throws(() => assertNoOverlaps(real, { toleranceM: 2, known: [{ ...known[0], max_area_m2: 10 }] }), ValidationError);
});

const ring = (x, y, d = 0.01) => [[x, y], [x, y + d], [x + d, y + d], [x + d, y], [x, y]];
const tf = (id, name, polys) => ({ type: 'Feature', properties: { GEOID: id, NAME: name }, geometry: { type: 'MultiPolygon', coordinates: polys } });
const oo = { idField: 'GEOID', nameField: 'NAME', toleranceM: 2, decimals: 5 };

test('outlines: merged by id, sorted, validated', () => {
  const feats = [tf('3904699', 'B', [[ring(-82.8, 40.1)]]), tf('3904504', 'A', [[ring(-82.9, 40.1)]]), tf('3904504', 'A', [[ring(-82.95, 40.1)]])];
  const fc = buildOutlines(feats, { ...oo, ids: ['3904504', '3904699'] });
  assert.deepEqual(fc.features.map(f => f.properties), [{ district_id: '3904504', name: 'A' }, { district_id: '3904699', name: 'B' }]);
  assert.equal(fc.features[0].geometry.coordinates.length, 2);
  assert.throws(() => buildOutlines(feats, { ...oo, ids: ['3904504', '3904699', '3900000'] }), /missing district\(s\) 3900000/);
  assert.throws(() => buildOutlines(feats, { ...oo, ids: ['3904504'] }), /unexpected district/);
  assert.throws(() => buildOutlines([], { ...oo, ids: ['3904504'] }), /no features/);
});

test('dissolveRows joins touching parts of one school and keeps separate parts apart', () => {
  const sq = (x, y) => [[[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1], [x, y]]];
  const rows = [{ school: 'A', level: 'ES', school_address: '', school_url: '', polygons: [sq(0, 0), sq(1, 0), sq(5, 5)] }];
  const [r] = dissolveRows(rows);
  assert.equal(r.polygons.length, 2); // the two touching squares merge; the far one stays apart
});
