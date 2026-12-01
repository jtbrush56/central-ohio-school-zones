// Builds the static JSON API (api/v1/*) and its OpenAPI description from the committed data files.
// Pure with respect to the data: no timestamps, no network, so output is byte-identical until the data changes.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DISCLAIMER as LOOKUP_DISCLAIMER } from '../../lib/lookup.js';

export const API_VERSION = '1.0.0';
export const BASE = '/api/v1';

// Level codes used in data/zones/*.geojson, in display order.
export const LEVELS = [
  ['PR', 'Primary (early grades, where a district splits elementary)'],
  ['ES', 'Elementary'],
  ['K8', 'Kindergarten through grade 8'],
  ['IN', 'Intermediate (for example grade 6)'],
  ['MS', 'Middle school'],
  ['HS', 'High school'],
];
const levelRank = c => { const i = LEVELS.findIndex(l => l[0] === c); return i < 0 ? LEVELS.length : i; };

export const DISCLAIMER = LOOKUP_DISCLAIMER; // one text, shared with the lookup

const json = v => JSON.stringify(v, null, 1) + '\n';
const text = html => html ? html.replace(/<[^>]+>/g, '').replace(/&ndash;/g, '-').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim() : null;
const blank = v => (v == null || String(v).trim() === '') ? null : String(v);

function schoolsOf(zonesFC) {
  return zonesFC.features
    .map(f => ({
      name: f.properties.school,
      level: f.properties.level,
      address: blank(f.properties.school_address),
      url: blank(f.properties.school_url),
    }))
    .sort((a, b) => levelRank(a.level) - levelRank(b.level) || a.name.localeCompare(b.name));
}

const levelsOf = schools => [...new Set(schools.map(s => s.level))].sort((a, b) => levelRank(a) - levelRank(b));

// Returns Map<path relative to repo root, string | Buffer>.
export async function buildApi(root) {
  const read = p => readFileSync(join(root, p));
  const manifest = JSON.parse(read('data/sources.json'));
  const outlinesRaw = read(manifest.outlines.file);
  const outlines = JSON.parse(outlinesRaw);
  const out = new Map();
  const put = (p, body) => out.set(`api/v1/${p}`, body);

  const loaded = new Map(); // district id -> detail
  const details = [];
  for (const d of manifest.districts) {
    const zonesRaw = d.zones_file ? read(d.zones_file) : null;
    const schools = zonesRaw ? schoolsOf(JSON.parse(zonesRaw)) : [];
    const levels = levelsOf(schools);
    const summary = {
      id: d.id,
      slug: d.slug,
      name: d.name,
      short: d.short,
      county: d.county,
      zone_type: d.zone_type,
      levels,
      school_count: schools.length,
      pulled: d.pulled,
      last_checked: d.last_checked,
      links: {
        self: `${BASE}/districts/${d.slug}.json`,
        ...(zonesRaw ? { schools: `${BASE}/districts/${d.slug}/schools.json`, zones: `${BASE}/districts/${d.slug}/zones.geojson` } : {}),
      },
    };
    const detail = {
      ...summary,
      note: text(d.note),
      note_html: d.note ?? null,
      source: { name: d.source.name, url: d.source.url, layer: d.source.layer },
      tolerance_m: d.tolerance_m,
      neighbors: d.neighbors ?? [],
      disclaimer: DISCLAIMER,
    };
    loaded.set(d.id, summary);
    details.push({ d, detail, schools, zonesRaw });
  }

  // District list: every outlined district; only manifest districts have a slug and detail endpoints.
  const list = outlines.features.map(f => {
    const id = f.properties.district_id;
    return loaded.get(id) ?? {
      id, slug: null, name: f.properties.name, short: null, county: null,
      zone_type: 'outline-only', levels: [], school_count: 0,
      pulled: manifest.outlines.pulled, last_checked: manifest.outlines.last_checked, links: {},
    };
  }).sort((a, b) => a.name.localeCompare(b.name));

  put('districts.json', json({ count: list.length, districts: list, disclaimer: DISCLAIMER }));
  for (const { detail, schools, zonesRaw, d } of details) {
    put(`districts/${d.slug}.json`, json(detail));
    if (zonesRaw) {
      put(`districts/${d.slug}/schools.json`, json({ district: { id: d.id, slug: d.slug, name: d.name }, count: schools.length, schools, disclaimer: DISCLAIMER }));
      put(`districts/${d.slug}/zones.geojson`, zonesRaw);
    }
  }
  put('outlines.geojson', outlinesRaw);

  const dates = list.map(x => x.last_checked).sort();
  put('status.json', json({
    outlines: { pulled: manifest.outlines.pulled, last_checked: manifest.outlines.last_checked, source: manifest.outlines.source.name },
    oldest_last_checked: dates[0] ?? null,
    districts: details.map(({ d }) => ({ id: d.id, slug: d.slug, zone_type: d.zone_type, pulled: d.pulled, last_checked: d.last_checked })),
  }));

  put('index.json', json({
    name: 'Central Ohio school zones API',
    version: API_VERSION,
    docs: '/api/',
    lookup: '/api/lookup.js',
    openapi: '/api/openapi.json',
    districts: `${BASE}/districts.json`,
    outlines: `${BASE}/outlines.geojson`,
    status: `${BASE}/status.json`,
    levels: Object.fromEntries(LEVELS),
    disclaimer: DISCLAIMER,
  }));

  out.set('api/openapi.json', json(buildSpec(manifest, details)));
  return out;
}

const ref = n => ({ $ref: `#/components/schemas/${n}` });
const jsonOk = (description, schema, example) => ({ description, content: { 'application/json': { schema, ...(example ? { example } : {}) } } });
const geoOk = (description, example) => ({ description, content: { 'application/geo+json': { schema: ref('FeatureCollection'), ...(example ? { example } : {}) } } });
const notFound = { description: 'No such file (unknown slug, or the district has no zones).' };

function buildSpec(manifest, details) {
  const slugs = manifest.districts.map(d => d.slug);
  const zonedSlugs = details.filter(x => x.zonesRaw).map(x => x.d.slug);
  const ex = details.find(x => x.zonesRaw);
  const slugParam = enumSlugs => ({
    name: 'slug', in: 'path', required: true,
    description: 'District slug, the same one used by `?d=` in the map. Only the districts listed in `/districts.json` with a slug have detail files.',
    schema: { type: 'string', enum: enumSlugs }, example: enumSlugs[0],
  });
  const exFeature = (() => {
    const fc = JSON.parse(ex.zonesRaw), f = fc.features[0];
    const ring = (f.geometry.type === 'Polygon' ? f.geometry.coordinates[0] : f.geometry.coordinates[0][0]).slice(0, 4);
    return { type: 'FeatureCollection', features: [{ type: 'Feature', properties: f.properties, geometry: { type: 'Polygon', coordinates: [[...ring, ring[0]]] } }] };
  })();
  return {
    openapi: '3.1.0',
    info: {
      title: 'Central Ohio school zones API',
      version: API_VERSION,
      description: [
        'Read-only JSON and GeoJSON for the school attendance zones behind the [Central Ohio school zones map](/).',
        '',
        'This is a **static API**: every endpoint is a pre-built file served by GitHub Pages, so URLs end in `.json` or `.geojson`, there are no query parameters, and responses are served with `Access-Control-Allow-Origin: *`. Files are rebuilt with the boundary data (`make data`) and never change between releases.',
        '',
        '**Lookup by address** has no endpoint, because a static site cannot run code per request. Instead the site serves a JavaScript module that does it in the visitor\'s browser: `import { lookup } from \'/api/lookup.js\'`, then `await lookup(\'8235 Manitou Dr, Westerville, OH 43081\')` or `await lookup({ lat, lng })`. It geocodes with the U.S. Census geocoder (falling back to OpenStreetMap Nominatim), loads the files below and returns the district, schools by level, and a `near_boundary` flag for points within 25 m of a boundary line. Use the form at the top of this page to try it. From a script, geocode yourself and run a point-in-polygon test on `zones.geojson` (see `lib/geo.js`).',
        '',
        `**${DISCLAIMER}**`,
        '',
        'Zone boundaries come from each district\'s own or consultant-hosted ArcGIS layers; district outlines come from U.S. Census Bureau TIGERweb. Source and pull dates are in each district\'s detail file.',
      ].join('\n'),
    },
    servers: [{ url: BASE, description: 'This site' }],
    tags: [
      { name: 'Districts', description: 'District list and metadata' },
      { name: 'Schools and zones', description: 'Schools and attendance-zone geometry for zoned districts' },
      { name: 'Meta', description: 'Index and data freshness' },
    ],
    paths: {
      '/index.json': { get: { tags: ['Meta'], operationId: 'getIndex', summary: 'API index', responses: { 200: jsonOk('Links and level codes', ref('Index')) } } },
      '/districts.json': { get: {
        tags: ['Districts'], operationId: 'listDistricts', summary: 'List all districts',
        description: 'All 49 outlined districts. Districts without loaded zones have `zone_type: "outline-only"` and a null `slug`.',
        responses: { 200: jsonOk('District list', ref('DistrictList')) },
      } },
      '/districts/{slug}.json': { get: {
        tags: ['Districts'], operationId: 'getDistrict', summary: 'One district',
        parameters: [slugParam(slugs)],
        responses: { 200: jsonOk('District detail', ref('DistrictDetail'), JSON.parse(JSON.stringify(ex.detail))), 404: notFound },
      } },
      '/districts/{slug}/schools.json': { get: {
        tags: ['Schools and zones'], operationId: 'listSchools', summary: 'Schools with an attendance zone',
        description: 'Only zoned districts have this file. Single-campus districts (see `zone_type`) have no zones; read their `note` instead.',
        parameters: [slugParam(zonedSlugs)],
        responses: { 200: jsonOk('Schools, ordered by level then name', ref('SchoolList'), { district: { id: ex.d.id, slug: ex.d.slug, name: ex.d.name }, count: ex.schools.length, schools: ex.schools.slice(0, 2), disclaimer: DISCLAIMER }), 404: notFound },
      } },
      '/districts/{slug}/zones.geojson': { get: {
        tags: ['Schools and zones'], operationId: 'getZones', summary: 'Attendance-zone polygons',
        description: 'FeatureCollection with one Polygon or MultiPolygon feature per school. Coordinates are `[lng, lat]` in WGS84. The example shows one feature cut down to a few vertices.',
        parameters: [slugParam(zonedSlugs)],
        responses: { 200: geoOk('Zones', exFeature), 404: notFound },
      } },
      '/outlines.geojson': { get: {
        tags: ['Districts'], operationId: 'getOutlines', summary: 'District outlines',
        description: 'Simplified district boundaries for all 49 districts (about 3 m tolerance). `district_id` is the NCES id.',
        responses: { 200: geoOk('Outlines') },
      } },
      '/status.json': { get: { tags: ['Meta'], operationId: 'getStatus', summary: 'Data freshness', description: 'When each source was last changed (`pulled`) and last re-checked (`last_checked`).', responses: { 200: jsonOk('Freshness', ref('Status')) } } },
    },
    components: {
      schemas: {
        Level: { type: 'string', enum: LEVELS.map(l => l[0]), description: LEVELS.map(([c, d]) => `\`${c}\` ${d}`).join('; ') },
        ZoneType: { type: 'string', enum: ['zoned', 'single-campus', 'outline-only'], description: '`zoned`: attendance zones loaded. `single-campus`: no internal zones, every home attends the same schools. `outline-only`: only the district outline is loaded.' },
        DistrictSummary: {
          type: 'object', required: ['id', 'slug', 'name', 'zone_type', 'levels', 'school_count', 'links'],
          properties: {
            id: { type: 'string', description: 'NCES district id', example: '3904504' },
            slug: { type: ['string', 'null'], example: 'westerville' },
            name: { type: 'string', example: 'Westerville City School District' },
            short: { type: ['string', 'null'], example: 'Westerville' },
            county: { type: ['string', 'null'], example: 'Franklin' },
            zone_type: ref('ZoneType'),
            levels: { type: 'array', items: ref('Level'), description: 'Levels that have zones loaded' },
            school_count: { type: 'integer' },
            pulled: { type: 'string', format: 'date', description: 'When the data last changed' },
            last_checked: { type: 'string', format: 'date', description: 'When the source was last re-pulled and found sound' },
            links: { type: 'object', additionalProperties: { type: 'string' } },
          },
        },
        DistrictDetail: {
          allOf: [ref('DistrictSummary'), {
            type: 'object',
            properties: {
              note: { type: ['string', 'null'], description: 'Caveats for this district, plain text' },
              note_html: { type: ['string', 'null'], description: 'Same note with the HTML the map shows' },
              source: { type: 'object', properties: { name: { type: 'string' }, url: { type: 'string' }, layer: { type: 'string' } } },
              tolerance_m: { type: 'number', description: 'Simplification tolerance in metres' },
              neighbors: { type: 'array', items: { type: 'string' }, description: 'NCES ids of neighboring districts' },
              disclaimer: { type: 'string' },
            },
          }],
        },
        DistrictList: { type: 'object', properties: { count: { type: 'integer' }, districts: { type: 'array', items: ref('DistrictSummary') }, disclaimer: { type: 'string' } } },
        School: { type: 'object', required: ['name', 'level'], properties: { name: { type: 'string' }, level: ref('Level'), address: { type: ['string', 'null'] }, url: { type: ['string', 'null'] } } },
        SchoolList: { type: 'object', properties: { district: { type: 'object', properties: { id: { type: 'string' }, slug: { type: 'string' }, name: { type: 'string' } } }, count: { type: 'integer' }, schools: { type: 'array', items: ref('School') }, disclaimer: { type: 'string' } } },
        FeatureCollection: {
          type: 'object', required: ['type', 'features'],
          properties: {
            type: { const: 'FeatureCollection' },
            features: { type: 'array', items: { type: 'object', required: ['type', 'properties', 'geometry'], properties: {
              type: { const: 'Feature' },
              properties: { type: 'object', description: 'Zones: `district_id`, `level`, `school`, `school_address`, `school_url`. Outlines: `district_id`, `name`.' },
              geometry: { type: 'object', required: ['type', 'coordinates'], properties: { type: { enum: ['Polygon', 'MultiPolygon'] }, coordinates: { type: 'array' } } },
            } } },
          },
        },
        Status: { type: 'object', properties: {
          outlines: { type: 'object', properties: { pulled: { type: 'string', format: 'date' }, last_checked: { type: 'string', format: 'date' }, source: { type: 'string' } } },
          oldest_last_checked: { type: 'string', format: 'date' },
          districts: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, slug: { type: 'string' }, zone_type: ref('ZoneType'), pulled: { type: 'string', format: 'date' }, last_checked: { type: 'string', format: 'date' } } } },
        } },
        Index: { type: 'object', properties: { name: { type: 'string' }, version: { type: 'string' }, docs: { type: 'string' }, openapi: { type: 'string' }, districts: { type: 'string' }, outlines: { type: 'string' }, status: { type: 'string' }, levels: { type: 'object', additionalProperties: { type: 'string' } }, disclaimer: { type: 'string' } } },
      },
    },
  };
}
