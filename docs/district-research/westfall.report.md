# Westfall Local (3904910): decision B (single-campus)
- Evidence: https://www.westfallschools.com lists Westfall High School, Middle School, Elementary School and Preschool only.
- Grades/building list: NCES CCD 2022-23 via the Urban Institute Education Data API (https://educationdata.urban.org/api/v1/schools/ccd/directory/2022/?leaid=3904910). The district site was checked for the building list only; its static pages do not state grade spans, so confirm grades with the district.
- Buildings (CCD): Elementary PK-5, Middle 6-8, High 9-12, all near Williamsport.
- Sources for the entry: TIGERweb outline only (same as grandview-heights/new-albany). No zones file.
- Caveats: grade spans come from NCES, not the district page. 
- Neighbors in the entry were computed from outline adjacency (shared vertices within ~40 m); the lead may prune.
- Cases: westfall.cases.json, plain cases, verified:false (TIGERweb point query agrees).
- README Notes string: No internal zones; one school per grade band
