// Normalize raw GeoJSON features into the app schema, merge parts, validate.
import polygonClipping from 'polygon-clipping';
import {
  makeProjection, meanLat, simplifyPolygon, comparePolygons, toPolygons,
  polygonAreaM2, polygonPerimeterM,
} from './geo.js';

export const DEFAULT_LEVEL_ORDER = ['PK', 'PR', 'ES', 'K8', 'IN', 'MS', 'HS'];

const levelRank = l => { const i = DEFAULT_LEVEL_ORDER.indexOf(l); return i < 0 ? DEFAULT_LEVEL_ORDER.length : i; };
const cmpStr = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

export class ValidationError extends Error {}

/** Read a mapped value: field name, or array of field names joined with `join`. */
function pick(props, spec, join) {
  const names = Array.isArray(spec) ? spec : [spec];
  const vals = names.map(n => props[n]).map(v => (v == null ? '' : String(v).trim())).filter(Boolean);
  return vals.join(join);
}

/**
 * Check that the layer still has the fields the manifest maps. Catches renamed/removed columns
 * before any data is read. `layerFields` is the `fields` array of the layer metadata.
 */
export function checkSchema(layerFields, fieldMap, label = 'layer') {
  const have = new Set(layerFields.map(f => f.name));
  const need = Object.values(fieldMap).flat();
  const missing = need.filter(n => !have.has(n));
  if (missing.length) {
    throw new ValidationError(`${label}: schema changed, missing field(s) ${missing.join(', ')} (layer has: ${[...have].join(', ')})`);
  }
}

/**
 * Map raw features to {school, level, school_address, school_url, polygons}, trimming strings.
 * Throws on empty input, missing school/level, unknown levels, or non-polygon geometry.
 */
export function normalizeFeatures(features, { districtId, fieldMap, levelMap = {}, levelDefault = '', schoolMap = {}, levels, label = 'zones' }) {
  if (!features || features.length === 0) throw new ValidationError(`${label}: query returned no features`);
  const rows = features.map((f, i) => {
    const props = f.properties || {};
    const rawSchool = pick(props, fieldMap.school, ' ');
    const school = schoolMap[rawSchool] || rawSchool;
    let level = pick(props, fieldMap.level, ' ');
    level = levelMap[level] || level || levelDefault;
    if (!school) throw new ValidationError(`${label}: feature ${i} has no school name`);
    if (!level) throw new ValidationError(`${label}: ${school} has no level`);
    if (levels && !levels.includes(level)) {
      throw new ValidationError(`${label}: ${school} has unexpected level "${level}" (allowed: ${levels.join(', ')})`);
    }
    let polygons;
    try { polygons = toPolygons(f.geometry); } catch (e) { throw new ValidationError(`${label}: ${school}: ${e.message}`); }
    if (polygons.length === 0) throw new ValidationError(`${label}: ${school} has empty geometry`);
    return {
      district_id: districtId,
      level,
      school,
      school_address: fieldMap.school_address ? pick(props, fieldMap.school_address, ', ') : '',
      school_url: fieldMap.school_url ? pick(props, fieldMap.school_url, '') : '',
      polygons,
    };
  });
  return rows;
}

/**
 * Merge rows that share a school name into one row with all parts. Conflicting address, url or
 * level for the same school is an error rather than a silent pick.
 */
export function mergeBySchool(rows) {
  const bySchool = new Map();
  for (const r of rows) {
    const cur = bySchool.get(r.school);
    if (!cur) { bySchool.set(r.school, { ...r, polygons: r.polygons.slice() }); continue; }
    for (const k of ['level', 'school_address', 'school_url']) {
      if (cur[k] !== r[k]) {
        throw new ValidationError(`${r.school}: parts disagree on ${k}: "${cur[k]}" vs "${r[k]}"`);
      }
    }
    cur.polygons.push(...r.polygons);
  }
  return [...bySchool.values()];
}

/**
 * Union the parts of each school into as few polygons as possible. Opt-in (`dissolve: true` in the
 * manifest source) for layers drawn as many small blocks per school, so shared edges disappear.
 */
export function dissolveRows(rows) {
  return rows.map(r => ({ ...r, polygons: polygonClipping.union(...r.polygons) }));
}

/** Simplify every polygon (meters), round, and put parts and schools in a stable order. */
export function simplifyRows(rows, { toleranceM, decimals }) {
  const proj = makeProjection(meanLat(rows.flatMap(r => r.polygons)));
  const out = rows.map(r => {
    const polygons = r.polygons
      .map(p => simplifyPolygon(p, { toleranceM, decimals, proj }))
      .filter(Boolean)
      .sort(comparePolygons);
    if (polygons.length === 0) throw new ValidationError(`${r.school}: geometry vanished during simplification`);
    return { ...r, polygons };
  });
  return out.sort((a, b) => levelRank(a.level) - levelRank(b.level) || cmpStr(a.level, b.level) || cmpStr(a.school, b.school));
}

/**
 * Fail if two different schools of the same level overlap by more than slivers. An intersection
 * piece is a sliver when it is both small and thin (mean width 2A/P below 2x the simplification
 * tolerance), which is what independent simplification of a shared border produces.
 */
export function findOverlaps(rows, { toleranceM, minAreaM2 = 100 }) {
  const proj = makeProjection(meanLat(rows.flatMap(r => r.polygons)));
  const problems = [];
  const byLevel = new Map();
  for (const r of rows) (byLevel.get(r.level) || byLevel.set(r.level, []).get(r.level)).push(r);
  for (const [level, list] of [...byLevel].sort((a, b) => cmpStr(a[0], b[0]))) {
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const inter = polygonClipping.intersection(list[i].polygons, list[j].polygons);
      for (const piece of inter) {
        const area = polygonAreaM2(piece, proj);
        if (area < minAreaM2) continue;
        const width = (2 * area) / polygonPerimeterM(piece, proj);
        if (width > 2 * toleranceM) {
          problems.push({ level, a: list[i].school, b: list[j].school, areaM2: Math.round(area), widthM: +width.toFixed(1) });
        }
      }
    }
  }
  return problems;
}

/**
 * Throw on overlaps. `known` lists overlaps accepted because they exist in the source data:
 * [{level, schools: [a, b], max_area_m2}]. An accepted overlap that grows past max_area_m2 fails.
 */
export function assertNoOverlaps(rows, { known = [], ...opts } = {}) {
  const problems = findOverlaps(rows, opts).filter(p => !known.some(k =>
    k.level === p.level && k.schools.includes(p.a) && k.schools.includes(p.b) && p.areaM2 <= k.max_area_m2));
  if (problems.length) {
    const lines = problems.map(p => `  ${p.level}: ${p.a} x ${p.b}: ${p.areaM2} m^2, mean width ${p.widthM} m`);
    throw new ValidationError(`overlapping zones within a level:\n${lines.join('\n')}`);
  }
}

/** Feature collection in the app schema, with a fixed property order. */
export function toFeatureCollection(rows) {
  return {
    type: 'FeatureCollection',
    features: rows.map(r => ({
      type: 'Feature',
      properties: {
        district_id: r.district_id, level: r.level, school: r.school,
        school_address: r.school_address, school_url: r.school_url,
      },
      geometry: { type: 'MultiPolygon', coordinates: r.polygons },
    })),
  };
}

/**
 * District outlines from TIGERweb features: one MultiPolygon per district_id (parts merged),
 * every requested id must be present exactly as requested.
 */
export function buildOutlines(features, { idField, nameField, ids, toleranceM, decimals }) {
  if (!features || features.length === 0) throw new ValidationError('outlines: query returned no features');
  const byId = new Map();
  features.forEach((f, i) => {
    const props = f.properties || {};
    const id = props[idField] == null ? '' : String(props[idField]).trim();
    if (!id) throw new ValidationError(`outlines: feature ${i} has no ${idField}`);
    let polygons;
    try { polygons = toPolygons(f.geometry); } catch (e) { throw new ValidationError(`outlines: ${id}: ${e.message}`); }
    const cur = byId.get(id) || { name: props[nameField] == null ? '' : String(props[nameField]).trim(), polygons: [] };
    cur.polygons.push(...polygons);
    byId.set(id, cur);
  });
  const missing = ids.filter(id => !byId.has(id));
  if (missing.length) throw new ValidationError(`outlines: missing district(s) ${missing.join(', ')}`);
  const extra = [...byId.keys()].filter(id => !ids.includes(id));
  if (extra.length) throw new ValidationError(`outlines: unexpected district(s) ${extra.join(', ')}`);
  const proj = makeProjection(meanLat([...byId.values()].flatMap(v => v.polygons)));
  const out = [...byId].sort((a, b) => cmpStr(a[0], b[0])).map(([id, v]) => {
    if (!v.name) throw new ValidationError(`outlines: ${id} has no ${nameField}`);
    const polygons = v.polygons.map(p => simplifyPolygon(p, { toleranceM, decimals, proj })).filter(Boolean).sort(comparePolygons);
    if (polygons.length === 0) throw new ValidationError(`outlines: ${id} geometry vanished during simplification`);
    return {
      type: 'Feature',
      properties: { district_id: id, name: v.name },
      geometry: { type: 'MultiPolygon', coordinates: polygons },
    };
  });
  return { type: 'FeatureCollection', features: out };
}
