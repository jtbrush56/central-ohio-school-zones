// Platform-neutral lookup handler: (Request) -> Response, built on web-standard APIs only, so it runs
// unchanged in a Cloudflare Worker, Node 22+, Deno or Bun. Geometry comes from lib/geo.js, the same code
// the map and the address tests use.
//
//   createHandler({ loadJSON, geocode }) -> async (request) => Response
//   loadJSON(path)  path relative to /api/v1, e.g. 'outlines.geojson'; resolves to parsed JSON
//   geocode(q)      resolves { lat, lng, label, source } | null; rejects only if every service failed
import { featuresAt, boundaryDistanceM } from '../lib/geo.js';

export const NEAR_BOUNDARY_M = 25; // zones are simplified to ~2 m; flag anything this close to a line
export const MAX_ADDRESS_LEN = 200;
export const DISCLAIMER = 'Confirm school placement with the district before enrolling. Boundaries are simplified to about 2 m and can lag the district\'s own maps.';

const LEVEL_ORDER = ['PR', 'ES', 'K8', 'IN', 'MS', 'HS'];
const rank = c => { const i = LEVEL_ORDER.indexOf(c); return i < 0 ? LEVEL_ORDER.length : i; };
const blank = v => (v == null || String(v).trim() === '') ? null : String(v);

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' };
const send = (status, body, extra = {}) => new Response(JSON.stringify(body, null, 1) + '\n', {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...CORS, ...extra },
});
const fail = (status, code, message) => send(status, { error: { code, message } }, { 'Cache-Control': 'no-store' });

const NUM = /^-?\d{1,3}(\.\d+)?$/;
function parseCoord(v, name, lo, hi) {
  if (v == null || !NUM.test(v.trim())) return { error: `${name} must be a decimal number` };
  const n = Number(v);
  if (n < lo || n > hi) return { error: `${name} must be between ${lo} and ${hi}` };
  return { value: n };
}

// Core: which district and schools is [lat, lng] zoned for? Never throws for a point outside coverage.
export async function lookupPoint(pt, loadJSON) {
  const outlines = await loadJSON('outlines.geojson');
  const hits = featuresAt(pt, outlines)
    .map(f => ({ id: f.properties.district_id, dist: boundaryDistanceM(pt, f.geometry) }))
    .sort((a, b) => b.dist - a.dist); // deepest inside first, in case outlines overlap in a sliver
  const result = { in_coverage: hits.length > 0, district: null, other_districts: hits.slice(1).map(h => h.id), schools: {}, near_boundary: false, boundary_distance_m: null, warnings: [] };
  if (!hits.length) { result.warnings.push('This point is not inside any of the 49 districts covered.'); return result; }

  const list = await loadJSON('districts.json');
  const summary = list.districts.find(d => d.id === hits[0].id);
  const distances = [hits[0].dist];
  result.district = { id: summary.id, slug: summary.slug, name: summary.name, zone_type: summary.zone_type, levels: summary.levels, pulled: summary.pulled, last_checked: summary.last_checked, note: null };

  if (summary.slug) {
    const detail = await loadJSON(`districts/${summary.slug}.json`);
    result.district.note = detail.note;
  }
  if (summary.zone_type === 'zoned') {
    const zones = await loadJSON(`districts/${summary.slug}/zones.geojson`);
    const matched = featuresAt(pt, zones);
    for (const f of matched.sort((a, b) => rank(a.properties.level) - rank(b.properties.level) || a.properties.school.localeCompare(b.properties.school))) {
      const d = boundaryDistanceM(pt, f.geometry);
      distances.push(d);
      (result.schools[f.properties.level] ||= []).push({
        name: f.properties.school, address: blank(f.properties.school_address), url: blank(f.properties.school_url), boundary_distance_m: Math.round(d),
      });
    }
    const missing = summary.levels.filter(l => !result.schools[l]);
    if (!matched.length) result.warnings.push('The district is zoned but no attendance zone contains this point.');
    else if (missing.length) result.warnings.push(`No zone found for level(s): ${missing.join(', ')}.`);
  } else if (summary.zone_type === 'single-campus') {
    result.warnings.push('This district has no internal zones; every home attends the same schools. See district.note.');
  } else {
    result.warnings.push('Only the district outline is loaded; school zones are not available for this district yet.');
  }

  const nearest = Math.min(...distances);
  result.boundary_distance_m = Math.round(nearest);
  result.near_boundary = nearest < NEAR_BOUNDARY_M;
  if (result.near_boundary) result.warnings.push(`Within ${NEAR_BOUNDARY_M} m of a boundary line; the result may be wrong. Confirm with the district.`);
  return result;
}

export function createHandler({ loadJSON, geocode }) {
  return async function handle(request) {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    if (request.method !== 'GET' && request.method !== 'HEAD') return fail(405, 'method_not_allowed', 'Only GET is supported.');
    if (!/\/lookup\/?$/.test(url.pathname)) return fail(404, 'not_found', 'Only /lookup is served here.');

    const q = url.searchParams, address = q.get('address');
    const hasLL = q.has('lat') || q.has('lng');
    if (address != null && hasLL) return fail(400, 'bad_request', 'Pass either address, or lat and lng, not both.');

    let pt, query, geo = null;
    if (address != null) {
      const a = address.trim();
      if (!a) return fail(400, 'bad_request', 'address must not be empty.');
      if (a.length > MAX_ADDRESS_LEN) return fail(400, 'bad_request', `address must be at most ${MAX_ADDRESS_LEN} characters.`);
      try { geo = await geocode(a); }
      catch { return fail(502, 'geocoder_unavailable', 'No geocoding service answered. Try again, or pass lat and lng.'); }
      if (!geo) return fail(404, 'address_not_found', 'No geocoder matched that address.');
      pt = [geo.lat, geo.lng];
      query = { address: a, lat: geo.lat, lng: geo.lng };
      geo = { label: geo.label, source: geo.source };
    } else if (hasLL) {
      const lat = parseCoord(q.get('lat'), 'lat', -90, 90), lng = parseCoord(q.get('lng'), 'lng', -180, 180);
      if (lat.error || lng.error) return fail(400, 'bad_request', lat.error || lng.error);
      pt = [lat.value, lng.value];
      query = { lat: lat.value, lng: lng.value };
    } else {
      return fail(400, 'bad_request', 'Pass address, or lat and lng.');
    }

    let result;
    try { result = await lookupPoint(pt, loadJSON); }
    catch { return fail(502, 'data_unavailable', 'Boundary data could not be loaded. Try again shortly.'); }
    return send(200, { query, geocode: geo, ...result, disclaimer: DISCLAIMER }, { 'Cache-Control': 'public, max-age=3600' });
  };
}
