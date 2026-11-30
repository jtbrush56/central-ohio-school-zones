// Shared geometry helpers. Pure ES module, no dependencies, usable in the
// browser and in Node. Coordinates follow GeoJSON: [lng, lat].

const polys = g => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates);

// Even-odd point-in-polygon over every ring of every polygon of a
// Polygon/MultiPolygon geometry. `pt` is [lat, lng] (the order Leaflet uses),
// identical to the logic in app.js.
export function inside(pt, geom) {
  const [y, x] = pt;
  let c = false;
  for (const poly of polys(geom)) {
    for (const r of poly) {
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
        const [xi, yi] = r[i], [xj, yj] = r[j];
        if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) c = !c;
      }
    }
  }
  return c;
}

// Features of a FeatureCollection that contain the point.
export const featuresAt = (pt, fc) => fc.features.filter(f => inside(pt, f.geometry));

// District outlines containing the point (NCES ids, e.g. "3904699").
export const districtsAt = (pt, outlinesFC) =>
  featuresAt(pt, outlinesFC).map(f => f.properties.district_id);

// Schools a point is zoned for, grouped by level: { ES: [...], MS: [...], HS: [...] }.
export function schoolsAt(pt, zonesFC) {
  const out = {};
  for (const f of featuresAt(pt, zonesFC)) (out[f.properties.level] ||= []).push(f.properties.school);
  for (const k of Object.keys(out)) out[k].sort();
  return out;
}

// Smallest distance in metres from the point to any ring edge of the geometry
// (equirectangular approximation, fine at city scale). Lets a test report how
// close to a boundary a case sits.
export function boundaryDistanceM(pt, geom) {
  const [lat0, lng0] = pt, kx = 111320 * Math.cos(lat0 * Math.PI / 180), ky = 110540;
  let best = Infinity;
  for (const poly of polys(geom)) for (const r of poly)
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const ax = (r[j][0] - lng0) * kx, ay = (r[j][1] - lat0) * ky;
      const bx = (r[i][0] - lng0) * kx, by = (r[i][1] - lat0) * ky;
      const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
      const t = l2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)) : 0;
      best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
    }
  return best;
}
