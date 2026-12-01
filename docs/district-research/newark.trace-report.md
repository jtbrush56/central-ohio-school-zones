# Newark City (3904445): ES and MS zones traced from the district PDFs

Verdict: B (traced, usable, unofficial). Zones for 7 elementaries and 3 middle schools are delivered. High school is single (Newark High), so no HS zones.

## Files (all in SCRATCH/out/)
- `newark.source.geojson`: commit as `data/static/3904445.source.geojson` (10 features, props `level`, `school`, `school_address`).
- `newark.entry.json`: append to `districts` in `data/sources.json` (3904445 is already in `outlines.district_ids`). `type: static`, `levels: ["ES","MS"]`, no `known_overlaps` (none needed, the pipeline found none).
- `newark.cases.json`: replaces the two outline-only cases from the earlier pass (8 cases, one pair of edge cases on W Main St plus Hillview, all `verified:false`).
- Working scripts and intermediate data: `SCRATCH/nk/` (venv in `SCRATCH/nk/venv`; PDFs in `SCRATCH/nk/pdf/`).

## Step 0: other data re-check
- arcgis.com searches (Newark school district / attendance / Licking County school) return only Newark NJ items and the OSU Reynoldsburg layers. No Newark OH layer, locator or embed. The district page is script-rendered and links only the three PDFs. No Licking County GIS layer for attendance zones found. So tracing is the only route.

## Method
1. Both zone PDFs are **vector** CAD exports (not scans): `ElementaryAttendanceMap.pdf` (2592 x 1728 pt, ~58k drawing ops) and `MiddleSchoolAttendanceMap.pdf` (2160 x 3024 pt, page rotated 90 degrees). They carry colored zone fills and black street centerlines but no georeferencing. The street list PDF is scanned images (no text layer).
2. **Georeferencing**: extracted the black street linework with PyMuPDF and matched it against Census TIGERweb "Local Roads" (EPSG:3735, Ohio South ft). FFT cross-correlation over scale found a single clear peak (about 22 ft per PDF point for both maps; middle map needs the 90 degree rotation), then trimmed ICP fitted a 6-parameter affine per map. ES map: median road residual 7.4 ft (2.3 m) on ~9,400 matched points; MS map: 7.6 ft on ~6,000 points. Regional mean offsets (3x3 grid) were all under 3.5 ft, so no visible warp. Fitted rotation about 0.3 degrees (map vs state plane).
3. **Vectorizing**: unioned the per-zone fill polygons from the PDF (even-odd per subpath, light closing of 0.7 pt to remove hairline gaps between pieces), dropped the legend swatches, transformed to lon/lat.
4. **Tiling**: clipped to the TIGER district outline in `data/outlines.geojson`, resolved the tiny overlaps from the closing step (larger zone wins), and grew each zone up to 120 m (400 ft) into leftover gaps, nearest zone wins. Lines simplified at 1.5 ft, specks under about 185 m2 dropped. The repo pipeline then simplifies to 2 m.
5. School names follow the repo convention (`Ben Franklin ES`, `Carson ES`, `Cherry Valley ES`, `Hillview ES`, `John Clem ES`, `Legend ES`, `McGuffey ES`; `Heritage MS`, `Liberty MS`, `Wilson MS`). Addresses are from the "School Location Information" page of the street-list PDF.

## Tiling checks (built zones file, after the repo pipeline)
- ES zones cover 98.64% of the district outline, MS 98.78%. Zone area outside the outline is 0.001 sq mi (the clip). The 25.64 sq mi outline is left with 0.35 sq mi (ES) / 0.31 sq mi (MS) unzoned: a handful of mostly road-less pieces the district's own maps leave white (NE near 40.107N, -82.378W about 0.13 sq mi; SW corner near 40.033N, -82.483W about 0.10 sq mi; NW edge slivers; a few short roads such as Price Rd and Thornwood Dr SW touch them). I did not guess an owner for these. A lookup there returns no school, which is more honest than a guess.
- Overlaps: none after resolution; `buildZones` passed with no `known_overlaps`.
- ES and MS union footprints differ by only 0.034 sq mi (the two PDFs agree on the outer edge).
- Interior boundaries: they follow parcel and block lines, not only streets. Median distance from an internal zone line to a TIGER street centerline is 15 m (ES) and 24 m (MS); about 57% of ES boundary samples and 43% of MS samples are within 20 m of a street. The MS line also runs along the railroad and the Licking River valley. So "zones follow roads" is only partly true; expect some lines through backyards.
- Heath city (a separate district, enclaves inside Newark) is left white in the PDFs and is correctly not zoned; the street list marks those 2nd St addresses as "Heath".

## Accuracy (metres)
- Georeference fit: about 2-3 m median to TIGER centerlines, under about 1 m regional bias. TIGER's own absolute error is a few metres, so the overall placement error is estimated at 5-10 m typical.
- Fill-union closing can move a shared edge a few metres (+/- 4.7 m from the 0.7 pt closing).
- End-to-end against independent data: see next section. 69 of 71 range-split addresses matched; the two misses were 22 m and 54 m from a traced line, the size of geocoder interpolation error.
- Working claim for the note: about 10 m on the line, but homes within a block of a boundary can be on the wrong side; confirm with the district.

## Validation
Against the district's 2026 "Attendance by Street" list (dated 07/29/26; OCR'd with RapidOCR, direction letters read by eye from the page images):
1. **Range-split streets (Census geocoder, 71 addresses)** on N 5th/10th/11th/12th/13th/21st Sts, W Church St, W Locust St, E Main St and W Main St, each with ES and MS expected from the list: 69 of 71 match on both ES and MS. Misses: 567 N 21st St (list: 549-737 Clem/Liberty, polygon McGuffey/Wilson, 54 m from the line) and 160 W Church St (list: Ben/Heritage, polygon Ben/Wilson, 22 m from the MS line). Both are right at a boundary, so within geocoder error; flagged for district confirmation anyway.
2. **Whole-street rows**: 542 streets listed as a single school pair (no splits) matched to a TIGER street by name and sampled at 5 points inside the district (3,046 points): 3,004 (98.6%) land in the listed ES and MS. The 10 streets with any miss are mostly streets split across several rows that I did not model (locust, church, buena vista, pearl), plus calburn st (0 of 5, listed Ben/Wilson; may be a same-name street or an OCR error), glenn st, grafton rd, roosevelt ct, elmwood ave, hillview cir e.
3. **School sites**: each of the 7 elementaries and 3 middle schools, geocoded at its address from the PDF, falls inside its own zone.
4. Not validated: the zones were drawn from the Aug 2024 maps while the street list is from July 2026. They agree at about 97-99%, so there is no sign of a boundary change, but the district may have changed boundaries for 2026-27 in ways neither the list nor the maps show. The list says "perimeter boundary lines are not always easy to determine"; the Auditor's S.D. record is final.

## Pipeline test
Temp copy of the repo with the entry appended (SCRATCH/nkrepo, repo untouched). `node scripts/build-data.js --only 3904445 --out ...`: `newark zones: 10 features -> 10 schools`, no overlap error. With cases merged into `tests/addresses.json`, `node --test test/*.test.js tests/addresses.test.mjs`: 230 pass, 0 fail after running `node scripts/build-api.js` and `node scripts/build-sw-manifest.js` (without those two the api-staleness tests fail, as expected for any new zoned district).

## Caveats for the lead
- Static, hand-derived data: no auto refresh; `check-updates` has nothing to re-pull. Suggest a yearly manual re-check of the page (the street list was updated July 2026, the maps August 2024).
- Ask the district (or Licking County Auditor) for a shapefile if you want better; I would not claim official status.
- Remaining places to update after merge: README coverage table (Newark moves out of the "no public GIS layer" list; add a row noting "traced from PDFs"), the README "Data sources" and the data license table (district PDFs, no explicit license), `make data` outputs (`data/zones/3904445.geojson`, api files, sw-assets.json).
- Not zoned: Little Learners PS (preschool), Alternative Academy, NCS Digital (grades 3-12), per the school-location page.
- The `school_address` values use ZIP 43055 for every school; the PDF gives no ZIPs.
