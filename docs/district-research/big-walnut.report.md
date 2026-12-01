# Big Walnut (3904674): C (first-party data exists, but not ArcGIS), lead decision needed

No ArcGIS layer found (arcgis.com search; delcoa only hosts district-level outlines/PDFs). The district's own site bwls.net/district/about-us links "Elementary Boundary Map, effective beginning 2025-26": a Google My Maps https://www.google.com/maps/d/u/0/viewer?mid=1QNI7gOshaTCQav1vFTgD0oANhzIJk3k . Its KML is downloadable: https://www.google.com/maps/d/kml?mid=1QNI7gOshaTCQav1vFTgD0oANhzIJk3k&forcekml=1 (saved: out/bigwalnut.source.kml). Map description: "If you reside on or close to one of these boundary lines, please contact the BWLS Central Office ... 740.965.3010".

Content: 4 elementary polygons (Big Walnut Elementary [2 parts], General Rosecrans Elementary, Hylen Souders Elementary, Prairie Run Elementary). Intermediate, Middle, High are single buildings (points only), plus Early Learning Center. So ES zones only, the rest single-campus-by-level. News (1808delaware.com) says a 2025-26 adjustment put the line at SR 36/37 between Prairie Run (north) and Big Walnut ES (south).

I converted to GeoJSON: out/bigwalnut.kml-converted.geojson (and out/bigwalnut.zones-draft.geojson with level=ES, unsimplified, names as in map). Checked vs outline: about 99.3% of the outline covered, 0.01% sample overlap. Looks usable.

Needs decision: pipeline only supports ArcGIS REST. Options: add a one-off KML/GeoJSON static source (committed file, no auto refresh), or leave outline-only. If added, note should say MS/HS/Intermediate are single schools (grades per district: 4 elementary, "Intermediate School", Middle, High; I did not confirm grade spans, check district site before writing). Names would need cleanup ("Big Walnut Elementary" -> "Big Walnut ES" style). No verified lookup exists; cases would be verified:false.

Files: out/bigwalnut.cases.json (1 outline-only case), source KML, converted GeoJSON. No entry.json written.
