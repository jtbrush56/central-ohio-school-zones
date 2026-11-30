// ArcGIS REST client (MapServer / FeatureServer layers, including Census TIGERweb).
// `fetchImpl` is injectable so tests can run offline.

const sleep = ms => new Promise(r => setTimeout(r, ms));

export async function getJSON(url, { fetchImpl = fetch, retries = 3, timeoutMs = 90000, body } = {}) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetchImpl(url, {
        method: body ? 'POST' : 'GET',
        headers: body ? { 'content-type': 'application/x-www-form-urlencoded' } : undefined,
        body,
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`);
      const json = await res.json();
      // ArcGIS reports many failures as HTTP 200 with an error object.
      if (json && json.error) throw new Error(`ArcGIS error ${json.error.code}: ${json.error.message} ${(json.error.details || []).join('; ')}`);
      return json;
    } catch (e) {
      lastErr = e;
      if (attempt < retries) await sleep(1000 * 2 ** attempt);
    }
  }
  throw new Error(`request failed after ${retries + 1} attempts: ${url.split('?')[0]}: ${lastErr.message}`);
}

/** Layer metadata: field names, OID field, page limit. */
export async function fetchLayerInfo(serviceUrl, opts) {
  const info = await getJSON(`${serviceUrl}?f=json`, opts);
  if (!Array.isArray(info.fields)) throw new Error(`layer metadata for ${serviceUrl} has no fields array`);
  return info;
}

const exceeded = j => j.exceededTransferLimit === true || (j.properties && j.properties.exceededTransferLimit === true);

/**
 * Fetch every feature of a layer as GeoJSON in WGS84, paging with resultOffset until the server
 * stops reporting exceededTransferLimit. Results are ordered by `orderBy` so paging is stable.
 */
export async function fetchAllFeatures(serviceUrl, { where = '1=1', outFields = '*', orderBy, pageSize = 1000, ...opts } = {}) {
  const features = [];
  for (let offset = 0, page = 0; ; page++) {
    const params = new URLSearchParams({
      where, outFields, returnGeometry: 'true', outSR: '4326', f: 'geojson',
      geometryPrecision: '7', resultOffset: String(offset), resultRecordCount: String(pageSize),
    });
    if (orderBy) params.set('orderByFields', orderBy);
    // POST keeps long WHERE clauses (many district ids) out of the URL.
    const json = await getJSON(`${serviceUrl}/query`, { ...opts, body: params.toString() });
    if (json.type !== 'FeatureCollection' || !Array.isArray(json.features)) {
      throw new Error(`unexpected response shape from ${serviceUrl}/query (no GeoJSON FeatureCollection)`);
    }
    features.push(...json.features);
    // Some servers omit the flag in GeoJSON mode, so a full page also means "ask for more".
    if (json.features.length === 0 || !(exceeded(json) || json.features.length >= pageSize)) break;
    offset += json.features.length;
    if (page > 1000) throw new Error('paging did not terminate');
  }
  return features;
}
