#!/usr/bin/env node
// Rebuild every data file from data/sources.json.
//   node scripts/build-data.js            write data/zones/*.geojson and data/outlines.geojson
//   node scripts/build-data.js --check    build in memory, exit 1 if committed files differ
//   node scripts/build-data.js --only <district id | outlines>   (repeatable)
//   node scripts/build-data.js --out <dir>   fetch and write the files under <dir> instead of the repo
//                                            (same relative paths, e.g. <dir>/data/zones/3904504.geojson)
// The job builders are exported so scripts/check-updates.js reuses them instead of duplicating.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchAllFeatures, fetchLayerInfo } from './lib/arcgis.js';
import { toPolygons } from './lib/geo.js';
import {
  checkSchema, normalizeFeatures, mergeBySchool, dissolveRows, simplifyRows, assertNoOverlaps,
  toFeatureCollection, buildOutlines, ValidationError,
} from './lib/normalize.js';

export const root = join(dirname(fileURLToPath(import.meta.url)), '..');

export const serialize = fc => JSON.stringify(fc) + '\n';

export async function buildZones(manifest, d) {
  const src = d.source;
  // One layer, or several (src.layers: [{query, fields, level_map?, level_default?, min_features?}]), one per level.
  const parts = src.layers ?? [src];
  const decimals = manifest.coord_decimals ?? 5;
  const toleranceM = d.tolerance_m ?? manifest.simplify_m ?? 2;
  const label = `${d.slug} zones`;

  const rows = [];
  for (const [i, part] of parts.entries()) {
    const q = part.query;
    const plabel = parts.length > 1 ? `${label} (layer ${i + 1})` : label;
    let features;
    if (part.static_file) {
      // Committed GeoJSON for districts that publish zones only as a map file or PDF (no ArcGIS layer).
      // Same normalize / simplify / overlap pipeline; nothing is fetched, so it never changes on its own.
      if (!part.fields) throw new ValidationError(`${d.id}: manifest source needs "fields"`);
      const fc = JSON.parse(await readFile(join(root, part.static_file), 'utf8'));
      if (fc.type !== 'FeatureCollection') throw new ValidationError(`${plabel}: ${part.static_file} is not a FeatureCollection`);
      features = fc.features;
      checkSchema(Object.keys(features[0]?.properties ?? {}).map(name => ({ name })), part.fields, plabel);
    } else {
      if (!q || !part.fields) throw new ValidationError(`${d.id}: manifest source needs "query" and "fields"`);
      const info = await fetchLayerInfo(q.service_url);
      checkSchema(info.fields, part.fields, plabel);
      const orderBy = q.order_by || info.fields.find(f => f.type === 'esriFieldTypeOID')?.name;
      const pageSize = Math.min(q.page_size ?? 1000, info.maxRecordCount ?? 1000);
      features = await fetchAllFeatures(q.service_url, { where: q.where ?? '1=1', orderBy, pageSize });
    }
    if (part.min_features && features.length < part.min_features) {
      throw new ValidationError(`${plabel}: got ${features.length} features, expected at least ${part.min_features}`);
    }
    rows.push(...normalizeFeatures(features, {
      districtId: d.id, fieldMap: part.fields, levelMap: part.level_map, levelDefault: part.level_default, schoolMap: part.school_map,
      levels: src.levels, label: plabel,
    }));
  }
  // District-wide schools (src.district_wide: [{level, school, school_address?, school_url?}]): a level with a single
  // school (e.g. one high school) has no zones to draw, so the whole district outline stands in for it.
  if (src.district_wide?.length) {
    const outlines = JSON.parse(await readFile(join(root, manifest.outlines.file), 'utf8'));
    const outline = outlines.features.find(f => f.properties.district_id === d.id);
    if (!outline) throw new ValidationError(`${label}: no outline for district ${d.id}, needed by district_wide`);
    for (const w of src.district_wide) {
      if (!w.level || !w.school) throw new ValidationError(`${label}: district_wide entries need "level" and "school"`);
      if (src.levels && !src.levels.includes(w.level)) throw new ValidationError(`${label}: district_wide level "${w.level}" is not in source.levels`);
      rows.push({
        district_id: d.id, level: w.level, school: w.school,
        school_address: w.school_address ?? '', school_url: w.school_url ?? '',
        polygons: toPolygons(outline.geometry),
      });
    }
  }
  const merged = src.dissolve ? dissolveRows(mergeBySchool(rows)) : mergeBySchool(rows);
  if (src.min_schools && merged.length < src.min_schools) {
    throw new ValidationError(`${label}: got ${merged.length} schools, expected at least ${src.min_schools}`);
  }
  const simplified = simplifyRows(merged, { toleranceM, decimals });
  assertNoOverlaps(simplified, { toleranceM, known: src.known_overlaps });
  console.log(`${label}: ${rows.length} features -> ${simplified.length} schools`);
  return toFeatureCollection(simplified);
}

export async function buildOutlineFile(manifest) {
  const o = manifest.outlines;
  const q = o.query;
  if (!q) throw new ValidationError('outlines: manifest needs "query"');
  const ids = [...new Set(o.district_ids ?? manifest.districts.flatMap(d => [d.id, ...(d.neighbors || [])]))].sort();
  const info = await fetchLayerInfo(q.service_url);
  checkSchema(info.fields, { id: q.id_field, name: q.name_field }, 'outlines');
  const where = `${q.id_field} IN (${ids.map(i => `'${i}'`).join(',')})`;
  const orderBy = info.fields.find(f => f.type === 'esriFieldTypeOID')?.name;
  const pageSize = Math.min(q.page_size ?? 1000, info.maxRecordCount ?? 1000);
  const features = await fetchAllFeatures(q.service_url, { where, outFields: `${q.id_field},${q.name_field}`, orderBy, pageSize });
  const fc = buildOutlines(features, {
    idField: q.id_field, nameField: q.name_field, ids,
    toleranceM: o.tolerance_m ?? manifest.simplify_m ?? 2, decimals: manifest.coord_decimals ?? 5,
  });
  console.log(`outlines: ${features.length} features -> ${fc.features.length} districts`);
  return fc;
}

/** One job per zoned district plus one for the outlines file: {key, file, run() -> FeatureCollection}. */
export function makeJobs(manifest) {
  const jobs = [];
  for (const d of manifest.districts) {
    if (d.zone_type === 'zoned') jobs.push({ key: d.id, file: d.zones_file, district: d, run: () => buildZones(manifest, d) });
  }
  jobs.push({ key: 'outlines', file: manifest.outlines.file, run: () => buildOutlineFile(manifest) });
  return jobs;
}

async function main() {
  const args = process.argv.slice(2);
  const check = args.includes('--check');
  const only = args.flatMap((a, i) => (a === '--only' ? [args[i + 1]] : []));
  const outIdx = args.indexOf('--out');
  const outDir = outIdx >= 0 ? resolve(args[outIdx + 1] || '') : null;
  if (outIdx >= 0 && !args[outIdx + 1]) throw new Error('--out needs a directory');
  const manifest = JSON.parse(await readFile(join(root, 'data/sources.json'), 'utf8'));
  const jobs = makeJobs(manifest);

  const selected = jobs.filter(j => !only.length || only.includes(j.key));
  if (!selected.length) throw new Error(`--only matched nothing (have: ${jobs.map(j => j.key).join(', ')})`);

  // Build everything first so a failure in one source never leaves a half-updated tree.
  const results = [];
  for (const j of selected) results.push({ ...j, text: serialize(await j.run()) });

  let changed = 0;
  for (const r of results) {
    const path = join(outDir || root, r.file);
    const old = await readFile(join(root, r.file), 'utf8').catch(() => null);
    const same = old === r.text;
    if (!same) changed++;
    if (check) { console.log(`${same ? 'same   ' : 'DIFFERS'} ${r.file}`); continue; }
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, r.text);
    console.log(`${same ? 'unchanged' : 'wrote    '} ${r.file} (${(r.text.length / 1024).toFixed(0)} KB)`);
  }
  if (check && changed) process.exit(1);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(e => {
    console.error(`\nDATA BUILD FAILED: ${e instanceof ValidationError ? e.message : e.stack || e}`);
    process.exit(1);
  });
}
