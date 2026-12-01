# Central Ohio school zones

Phone-first Leaflet map of school attendance zones across central Ohio. Look up an address to see its school district and, where zones are loaded, its elementary, middle and high school. Or pick a district and toggle each school's boundary.

Live site: https://www.centralohioschooldistrictmap.com/ (GitHub Pages; custom domain set in `CNAME`)

Confirm school placement with the district before enrolling.

## Coverage

With no `?d=`, the page shows all 49 district outlines in Franklin, Delaware, Licking, Fairfield, Pickaway, Madison and Union counties. `?d=<slug>` opens one district; the header title is a district picker.

| District | Slug | Type | Notes |
|---|---|---|---|
| Westerville | `westerville` | zoned | ES, MS, HS from the district's Cropper GIS map |
| Dublin | `dublin` | zoned | ES, MS, HS |
| Upper Arlington | `upper-arlington` | zoned | Elementary only (city layer last updated 2023); the one high school is drawn as the whole district |
| Reynoldsburg | `reynoldsburg` | zoned | Elementary only |
| Gahanna-Jefferson | `gahanna-jefferson` | zoned | ES, MS; the one high school is drawn as the whole district |
| Worthington | `worthington` | zoned | ES, MS, HS from a 2021 facility master plan map; check with the district |
| Pickerington | `pickerington` | zoned | ES, Intermediate (6th), MS (7-8), HS |
| Hilliard | `hilliard` | zoned | PR, ES, IN, MS, HS from a 2023 test copy; check with the district |
| Columbus | `columbus` | zoned | All levels, from the district's School Finder (edited July 2026) |
| South-Western | `south-western` | zoned | ES and MS only, 2024-25 boundaries |
| Olentangy | `olentangy` | zoned | ES, MS, HS from the district's locator (2026-27); 2027-28 boundaries are announced Dec 10, 2026, so `boundary-check` also runs Dec 11 and 18 |
| Teays Valley | `teays-valley` | zoned | ES and MS from the district's Cropper GIS map ("final recommendation" fields); the one high school is drawn as the whole district; confirm currency with the district |
| Licking Heights | `licking-heights` | zoned | Elementary (K-4) only, 2026-27 locator; intermediate and middle are district-wide; the high school is drawn as the whole district |
| Southwest Licking | `southwest-licking` | zoned | Elementary (K-3) only, 2026-27 locator; later grades are district-wide; the high school is drawn as the whole district |
| Big Walnut | `big-walnut` | zoned | Elementary only (2025-26), converted from the district's Google My Maps file (`data/static/`); the one high school is drawn as the whole district; does not refresh automatically |
| Jonathan Alder | `jonathan-alder` | zoned | Elementary only (Monroe / Plain City), traced from the district's May 2025 boundary-map PDF (about 5 m on roads); the one high school is drawn as the whole district; confirm with the district |
| Newark | `newark` | zoned | ES and MS traced from the district's Aug 2024 attendance-map PDFs (about 5-10 m); the one high school is drawn as the whole district; static, confirm with the district |
| Grandview Heights | `grandview-heights` | single-campus | No internal zones; every home attends the same schools |
| New Albany-Plain | `new-albany` | single-campus | No internal zones; `new-albany.html` redirects to `?d=new-albany` |

Single-campus (one school per grade band, no internal zones; inferred from each district's school list, so confirm grade spans with the district): Amanda-Clearcreek, Berne Union, Bloom-Carroll, Canal Winchester, Circleville, Fairbanks, Granville, Hamilton, Heath, Jefferson, Johnstown-Monroe, Lakewood, Liberty Union-Thurston, Licking Valley, Logan Elm, London, Madison-Plains, North Union, Northridge, Walnut Township and Westfall.

The remaining outlined districts (Bexley, Buckeye Valley, Delaware, Fairfield Union, Groveport Madison, Lancaster, Marysville, North Fork, Whitehall) have attendance zones but no public GIS layer, so they show district lines only, and an address lookup says when zones aren't loaded yet. Each district's caveats are in its `note` in `data/sources.json` and shown in the app.

## Data sources

Zone boundaries come from each district's own or consultant-hosted ArcGIS layers (Cropper GIS, ArcGIS Online feature services); the per-district `source.query.service_url` and pull date are in `data/sources.json`. District outlines and the single-campus districts come from U.S. Census Bureau TIGERweb, current Unified School Districts layer (`TIGERweb/School/MapServer/0`). Lines are simplified to about 2 m by `make data`.

Address lookup uses the U.S. Census Bureau geocoder (called via JSONP, since it sends no CORS headers), falling back to OpenStreetMap Nominatim; see `geocode.js`. Basemaps: OpenStreetMap, CARTO, Esri.

## Disclaimer and licenses

**Confirm with the district before enrolling or buying a home.** These maps are an informal convenience, built from public data that can be out of date or wrong near boundaries. They are not official, and this project is not affiliated with any school district. No warranty of any kind.

**Code** is released under the [MIT License](LICENSE).

**Data** is not covered by that license. Boundary data belongs to the organizations that publish it and keeps their terms; this repo only republishes simplified copies for lookup, with credit. Each district's source link is shown in the app and listed in `data/sources.json`.

| Data | Publisher | Terms |
| --- | --- | --- |
| District zone boundaries (Westerville, South-Western, Teays Valley) | Cropper GIS, for the districts | Published by the districts; no explicit license found. Contact the district for reuse beyond this site. |
| District zone boundaries (Dublin, Upper Arlington) | City of Dublin, City of Upper Arlington (ArcGIS Online) | Published by the cities; no explicit license found. |
| District zone boundaries (Reynoldsburg, Gahanna-Jefferson, Worthington, Pickerington, Hilliard, Columbus, Olentangy, Licking Heights, Southwest Licking) | District or consultant-hosted ArcGIS Online layers | No explicit license found. Contact the publisher for reuse. |
| Big Walnut, Jonathan Alder, Newark (traced static zones) | Big Walnut Local Schools (Google My Maps); Jonathan Alder Local Schools (May 2025 boundary-map PDF); Newark City Schools (Aug 2024 attendance-map PDFs) | Published by the districts; no explicit license found. Zones were converted or traced by this project and are unofficial. |
| District outlines and single-campus districts | U.S. Census Bureau TIGERweb | U.S. government work, public domain |
| Address search | U.S. Census Bureau geocoder; OpenStreetMap Nominatim | Census: public domain. Nominatim: [usage policy](https://operations.osmfoundation.org/policies/nominatim/), data © OpenStreetMap contributors (ODbL) |
| Basemaps | OpenStreetMap; CARTO; Esri World Imagery | © OpenStreetMap contributors (ODbL); © CARTO; Imagery © Esri. Each used under its provider's terms |

If you publish a boundary and want it changed or removed, open an issue.

## Structure

- `index.html`, `app.js`, `style.css`: one app. Phone layout is a full-screen map with a bottom sheet (search, school list); desktop uses a left panel. After a lookup the URL gains `?q=<address>&ll=<lat,lng>` so results can be shared (Share button). A badge shows when boundaries were last checked. Design notes: `docs/ui-direction.md`.
- `install.js`, `install.css`, `manifest.webmanifest`, `sw.js`, `sw-assets.json`: installable PWA with offline caching. Page and code are network-first. `sw-assets.json` is generated by `scripts/build-sw-manifest.js` (run by `make data`).
- `data/sources.json`: manifest. Per district: source query, fields, zone type (`zoned` or `single-campus`), neighbors, note, pulled / last_checked dates, tolerance.
- `data/zones/<NCES id>.geojson`: one file per zoned district. `data/outlines.geojson`: the 49 district outlines (rebuilt by `make data`; `scripts/fetch_outlines.mjs` is the one-off tool that chose the district ids, listed in `outlines.district_ids` in the manifest).
- `lib/geo.js`: point-in-polygon shared by the app and the tests.
- Only the selected district's files are fetched. Leaflet is vendored in `vendor/`.
- Tests: `test/*.test.js` (pipeline unit tests, `make test`) and `tests/` (known-address checks, `node --test`; see `tests/README.md`). Both run in CI (`.github/workflows/test.yml`).

Run locally with any static server, e.g. `python3 -m http.server`.

## API

A read-only static API is served from the same site: https://www.centralohioschooldistrictmap.com/api/ (Swagger UI) and `/api/openapi.json` (OpenAPI 3.1). The files below are pre-built, so they take no query parameters. Lookup by address is a browser module (next section), because Pages cannot run code per request. GitHub Pages sends `Access-Control-Allow-Origin: *`.

| Path under `/api/v1` | Returns |
|---|---|
| `/index.json` | Links and level codes |
| `/districts.json` | All 49 outlined districts (`slug` is null and `zone_type` is `outline-only` where no zones are loaded) |
| `/districts/{slug}.json` | Metadata, note, source, `pulled` / `last_checked` |
| `/districts/{slug}/schools.json` | Schools with level, address, URL (zoned districts) |
| `/districts/{slug}/zones.geojson` | Zone polygons, same bytes as `data/zones/<id>.geojson` (zoned districts) |
| `/outlines.geojson` | District outlines |
| `/status.json` | Data freshness per district |

`api/v1/`, `api/openapi.json` and `api/swagger-ui/` are generated by `scripts/build-api.js` (`scripts/lib/api.js` holds the logic and the OpenAPI document), run by `make data`; `make check-data` fails if they are stale and the boundary-check PR includes them. `api/index.html` and `api/lookup.js` are hand-written. Swagger UI is copied from the pinned `swagger-ui-dist` dev dependency. The service worker ignores `/api/`. Tests: `test/api.test.js`.

### Lookup by address

`/api/lookup.js` is an ES module that runs in the visitor's browser, so it needs no server and works on GitHub Pages. The docs page has a live address box using it.

```html
<script type="module">
  import { lookup } from 'https://www.centralohioschooldistrictmap.com/api/lookup.js';
  const r = await lookup('8235 Manitou Dr, Westerville, OH 43081');   // or lookup({ lat, lng })
  console.log(r.district.name, r.schools.ES[0].name, r.near_boundary);
</script>
```

It geocodes in the browser (Census geocoder via JSONP, Nominatim as fallback, so the address goes from the visitor to those services, as on the map), loads the static files next to the script and runs `lib/geo.js`, the same point-in-polygon as the map. The result has `in_coverage`, `district`, `schools` by level (each with its distance to the zone edge), `near_boundary`, `boundary_distance_m`, `warnings`, `geocode` and `disclaimer`. A point within 25 m of a district or zone line sets `near_boundary` (zones are simplified to about 2 m). Outside the 49 districts it resolves with `in_coverage: false`. Failures reject with a `LookupError` whose `code` is `bad_request`, `address_not_found`, `geocoder_unavailable` or `data_unavailable`. Options: `lookup(input, { base, geocode })` to point at another copy of `/api/v1` or supply your own geocoder.

Limits: it only runs in a browser (it needs `document` for JSONP), so scripts and servers should geocode themselves and run a point-in-polygon test on a district's `zones.geojson`. Other sites can import it because Pages sends `Access-Control-Allow-Origin: *`. Heavy use of the Nominatim fallback is against its usage policy. Code: `lib/lookup.js` (logic, no browser APIs) and `api/lookup.js` (browser glue, hand-written). Tests: `test/lookup.test.js` (offline, stub geocoder, runs every case in `tests/addresses.json`).

## Data pipeline

Every file under `data/` (except `sources.json`, which is hand-edited) is generated. Needs Node 22+ and network access.

```
make data         # fetch, normalize, simplify, write data/zones/*.geojson and data/outlines.geojson
make check-data   # rebuild in memory, exit 1 if the committed files differ (writes nothing)
make test         # offline unit tests (node --test, fixtures in test/fixtures)
node scripts/build-data.js --only 3904504   # one district id, or "outlines"
node scripts/build-data.js --out /tmp/fresh # fetch into a temp dir, leave data/ alone
```

`make data` runs `npm ci` first. The only dependency is `polygon-clipping` (dev), used for the overlap check. Nothing is written unless every selected source builds and validates.

What it does, per source in `data/sources.json`:

1. Fetches the ArcGIS REST layer (MapServer or FeatureServer, TIGERweb included) as GeoJSON in WGS84 (`outSR=4326`), paging with `resultOffset` / `resultRecordCount` until `exceededTransferLimit` clears, ordered by a stable field.
2. Checks the layer still has every field the manifest maps.
3. Normalizes to `district_id` (NCES), `level` (ES, MS, HS, K8...), `school`, `school_address`, `school_url`; strings are trimmed.
4. Merges features with the same school name into one MultiPolygon. Parts that disagree on level, address or URL are an error.
5. Simplifies with Douglas-Peucker in projected meters (`tolerance_m`, default `simplify_m` = 2) and rounds to `coord_decimals` (5).
6. Checks that no two schools in one level overlap by more than a thin sliver (mean width under twice the tolerance, or under 100 m^2).
7. Writes sorted, compact JSON: features by level (PK, ES, K8, MS, HS) then school name, parts by bounding box, outer rings counter-clockwise. Re-running on unchanged source data gives byte-identical files.

It fails with a message and a non-zero exit on: empty results, a mapped field missing from the layer, an unknown level, missing school name, non-polygon geometry, fewer than `min_schools`, a district missing from the outlines query, conflicting duplicate schools, or overlapping zones.

Manifest keys the pipeline reads (the app ignores them):

- `district.source.query`: `service_url` (layer URL), `where`, `order_by`, `page_size`.
- `district.source.fields`: target to source field map. A value is a field name or a list joined with `, ` (the address is `["Street", "ZIP"]`).
- `district.source.levels`: allowed level codes. Optional `level_map` renames source values, `min_schools` / `min_features` set a floor.
- `district.source.district_wide`: `[{level, school, school_address?, school_url?}]` for a level with one school (e.g. a single high school) in a zoned district. The district outline is added as that school's zone so the level shows on the map and in lookups; `level` must also be in `levels`.
- `district.source.known_overlaps`: `{level, schools: [a, b], max_area_m2}` for overlaps that exist in the source. Westerville's layer overlaps Heritage MS and Minerva Park MS by about 13 acres; it is allowed up to 60,000 m^2 and fails if it grows.
- `outlines.query`: `service_url`, `id_field`, `name_field`. The district ids requested are every manifest district plus its `neighbors`.
- `pulled` is when the data last changed; `last_checked` is when the source was last re-pulled and found sound. `make data` does not touch either; `scripts/check-updates.js --apply` sets them (see Boundary check).
- `check` (optional, top level): thresholds for the boundary check, `area_change_pct`, `symdiff_pct`, `min_area_m2`.

A district that publishes zones only as a map file can use `source.type: "static"` with `source.static_file` (committed GeoJSON under `data/static/`, same `fields`/`level_map`/`school_map` options, no fetch; see `big-walnut`). Such a source never changes on its own, so the boundary check cannot detect rezoning; the `static-source-reminder` workflow opens an issue every July 1 listing them to re-check.

To add a zoned district: add an entry with `zone_type: "zoned"`, `zones_file`, `source.query` and `source.fields`, then `make data`.

## Boundary check

`.github/workflows/boundary-check.yml` runs on the 1st of January, April, July and October (09:17 UTC) and on demand (Actions, "boundary-check", Run workflow). Rezoning usually takes effect for the new school year, so the **July run matters most**: expect changes then, and review that PR before families start enrolling.

```
node scripts/check-updates.js                # dry run: fetch everything, print the summary, write nothing to data/
node scripts/check-updates.js --apply        # also write changed data files and update pulled / last_checked
node scripts/check-updates.js --only 3904504 # one job
```

It reuses the `make data` pipeline (`scripts/build-data.js`, `scripts/lib/*`) to fetch and validate each source, then compares geometry with the committed file, not bytes:

- A zone is changed when its area moves by more than 0.5%, or the area covered by only one of the two versions (symmetric difference, via `polygon-clipping`) exceeds 0.5% of the zone, and in both cases by at least 2,500 m^2. Smaller differences are re-simplification noise and are ignored. Override with `check` in `data/sources.json` or `--area-pct`, `--symdiff-pct`, `--min-area-m2`.
- Zones added or removed, and changed school name, address or URL, also count.
- A source that errors (HTTP error, missing layer, schema change, validation failure) is reported as broken; the other sources are still checked.
- `pulled` changes only for sources whose data changed. `last_checked` is set for every source checked successfully. Both are saved only when the run opens a PR; a run that finds nothing leaves the repo untouched.

Changes: the workflow opens a PR (`boundary-check/<date>`) with the updated data, a per-zone table (added, removed, area change) in the body, and `reports/boundary-check/<date>/` holding `summary.md` and a before/after SVG per changed district (red marks the changed area). Broken sources: it opens an issue labelled `data` ("Boundary check: broken data source(s)"), or comments on the existing open one. PRs created with the default `GITHUB_TOKEN` do not trigger other workflows; close and reopen the PR to run tests.
