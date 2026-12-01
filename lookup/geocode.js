// Server-side geocoding: U.S. Census geocoder first, OpenStreetMap Nominatim as fallback (same order as the map's geocode.js).
// Resolves { lat, lng, label, source } | null; rejects only if every service failed. Needs fetch with AbortSignal.timeout.
const TIMEOUT_MS = 8000;
const UA = 'central-ohio-school-zones-lookup'; // Nominatim's policy requires an identifying agent; no personal details

async function census(q) {
  const u = 'https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?benchmark=Public_AR_Current&format=json&address=' + encodeURIComponent(q);
  const r = await fetch(u, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { 'User-Agent': UA, Accept: 'application/json' } });
  if (!r.ok) throw new Error('Census HTTP ' + r.status);
  const best = (await r.json())?.result?.addressMatches?.[0]; // Census lists the best match first
  if (!best) return null;
  const lng = Number(best.coordinates.x), lat = Number(best.coordinates.y);
  return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng, label: best.matchedAddress, source: 'Census' } : null;
}

async function nominatim(q) {
  const u = 'https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=us&viewbox=-83.9,40.6,-82.1,39.4&q=' + encodeURIComponent(q);
  const r = await fetch(u, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { 'User-Agent': UA, Accept: 'application/json' } });
  if (!r.ok) throw new Error('Nominatim HTTP ' + r.status);
  const best = (await r.json())[0];
  if (!best) return null;
  const lat = Number(best.lat), lng = Number(best.lon);
  return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng, label: best.display_name, source: 'OpenStreetMap' } : null;
}

export async function geocode(q) {
  let failures = 0;
  for (const svc of [census, nominatim]) {
    try { const hit = await svc(q); if (hit) return hit; } catch { failures++; }
  }
  if (failures === 2) throw new Error('all geocoders failed');
  return null;
}
