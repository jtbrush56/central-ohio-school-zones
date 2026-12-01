# Jefferson Local (3904825): decision B (single-campus)
- Evidence: https://www.west-jefferson.k12.oh.us home page (Apptegy) mentions Norwood Elementary; schools menu is JS-rendered, so the full list rests on NCES (Norwood ES, West Jefferson MS and HS).
- Grades/building list: NCES CCD 2022-23 via the Urban Institute Education Data API (https://educationdata.urban.org/api/v1/schools/ccd/directory/2022/?leaid=3904825). The district site was checked for the building list only; its static pages do not state grade spans, so confirm grades with the district.
- Buildings (CCD): Norwood Elementary K-5, West Jefferson Middle 6-8, West Jefferson High 9-12.
- Sources for the entry: TIGERweb outline only (same as grandview-heights/new-albany). No zones file.
- Caveats: grade spans come from NCES, not the district page. Weaker district-site support than the others: schools menu did not render in static HTML.
- Neighbors in the entry were computed from outline adjacency (shared vertices within ~40 m); the lead may prune.
- Cases: jefferson.cases.json, plain cases, verified:false (TIGERweb point query agrees).
- README Notes string: No internal zones; one school per grade band
