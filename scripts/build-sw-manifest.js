// Writes sw-assets.json: the precache list for sw.js plus a content hash used as the cache version.
// Run via `make data` (or `node scripts/build-sw-manifest.js`) after any change to a cached file.
import { readFileSync, readdirSync, existsSync, writeFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const walk = dir => !existsSync(join(root, dir)) ? [] : readdirSync(join(root, dir)).sort().flatMap(n => {
  const p = `${dir}/${n}`;
  return statSync(join(root, p)).isDirectory() ? walk(p) : [p];
});

const files = [
  'index.html', 'app.js', 'style.css', 'geocode.js', 'install.js', 'install.css',
  'manifest.webmanifest', ...walk('vendor'), ...walk('icons'),
  'data/sources.json', 'data/outlines.geojson', ...walk('data/zones'),
].filter(f => existsSync(join(root, f)));

const hash = createHash('sha256');
for (const f of files) hash.update(f).update(readFileSync(join(root, f)));
const manifest = { version: hash.digest('hex').slice(0, 12), files: ['./', ...files] };
writeFileSync(join(root, 'sw-assets.json'), JSON.stringify(manifest, null, 1) + '\n');
console.log(`sw-assets.json: ${files.length} files, version ${manifest.version}`);
