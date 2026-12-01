// Local lookup server on http://localhost:8787/api/v1/lookup, reading ./api/v1 from disk. Real geocoding (needs network).
//   node lookup/dev-server.js        (PORT=... to change the port)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHandler } from './handler.js';
import { geocode } from './geocode.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'api', 'v1');
const loadJSON = async p => JSON.parse(await readFile(join(root, p), 'utf8'));
const handle = createHandler({ loadJSON, geocode });
const port = Number(process.env.PORT) || 8787;

createServer(async (req, res) => {
  const r = await handle(new Request(`http://localhost:${port}${req.url}`, { method: req.method }));
  res.writeHead(r.status, Object.fromEntries(r.headers));
  res.end(req.method === 'HEAD' ? undefined : await r.text());
}).listen(port, () => console.log(`lookup on http://localhost:${port}/api/v1/lookup?lat=40.1266&lng=-82.8729`));
