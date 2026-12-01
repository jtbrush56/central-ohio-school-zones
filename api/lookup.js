// Address lookup for browsers, served from GitHub Pages: no server, no deployment.
//
//   import { lookup } from 'https://www.centralohioschooldistrictmap.com/api/lookup.js';
//   const r = await lookup('8235 Manitou Dr, Westerville, OH 43081');   // or { lat, lng }
//   r.district.name, r.schools.ES[0].name, r.near_boundary
//
// It loads the static files under /api/v1 next to this script, geocodes the address in the visitor's browser
// (U.S. Census geocoder via JSONP, OpenStreetMap Nominatim as fallback) and runs the same point-in-polygon
// code as the map (../lib/geo.js, ../lib/lookup.js). Rejects with a LookupError that has a `code`.
import { lookup as run, LookupError } from '../lib/lookup.js';
export { LookupError };

const TIMEOUT_MS = 8000;
const DEFAULT_BASE = new URL('./v1/', import.meta.url).href;
const files = new Map(); // url -> promise of parsed JSON; a failure is never kept

function censusJSONP(q) {
  return new Promise((resolve, reject) => {
    const cb = '_censusLookup' + Math.random().toString(36).slice(2), s = document.createElement('script');
    let timer;
    const done = (fn, v) => { clearTimeout(timer); delete window[cb]; s.remove(); fn(v); };
    window[cb] = j => {
      const best = j?.result?.addressMatches?.[0]; // best match first
      if (!best) return done(resolve, null);
      const lng = Number(best.coordinates.x), lat = Number(best.coordinates.y);
      done(resolve, Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng, label: best.matchedAddress, source: 'Census' } : null);
    };
    s.onerror = () => done(reject, new Error('Census geocoder request failed'));
    timer = setTimeout(() => done(reject, new Error('Census geocoder timed out')), TIMEOUT_MS);
    // The Census API sends no CORS headers, so it is called with a script tag (JSONP).
    s.src = 'https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?benchmark=Public_AR_Current&format=jsonp'
      + '&callback=' + cb + '&address=' + encodeURIComponent(q);
    document.head.appendChild(s);
  });
}

async function nominatim(q) {
  const u = 'https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=us&viewbox=-83.9,40.6,-82.1,39.4&q=' + encodeURIComponent(q);
  const r = await fetch(u, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!r.ok) throw new Error('Nominatim HTTP ' + r.status);
  const best = (await r.json())[0];
  if (!best) return null;
  const lat = Number(best.lat), lng = Number(best.lon);
  return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng, label: best.display_name, source: 'OpenStreetMap' } : null;
}

// Resolves { lat, lng, label, source } | null; rejects only if every service failed.
export async function geocode(q) {
  let failures = 0;
  for (const svc of [censusJSONP, nominatim]) {
    try { const hit = await svc(q); if (hit) return hit; } catch { failures++; }
  }
  if (failures === 2) throw new Error('all geocoders failed');
  return null;
}

// options.base: where /api/v1 is served (default: next to this script). options.geocode: your own geocoder.
export function lookup(input, options = {}) {
  const base = options.base ?? DEFAULT_BASE;
  const loadJSON = p => {
    const url = new URL(p, base.endsWith('/') ? base : base + '/').href;
    if (!files.has(url)) {
      const pr = fetch(url).then(r => r.ok ? r.json() : Promise.reject(new Error(`${url}: HTTP ${r.status}`)));
      pr.catch(() => files.delete(url));
      files.set(url, pr);
    }
    return files.get(url);
  };
  return run(input, { loadJSON, geocode: options.geocode ?? geocode });
}
