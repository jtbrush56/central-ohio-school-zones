// Markdown summary and before/after SVG for the boundary check.
import { toPolygons, makeProjection, meanLat } from './geo.js';

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const km2 = m2 => (m2 / 1e6).toFixed(3);
const sign = n => (n > 0 ? '+' : n < 0 ? '-' : '');
const PALETTE = ['#4e79a7', '#f28e2b', '#59a14f', '#b07aa1', '#76b7b2', '#edc948', '#9c755f', '#bab0ac', '#af7aa1', '#8cd17d'];

/** Per-zone table row text. */
function row(z) {
  const props = z.props.map(p => `${p.field}: "${p.old}" -> "${p.new}"`).join('; ');
  if (z.status === 'added') return `| ${z.label} | added | - | ${km2(z.newArea)} | - | - | |`;
  if (z.status === 'removed') return `| ${z.label} | removed | ${km2(z.oldArea)} | - | - | - | |`;
  const dm2 = z.newArea - z.oldArea;
  return `| ${z.label} | ${z.geometryChanged ? 'changed' : 'attributes'} | ${km2(z.oldArea)} | ${km2(z.newArea)} | ${sign(dm2)}${km2(Math.abs(dm2))} km² (${sign(z.deltaPct)}${Math.abs(z.deltaPct).toFixed(2)}%) | ${Math.round(z.symdiff).toLocaleString('en-US')} m² (${z.symdiffPct.toFixed(2)}%) | ${esc(props)} |`;
}

/**
 * Markdown report. `units`: [{key, name, status: ok|changed|broken, error, comparison, image}].
 * `image` is a path or URL placed in an image link, when set.
 */
export function renderMarkdown(units, { date, thresholds, imageBase = '', checked = units.length } = {}) {
  const changed = units.filter(u => u.status === 'changed');
  const broken = units.filter(u => u.status === 'broken');
  const ok = units.filter(u => u.status === 'ok');
  const out = [`# Boundary check ${date || ''}`.trim(), ''];
  out.push(`${checked} source(s) checked: **${changed.length} changed**, **${broken.length} broken**, ${ok.length} unchanged.`, '');
  if (thresholds) {
    out.push(`A zone counts as changed when its area moves by more than ${thresholds.area_change_pct}% or the area in only one version (symmetric difference) exceeds ${thresholds.symdiff_pct}% of the zone, in both cases by at least ${thresholds.min_area_m2} m². Smaller differences are treated as simplification noise.`, '');
  }
  if (broken.length) {
    out.push('## Broken sources', '', '| Source | Problem |', '| --- | --- |');
    for (const u of broken) out.push(`| ${esc(u.name)} (\`${u.key}\`) | ${esc(u.error).replace(/\n/g, ' ')} |`);
    out.push('');
  }
  for (const u of changed) {
    const c = u.comparison.counts;
    out.push(`## ${u.name} (\`${u.key}\`)`, '', `${c.added} added, ${c.removed} removed, ${c.changed} changed, ${c.same} unchanged.`, '');
    out.push('| Zone | Change | Old km² | New km² | Area change | Symmetric difference | Attributes |', '| --- | --- | ---: | ---: | ---: | ---: | --- |');
    for (const z of u.comparison.zones.filter(z => z.status !== 'same')) out.push(row(z));
    out.push('');
    if (u.image) out.push(`![Before and after: ${esc(u.name)}](${imageBase}${u.image}${imageBase.startsWith('http') ? '?raw=true' : ''})`, '');
  }
  if (!changed.length && !broken.length) out.push('No boundary changes.', '');
  return out.join('\n');
}

const ringPath = (ring, tf) => ring.map((p, i) => { const [x, y] = tf(p); return `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`; }).join('') + 'Z';
const polysPath = (polys, tf) => polys.map(poly => poly.map(r => ringPath(r, tf)).join('')).join('');

/**
 * Before/after SVG: two panels on the same extent. The right panel also shades, in red, the area
 * that differs (symmetric difference of every changed zone) and outlines added zones.
 */
export function renderBeforeAfterSvg(oldFC, newFC, comparison, { title = '', panel = 520 } = {}) {
  const feats = [...(oldFC?.features || []), ...(newFC?.features || [])];
  const proj = makeProjection(meanLat(feats.flatMap(f => toPolygons(f.geometry))));
  const pj = f => toPolygons(f.geometry).map(poly => poly.map(ring => ring.map(proj.forward)));
  const all = feats.flatMap(pj).flatMap(poly => poly[0]);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of all) { if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; }
  const pad = 12, head = 34;
  const scale = (panel - 2 * pad) / Math.max(x1 - x0, y1 - y0, 1);
  const h = Math.round((y1 - y0) * scale + 2 * pad);
  const tf = ([x, y]) => [pad + (x - x0) * scale, pad + (y1 - y) * scale];
  const keys = [...new Set(feats.map(f => `${f.properties.level}|${f.properties.school || f.properties.district_id}`))].sort();
  const color = f => PALETTE[keys.indexOf(`${f.properties.level}|${f.properties.school || f.properties.district_id}`) % PALETTE.length];
  const addedKeys = new Set(comparison.zones.filter(z => z.status === 'added').map(z => z.key));
  const layer = (fc, mark) => (fc?.features || []).map(f => {
    const added = mark && addedKeys.has(`${f.properties.level}|${f.properties.school}`) || mark && addedKeys.has(f.properties.district_id);
    return `<path d="${polysPath(pj(f), tf)}" fill="${color(f)}" fill-opacity="0.35" stroke="${added ? '#c00' : color(f)}" stroke-width="${added ? 2 : 1}" fill-rule="evenodd"><title>${esc(f.properties.school || f.properties.name || '')}</title></path>`;
  }).join('\n');
  const diff = comparison.zones.filter(z => z.diff && z.geometryChanged).flatMap(z => z.diff);
  const diffPath = diff.length ? `<path d="${polysPath(diff, tf)}" fill="#d00" fill-opacity="0.75" stroke="#900" stroke-width="0.5" fill-rule="evenodd"/>` : '';
  const W = panel * 2 + 10, H = h + head;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="sans-serif">
<rect width="${W}" height="${H}" fill="#fff"/>
<text x="8" y="22" font-size="15" font-weight="bold" fill="#222">${esc(title)}: before (left) and after (right); red = changed area</text>
<g transform="translate(0 ${head})"><rect width="${panel}" height="${h}" fill="#f6f6f6" stroke="#ccc"/>
${layer(oldFC, false)}</g>
<g transform="translate(${panel + 10} ${head})"><rect width="${panel}" height="${h}" fill="#f6f6f6" stroke="#ccc"/>
${layer(newFC, true)}
${diffPath}</g>
</svg>
`;
}
