#!/usr/bin/env node
// Quarterly boundary check: re-pull every source in data/sources.json, compare the geometry with
// the committed files, and report what moved or broke. Nothing is written unless --apply is given.
//
//   node scripts/check-updates.js [options]
//     --only <id|outlines>     check one job (repeatable)
//     --apply                  write changed data files and update `pulled` / `last_checked` in the manifest
//     --report-dir <dir>       where before/after SVGs and summary.md go when something changed
//     --image-base <url>       prefix for image links in the markdown (a GitHub blob URL gets ?raw=true)
//     --pr-body <file>         write the markdown summary (changes + broken) here
//     --issue-body <file>      write the markdown for broken sources here
//     --result-json <file>     machine-readable result: {changed: [...], broken: [...], date}
//     --date YYYY-MM-DD        date written to the manifest (default: today, UTC)
//     --area-pct N --symdiff-pct N --min-area-m2 N    override the thresholds (also under "check" in the manifest)
//
// Exit code 0 even when changes or broken sources are found (the workflow reads --result-json);
// 1 only for a script error such as an unreadable manifest.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { root, makeJobs, serialize } from './build-data.js';
import { compareCollections, DEFAULT_THRESHOLDS, outlineKey, outlineLabel } from './lib/compare.js';
import { renderMarkdown, renderBeforeAfterSvg } from './lib/report.js';

const EMPTY = { type: 'FeatureCollection', features: [] };

/**
 * Run every job and compare against the committed text returned by readCommitted(file).
 * A job that throws (HTTP error, missing layer, schema change, validation failure, unreadable
 * committed file) makes that unit `broken`; the other units are still checked.
 * Returns units: {key, name, file, status: ok|changed|broken, error, comparison, oldFC, newFC, freshText}
 */
export async function runChecks({ jobs, readCommitted, thresholds, log = () => {} }) {
  const units = [];
  for (const job of jobs) {
    const isOutlines = job.key === 'outlines';
    const unit = { key: job.key, name: isOutlines ? 'District outlines' : job.district?.name || job.key, file: job.file, isOutlines };
    try {
      const newFC = await job.run();
      const oldText = await readCommitted(job.file);
      const oldFC = oldText == null ? EMPTY : JSON.parse(oldText);
      const comparison = compareCollections(oldFC, newFC, {
        thresholds, ...(isOutlines ? { keyOf: outlineKey, labelOf: outlineLabel } : {}),
      });
      Object.assign(unit, { status: comparison.changed ? 'changed' : 'ok', comparison, oldFC, newFC, freshText: serialize(newFC) });
    } catch (e) {
      Object.assign(unit, { status: 'broken', error: e.message || String(e) });
    }
    log(`${unit.status.padEnd(7)} ${unit.name}${unit.error ? `: ${unit.error.split('\n')[0]}` : ''}`);
    units.push(unit);
  }
  return units;
}

/**
 * Which manifest sections get which dates. Section ids: a district id, or "outlines".
 * last_checked: every successfully checked source. pulled: only sources whose data changed.
 * Single-campus districts have no zones file; their source is the outline, so they follow it.
 */
export function manifestUpdates(units, manifest, date) {
  const updates = [];
  for (const u of units) {
    if (u.status === 'broken') continue;
    const changed = u.status === 'changed';
    updates.push({ section: u.key, last_checked: date, ...(changed ? { pulled: date } : {}) });
    if (u.isOutlines) {
      for (const d of manifest.districts.filter(d => d.zone_type !== 'zoned')) {
        const z = u.comparison.zones.find(z => z.key === d.id);
        updates.push({ section: d.id, last_checked: date, ...(z && z.status !== 'same' ? { pulled: date } : {}) });
      }
    }
  }
  return updates;
}

/**
 * Edit `pulled` / `last_checked` for one section of the hand-formatted manifest without
 * reformatting it. A section starts at `"id": "<id>"` (or `"outlines": {`) and runs to the next
 * `"id":`. Inserts `last_checked` after `pulled` when it is absent.
 */
export function setManifestDates(text, { section, pulled, last_checked }) {
  const marker = section === 'outlines' ? /"outlines"\s*:\s*\{/ : new RegExp(`"id"\\s*:\\s*"${section}"`);
  const m = marker.exec(text);
  if (!m) throw new Error(`manifest has no section "${section}"`);
  const next = /"id"\s*:/g;
  next.lastIndex = m.index + m[0].length;
  const end = (section === 'outlines' ? null : next.exec(text))?.index ?? text.length;
  let body = text.slice(m.index, end);
  const set = (key, value) => {
    const re = new RegExp(`("${key}"\\s*:\\s*)"[^"]*"`);
    if (re.test(body)) { body = body.replace(re, `$1"${value}"`); return true; }
    return false;
  };
  if (pulled) set('pulled', pulled);
  if (last_checked && !set('last_checked', last_checked)) {
    const p = /^([ \t]*)"pulled"\s*:\s*"[^"]*",?[ \t]*$/m.exec(body);
    if (!p) throw new Error(`manifest section "${section}" has no "pulled" to place last_checked after`);
    const comma = p[0].trimEnd().endsWith(',');
    body = body.replace(p[0], `${comma ? p[0] : `${p[0].trimEnd()},`}\n${p[1]}"last_checked": "${last_checked}"${comma ? ',' : ''}`);
  }
  return text.slice(0, m.index) + body + text.slice(end);
}

const argVal = (args, name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };

async function main() {
  const args = process.argv.slice(2);
  const only = args.flatMap((a, i) => (a === '--only' ? [args[i + 1]] : []));
  const date = argVal(args, '--date') || new Date().toISOString().slice(0, 10);
  const manifestPath = join(root, 'data/sources.json');
  const manifestText = await readFile(manifestPath, 'utf8');
  const manifest = JSON.parse(manifestText);
  const thresholds = { ...DEFAULT_THRESHOLDS, ...manifest.check };
  for (const [flag, key] of [['--area-pct', 'area_change_pct'], ['--symdiff-pct', 'symdiff_pct'], ['--min-area-m2', 'min_area_m2']]) {
    const v = argVal(args, flag);
    if (v !== undefined) thresholds[key] = Number(v);
  }
  let jobs = makeJobs(manifest);
  if (only.length) jobs = jobs.filter(j => only.includes(j.key));
  if (!jobs.length) throw new Error('--only matched nothing');

  const units = await runChecks({
    jobs, thresholds, log: console.log,
    readCommitted: file => readFile(join(root, file), 'utf8').catch(() => null),
  });
  const changed = units.filter(u => u.status === 'changed');
  const broken = units.filter(u => u.status === 'broken');

  const reportDir = resolve(argVal(args, '--report-dir') || join(root, 'reports/boundary-check', date));
  const imageBase = argVal(args, '--image-base') || '';
  for (const u of changed) {
    u.image = `${u.key}-before-after.svg`;
    if (!args.includes('--no-images')) {
      await mkdir(reportDir, { recursive: true });
      await writeFile(join(reportDir, u.image), renderBeforeAfterSvg(u.oldFC, u.newFC, u.comparison, { title: u.name }));
    }
  }
  const mdOpts = { date, thresholds, imageBase, checked: units.length };
  const markdown = renderMarkdown(units, mdOpts);
  if (changed.length) {
    await writeFile(join(reportDir, 'summary.md'), renderMarkdown(units, { ...mdOpts, imageBase: '' }));
  }
  const prBody = argVal(args, '--pr-body');
  if (prBody) await writeFile(prBody, markdown);
  const issueBody = argVal(args, '--issue-body');
  if (issueBody) await writeFile(issueBody, renderMarkdown(broken, { ...mdOpts, checked: broken.length }));
  const resultJson = argVal(args, '--result-json');
  if (resultJson) {
    await writeFile(resultJson, JSON.stringify({
      date, reportDir, changed: changed.map(u => u.key), broken: broken.map(u => ({ key: u.key, name: u.name, error: u.error })),
    }, null, 2) + '\n');
  }

  if (args.includes('--apply')) {
    for (const u of changed) await writeFile(join(root, u.file), u.freshText);
    let text = manifestText;
    for (const upd of manifestUpdates(units, manifest, date)) text = setManifestDates(text, upd);
    await writeFile(manifestPath, text);
  }
  console.log(`\n${units.length} checked: ${changed.length} changed, ${broken.length} broken, ${units.length - changed.length - broken.length} unchanged.`);
  if (!prBody) console.log(`\n${markdown}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(e => { console.error(`CHECK FAILED: ${e.stack || e}`); process.exit(1); });
}
