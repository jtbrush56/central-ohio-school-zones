# Central Ohio school zones

Interactive Leaflet map of Westerville City Schools attendance zones (elementary, middle, high). Toggle each school's boundary or look up an address.

Live page: https://jtbrush56.github.io/westerville-school-zones/

## Data source

Boundaries come from the district's official attendance area map, hosted by Cropper GIS:
https://www.croppermap.com/westerville/

Layer: `WSD_Query/MapServer/1` ("Current Attendance Zones"), pulled Nov 30, 2026. Lines simplified to about 2 m.

Confirm school placement with the district before enrolling.

Address lookup uses the U.S. Census Bureau geocoder (called via JSONP, since it sends no CORS headers), falling back to OpenStreetMap Nominatim; see `geocode.js`. Basemaps: OpenStreetMap, CARTO, Esri.

## New Albany district map

`new-albany.html`: New Albany-Plain Local School District with its neighboring districts (Westerville, Gahanna-Jefferson, Columbus, Licking Heights, Johnstown-Monroe, Northridge, Big Walnut). New Albany-Plain has no internal attendance zones, so the page shows district lines and tells you which district an address falls in.

Live page: https://jtbrush56.github.io/westerville-school-zones/new-albany.html

Source: U.S. Census Bureau TIGERweb, current Unified School Districts layer (`TIGERweb/School/MapServer/0`), pulled Nov 30, 2026. Columbus simplified to about 3 m; the others are full detail.

## Structure

- `index.html`, `app.js`, `style.css`: one app. `?d=<slug>` picks the district (`westerville`, `new-albany`); `new-albany.html` redirects.
- `data/sources.json`: manifest. Per district: source URL, layer, fields, zone type (`zoned` or `single-campus`), pulled date, tolerance.
- `data/zones/<NCES id>.geojson`: one file per zoned district. `data/outlines.geojson`: district outlines.
- Only the selected district's files are fetched. Leaflet is vendored in `vendor/`.

Run locally with any static server, e.g. `python3 -m http.server`.
