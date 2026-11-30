# Address tests

Known addresses with known answers, checked on every push and PR
(`.github/workflows/test.yml`). No dependencies and no network: coordinates are
pre-geocoded in `addresses.json`.

```
node --test                      # all tests (Node 22+)
node --test tests/addresses.test.mjs
ADDRESSES_FILE=path/to/cases.json node --test   # alternate case file
```

The test does point-in-polygon (`lib/geo.js`, same logic as `app.js`) against
`data/outlines.geojson` (district) and, for zoned districts,
`data/zones/<NCES>.geojson` (schools by level), then compares with the case.

## Rules enforced

- A case whose district has an outline must resolve to **exactly** that district.
- If that district also has a `zones_file` in `data/sources.json`, the case
  **must** list `schools`, and ES/MS/HS (or K8) must match exactly. A point that
  falls in no zone fails.
- A case for a district with no outline yet is reported as **skipped**, not
  passed. It starts being enforced the moment the data lands.
- Each district with zone data needs at least 3 cases, one of them `edge`.

## Case format

```json
{
  "id": "westerville-edge-cleveland-whittier",
  "district_id": "3904504",
  "address": "40 S Cleveland Ave, Westerville, OH 43081",
  "lat": 40.124025,
  "lng": -82.948133,
  "schools": { "ES": ["Whittier ES"], "MS": ["Blendon MS"], "HS": ["South HS"] },
  "edge": true,
  "verified": true,
  "source": "where the expected answer came from",
  "geocoder": "where lat/lng came from",
  "note": "why this case is interesting"
}
```

- `schools` uses the exact `school` strings in the zone file, keyed by `level`.
  Omit it for single-campus districts or districts without zone data.
- `verified: true` only if the expected answer was confirmed with the district's
  own lookup (e.g. croppermap.com/westerville). Otherwise `false`, with `source`
  saying what it was checked against. Unverified cases are still enforced, but
  treat a failure there as "check the expectation" as well as "check the data".
- `edge: true` for points within a few tens of metres of a zone boundary.

## Adding cases for a district

1. Pick 3 to 4 real addresses: one or two plain interior ones, plus at least one
   pair on opposite sides of a boundary (same street, a few doors apart) and any
   "mailing address lies" trap (e.g. a Columbus mailing city inside another district).
2. Geocode each once with the Census geocoder and paste the coordinates in:
   `https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?benchmark=Public_AR_Current&format=json&address=<url-encoded>`
   (`coordinates.x` is `lng`, `coordinates.y` is `lat`).
3. Get the expected answer from the district's own tool using those same
   coordinates, not from our data files. For Westerville the viewer config
   (`croppermap.com/westerville/js/config/viewer.js`) points at an ArcGIS service
   you can query by point:
   `https://maps1webserver2.croppermap.com/server/rest/services/Westerville/WSD_Query/MapServer/1/query?f=json&geometry=<lng>,<lat>&geometryType=esriGeometryPoint&inSR=4326&spatialRel=esriSpatialRelIntersects&returnGeometry=false&outFields=NAME,Type`
   Other districts: use their published lookup and record it in `source`. If you
   cannot reach one, set `verified: false` and say so; never invent an answer.
4. Add the case to `addresses.json` and run `node --test`. If it fails, decide
   whether the data or the expectation is wrong before touching either.

Good edge cases come from the district's address-point layer: query points
within ~90 m of a boundary vertex and pick one address on each side.
