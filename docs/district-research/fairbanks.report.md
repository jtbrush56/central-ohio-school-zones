# Fairbanks Local (3905032): decision B (single-campus)
- Evidence: https://www.fairbanks.k12.oh.us lists Fairbanks Elementary, Middle and High School and talks of "our campus" (State Route 38, Milford Center); it has a "District Boundaries" page that I did not open (likely the district outline).
- Grades/building list: NCES CCD 2022-23 via the Urban Institute Education Data API (https://educationdata.urban.org/api/v1/schools/ccd/directory/2022/?leaid=3905032). The district site was checked for the building list only; its static pages do not state grade spans, so confirm grades with the district.
- Buildings (CCD): Elementary K-5, Middle 6-8, High 9-12.
- Sources for the entry: TIGERweb outline only (same as grandview-heights/new-albany). No zones file.
- Caveats: grade spans come from NCES, not the district page. 
- Neighbors in the entry were computed from outline adjacency (shared vertices within ~40 m); the lead may prune.
- Cases: fairbanks.cases.json, plain cases, verified:false (TIGERweb point query agrees).
- README Notes string: No internal zones; one school per grade band on one campus
