// Address / point lookup, shared by the browser module (api/lookup.js) and the tests. Pure ES module, no
// dependencies, no DOM or Node APIs: everything environment-specific is passed in.
//
//   lookup(input, { loadJSON, geocode }) -> Promise<result>
//   input       an address string, { address }, or { lat, lng }
//   loadJSON(p) p is relative to /api/v1, e.g. 'outlines.geojson'; resolves to parsed JSON
//   geocode(q)  resolves { lat, lng, label, source } | null; rejects only if every service failed
// Rejects with LookupError (code: bad_request | address_not_found | geocoder_unavailable | data_unavailable).
import { featuresAt, boundaryDistanceM } from './geo.js';

export const NEAR_BOUNDARY_M = 25; // zones are simplified to ~2 m; flag anything this close to a line
export const MAX_ADDRESS_LEN = 200;
export const DISCLAIMER = 'Confirm school placement with the district before enrolling. Boundaries are simplified to about 2 m and can lag the district\'s own maps.';

export class LookupError extends Error {
  constructor(code, message) { super(message); this.name = 'LookupError'; this.code = code; }
}

const LEVEL_ORDER = ['PR', 'ES', 'K8', 'IN', 'MS', 'HS'];
const rank = c => { const i = LEVEL_ORDER.indexOf(c); return i < 0 ? LEVEL_ORDER.length : i; };
const blank = v => (v == null || String(v).trim() === '') ? null : String(v);

const NUM = /^-?\d{1,3}(\.\d+)?$/;
function coord(v, name, lo, hi) {
  const n = typeof v === 'number' ? v : (typeof v === 'string' && NUM.test(v.trim()) ? Number(v) : NaN);
  if (!Number.isFinite(n)) throw new LookupError('bad_request', `${name} must be a decimal number`);
  if (n < lo || n > hi) throw new LookupError('bad_request', `${name} must be between ${lo} and ${hi}`);
  return n;
}

// Which district and schools is [lat, lng] zoned for? Does not throw for a point outside coverage.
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
  if (summary.slug) result.district.note = (await loadJSON(`districts/${summary.slug}.json`)).note;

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

export async function lookup(input, { loadJSON, geocode }) {
  const arg = typeof input === 'string' ? { address: input } : (input ?? {});
  const hasLL = arg.lat != null || arg.lng != null;
  if (arg.address != null && hasLL) throw new LookupError('bad_request', 'Pass either address, or lat and lng, not both.');

  let pt, query, geo = null;
  if (arg.address != null) {
    const a = String(arg.address).trim();
    if (!a) throw new LookupError('bad_request', 'address must not be empty.');
    if (a.length > MAX_ADDRESS_LEN) throw new LookupError('bad_request', `address must be at most ${MAX_ADDRESS_LEN} characters.`);
    let hit;
    try { hit = await geocode(a); }
    catch { throw new LookupError('geocoder_unavailable', 'No geocoding service answered. Try again, or pass lat and lng.'); }
    if (!hit) throw new LookupError('address_not_found', 'No geocoder matched that address.');
    pt = [hit.lat, hit.lng];
    query = { address: a, lat: hit.lat, lng: hit.lng };
    geo = { label: hit.label, source: hit.source };
  } else if (hasLL) {
    pt = [coord(arg.lat, 'lat', -90, 90), coord(arg.lng, 'lng', -180, 180)];
    query = { lat: pt[0], lng: pt[1] };
  } else {
    throw new LookupError('bad_request', 'Pass address, or lat and lng.');
  }

  let result;
  try { result = await lookupPoint(pt, loadJSON); }
  catch { throw new LookupError('data_unavailable', 'Boundary data could not be loaded. Try again shortly.'); }
  return { query, geocode: geo, ...result, disclaimer: DISCLAIMER };
}
