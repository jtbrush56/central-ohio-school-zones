import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lookup, LookupError, NEAR_BOUNDARY_M, MAX_ADDRESS_LEN } from '../lib/lookup.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const loadJSON = async p => JSON.parse(readFileSync(join(root, 'api/v1', p), 'utf8'));
const { cases } = JSON.parse(readFileSync(join(root, 'tests/addresses.json'), 'utf8'));
const manifest = JSON.parse(readFileSync(join(root, 'data/sources.json'), 'utf8'));

// Stub geocoder: known case addresses resolve to their pre-geocoded points.
const geocode = async q => {
  if (q === 'boom') throw new Error('down');
  const c = cases.find(c => c.address === q);
  return c ? { lat: c.lat, lng: c.lng, label: c.address.toUpperCase(), source: 'Census' } : null;
};
const run = input => lookup(input, { loadJSON, geocode });
const code = async input => { try { await run(input); } catch (e) { assert.ok(e instanceof LookupError, String(e)); return e.code; } return null; };
const names = r => Object.fromEntries(Object.entries(r.schools).map(([k, v]) => [k, v.map(s => s.name).sort()]));
const want = c => c.schools ? Object.fromEntries(Object.entries(c.schools).map(([k, v]) => [k, [...v].sort()])) : {};

test('every known address resolves to the expected district and schools by lat/lng', async () => {
  for (const c of cases) {
    const j = await run({ lat: c.lat, lng: c.lng });
    if (!j.in_coverage) continue; // case districts without an outline are skipped by tests/ too
    assert.equal(j.district.id, c.district_id, c.id);
    assert.deepEqual(names(j), want(c), c.id);
    assert.ok(Number.isInteger(j.boundary_distance_m), c.id);
    assert.equal(j.near_boundary, j.boundary_distance_m < NEAR_BOUNDARY_M, c.id);
  }
});

test('address mode (string or {address}) geocodes, answers like lat/lng, and reports the geocode', async () => {
  const c = cases.find(c => c.schools);
  for (const input of [c.address, { address: c.address }]) {
    const j = await run(input);
    assert.deepEqual(j.query, { address: c.address, lat: c.lat, lng: c.lng });
    assert.deepEqual(j.geocode, { label: c.address.toUpperCase(), source: 'Census' });
    assert.deepEqual(names(j), want(c));
  }
  assert.equal((await run({ lat: c.lat, lng: c.lng })).geocode, null);
});

test('lat/lng may be numbers or numeric strings', async () => {
  const c = cases[0];
  assert.deepEqual(await run({ lat: String(c.lat), lng: String(c.lng) }), await run({ lat: c.lat, lng: c.lng }));
});

test('edge cases are flagged near_boundary with a warning', async () => {
  const edge = cases.filter(c => c.edge && c.schools);
  assert.ok(edge.length);
  const flagged = [];
  for (const c of edge) { const j = await run({ lat: c.lat, lng: c.lng }); if (j.near_boundary) flagged.push(j); }
  assert.ok(flagged.length, 'at least one edge case should be within the near-boundary distance');
  for (const j of flagged) assert.ok(j.warnings.some(w => /boundary/i.test(w)));
});

test('a point outside every district is a normal result with in_coverage false', async () => {
  const j = await run({ lat: 41.4993, lng: -81.6944 }); // Cleveland
  assert.equal(j.in_coverage, false);
  assert.equal(j.district, null);
  assert.deepEqual(j.schools, {});
  assert.equal(j.near_boundary, false);
  assert.ok(j.warnings.length);
});

test('single-campus and outline-only districts return no schools and say why', async () => {
  const outlines = await loadJSON('outlines.geojson');
  const list = await loadJSON('districts.json');
  for (const type of ['single-campus', 'outline-only']) {
    const d = list.districts.find(d => d.zone_type === type);
    const f = outlines.features.find(f => f.properties.district_id === d.id);
    const ring = (f.geometry.type === 'Polygon' ? f.geometry.coordinates : f.geometry.coordinates[0])[0];
    const lng = ring.reduce((a, p) => a + p[0], 0) / ring.length, lat = ring.reduce((a, p) => a + p[1], 0) / ring.length;
    const j = await run({ lat, lng });
    assert.equal(j.district?.zone_type, type, `${d.name}: centroid should fall inside the district`);
    assert.deepEqual(j.schools, {});
    assert.ok(j.warnings.length);
  }
});

test('bad input rejects with bad_request', async () => {
  const bad = [undefined, {}, { lat: 40 }, { lng: -82 }, { lat: 'abc', lng: -82 }, { lat: 91, lng: 0 }, { lat: 0, lng: 181 },
    { lat: '1e2', lng: 0 }, { lat: NaN, lng: 0 }, '', '   ', { address: 'x', lat: 40, lng: -82 }, 'a'.repeat(MAX_ADDRESS_LEN + 1)];
  for (const input of bad) assert.equal(await code(input), 'bad_request', JSON.stringify(input)?.slice(0, 60));
});

test('geocoder miss, geocoder outage and data outage have distinct codes', async () => {
  assert.equal(await code('nowhere'), 'address_not_found');
  assert.equal(await code('boom'), 'geocoder_unavailable');
  await assert.rejects(lookup({ lat: 40, lng: -82 }, { loadJSON: async () => { throw new Error('x'); }, geocode }), e => e.code === 'data_unavailable');
});

test('every zoned district has the files lookup reads', async () => {
  assert.ok(manifest.districts.some(d => d.zones_file));
  for (const d of manifest.districts.filter(d => d.zones_file)) assert.ok(await loadJSON(`districts/${d.slug}/zones.geojson`));
});
