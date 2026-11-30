#!/usr/bin/env node
// Fetch Census TIGERweb Unified School District outlines for central Ohio.
// Usage: node scripts/fetch_outlines.mjs [--out data/outlines.geojson]
// Behind an HTTPS proxy, run with NODE_USE_ENV_PROXY=1 (Node >= 22.21).
// No dependencies (Node 22). Output is deterministic: sorted by GEOID, 5-decimal coords.
import { writeFileSync } from 'node:fs';

const BASE = 'https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb';
const COUNTIES = { Franklin: '049', Delaware: '041', Licking: '089', Fairfield: '045', Pickaway: '129', Madison: '097', Union: '159' };
const STATE = '39';
const TOLERANCE_M = 3;
const DECIMALS = 5;
const MIN_OVERLAP_FRAC = 0.5; // keep a district when at least half its area lies inside the 7 counties (yields the expected 49)
const args = process.argv.slice(2);
const out = args.includes('--out') ? args[args.indexOf('--out') + 1] : 'data/outlines.geojson';

async function q(layerPath, params, tries = 5) {
  const body = new URLSearchParams({ f: 'geojson', outSR: '4326', ...params });
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(`${BASE}/${layerPath}/query`, { method: 'POST', body });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json();
      if (j.error) throw new Error(JSON.stringify(j.error));
      return j;
    } catch (e) { if (i === tries - 1) throw e; await new Promise(r => setTimeout(r, 1500 * (i + 1))); }
  }
}

// ---- geometry helpers (lon/lat arrays)
const polys = g => g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
function inRing(x, y, r) {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
  }
  return c;
}
const inside = (x, y, g) => { let c = false; for (const p of polys(g)) for (const r of p) if (inRing(x, y, r)) c = !c; return c; };
function bbox(g) {
  let a = 1e9, b = 1e9, c = -1e9, d = -1e9;
  for (const p of polys(g)) for (const [x, y] of p[0]) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); }
  return [a, b, c, d];
}
// grid-sampled area of the district inside the county set (km2)
function overlap(dist, countyGeoms) {
  const [x0, y0, x1, y1] = bbox(dist), N = 250;
  const kmx = 111.32 * Math.cos(((y0 + y1) / 2) * Math.PI / 180), kmy = 110.57;
  const cell = ((x1 - x0) * kmx / N) * ((y1 - y0) * kmy / N);
  let inD = 0, inBoth = 0;
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const x = x0 + (i + .5) * (x1 - x0) / N, y = y0 + (j + .5) * (y1 - y0) / N;
    if (!inside(x, y, dist)) continue;
    inD++; if (countyGeoms.some(c => inside(x, y, c))) inBoth++;
  }
  return { areaKm2: inD * cell, overlapKm2: inBoth * cell };
}

// Douglas-Peucker in local metres; ring ends are kept.
function simplifyRing(ring, tolM) {
  const lat0 = ring[0][1], kx = 111320 * Math.cos(lat0 * Math.PI / 180), ky = 110570;
  const P = ring.map(([x, y]) => [x * kx, y * ky]);
  const keep = new Uint8Array(P.length); keep[0] = keep[P.length - 1] = 1;
  const stack = [[0, P.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop(); let md = -1, mi = -1;
    const [ax, ay] = P[a], [bx, by] = P[b], dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
    for (let i = a + 1; i < b; i++) {
      let t = L ? ((P[i][0] - ax) * dx + (P[i][1] - ay) * dy) / L : 0; t = Math.max(0, Math.min(1, t));
      const d = Math.hypot(P[i][0] - ax - t * dx, P[i][1] - ay - t * dy);
      if (d > md) { md = d; mi = i; }
    }
    if (md > tolM) { keep[mi] = 1; stack.push([a, mi], [mi, b]); }
  }
  return ring.filter((_, i) => keep[i]);
}
function cleanRing(ring) {
  const s = simplifyRing(ring, TOLERANCE_M);
  const f = 10 ** DECIMALS, o = [];
  for (const [x, y] of s) {
    const p = [Math.round(x * f) / f, Math.round(y * f) / f];
    const l = o[o.length - 1]; if (!l || l[0] !== p[0] || l[1] !== p[1]) o.push(p);
  }
  if (o.length < 3) return null;
  const a = o[0], z = o[o.length - 1]; if (a[0] !== z[0] || a[1] !== z[1]) o.push([...a]);
  return o.length >= 4 ? o : null;
}
function cleanGeom(g) {
  const ps = polys(g).map(p => p.map(cleanRing)).filter(p => p[0]).map(p => p.filter(Boolean));
  return ps.length === 1 ? { type: 'Polygon', coordinates: ps[0] } : { type: 'MultiPolygon', coordinates: ps };
}

// ---- 1. the seven counties
const codes = Object.values(COUNTIES).map(c => `'${c}'`).join(',');
const cj = await q('State_County/MapServer/1', { where: `STATE='${STATE}' AND COUNTY IN (${codes})`, outFields: 'COUNTY,BASENAME', geometryPrecision: '5' });
if (cj.features.length !== 7) throw new Error('expected 7 counties, got ' + cj.features.length);
const coarse = g => ({ type: "MultiPolygon", coordinates: polys(g).map(p => p.map(r => simplifyRing(r, 60))) });
const cg = cj.features.map(f => coarse(f.geometry));
const env = cg.map(bbox).reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]);

// ---- 2. districts touching that envelope, paged
const feats = [];
for (let off = 0; ; off += 10) {
  const j = await q('School/MapServer/0', {
    where: `STATE='${STATE}'`, geometry: env.join(','), geometryType: 'esriGeometryEnvelope', inSR: '4326', spatialRel: 'esriSpatialRelIntersects',
    outFields: 'GEOID,NAME,BASENAME', geometryPrecision: '6', orderByFields: 'GEOID', resultOffset: String(off), resultRecordCount: '10',
  });
  feats.push(...j.features);
  if (!j.features.length || (!j.exceededTransferLimit && j.features.length < 10)) break;
}

// ---- 3. keep districts that actually overlap the counties
const rows = feats.map(f => ({ f, ...overlap(coarse(f.geometry), cg) })).sort((a, b) => a.f.properties.GEOID.localeCompare(b.f.properties.GEOID));
const kept = [], dropped = [];
for (const r of rows) (r.overlapKm2 / r.areaKm2 >= MIN_OVERLAP_FRAC ? kept : dropped).push(r);
const fmt = r => `${r.f.properties.GEOID} ${r.f.properties.NAME.padEnd(48)} area ${r.areaKm2.toFixed(0).padStart(5)} km2  in-counties ${(100 * r.overlapKm2 / r.areaKm2).toFixed(1).padStart(5)}% (${r.overlapKm2.toFixed(1)} km2)`;
console.error(`Envelope hits: ${rows.length}; kept: ${kept.length}`);
kept.forEach(r => console.error('KEEP ' + fmt(r)));
dropped.forEach(r => console.error('DROP ' + fmt(r)));

// ---- 4. write
const fc = {
  type: 'FeatureCollection',
  features: kept.map(r => ({ type: 'Feature', properties: { district_id: r.f.properties.GEOID, name: r.f.properties.NAME }, geometry: cleanGeom(r.f.geometry) })),
};
writeFileSync(out, JSON.stringify(fc) + '\n');
console.error(`Wrote ${out}: ${fc.features.length} districts`);
