// Pure geometry helpers. Coordinates are GeoJSON [lon, lat] in degrees.
// Simplification and area work in a local equirectangular projection in meters.

const R = 6371008.8;
const RAD = Math.PI / 180;

/** Local projection centred on a latitude; accurate to well under 1 cm/km over a county. */
export function makeProjection(lat0) {
  const kx = R * RAD * Math.cos(lat0 * RAD);
  const ky = R * RAD;
  return {
    forward: ([lon, lat]) => [lon * kx, lat * ky],
    inverse: ([x, y]) => [x / kx, y / ky],
  };
}

/** Mean latitude of all coordinates in a list of polygons (used to pick one projection per dataset). */
export function meanLat(polygons) {
  let s = 0, n = 0;
  for (const poly of polygons) for (const ring of poly) for (const p of ring) { s += p[1]; n++; }
  return n ? s / n : 0;
}

function perpDist2(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return (p[0] - a[0]) ** 2 + (p[1] - a[1]) ** 2;
  let t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const qx = a[0] + t * dx, qy = a[1] + t * dy;
  return (p[0] - qx) ** 2 + (p[1] - qy) ** 2;
}

/** Douglas-Peucker on an open polyline (planar coordinates), iterative. Keeps both endpoints. */
export function douglasPeucker(pts, tol) {
  const n = pts.length;
  if (n < 3) return pts.slice();
  const keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  const tol2 = tol * tol;
  const stack = [[0, n - 1]];
  while (stack.length) {
    const [lo, hi] = stack.pop();
    let max = -1, idx = -1;
    for (let i = lo + 1; i < hi; i++) {
      const d = perpDist2(pts[i], pts[lo], pts[hi]);
      if (d > max) { max = d; idx = i; }
    }
    if (max > tol2) { keep[idx] = 1; stack.push([lo, idx], [idx, hi]); }
  }
  const out = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(pts[i]);
  return out;
}

/**
 * Simplify a closed ring (first point equals last). The ring is split at its first point and
 * the point farthest from it, so the result does not depend on where the ring happens to start
 * beyond that fixed anchor. Returns a closed ring, or null if it collapses below 4 points.
 */
export function simplifyRing(ring, tol) {
  const open = ring.slice(0, -1);
  if (open.length < 3) return null;
  if (tol <= 0) return ring.slice();
  let far = 0, best = -1;
  for (let i = 1; i < open.length; i++) {
    const d = (open[i][0] - open[0][0]) ** 2 + (open[i][1] - open[0][1]) ** 2;
    if (d > best) { best = d; far = i; }
  }
  const a = douglasPeucker(open.slice(0, far + 1), tol);
  const b = douglasPeucker([...open.slice(far), open[0]], tol);
  const res = [...a, ...b.slice(1)]; // b ends with open[0], which closes the ring
  return res.length >= 4 ? res : null;
}

/** Round to a fixed number of decimals (avoids -0). */
export function roundCoord(v, decimals) {
  const f = 10 ** decimals;
  const r = Math.round(v * f) / f;
  return r === 0 ? 0 : r;
}

/** Round a ring, drop consecutive duplicates, re-close. Returns null if fewer than 4 points remain. */
export function roundRing(ring, decimals) {
  const out = [];
  for (const p of ring.slice(0, -1)) {
    const q = [roundCoord(p[0], decimals), roundCoord(p[1], decimals)];
    const last = out[out.length - 1];
    if (!last || last[0] !== q[0] || last[1] !== q[1]) out.push(q);
  }
  while (out.length > 1 && out[0][0] === out[out.length - 1][0] && out[0][1] === out[out.length - 1][1]) out.pop();
  if (out.length < 3) return null;
  out.push(out[0].slice());
  return out;
}

/** Signed area (positive = counter-clockwise) of a closed ring in planar coordinates. */
export function signedArea(ring) {
  let s = 0;
  for (let i = 0; i < ring.length - 1; i++) s += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  return s / 2;
}

/** Area (m^2) of a polygon (outer ring minus holes) given in lon/lat, via the projection. */
export function polygonAreaM2(polygon, proj) {
  let a = 0;
  polygon.forEach((ring, i) => {
    const area = Math.abs(signedArea(ring.map(proj.forward)));
    a += i === 0 ? area : -area;
  });
  return a;
}

/** Perimeter (m) of a polygon's rings in lon/lat. */
export function polygonPerimeterM(polygon, proj) {
  let p = 0;
  for (const ring of polygon) {
    const q = ring.map(proj.forward);
    for (let i = 0; i < q.length - 1; i++) p += Math.hypot(q[i + 1][0] - q[i][0], q[i + 1][1] - q[i][1]);
  }
  return p;
}

/** Outer rings counter-clockwise, holes clockwise (RFC 7946). */
export function windPolygon(polygon) {
  return polygon.map((ring, i) => {
    const ccw = signedArea(ring) > 0;
    return (i === 0) === ccw ? ring : ring.slice().reverse();
  });
}

/**
 * Simplify then round a polygon (array of rings, lon/lat). Holes that collapse are dropped;
 * returns null if the outer ring collapses.
 */
export function simplifyPolygon(polygon, { toleranceM, decimals, proj }) {
  const rings = [];
  for (let i = 0; i < polygon.length; i++) {
    const planar = polygon[i].map(proj.forward);
    const s = simplifyRing(planar, toleranceM);
    const ring = s && roundRing(s.map(proj.inverse), decimals);
    if (!ring) { if (i === 0) return null; continue; }
    rings.push(ring);
  }
  return windPolygon(rings);
}

/** Total vertex count of a list of polygons. */
export function countVertices(polygons) {
  let n = 0;
  for (const poly of polygons) for (const ring of poly) n += ring.length;
  return n;
}

/** Bounding box [minX, minY, maxX, maxY] of a polygon. */
export function bbox(polygon) {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const p of polygon[0]) { if (p[0] < a) a = p[0]; if (p[1] < b) b = p[1]; if (p[0] > c) c = p[0]; if (p[1] > d) d = p[1]; }
  return [a, b, c, d];
}

/** Stable ordering for polygons: by bbox, then by vertex count. */
export function comparePolygons(p, q) {
  const a = bbox(p), b = bbox(q);
  for (let i = 0; i < 4; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return p[0].length - q[0].length;
}

/** Normalize a GeoJSON Polygon/MultiPolygon geometry to an array of polygons; throws otherwise. */
export function toPolygons(geometry) {
  if (!geometry) throw new Error('feature has no geometry');
  if (geometry.type === 'Polygon') return [geometry.coordinates];
  if (geometry.type === 'MultiPolygon') return geometry.coordinates;
  throw new Error('unsupported geometry type ' + geometry.type);
}
