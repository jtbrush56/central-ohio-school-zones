// Address regression suite. Run with: node --test tests/
// Offline and deterministic: coordinates are pre-geocoded in addresses.json.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { districtsAt, schoolsAt } from '../lib/geo.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const readJSON = p => JSON.parse(readFileSync(join(root, p), 'utf8'));

const manifest = readJSON('data/sources.json');
const outlines = readJSON(manifest.outlines.file);
// ADDRESSES_FILE lets you point the suite at another case file (path relative to the repo root).
const { cases } = readJSON(process.env.ADDRESSES_FILE || 'tests/addresses.json');
const outlineIds = new Set(outlines.features.map(f => f.properties.district_id));
const zonesCache = {};
const zonesFor = d => (zonesCache[d.id] ||= readJSON(d.zones_file));

test('case file is well formed', () => {
  const ids = new Set();
  for (const c of cases) {
    assert.ok(c.id && !ids.has(c.id), `missing or duplicate case id: ${c.id}`);
    ids.add(c.id);
    assert.ok(c.address, `${c.id}: address required`);
    assert.ok(Number.isFinite(c.lat) && Number.isFinite(c.lng), `${c.id}: numeric lat/lng required`);
    assert.equal(typeof c.verified, 'boolean', `${c.id}: verified must be true or false`);
    assert.ok(c.source, `${c.id}: source required (where the expected answer came from)`);
    assert.ok(/^\d{7}$/.test(c.district_id), `${c.id}: district_id must be a 7-digit NCES id`);
  }
});

for (const c of cases) {
  // Neighbors may appear only in outlines.geojson (no manifest entry / no zones).
  const dist = manifest.districts.find(d => d.id === c.district_id)
    || { id: c.district_id, short: outlines.features.find(f => f.properties.district_id === c.district_id)?.properties.name ?? c.district_id };
  const label = `${c.id} (${c.address})${c.verified ? '' : ' [unverified]'}${c.edge ? ' [edge]' : ''}`;
  const pt = [c.lat, c.lng];

  // A district with no outline yet cannot be checked: skip loudly, never pass silently.
  if (!outlineIds.has(c.district_id)) {
    test(label, { skip: `no outline for district ${c.district_id} in ${manifest.outlines.file} yet` }, () => {});
    continue;
  }

  test(label, () => {
    // 1. Resolves to exactly the expected district.
    assert.deepEqual(districtsAt(pt, outlines), [c.district_id],
      `${c.address} should be in district ${c.district_id} (${dist.short})`);

    // 2. If the district has zone data, schools by level must match exactly.
    if (dist.zones_file && existsSync(join(root, dist.zones_file))) {
      assert.ok(c.schools, `${c.id}: district ${dist.short} has zone data, so the case must list expected schools by level`);
      assert.deepEqual(schoolsAt(pt, zonesFor(dist)),
        Object.fromEntries(Object.entries(c.schools).map(([k, v]) => [k, [...v].sort()])),
        `${c.address} resolved to the wrong schools`);
    } else {
      assert.equal(c.schools, undefined, `${c.id}: ${dist.short} has no zone data, remove "schools" from the case`);
    }
  });
}

// Every district that has zone data should have at least 3 cases.
for (const d of manifest.districts.filter(d => d.zones_file)) {
  test(`${d.short}: at least 3 cases, at least 1 edge case`, () => {
    const mine = cases.filter(c => c.district_id === d.id);
    assert.ok(mine.length >= 3, `only ${mine.length} cases for ${d.short}`);
    assert.ok(mine.some(c => c.edge), `no edge case for ${d.short}`);
  });
}
