// Writes the static API under api/ (api/v1/*, api/openapi.json, api/swagger-ui/*) from the committed data.
//   node scripts/build-api.js           write files, remove stale api/v1 files
//   node scripts/build-api.js --check   write nothing; exit 1 if the committed files differ
// Run via `make data` / `make check-data`. Needs `npm ci` (swagger-ui-dist is copied from node_modules).
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, statSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildApi } from './lib/api.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const SWAGGER = ['swagger-ui.css', 'swagger-ui-bundle.js', 'LICENSE', 'NOTICE'];

const walk = dir => !existsSync(join(root, dir)) ? [] : readdirSync(join(root, dir)).sort().flatMap(n => {
  const p = `${dir}/${n}`;
  return statSync(join(root, p)).isDirectory() ? walk(p) : [p];
});

export async function allFiles() {
  const files = await buildApi(root);
  const pkg = join(root, 'node_modules/swagger-ui-dist');
  if (!existsSync(pkg)) throw new Error('swagger-ui-dist not installed; run npm ci');
  for (const f of SWAGGER) files.set(`api/swagger-ui/${f}`, readFileSync(join(pkg, f)));
  return files;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes('--check');
  const files = await allFiles();
  const problems = [];
  for (const [p, body] of files) {
    const cur = existsSync(join(root, p)) ? readFileSync(join(root, p)) : null;
    if (!cur || !cur.equals(Buffer.from(body))) problems.push(p);
    if (!check && (!cur || !cur.equals(Buffer.from(body)))) {
      mkdirSync(dirname(join(root, p)), { recursive: true });
      writeFileSync(join(root, p), body);
    }
  }
  // Generated trees only: api/v1 and api/swagger-ui. api/index.html is hand-written.
  const stale = [...walk('api/v1'), ...walk('api/swagger-ui')].filter(p => !files.has(p));
  if (!check) for (const p of stale) rmSync(join(root, p));
  if (check) {
    for (const p of [...problems, ...stale]) console.error(`api: ${stale.includes(p) ? 'stale' : 'out of date'}: ${p}`);
    if (problems.length || stale.length) { console.error('Run `make data` (or node scripts/build-api.js) and commit the result.'); process.exit(1); }
    console.log(`api: ${files.size} files up to date`);
  } else {
    console.log(`api: ${files.size} files, ${problems.length} written, ${stale.length} removed`);
  }
}
