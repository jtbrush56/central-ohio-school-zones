/* Address geocoding: US Census geocoder first, OpenStreetMap Nominatim as fallback.
   window.geocodeAddress(q) -> Promise<{lat, lng, label, source} | null>
   Resolves null when no service finds a match; rejects only if every service failed.
   The Census API sends no CORS headers, so it is called with JSONP (a script tag);
   Nominatim is called with fetch. */
(function(){
  const TIMEOUT_MS = 8000;
  let seq = 0;

  function census(q){
    return new Promise((resolve, reject) => {
      const cb = '_censusGeo' + (++seq) + '_' + Date.now();
      const s = document.createElement('script');
      let timer;
      const done = (fn, v) => { clearTimeout(timer); delete window[cb]; s.remove(); fn(v); };
      window[cb] = j => {
        const m = j && j.result && j.result.addressMatches;
        if(!m || !m.length) return done(resolve, null);
        const best = m[0]; // Census lists the best match first
        const lng = Number(best.coordinates.x), lat = Number(best.coordinates.y);
        if(!isFinite(lat) || !isFinite(lng)) return done(resolve, null);
        done(resolve, {lat, lng, label: best.matchedAddress, source: 'Census'});
      };
      s.onerror = () => done(reject, new Error('Census geocoder request failed'));
      timer = setTimeout(() => done(reject, new Error('Census geocoder timed out')), TIMEOUT_MS);
      s.src = 'https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?benchmark=Public_AR_Current&format=jsonp'
        + '&callback=' + cb + '&address=' + encodeURIComponent(q);
      document.head.appendChild(s);
    });
  }

  async function nominatim(q){
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
    try{
      const url = 'https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=us&viewbox=-83.1,40.25,-82.6,39.9&q=' + encodeURIComponent(q);
      const r = await fetch(url, {headers: {'Accept': 'application/json'}, signal: ctl.signal});
      if(!r.ok) throw new Error('Nominatim HTTP ' + r.status);
      const j = await r.json();
      if(!j.length) return null;
      return {lat: parseFloat(j[0].lat), lng: parseFloat(j[0].lon), label: j[0].display_name, source: 'Nominatim'};
    } finally { clearTimeout(timer); }
  }

  window.geocodeAddress = async function(q){
    q = String(q || '').trim();
    if(!q) return null;
    const full = /\b(oh|ohio)\b/i.test(q) ? q : q + ', OH';
    let hit = null, censusFailed = false;
    try{ hit = await census(full); }catch(e){ censusFailed = true; }
    if(hit) return hit;
    try{ return await nominatim(full); }
    catch(e){ if(censusFailed) throw e; return null; } // both services failed -> caller shows the error
  };
})();
