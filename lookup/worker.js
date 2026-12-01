// Cloudflare Worker entry. Boundary data is read from the static API on the live site (env.DATA_BASE) and
// cached in memory, so a data update needs no redeploy of this Worker. Deploy: see README ("Lookup service").
import { createHandler } from './handler.js';
import { geocode } from './geocode.js';

const TTL_MS = 60 * 60 * 1000;
const cache = new Map(); // url -> { at, promise }

export default {
  fetch(request, env) {
    const base = (env.DATA_BASE || 'https://www.centralohioschooldistrictmap.com').replace(/\/$/, '');
    const loadJSON = path => {
      const url = `${base}/api/v1/${path}`, hit = cache.get(url);
      if (hit && Date.now() - hit.at < TTL_MS) return hit.promise;
      const promise = fetch(url, { cf: { cacheTtl: 3600, cacheEverything: true } })
        .then(r => r.ok ? r.json() : Promise.reject(new Error(`${url}: HTTP ${r.status}`)));
      cache.set(url, { at: Date.now(), promise });
      promise.catch(() => cache.delete(url)); // never keep a failure
      return promise;
    };
    return createHandler({ loadJSON, geocode })(request);
  },
};
