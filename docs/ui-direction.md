# UI direction (issue #58)

Phone first. Three directions were weighed; #1 was chosen and built (#59, #57).

| | Direction | Verdict |
|---|---|---|
| 1 | **Restyled Leaflet** + search-first bottom sheet over a full-screen map | **Chosen** |
| 2 | MapLibre GL with vector tiles | Rejected for now: needs a build/tile host, heavier offline cache, no gain for polygon-only data |
| 3 | Leaflet, side panel kept on phones (map 55% / list below) | Rejected: map shrinks as controls open |

## Decisions
- **Library:** stay on Leaflet (vendored, no build step, easy to cache offline).
- **Layout:** phone = full-screen map + bottom sheet with three snap heights (peek: title and address search; half; full). Dragging the handle, tapping it, or focusing a text field changes height; the map is re-fitted so zones never hide behind the sheet. Desktop = 360px left panel.
- **Color:** hue says the level (HS warm, MS blue/violet, ES green, K-8 amber); within a level, hue and lightness step by the golden ratio so neighbors differ at 100+ schools. Fill is light and outlines carry the color.
- **Shareable result:** after a lookup the URL gains `?q=<address>&ll=<lat,lng>`; opening it restores the answer without a geocoder call. A Share button uses the native share sheet or copies the link.
- **Freshness badge:** "Boundaries checked <Mon YYYY>" from `last_checked` in `data/sources.json`.
- **School pins and labels:** deferred. The data has no school coordinates yet; labels remain hover tooltips (hidden on touch). Pins need a geocoded school-address pass; track as a follow-up.
