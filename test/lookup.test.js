import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHandler, NEAR_BOUNDARY_M, MAX_ADDRESS_LEN } from '../lookup/handler.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const loadJSON = async p => JSON.parse(readFileSync(join(root, 'api/v1', p), 'utf8'));
const { cases } = JSON.parse(readFileSync(join(root, 'tests/addresses.json'), 'utf8'));
const manifest = JSON.parse(readFileSync(join(root, 'data/sources.json'), 'utf8'));

// Stub geocoder: known case addresses resolve to their pre-geocoded points.
const calls = [];
const geocode = async q => {
  calls.push(q);
  if (q === 'boom') throw new Error('down');
  const c = cases.find(c => c.address === q);
  return c ? { lat: c.lat, lng: c.lng, label: c.address.toUpperCase(), source: 'Census' } : null;
};
const handle = createHandler({ loadJSON, geocode });
const get = (qs, init) => handle(new Request('https://x.test/api/v1/lookup' + qs, init));
const names = r => Object.fromEntries(Object.entries(r.schools).map(([k, v]) => [k, v.map(s => s.name).sort()]));

test('every known address resolves to the expected district and schools by lat/lng', async () => {
  for (const c of cases) {
    const res = await get(`?lat=${c.lat}&lng=${c.lng}`);
    assert.equal(res.status, 200, c.id);
    const j = await res.json();
    if (!j.in_coverage) continue; // case districts without an outline are skipped by tests/ too
    assert.equal(j.district.id, c.district_id, c.id);
    const expected = c.schools ? Object.fromEntries(Object.entries(c.schools).map(([k, v]) => [k, [...v].sort()])) : {};
    assert.deepEqual(names(j), expected, c.id);
    assert.ok(Number.isInteger(j.boundary_distance_m), c.id);
    assert.equal(j.near_boundary, j.boundary_distance_m < NEAR_BOUNDARY_M, c.id);
  }
});

test('address mode geocodes then answers like lat/lng, and reports the geocode', async () => {
  const c = cases.find(c => c.schools);
  const j = await (await get('?address=' + encodeURIComponent(c.address))).json();
  assert.deepEqual(j.query, { address: c.address, lat: c.lat, lng: c.lng });
  assert.deepEqual(j.geocode, { label: c.address.toUpperCase(), source: 'Census' });
  assert.deepEqual(names(j), Object.fromEntries(Object.entries(c.schools).map(([k, v]) => [k, [...v].sort()])));
});

test('edge cases are flagged near_boundary with a warning', async () => {
  const edge = cases.filter(c => c.edge && c.schools);
  assert.ok(edge.length);
  const flagged = [];
  for (const c of edge) { const j = await (await get(`?lat=${c.lat}&lng=${c.lng}`)).json(); if (j.near_boundary) flagged.push(j); }
  assert.ok(flagged.length, 'at least one edge case should be within the near-boundary distance');
  for (const j of flagged) assert.ok(j.warnings.some(w => /boundary/i.test(w)));
});

test('a point outside every district is 200 with in_coverage false', async () => {
  const j = await (await get('?lat=41.4993&lng=-81.6944')).json(); // Cleveland
  assert.equal(j.in_coverage, false);
  assert.equal(j.district, null);
  assert.deepEqual(j.schools, {});
  assert.equal(j.near_boundary, false);
  assert.ok(j.warnings.length);
});

test('single-campus and outline-only districts return no schools and say why', async () => {
  const outlines = await loadJSON('outlines.geojson');
  const list = await loadJSON('districts.json');
  const { featuresAt } = await import('../lib/geo.js');
  // Find a point inside a district of each non-zoned type by probing outline vertices pulled inward.
  for (const type of ['single-campus', 'outline-only']) {
    const d = list.districts.find(d => d.zone_type === type);
    const f = outlines.features.find(f => f.properties.district_id === d.id);
    const ring = (f.geometry.type === 'Polygon' ? f.geometry.coordinates : f.geometry.coordinates[0])[0];
    const cx = ring.reduce((a, p) => a + p[0], 0) / ring.length, cy = ring.reduce((a, p) => a + p[1], 0) / ring.length;
    if (!featuresAt([cy, cx], { features: [f] }).length) continue; // concave: centroid fell outside; skip this type
    const j = await (await get(`?lat=${cy}&lng=${cx}`)).json();
    assert.equal(j.district.zone_type, type);
    assert.deepEqual(j.schools, {});
    assert.ok(j.warnings.length);
  }
});

test('input validation returns 400 with an error code', async () => {
  const bad = ['', '?lat=40', '?lng=-82', '?lat=abc&lng=-82', '?lat=91&lng=0', '?lat=0&lng=181', '?address=', '?address=%20%20',
    '?address=x&lat=40&lng=-82', '?address=' + 'a'.repeat(MAX_ADDRESS_LEN + 1), '?lat=1e2&lng=0'];
  for (const qs of bad) {
    const res = await get(qs);
    assert.equal(res.status, 400, qs);
    assert.equal((await res.json()).error.code, 'bad_request', qs);
  }
});

test('geocoder miss is 404, geocoder outage is 502, data outage is 502', async () => {
  assert.equal((await get('?address=nowhere')).status, 404);
  const r = await get('?address=boom');
  assert.equal(r.status, 502);
  assert.equal((await r.json()).error.code, 'geocoder_unavailable');
  const broken = createHandler({ loadJSON: async () => { throw new Error('x'); }, geocode });
  const d = await broken(new Request('https://x.test/api/v1/lookup?lat=40&lng=-82'));
  assert.equal(d.status, 502);
  assert.equal((await d.json()).error.code, 'data_unavailable');
});

test('routing, methods and CORS', async () => {
  assert.equal((await handle(new Request('https://x.test/api/v1/other'))).status, 404);
  assert.equal((await get('?lat=40&lng=-82', { method: 'POST' })).status, 405);
  const pre = await get('', { method: 'OPTIONS' });
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get('access-control-allow-origin'), '*');
  const ok = await get(`?lat=${cases[0].lat}&lng=${cases[0].lng}`);
  assert.equal(ok.headers.get('access-control-allow-origin'), '*');
  assert.match(ok.headers.get('cache-control'), /max-age/);
  assert.equal((await get('?lat=1')).headers.get('cache-control'), 'no-store');
});

test('every zoned district can be looked up (no missing files)', async () => {
  assert.ok(manifest.districts.some(d => d.zones_file));
  for (const d of manifest.districts.filter(d => d.zones_file)) {
    assert.ok(await loadJSON(`districts/${d.slug}/zones.geojson`));
  }
});
