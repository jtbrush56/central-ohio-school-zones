# Jonathan Alder (3904826) elementary zones: trace report

## Source
Google Drive PDF "Boundary Map" linked from the district student-handbook page, made by Mapping Solutions with Esri ArcMap 10.9.1, created 2025-05-01 (page 3024 x 2592 pt, 1:27,000). The PDF is a georeferenced GeoPDF with real vector content, not a raster. There is no GIS layer; no arcgis.com hit was found earlier.

## Method
1. Georeference: the PDF carries a Measure/GEO viewport (GPTS corners, NAD83 Ohio South State Plane ftUS). I projected the 4 corners to EPSG:3735 and fitted an affine page-to-ground transform. Corner residual 0.4 ft; scale 31.25 ft/pt (exactly 1:27,000), rotation about 0. So georeferencing contributes well under 1 m. No manual control points were needed.
2. Extract: read the vector paths with PyMuPDF. The Monroe line (green, 8.64 pt stroke) and Plain City line (magenta) are 4 contiguous polylines (gaps 0.0 m), 181 vertices, 18.76 km, running from the district's NW edge (Lombard Chuckery / Guy Ave) via Kaufman Rd, a diagonal, Kilbury Huber Rd, Amity Pike and Big Darby Creek to the SE district edge.
3. Split: extended both ends 400 m along the last segment and cut the TIGER district outline (main part, 281 km2) with shapely. Result: Monroe ES 174.05 km2 (SW), Plain City ES 107.08 km2 (NE; includes the 0.027 km2 outline island, touching it). Two tiny slivers (under a few hundred m2) where the cut grazes the outline were merged into their neighbours. Valid polygons, no gap or overlap. Which side is which was checked by the school labels on the PDF (Monroe ES inside the SW zone, Plain City ES and Jonathan Alder HS in the NE zone).
4. Pipeline: copied the repo (git archive, outside the repo) to scratchpad/wt, added the static file, the entry and the cases, ran `buildZones` via `node scripts/build-data.js --only 3904826` (2 features -> 2 schools, no overlap failure), regenerated api/ and sw-assets, then the full suite: 221 pass, 0 fail (incl. 14 new cases).

## Accuracy
- Cut vs TIGERweb road centrelines (independent of the PDF), sampled every 10 m: median 0.8 m, p90 3.4 m, max 20 m; 98.5% of the line within 10 m of a road. The only >10 m stretches are about 190 m near 16.0 km and about 100 m near 17.4 km along the Big Darby Creek section, where the line follows the creek, not a road. Mean offset vector to roads is (0.4 m E, -0.2 m N), so no systematic shift.
- Overall: about 5 m where the line follows a road; 10 to 20 m along the creek. The pipeline's 2 m simplification is in addition.
- The PDF's yellow district boundary differs from the TIGER outline (median 33 m; about 100 m on the west/south, about 10 m east), a difference between the two boundary datasets, not georeferencing. Zones therefore tile the TIGER outline; the cut's ends meet the outline within about 90 m of where the PDF's line ends.

## Caveats
- Derived by tracing a district-published map; confirm with the district. The note in the entry says so.
- Where the line runs along a road (Guy Ave, Kaufman, Kilbury Huber, Amity Pike), houses on both sides are within about 5 to 10 m of the line. The map draws the line, not which side each house is on, so geocoded points on those roads can land on either side. Edge cases are flagged for that reason (`verified: false`).
- Validation: 14 Census-geocoded addresses (7 interior/near-interior, 7 edge, with interior ones 1.2 to 9.2 km from the line). Expectations come from the traced polygons, so this checks the build and plausibility, not the district's own assignments. No independent district lookup exists. Interior sanity: Plain City downtown and the east side fall in Plain City ES; London-mailing SR 38 addresses, A W Wilson and Price-Hilliards fall in Monroe ES.
- The map is dated May 2025; no later boundary change was checked. Only ES is zoned; Canaan MS (5-6), JA Junior High (7-8) and JA HS are single buildings.
- The old 2-case file was replaced by the 14-case file (its 2 cases kept, with schools added).

## Files
jonathan-alder.source.geojson (-> data/static/3904826.source.geojson), jonathan-alder.entry.json (append to data/sources.json districts), jonathan-alder.cases.json (append to tests/addresses.json cases). Scripts: scratchpad/ja_*.py, venv in scratchpad/v.
