// Geometry comparison between two feature collections (committed vs freshly fetched).
// Compares shapes, not bytes: a zone only counts as changed when its area moves, or the area
// covered by exactly one of the two versions (symmetric difference) is large, by more than the
// thresholds below. Re-simplification noise stays under them.
import polygonClipping from 'polygon-clipping';
import { makeProjection, meanLat, toPolygons, polygonAreaM2 } from './geo.js';

export const DEFAULT_THRESHOLDS = {
  area_change_pct: 0.5, // |new - old| / old area, percent
  symdiff_pct: 0.5,     // symmetric difference / old area, percent
  min_area_m2: 2500,    // ignore differences smaller than this, whatever the percentage (about half an acre)
};

const identity = { forward: p => p, inverse: p => p };
const PROPS = ['district_id', 'level', 'school', 'school_address', 'school_url', 'name'];

/** Area (m^2) of a list of projected polygons, with overlaps counted once. */
const areaOf = polys => (polys.length ? polygonClipping.union(polys) : []).reduce((a, p) => a + polygonAreaM2(p, identity), 0);

export const zoneKey = f => `${f.properties.level}|${f.properties.school}`;
export const zoneLabel = f => `${f.properties.school} (${f.properties.level})`;
export const outlineKey = f => f.properties.district_id;
export const outlineLabel = f => f.properties.name || f.properties.district_id;

/**
 * Compare two FeatureCollections. Returns
 *   { changed, counts, zones: [{key, label, status, oldArea, newArea, deltaPct, symdiff, symdiffPct,
 *                               props: [{field, old, new}], diff}], proj }
 * status: added | removed | changed | same. A zone that differs below the thresholds is `same`
 * with `noise: true`. `diff` is the projected symmetric difference (for drawing); `proj` converts back.
 */
export function compareCollections(oldFC, newFC, { thresholds = {}, keyOf = zoneKey, labelOf = zoneLabel } = {}) {
  const t = { ...DEFAULT_THRESHOLDS, ...thresholds };
  const oldF = oldFC?.features || [], newF = newFC?.features || [];
  const all = [...oldF, ...newF].flatMap(f => toPolygons(f.geometry));
  const proj = makeProjection(meanLat(all));
  const project = f => toPolygons(f.geometry).map(poly => poly.map(ring => ring.map(proj.forward)));
  const oldBy = new Map(oldF.map(f => [keyOf(f), f]));
  const newBy = new Map(newF.map(f => [keyOf(f), f]));
  const keys = [...new Set([...oldBy.keys(), ...newBy.keys()])].sort();

  const zones = keys.map(key => {
    const o = oldBy.get(key), n = newBy.get(key);
    const label = labelOf(o || n);
    if (!o) return { key, label, status: 'added', oldArea: 0, newArea: areaOf(project(n)), props: [] };
    if (!n) return { key, label, status: 'removed', oldArea: areaOf(project(o)), newArea: 0, props: [] };
    const po = project(o), pn = project(n);
    const oldArea = areaOf(po), newArea = areaOf(pn);
    const diff = polygonClipping.xor(po, pn);
    const symdiff = diff.reduce((a, p) => a + polygonAreaM2(p, identity), 0);
    const deltaPct = oldArea ? ((newArea - oldArea) / oldArea) * 100 : 0;
    const symdiffPct = oldArea ? (symdiff / oldArea) * 100 : 0;
    const props = PROPS.filter(k => (o.properties[k] ?? '') !== (n.properties[k] ?? ''))
      .map(field => ({ field, old: o.properties[field] ?? '', new: n.properties[field] ?? '' }));
    const areaMoved = Math.abs(newArea - oldArea) >= t.min_area_m2 && Math.abs(deltaPct) > t.area_change_pct;
    const shapeMoved = symdiff >= t.min_area_m2 && symdiffPct > t.symdiff_pct;
    const geometryChanged = areaMoved || shapeMoved;
    const status = geometryChanged || props.length ? 'changed' : 'same';
    return {
      key, label, status, oldArea, newArea, deltaPct, symdiff, symdiffPct, props,
      geometryChanged, noise: status === 'same' && symdiff > 0, diff,
    };
  });
  const counts = { added: 0, removed: 0, changed: 0, same: 0 };
  for (const z of zones) counts[z.status]++;
  return { changed: counts.added + counts.removed + counts.changed > 0, counts, zones, proj };
}
