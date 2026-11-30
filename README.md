# Central Ohio school zones

Interactive Leaflet map of Westerville City Schools attendance zones (elementary, middle, high). Toggle each school's boundary or look up an address.

Live page: https://jtbrush56.github.io/westerville-school-zones/

## Data source

Boundaries come from the district's official attendance area map, hosted by Cropper GIS:
https://www.croppermap.com/westerville/

Layer: `WSD_Query/MapServer/1` ("Current Attendance Zones"), pulled Nov 30, 2026. Lines simplified to about 2 m. The layer is served from `maps1webserver2.croppermap.com` (see Data pipeline below).

Confirm school placement with the district before enrolling.

Address lookup uses the U.S. Census Bureau geocoder (called via JSONP, since it sends no CORS headers), falling back to OpenStreetMap Nominatim; see `geocode.js`. Basemaps: OpenStreetMap, CARTO, Esri.

## New Albany district map

`new-albany.html`: New Albany-Plain Local School District with its neighboring districts (Westerville, Gahanna-Jefferson, Columbus, Licking Heights, Johnstown-Monroe, Northridge, Big Walnut). New Albany-Plain has no internal attendance zones, so the page shows district lines and tells you which district an address falls in.

Live page: https://jtbrush56.github.io/westerville-school-zones/new-albany.html

Source: U.S. Census Bureau TIGERweb, current Unified School Districts layer (`TIGERweb/School/MapServer/0`), pulled Nov 30, 2026. All outlines are simplified to about 2 m by `make data`.

## Structure

- `index.html`, `app.js`, `style.css`: one app. With no `?d=`, the page shows all 49 district outlines; `?d=<slug>` picks a district (`westerville`, `new-albany`); `new-albany.html` redirects. Address lookup names the district for any address in the region and says when zones aren't loaded yet.
- `data/sources.json`: manifest. Per district: source URL, layer, fields, zone type (`zoned` or `single-campus`), pulled date, tolerance.
- `data/zones/<NCES id>.geojson`: one file per zoned district. `data/outlines.geojson`: the 49 district outlines (about 390 KB, rebuilt by `make data`; `scripts/fetch_outlines.mjs` is the one-off tool that chose the 49 district ids, listed in `outlines.district_ids` in the manifest).
- Only the selected district's files are fetched. Leaflet is vendored in `vendor/`.

Run locally with any static server, e.g. `python3 -m http.server`.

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
- `district.source.known_overlaps`: `{level, schools: [a, b], max_area_m2}` for overlaps that exist in the source. Westerville's layer overlaps Heritage MS and Minerva Park MS by about 13 acres; it is allowed up to 60,000 m^2 and fails if it grows.
- `outlines.query`: `service_url`, `id_field`, `name_field`. The district ids requested are every manifest district plus its `neighbors`.
- `pulled` is when the data last changed; `last_checked` is when the source was last re-pulled and found sound. `make data` does not touch either; `scripts/check-updates.js --apply` sets them (see Boundary check).
- `check` (optional, top level): thresholds for the boundary check, `area_change_pct`, `symdiff_pct`, `min_area_m2`.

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
