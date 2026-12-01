import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildApi, LEVELS } from '../scripts/lib/api.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const files = await buildApi(root);
const get = p => JSON.parse(files.get(p));
const sources = JSON.parse(readFileSync(join(root, 'data/sources.json')));

test('committed api/ matches the data (run `make data` if this fails)', () => {
  for (const [p, body] of files) {
    assert.ok(Buffer.from(body).equals(readFileSync(join(root, p))), `${p} is out of date`);
  }
});

test('district list covers every outline and marks outline-only districts', () => {
  const { count, districts } = get('api/v1/districts.json');
  const outlines = JSON.parse(files.get('api/v1/outlines.geojson'));
  assert.equal(count, outlines.features.length);
  assert.equal(districts.length, count);
  const slugs = districts.filter(d => d.slug).map(d => d.slug).sort();
  assert.deepEqual(slugs, sources.districts.map(d => d.slug).sort());
  for (const d of districts.filter(d => !d.slug)) assert.equal(d.zone_type, 'outline-only');
});

test('every zoned district has detail, schools and zones; single-campus has detail only', () => {
  for (const d of sources.districts) {
    assert.ok(files.has(`api/v1/districts/${d.slug}.json`), d.slug);
    const zoned = !!d.zones_file;
    assert.equal(files.has(`api/v1/districts/${d.slug}/schools.json`), zoned, d.slug);
    assert.equal(files.has(`api/v1/districts/${d.slug}/zones.geojson`), zoned, d.slug);
    if (zoned) {
      const s = get(`api/v1/districts/${d.slug}/schools.json`);
      const zones = JSON.parse(files.get(`api/v1/districts/${d.slug}/zones.geojson`));
      assert.equal(s.count, zones.features.length);
      assert.equal(s.count, s.schools.length);
      const codes = LEVELS.map(l => l[0]);
      for (const x of s.schools) assert.ok(codes.includes(x.level), `${d.slug}: level ${x.level}`);
    }
  }
});

test('OpenAPI paths each resolve to generated files', () => {
  const spec = get('api/openapi.json');
  assert.equal(spec.openapi, '3.1.0');
  for (const [path, item] of Object.entries(spec.paths)) {
    if (path === '/lookup') continue; // dynamic; covered by test/lookup.test.js
    const params = item.get.parameters ?? [];
    const slugs = params.length ? params[0].schema.enum : [null];
    assert.ok(slugs.length, path);
    for (const slug of slugs) {
      const file = 'api/v1' + path.replace('{slug}', slug);
      assert.ok(files.has(file), `${path} -> ${file}`);
    }
  }
  const ids = Object.values(spec.paths).map(p => p.get.operationId);
  assert.equal(new Set(ids).size, ids.length);
});

test('output has no build timestamps', () => {
  for (const [p, body] of files) assert.ok(!/generated|built_at/i.test(String(body).slice(0, 400)), p);
});
