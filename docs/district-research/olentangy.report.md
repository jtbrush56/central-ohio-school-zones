# Olentangy (3904676): A, zoned

Source: district's official locator (Woolpert ArcGIS Online instant app "OLSD Locator", linked from olentangy.k12.oh.us boundary pages), web map a0c770ba8a2a47d3823d03ec09559997 (modified 2026-10-16). Service https://services3.arcgis.com/KkgpUIloCxkczPwY/arcgis/rest/services/OLSD_Locator_WFL1/FeatureServer, layers 2/3/4 are titled "Current Elementary/Middle/High School Boundaries (2026-27)"; service edited 2026-10-15. 17 ES, 6 MS, 4 HS; `make data`-style build (buildZones) passes with no overlaps and no known_overlaps.

Caveats / decisions:
- Layers 5-13 are the 2027-28 redistricting scenarios A/B/C (not loaded). District announces the plan Dec 10, 2026; new Deer Haven ES opens 2027-28, Hyatts HS 2028-29. Zones WILL change; note says so. Re-pull after Dec 10.
- ES layer 2 has two identical name columns (Opt4, May2024); manifest uses May2024. HS layer Hyatts HS not in yet.
- The public Find My School (olentangy.gisllcmaps.com, GIS LLC, title "SY2526", proxied backend) is the district's own lookup, but I could not query it. Cases are verified:false, expectations from the same Woolpert layers by point query.
- Coverage: sampling vs TIGER outline, about 88% of outline covered at every level, zero overlaps. The ~12% gap is a N-S band over Alum Creek Reservoir (water in the TIGER outline) plus tiny slivers. Not a data hole in populated areas.
- Layers have no school address/url fields, so school_address/school_url are empty (like Gahanna).
- Opens for consideration: neighbors [] left empty.
- Hyatts HS / Deer Haven present in layer 0 (Schools) only as future points.

Files: out/olentangy.entry.json, out/3904676.geojson, out/olentangy.cases.json (5 cases, 2 edge, all agree with lib/geo.js).

README Notes: "ES, MS, HS from the district's locator (2026-27); redistricting for 2027-28 announced Dec 10, 2026"
