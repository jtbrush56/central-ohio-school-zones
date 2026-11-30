import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fetchAllFeatures, fetchLayerInfo, getJSON } from '../scripts/lib/arcgis.js';

const feat = i => ({ type: 'Feature', properties: { id: i }, geometry: null });
const reply = body => async () => ({ ok: true, json: async () => body });

// Fake server holding n features; honours resultOffset/resultRecordCount like ArcGIS, capped at `max`.
function fakeServer(n, max, { flag = true } = {}) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    const p = new URLSearchParams(init.body);
    calls.push(Object.fromEntries(p));
    const off = +p.get('resultOffset'), want = Math.min(+p.get('resultRecordCount'), max);
    const features = Array.from({ length: Math.max(0, Math.min(want, n - off)) }, (_, k) => feat(off + k));
    const body = { type: 'FeatureCollection', features };
    if (flag && off + features.length < n) body.exceededTransferLimit = true;
    return { ok: true, json: async () => body };
  };
  return { fetchImpl, calls };
}

test('paging collects all features via resultOffset', async () => {
  const s = fakeServer(25, 10);
  const all = await fetchAllFeatures('http://x/MapServer/1', { pageSize: 10, orderBy: 'OID', fetchImpl: s.fetchImpl, retries: 0 });
  assert.equal(all.length, 25);
  assert.deepEqual(all.map(f => f.properties.id), [...Array(25).keys()]);
  assert.deepEqual(s.calls.map(c => c.resultOffset), ['0', '10', '20']);
  assert.equal(s.calls[0].outSR, '4326');
  assert.equal(s.calls[0].orderByFields, 'OID');
});

test('paging continues on a full page even without exceededTransferLimit', async () => {
  const s = fakeServer(20, 10, { flag: false });
  const all = await fetchAllFeatures('http://x/MapServer/1', { pageSize: 10, fetchImpl: s.fetchImpl, retries: 0 });
  assert.equal(all.length, 20);
  assert.equal(s.calls.length, 3);
});

test('ArcGIS error inside HTTP 200 throws', async () => {
  await assert.rejects(getJSON('http://x?f=json', { fetchImpl: reply({ error: { code: 400, message: 'Bad', details: [] } }), retries: 0 }), /ArcGIS error 400/);
});

test('retries transient failures, then gives up', async () => {
  let n = 0;
  const flaky = async () => { n++; if (n < 2) throw new Error('boom'); return { ok: true, json: async () => ({ fields: [] }) }; };
  assert.deepEqual(await getJSON('http://x', { fetchImpl: flaky, retries: 1 }), { fields: [] });
  await assert.rejects(getJSON('http://x', { fetchImpl: async () => ({ ok: false, status: 500, statusText: 'err' }), retries: 0 }), /HTTP 500/);
});

test('non-GeoJSON response and missing fields are rejected', async () => {
  await assert.rejects(fetchAllFeatures('http://x', { fetchImpl: reply({ features: [] }), retries: 0 }), /unexpected response shape/);
  await assert.rejects(fetchLayerInfo('http://x', { fetchImpl: reply({ name: 'x' }), retries: 0 }), /no fields/);
});
