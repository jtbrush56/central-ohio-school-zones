import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compareCollections } from '../scripts/lib/compare.js';
import { renderMarkdown, renderBeforeAfterSvg } from '../scripts/lib/report.js';
import { runChecks, manifestUpdates, setManifestDates } from '../scripts/check-updates.js';

// Zones are squares near Westerville. 0.01 degrees is about 0.85 km x 1.1 km (about 0.95 km^2).
const sq = (lon, lat, w = 0.01, h = 0.01) => ({
  type: 'MultiPolygon',
  coordinates: [[[[lon, lat], [lon + w, lat], [lon + w, lat + h], [lon, lat + h], [lon, lat]]]],
});
const zone = (school, level, geometry, extra = {}) => ({
  type: 'Feature',
  properties: { district_id: '1', level, school, school_address: '1 Main St', school_url: '', ...extra },
  geometry,
});
const fc = (...features) => ({ type: 'FeatureCollection', features });
const base = () => fc(zone('Alpha ES', 'ES', sq(-82.90, 40.10)), zone('Beta ES', 'ES', sq(-82.88, 40.10)));

test('re-simplification noise does not flag a zone', () => {
  // Shift one edge by 0.000005 degrees (about 0.5 m): a sliver of roughly 500 m^2, 0.05% of the zone.
  const noisy = fc(zone('Alpha ES', 'ES', sq(-82.90, 40.10, 0.010005)), zone('Beta ES', 'ES', sq(-82.88, 40.10)));
  const r = compareCollections(base(), noisy);
  assert.equal(r.changed, false);
  assert.equal(r.zones.find(z => z.label.startsWith('Alpha')).noise, true);
});

test('a real boundary move is flagged with area change and symmetric difference', () => {
  // Alpha grows by 10% to the east.
  const moved = fc(zone('Alpha ES', 'ES', sq(-82.90, 40.10, 0.011)), zone('Beta ES', 'ES', sq(-82.88, 40.10)));
  const r = compareCollections(base(), moved);
  assert.equal(r.changed, true);
  const a = r.zones.find(z => z.label.startsWith('Alpha'));
  assert.equal(a.status, 'changed');
  assert.ok(Math.abs(a.deltaPct - 10) < 0.1, `deltaPct ${a.deltaPct}`);
  assert.ok(Math.abs(a.symdiffPct - 10) < 0.1);
  assert.equal(r.zones.find(z => z.label.startsWith('Beta')).status, 'same');
});

test('a shape swap with equal area is caught by the symmetric difference', () => {
  // Same size, shifted a tenth of its width: area change 0, symmetric difference about 20%.
  const shifted = fc(zone('Alpha ES', 'ES', sq(-82.899, 40.10)), zone('Beta ES', 'ES', sq(-82.88, 40.10)));
  const a = compareCollections(base(), shifted).zones.find(z => z.label.startsWith('Alpha'));
  assert.equal(a.status, 'changed');
  assert.ok(Math.abs(a.deltaPct) < 0.01);
  assert.ok(a.symdiffPct > 15);
});

test('added and removed zones are reported', () => {
  const next = fc(zone('Alpha ES', 'ES', sq(-82.90, 40.10)), zone('Gamma ES', 'ES', sq(-82.86, 40.10)));
  const r = compareCollections(base(), next);
  assert.deepEqual(r.counts, { added: 1, removed: 1, changed: 0, same: 1 });
  assert.equal(r.zones.find(z => z.status === 'added').label, 'Gamma ES (ES)');
  assert.equal(r.zones.find(z => z.status === 'removed').label, 'Beta ES (ES)');
});

test('attribute changes flag a zone even when the shape is identical', () => {
  const next = fc(zone('Alpha ES', 'ES', sq(-82.90, 40.10), { school_address: '9 New Rd' }), zone('Beta ES', 'ES', sq(-82.88, 40.10)));
  const z = compareCollections(base(), next).zones.find(z => z.label.startsWith('Alpha'));
  assert.equal(z.status, 'changed');
  assert.equal(z.geometryChanged, false);
  assert.deepEqual(z.props.map(p => p.field), ['school_address']);
});

test('thresholds are overridable', () => {
  const noisy = fc(zone('Alpha ES', 'ES', sq(-82.90, 40.10, 0.010005)), zone('Beta ES', 'ES', sq(-82.88, 40.10)));
  assert.equal(compareCollections(base(), noisy, { thresholds: { min_area_m2: 1, area_change_pct: 0.01, symdiff_pct: 0.01 } }).changed, true);
});

const job = (key, run, extra = {}) => ({ key, file: `data/zones/${key}.geojson`, district: { name: `District ${key}` }, run, ...extra });
const committed = files => async f => (f in files ? JSON.stringify(files[f]) + '\n' : null);

test('runChecks classifies ok, changed and broken sources independently', async () => {
  const moved = fc(zone('Alpha ES', 'ES', sq(-82.90, 40.10, 0.012)), zone('Beta ES', 'ES', sq(-82.88, 40.10)));
  const units = await runChecks({
    jobs: [
      job('1', async () => base()),
      job('2', async () => moved),
      job('3', async () => { throw new Error('request failed after 4 attempts: x: HTTP 404 Not Found'); }),
      job('4', async () => { throw new Error('westerville zones: schema changed, missing field(s) NAME'); }),
    ],
    readCommitted: committed({ 'data/zones/1.geojson': base(), 'data/zones/2.geojson': base(), 'data/zones/3.geojson': base(), 'data/zones/4.geojson': base() }),
  });
  assert.deepEqual(units.map(u => u.status), ['ok', 'changed', 'broken', 'broken']);
  assert.match(units[2].error, /HTTP 404/);
  assert.match(units[3].error, /schema changed/);
});

test('an unreadable committed file is reported as broken, not thrown', async () => {
  const [u] = await runChecks({ jobs: [job('1', async () => base())], readCommitted: async () => '{not json' });
  assert.equal(u.status, 'broken');
});

test('markdown lists changes and broken sources; svg draws both panels', async () => {
  const moved = fc(zone('Alpha ES', 'ES', sq(-82.90, 40.10, 0.011)), zone('Gamma ES', 'ES', sq(-82.86, 40.10)));
  const units = await runChecks({
    jobs: [job('2', async () => moved), job('3', async () => { throw new Error('layer gone'); })],
    readCommitted: committed({ 'data/zones/2.geojson': base() }),
  });
  units[0].image = '2-before-after.svg';
  const md = renderMarkdown(units, { date: '2026-07-01', checked: 2, imageBase: 'https://github.com/o/r/blob/b/reports/' });
  assert.match(md, /1 changed\*\*, \*\*1 broken/);
  assert.match(md, /\| Gamma ES \(ES\) \| added/);
  assert.match(md, /\| Beta ES \(ES\) \| removed/);
  assert.match(md, /\| Alpha ES \(ES\) \| changed .*\+0\.095 km² \(\+10\.00%\)/);
  assert.match(md, /layer gone/);
  assert.match(md, /!\[.*\]\(https:\/\/github\.com\/o\/r\/blob\/b\/reports\/2-before-after\.svg\?raw=true\)/);
  const svg = renderBeforeAfterSvg(units[0].oldFC, units[0].newFC, units[0].comparison, { title: 'District 2' });
  assert.match(svg, /^<svg /);
  assert.equal((svg.match(/<path /g) || []).length, 2 + 2 + 1); // 2 before, 2 after, 1 diff overlay
});

const manifest = JSON.parse(readFileSync(new URL('../data/sources.json', import.meta.url), 'utf8'));
const manifestText = readFileSync(new URL('../data/sources.json', import.meta.url), 'utf8');

test('pulled moves only for changed data; last_checked for every checked source', () => {
  const zoned = manifest.districts.find(d => d.zone_type === 'zoned');
  const units = [
    { key: zoned.id, status: 'ok' },
    { key: 'outlines', status: 'ok', isOutlines: true, comparison: { zones: [] } },
  ];
  const upd = manifestUpdates(units, manifest, '2027-01-02');
  assert.ok(upd.every(u => !('pulled' in u)));
  assert.ok(upd.some(u => u.section === zoned.id && u.last_checked === '2027-01-02'));

  const changed = manifestUpdates([{ key: zoned.id, status: 'changed' }, { key: 'outlines', status: 'broken' }], manifest, '2027-01-02');
  assert.deepEqual(changed, [{ section: zoned.id, last_checked: '2027-01-02', pulled: '2027-01-02' }]);
});

test('single-campus districts follow their outline', () => {
  const single = manifest.districts.find(d => d.zone_type !== 'zoned');
  const units = [{ key: 'outlines', status: 'changed', isOutlines: true, comparison: { zones: [{ key: single.id, status: 'changed' }] } }];
  const upd = manifestUpdates(units, manifest, '2027-01-02');
  assert.deepEqual(upd.find(u => u.section === single.id), { section: single.id, last_checked: '2027-01-02', pulled: '2027-01-02' });
  assert.deepEqual(upd.find(u => u.section === 'outlines'), { section: 'outlines', last_checked: '2027-01-02', pulled: '2027-01-02' });
});

test('setManifestDates edits only the named section and keeps formatting', () => {
  const zoned = manifest.districts.find(d => d.zone_type === 'zoned');
  const out = setManifestDates(manifestText, { section: zoned.id, last_checked: '2027-01-02' });
  const parsed = JSON.parse(out);
  assert.equal(parsed.districts.find(d => d.id === zoned.id).last_checked, '2027-01-02');
  assert.equal(parsed.districts.find(d => d.id === zoned.id).pulled, zoned.pulled);
  assert.equal(parsed.outlines.last_checked, manifest.outlines.last_checked);
  assert.equal(out.split('\n').length, manifestText.split('\n').length);
  const o = JSON.parse(setManifestDates(manifestText, { section: 'outlines', pulled: '2027-01-02', last_checked: '2027-01-02' }));
  assert.equal(o.outlines.pulled, '2027-01-02');
  assert.equal(o.districts[0].pulled, manifest.districts[0].pulled);
});

test('setManifestDates adds last_checked when the section lacks it', () => {
  const text = '{\n  "districts": [\n    {\n      "id": "1",\n      "pulled": "2026-01-01",\n      "tolerance_m": 2\n    },\n    {\n      "id": "2",\n      "pulled": "2026-01-01"\n    }\n  ]\n}\n';
  const out = JSON.parse(setManifestDates(text, { section: '2', last_checked: '2026-04-01' }));
  assert.equal(out.districts[1].last_checked, '2026-04-01');
  assert.equal(out.districts[0].last_checked, undefined);
  const out1 = JSON.parse(setManifestDates(text, { section: '1', last_checked: '2026-04-01', pulled: '2026-04-01' }));
  assert.deepEqual([out1.districts[0].pulled, out1.districts[0].last_checked], ['2026-04-01', '2026-04-01']);
});
