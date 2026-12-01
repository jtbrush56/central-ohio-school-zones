# North Union Local (3905033): decision B (single-campus)
- Evidence: https://www.n-union.k12.oh.us lists Elementary School, Middle School, High School only (Richwood).
- Grades/building list: NCES CCD 2022-23 via the Urban Institute Education Data API (https://educationdata.urban.org/api/v1/schools/ccd/directory/2022/?leaid=3905033). The district site was checked for the building list only; its static pages do not state grade spans, so confirm grades with the district.
- Buildings (CCD): Elementary PK-5 (420 Grove St), Middle 6-8 (12555 Mulvane Rd), High 9-12 (401 N Franklin St).
- Sources for the entry: TIGERweb outline only (same as grandview-heights/new-albany). No zones file.
- Caveats: grade spans come from NCES, not the district page. 
- Neighbors in the entry were computed from outline adjacency (shared vertices within ~40 m); the lead may prune.
- Cases: north-union.cases.json, plain cases, verified:false (TIGERweb point query agrees).
- README Notes string: No internal zones; one school per grade band
