# London City (3904425): decision B (single-campus)
- Evidence: https://www.london.k12.oh.us footer lists London Elementary School, London Middle School, London High School, London Preschool. Some aggregator sites claim two elementaries; the district site and NCES show one.
- Grades/building list: NCES CCD 2022-23 via the Urban Institute Education Data API (https://educationdata.urban.org/api/v1/schools/ccd/directory/2022/?leaid=3904425). The district site was checked for the building list only; its static pages do not state grade spans, so confirm grades with the district.
- Buildings (CCD): London Elementary K-5 (380 Elm St), London Middle 6-8, London High 9-12, separate preschool.
- Sources for the entry: TIGERweb outline only (same as grandview-heights/new-albany). No zones file.
- Caveats: grade spans come from NCES, not the district page. 
- Neighbors in the entry were computed from outline adjacency (shared vertices within ~40 m); the lead may prune.
- Cases: london.cases.json, plain cases, verified:false (TIGERweb point query agrees).
- README Notes string: No internal zones; one school per grade band
