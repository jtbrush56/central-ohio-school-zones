# Newark City (3904445): decision C, no usable data

- District has 7 elementaries (Ben Franklin, Carson, Cherry Valley, Hillview, John Clem, Legend, McGuffey) and 3 middle schools (Heritage, Liberty, Wilson), so real zones exist.
- Source page: https://www.newarkcityschools.org/enrollment/attendance-boundary-maps. Only PDFs:
  - Elementary map https://resources.finalsite.net/images/v1724263874/newarkcityk12ohus/z5hvprmwgj4g3t97q9xf/ElementaryAttendanceMap.pdf (single page CAD-style map, colored polygons, no georeference; uploaded Aug 2024)
  - Middle school map https://resources.finalsite.net/images/v1724263943/newarkcityk12ohus/zly5rwccb8s26sjmivtx/MiddleSchoolAttendanceMap.pdf (same format)
  - Attendance by street https://resources.finalsite.net/images/v1785778938/newarkcityk12ohus/us7uzu1wdadoadpxqxu9/AttendancebyStreet.pdf (scanned images, no text layer; newest, uploaded 2026)
- No ArcGIS layer or locator found (arcgis.com searches; no embed on the page). Would need manual tracing of the PDF against a street basemap: not done, nothing invented.
- Left outline-only. Cases: out/newark.cases.json (2 plain outline cases, verified:false).
- Human decision: trace the maps (maybe ask the district for GIS/shapefile), or leave as is.
