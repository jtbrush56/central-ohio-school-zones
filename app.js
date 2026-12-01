(async () => {
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const $ = id => document.getElementById(id);
const getJSON = async u => { const r = await fetch(u); if(!r.ok) throw new Error(u+' '+r.status); return r.json(); };

// Level is told by line style (HS solid, MS dashed, ES dotted, ...), not color, so color is free
// to separate zones from each other. Colors come from one categorical palette and are assigned
// greedily so zones whose bounds touch avoid sharing a color.
const LEVELS = [
  {t:'HS', label:'HS',  name:'High schools',       on:true,  weight:4,   dash:null,       bs:'solid', hatch:null},
  {t:'MS', label:'MS',  name:'Middle schools',     on:false, weight:3,   dash:'10 6',     bs:'dashed', hatch:'slash'},
  {t:'IN', label:'IN',  name:'Intermediate (grades 3-6)', on:false, weight:3, dash:'16 5 3 5', bs:'dashed', hatch:'back'},
  {t:'ES', label:'ES',  name:'Elementary schools', on:false, weight:3,   dash:'1 6',      bs:'dotted', hatch:'dots'},
  {t:'PR', label:'PR',  name:'Primary (grades K-2)', on:false, weight:3, dash:'1 6',      bs:'dotted', hatch:'horiz'},
  {t:'K8', label:'K-8', name:'K-8 schools',        on:false, weight:3,   dash:'14 5 2 5', bs:'double', hatch:'cross'}
];
const PALETTE = ['#e6194b','#3cb44b','#4363d8','#f58231','#911eb4','#00a0b0','#b8a100','#f032e6','#7a5230','#5c7c0e','#808000','#000075'];
// Hatched fill is a second level cue: SVG <pattern> per (hatch, color), mirrored in CSS for sidebar swatches.
const HATCH_SVG = {
  slash:'<path d="M-2,2L2,-2M0,8L8,0M6,10L10,6"/>',
  back:'<path d="M-2,6L2,10M0,0L8,8M6,-2L10,2"/>',
  dots:'<circle cx="4" cy="4" r="1.5" stroke="none" fill="COLOR"/>',
  horiz:'<path d="M0,4H8"/>',
  cross:'<path d="M0,4H8M4,0V8"/>'
};
const HATCH_CSS = {
  slash:'repeating-linear-gradient(45deg,var(--c) 0 2px,transparent 2px 5px)',
  back:'repeating-linear-gradient(-45deg,var(--c) 0 2px,transparent 2px 5px)',
  dots:'radial-gradient(var(--c) 1.4px,transparent 1.8px) 0 0/5px 5px',
  horiz:'repeating-linear-gradient(0deg,var(--c) 0 2px,transparent 2px 5px)',
  cross:'repeating-linear-gradient(0deg,var(--c) 0 1.5px,transparent 1.5px 5px),repeating-linear-gradient(90deg,var(--c) 0 1.5px,transparent 1.5px 5px)'
};
const patternSVG = (id, hatch, color) => '<pattern id="'+id+'" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="'+color+'" fill-opacity=".08"/><g stroke="'+color+'" stroke-width="1.4" fill="none">'+HATCH_SVG[hatch].replace(/COLOR/g,color)+'</g></pattern>';
let hatchDefs = null; const hatchSeen = new Set();
function hatchFill(hatch, color){
  if(!hatch) return null;
  if(!hatchDefs){
    const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('width','0'); svg.setAttribute('height','0'); svg.style.cssText = 'position:absolute;pointer-events:none'; svg.setAttribute('aria-hidden','true');
    hatchDefs = document.createElementNS('http://www.w3.org/2000/svg','defs'); svg.appendChild(hatchDefs); document.body.appendChild(svg);
  }
  const id = 'h-'+hatch+'-'+color.slice(1);
  if(!hatchSeen.has(id)){ hatchSeen.add(id); const t = document.createElementNS('http://www.w3.org/2000/svg','g'); t.innerHTML = patternSVG(id, hatch, color); hatchDefs.appendChild(t.firstChild); }
  return 'url(#'+id+')';
}
function pickColor(bounds, placed){
  const used = new Map();
  for(const p of placed) if(bounds.pad(0.02).intersects(p.bounds)) used.set(p.color, (used.get(p.color)||0)+1);
  const counts = PALETTE.map(c => [c, used.get(c)||0]);
  const min = Math.min(...counts.map(c => c[1]));
  return counts.find(c => c[1] === min)[0];  // first unused, else the one touching fewest neighbors
}
const NEIGHBOR_COLORS = ['#c1121f','#2a9d3a','#7b2cbf','#e76f51','#118ab2','#9c6644','#5c7c0e','#ef476f'];

const manifest = await getJSON('data/sources.json');
const params = new URLSearchParams(location.search);
// No ?d= (or an unknown one) shows the whole region: every outline, no zones.
const dist = manifest.districts.find(d => d.slug === params.get('d')) || null;
const region = !dist;
const byId = id => manifest.districts.find(d => d.id === id);

// ---- chrome
const zoned = !region && dist.zone_type === 'zoned';
const srcInfo = region ? manifest.outlines : dist;
document.title = region ? 'Central Ohio school districts' : dist.short + (zoned ? ' school zones' : ' school district');
$('titleText').textContent = region ? 'Central Ohio districts' : dist.short + (zoned ? ' school zones' : ' school district');
$('sub').textContent = region
  ? 'All '+manifest.outlines.count+' districts in '+manifest.outlines.counties.join(', ')+' counties. Look up an address to see its district.'
  : zoned
  ? dist.name.replace(/ School District$/, ' Schools') + ' attendance areas. Toggle any school, or look up an address.'
  : dist.short + ' Local and the districts around it. Look up an address to see which district it\'s in.';
if(!region && dist.note){ $('note').innerHTML = dist.note; $('note').hidden = false; }
if(!zoned) $('labelsWrap').hidden = true;
$('src').innerHTML = 'Boundaries: <a href="'+esc(srcInfo.source.url)+'" target="_blank" rel="noopener">'+esc(srcInfo.source.name)+'</a>, layer '+esc(srcInfo.source.layer)
  +', pulled '+esc(srcInfo.pulled)+'. Always confirm placement with the district before enrolling. Address lookup uses the U.S. Census Bureau geocoder, with OpenStreetMap Nominatim as a fallback.';

// ---- map
const map = L.map('map', {zoomControl:false});
L.control.zoom({position:'topright'}).addTo(map);
const bases = {
  osm: L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {maxZoom:19, attribution:'&copy; OpenStreetMap contributors'}),
  light: L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', {maxZoom:20, subdomains:'abcd', attribution:'&copy; OpenStreetMap contributors &copy; CARTO'}),
  sat: L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {maxZoom:19, attribution:'Imagery &copy; Esri'})
};
let base = bases.osm.addTo(map);
$('base').addEventListener('change', e => { map.removeLayer(base); base = bases[e.target.value].addTo(map); base.bringToBack(); });

// ---- bottom sheet (phones) and map padding so nothing hides behind it
const phone = matchMedia('(max-width:760px)');
const side = $('side'), root = document.documentElement;
let snap = 'half';
const heights = () => {
  const peek = $('grab').offsetHeight + $('head').offsetHeight + 4, vh = innerHeight;
  return {peek, half: Math.max(peek + 80, Math.round(vh*0.58)), full: vh - 56};
};
function setSheet(state, px){
  if(!phone.matches){ root.style.setProperty('--sheet-h','0px'); return; }
  const H = heights(); if(state) snap = state;
  root.style.setProperty('--sheet-h', (px ?? H[snap]) + 'px');
}
const sheetPx = () => phone.matches ? (parseFloat(root.style.getPropertyValue('--sheet-h')) || 0) : 0;
const fit = (b, o={}) => map.fitBounds(b, Object.assign({paddingTopLeft:[10,10], paddingBottomRight:[10, 10 + sheetPx()]}, o));
setSheet();
addEventListener('resize', () => setSheet());
new ResizeObserver(() => { if(snap === 'peek') setSheet(); }).observe($('head'));
phone.addEventListener('change', () => setSheet());
{ const g = $('grab'); let y0, h0, moved, id;
  g.addEventListener('pointerdown', e => { y0 = e.clientY; h0 = sheetPx(); moved = false; id = e.pointerId; g.setPointerCapture(id); side.classList.add('drag'); });
  g.addEventListener('pointermove', e => { if(id == null) return; const dy = y0 - e.clientY; if(Math.abs(dy) > 4) moved = true;
    const H = heights(); setSheet(null, Math.min(H.full, Math.max(H.peek, h0 + dy))); });
  const end = e => { if(id == null) return; id = null; side.classList.remove('drag');
    const H = heights(), cur = sheetPx(), order = ['peek','half','full'];
    if(!moved){ setSheet(order[(order.indexOf(snap)+1) % 3]); return; }
    const dy = y0 - e.clientY; // bias toward the direction of the drag
    setSheet(order.reduce((a,b) => Math.abs(H[b] - (cur + dy*0.3)) < Math.abs(H[a] - (cur + dy*0.3)) ? b : a)); };
  g.addEventListener('pointerup', end); g.addEventListener('pointercancel', end);
  g.addEventListener('keydown', e => { const o = ['peek','half','full'], i = o.indexOf(snap);
    if(e.key === 'ArrowUp') setSheet(o[Math.min(2,i+1)]); else if(e.key === 'ArrowDown') setSheet(o[Math.max(0,i-1)]); else if(e.key==='Enter'||e.key===' '){ e.preventDefault(); setSheet(o[(i+1)%3]); } });
  // typing needs room above the keyboard
  for(const id of ['addr','flt']) $(id).addEventListener('focus', () => { if(phone.matches) setSheet('full'); });
}

// GeoJSON helpers
const polys = g => g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
function inside(pt, geom){ // pt = [lat,lng]; even-odd over every ring of every polygon
  const [y,x] = pt; let c = false;
  for(const poly of polys(geom)) for(const r of poly)
    for(let i=0,j=r.length-1;i<r.length;j=i++){
      const [xi,yi]=r[i],[xj,yj]=r[j];
      if(((yi>y)!==(yj>y)) && (x < (xj-xi)*(y-yi)/(yj-yi)+xi)) c=!c;
    }
  return c;
}
const toggle = (e,on) => { if(on){ if(!map.hasLayer(e.layer)) e.layer.addTo(map); } else map.removeLayer(e.layer); };
const setOn = (e,on) => { e.cb.checked = on; toggle(e,on); };
const entries = [], groups = [];
const groupsEl = $('groups');
function group(name, items, build){
  const sec = document.createElement('div'); sec.className = 'grp';
  const head = document.createElement('div'); head.className = 'grp-h';
  head.innerHTML = '<strong>'+esc(name)+'<em></em></strong>'+(items.length>1?'<span><button class="mini" data-act="all" type="button">All</button><button class="mini" data-act="none" type="button">None</button></span>':'');
  sec.appendChild(head);
  const mine = [], g = {sec, mine, name, count: head.querySelector('em')};
  items.forEach((it,i) => { const e = build(it,i, items.length); e.name = e.row.querySelector('.nm').textContent.toLowerCase(); e.vis = true; mine.push(e); entries.push(e); sec.appendChild(e.row); });
  // All / None act on what the current filter shows
  sec.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', () => {
    const on = b.dataset.act === 'all'; mine.forEach(e => e.vis && setOn(e,on));
  }));
  groups.push(g); groupsEl.appendChild(sec);
  return mine;
}
function rowFor(label, color, on, bs, hatch){
  const row = document.createElement('label'); row.className = 'row';
  row.innerHTML = '<input type="checkbox"'+(on?' checked':'')+'><span class="sw" '+(hatch?' data-h':'')+' style="--c:'+color+(bs?';--bs:'+bs:'')+(hatch?';--hatch:'+HATCH_CSS[hatch]:'')+'"></span><span class="nm">'+esc(label)+'</span><button class="zoom" type="button" aria-label="Zoom to '+esc(label)+'">Zoom</button>';
  return row;
}
function zoomTo(e){
  setOn(e,true);
  if(phone.matches) setSheet('peek');
  fit(e.layer.getBounds());
}
function wire(e, on){
  e.cb = e.row.querySelector('input');
  e.cb.addEventListener('change', () => toggle(e, e.cb.checked));
  e.row.querySelector('.zoom').addEventListener('click', ev => { ev.preventDefault(); zoomTo(e); });
  if(on) e.layer.addTo(map);
  return e;
}

// what we can say about a district: a button to its zones if loaded, else say they aren't.
// A lookup in progress rides along in the link so the next page restores the same pin.
let lastQ = null, lastPt = null;
const distHref = d => { const u = new URLSearchParams({d: d.slug}); if(lastQ){ u.set('q', lastQ); u.set('ll', lastPt[0].toFixed(5)+','+lastPt[1].toFixed(5)); } return '?'+u; };
function districtNote(f){
  const d = byId(f.properties.district_id);
  if(!d) return 'Attendance zones aren\'t available for this district yet.';
  if(d.zone_type === 'zoned') return '<a class="btn" href="'+esc(distHref(d))+'">See '+esc(d.short)+' school zones</a>';
  return 'One campus for the whole district. <a class="btn" href="'+esc(distHref(d))+'">View district map</a>';
}

// ---- load only this district's data
// outlines are always loaded: they draw the region/neighbors and name the district for any address
const need = [];
let zonesFC = null, outlinesFC = null;
if(!region && dist.zones_file) need.push(getJSON(dist.zones_file).then(j => zonesFC = j));
need.push(getJSON(manifest.outlines.file).then(j => outlinesFC = j));
await Promise.all(need);
const short = d => (byId(d.properties.district_id)?.short) || d.properties.name.replace(/ (City|Local|Exempted Village) School District$/,'').replace(/ School District$/,'');

let home;
if(zoned){
  const feats = zonesFC.features.slice().sort((a,b) => a.properties.school.localeCompare(b.properties.school));
  for(const lv of LEVELS){
    const list = feats.filter(f => f.properties.level === lv.t);
    if(!list.length) continue;
    const placed = [];
    group(lv.name, list, (f,i) => {
      const p = f.properties;
      const layer = L.geoJSON(f);
      const color = pickColor(layer.getBounds(), placed);
      placed.push({bounds: layer.getBounds(), color});
      layer.setStyle({color, weight: lv.weight, dashArray: lv.dash, lineCap: lv.bs === 'dotted' ? 'round' : 'butt', fillColor:color, fillOpacity:0.18});
      const hf = hatchFill(lv.hatch, color); if(hf) layer.setStyle({fillColor:hf, fillOpacity:1});
      const site = p.school_url ? '<br><a href="'+esc(p.school_url)+'" target="_blank" rel="noopener">School website</a>' : '';
      layer.bindPopup('<b>'+esc(p.school)+'</b><br>'+esc(p.school_address)+site);
      layer.bindTooltip(p.school, {sticky:true, className:'zl'});
      return wire({f, layer, lv, row: rowFor(p.school, color, lv.on, lv.bs, lv.hatch)}, lv.on);
    });
  }
  const all = L.featureGroup(entries.map(e => e.layer));
  fit(all.getBounds());
  // legend: line style per level, only for levels currently drawn on the map
  const legend = L.control({position:'bottomright'});
  legend.onAdd = () => { const d = L.DomUtil.create('div','legend'); d.setAttribute('aria-label','Line style by school level'); return d; };
  legend.addTo(map);
  const drawLegend = () => {
    const shown = LEVELS.filter(lv => entries.some(e => e.lv === lv && map.hasLayer(e.layer)));
    const el = legend.getContainer();
    el.hidden = !shown.length;
    el.innerHTML = shown.map(lv => {
      const d = lv.dash ? ' stroke-dasharray="'+lv.dash+'"' : '';
      const pid = 'lg-'+lv.t;
      const defs = lv.hatch ? '<defs>'+patternSVG(pid, lv.hatch, 'currentColor')+'</defs>' : '';
      const fill = lv.hatch ? 'url(#'+pid+')' : 'currentColor';
      const fo = lv.hatch ? '1' : '.18';
      return '<div><svg width="44" height="16" aria-hidden="true">'+defs+'<rect x="1.5" y="1.5" width="41" height="13" rx="2" fill="'+fill+'" fill-opacity="'+fo+'" stroke="currentColor" stroke-width="'+lv.weight+'"'+d+' stroke-linecap="'+(lv.bs==='dotted'?'round':'butt')+'"/></svg>'+esc(lv.name.replace(/ \(.*\)/,''))+'</div>';
    }).join('');
  };
  map.on('layeradd layerremove', drawLegend); drawLegend();
  $('labels').addEventListener('change', ev => entries.forEach(e => ev.target.checked ? e.layer.bindTooltip(e.f.properties.school,{sticky:true,className:'zl'}) : e.layer.unbindTooltip()));
} else if(region){
  const REGION_COLORS = ['#0b4f8a','#c1121f','#2a9d3a','#7b2cbf','#e76f51','#118ab2','#9c6644','#5c7c0e','#ef476f'];
  const feats = outlinesFC.features.slice().sort((a,b) => short(a).localeCompare(short(b)));
  group('Districts ('+feats.length+')', feats, (f,i) => {
    const color = REGION_COLORS[i % REGION_COLORS.length], d = byId(f.properties.district_id);
    const layer = L.geoJSON(f, {style:{color, weight: d?3:2, fillColor:color, fillOpacity: d?0.2:0.1}});
    layer.bindPopup('<b>'+esc(f.properties.name)+'</b><br>'+districtNote(f));
    layer.bindTooltip(short(f), {sticky:true, className:'zl'});
    return wire({f, layer, row: rowFor(short(f), color, true)}, true);
  });
  fit(L.featureGroup(entries.map(e => e.layer)).getBounds());
} else {
  const feat = id => outlinesFC.features.find(f => f.properties.district_id === id);
  const mk = (f, color, isHome) => {
    const layer = L.geoJSON(f, {style:{color, weight: isHome?4:2, fillColor:color, fillOpacity: isHome?0.22:0.12, dashArray: isHome?null:'6 4'}});
    layer.bindPopup('<b>'+esc(f.properties.name)+'</b>'); layer.bindTooltip(short(f), {sticky:true, className:'zl'});
    return wire({f, layer, isHome, row: rowFor(short(f), color, true)}, true);
  };
  [home] = group('This district', [feat(dist.id)], f => mk(f,'#0b4f8a',true));
  group('Neighboring districts', dist.neighbors.map(feat).filter(Boolean).sort((a,b)=>short(a).localeCompare(short(b))), (f,i) => mk(f, NEIGHBOR_COLORS[i % NEIGHBOR_COLORS.length], false));
  fit(home.layer.getBounds().pad(0.35));
  home.layer.bringToFront();
}

// ---- search + filter the list (scales to 100+ schools: one pass over entries, no re-render)
{
  const bar = $('filterbar'), tools = $('filtertools'), flt = $('flt'), chips = $('chips');
  const levels = LEVELS.filter(lv => entries.some(e => e.lv === lv));
  let level = null, text = '';
  bar.hidden = tools.hidden = entries.length < 9;
  if(levels.length > 1){
    const mk = (lv, label, n) => { const b = document.createElement('button'); b.type='button'; b.className='chip'; b.textContent = label+' '+n; b.setAttribute('aria-pressed', String(lv === level)); b.addEventListener('click', () => { level = lv; apply(); }); b.lv = lv; return b; };
    chips.append(mk(null,'All',entries.length), ...levels.map(lv => mk(lv, lv.label, entries.filter(e => e.lv === lv).length)));
  } else chips.hidden = true;
  function apply(){
    const toks = text.toLowerCase().split(/\s+/).filter(Boolean);
    let n = 0;
    for(const e of entries){
      e.vis = (!level || e.lv === level) && toks.every(t => e.name.includes(t));
      e.row.hidden = !e.vis; if(e.vis) n++;
    }
    for(const g of groups){ const k = g.mine.filter(e => e.vis).length; g.sec.hidden = !k; g.count.textContent = '('+k+')'; }
    for(const b of chips.children) b.setAttribute('aria-pressed', String(b.lv === level));
    $('count').textContent = n === entries.length ? entries.length+' shown' : n+' of '+entries.length;
    $('empty').hidden = n > 0;
    $('onlyThese').hidden = n === entries.length;
  }
  flt.addEventListener('input', () => { text = flt.value; apply(); });
  flt.addEventListener('keydown', ev => { if(ev.key !== 'Enter') return; ev.preventDefault();
    const v = entries.filter(e => e.vis); flt.blur(); if(v.length === 1) zoomTo(v[0]); else if(v.length){ v.forEach(e => setOn(e,true)); } });
  $('onlyThese').addEventListener('click', () => { for(const e of entries) setOn(e, e.vis); const v = entries.filter(e => e.vis); if(v.length){ if(phone.matches) setSheet('peek'); fit(L.featureGroup(v.map(e => e.layer)).getBounds()); } });
  $('hideAll').addEventListener('click', () => entries.forEach(e => setOn(e,false)));
  apply();
}


// ---- district picker (header title). Zoned districts first; the rest of the 49 follow.
{
  const dlg = $('picker'), btn = $('districtBtn'), list = $('pickList'), q = $('pickQ');
  const rows = [];
  const add = (href, name, badge, kind, on, extra) => {
    const el = document.createElement(href ? 'a' : 'button'); el.className = 'pick-row'+(on ? ' cur' : ''); if(href) el.href = href; else el.type = 'button';
    el.innerHTML = '<span class="pn">'+esc(name)+'</span><span class="pb '+kind+'">'+esc(badge)+'</span>'; if(on) el.setAttribute('aria-current','true');
    if(extra) el.addEventListener('click', extra);
    list.appendChild(el); rows.push({el, name: name.toLowerCase(), pin: kind === 'all'});
  };
  add('./', 'All districts', manifest.outlines.count+' on the map', 'all', region);
  const outs = outlinesFC.features.map(f => ({f, name: short(f), d: byId(f.properties.district_id)}));
  const rank = o => o.d && o.d.zone_type === 'zoned' ? 0 : o.d ? 1 : 2;
  outs.sort((x,y) => rank(x)-rank(y) || x.name.localeCompare(y.name));
  for(const o of outs){
    const cur = !region && o.d === dist;
    if(o.d) add(distHref0(o.d), o.name, o.d.zone_type === 'zoned' ? 'School zones' : 'District only', o.d.zone_type === 'zoned' ? 'zones' : 'only', cur);
    else add('?f='+encodeURIComponent(o.f.properties.district_id), o.name, 'District only', 'only', false);
  }
  function distHref0(d){ return '?d='+encodeURIComponent(d.slug); }
  const open = () => { dlg.hidden = false; btn.setAttribute('aria-expanded','true'); q.value = ''; filt(); q.focus(); };
  const close = (ret=true) => { dlg.hidden = true; btn.setAttribute('aria-expanded','false'); if(ret) btn.focus(); };
  function filt(){ const t = q.value.trim().toLowerCase(); let n = 0;
    for(const r of rows){ const show = !t || r.name.includes(t); r.el.hidden = !show; if(show) n++; }
    $('pickEmpty').hidden = n > 0; }
  btn.addEventListener('click', () => dlg.hidden ? open() : close());
  q.addEventListener('input', filt);
  dlg.addEventListener('click', e => { if(e.target.dataset.close != null) close(); });
  addEventListener('keydown', e => { if(e.key === 'Escape' && !dlg.hidden) close(); });
  list.addEventListener('click', e => { if(e.target.closest('a')) dlg.hidden = true; });
}
// ?f=<district id>: show an outline-only district on the region map
if(region && params.get('f')){
  const e = entries.find(e => e.f.properties.district_id === params.get('f'));
  if(e){ zoomTo(e); e.layer.openPopup(); }
}

// ---- address lookup (geocode.js: Census geocoder, Nominatim fallback)
let pin = null, extra = null, lastLabel = '';
const res = $('result'), resRow = $('resRow');
const say = (html, isText) => { resRow.hidden = false; if(isText) res.textContent = html; else res.innerHTML = html; };
function setLink(q, pt){
  const u = new URL(location.href); u.searchParams.set('q', q); u.searchParams.set('ll', pt[0].toFixed(5)+','+pt[1].toFixed(5));
  try{ history.replaceState(null, '', u); }catch(_){}
}
async function lookup(q, known){
  say('Looking up...', true); $('share').hidden = true; lastQ = null;
  try{
    const g = known || await window.geocodeAddress(q);
    if(!g){ say('Address not found. Try adding the city.', true); return; }
    const pt = [g.lat, g.lng]; lastQ = q; lastPt = pt;
    if(pin) map.removeLayer(pin);
    if(extra){ map.removeLayer(extra); extra = null; }
    pin = L.circleMarker(pt, {radius:9, color:'#14181f', weight:3, fillColor:'#ffe600', fillOpacity:1}).addTo(map);
    const hit = e => inside(pt, e.f.geometry);
    const here = outlinesFC.features.find(f => inside(pt, f.geometry)); // district of this point, anywhere in the region
    let msg;
    if(zoned){
      const hits = {};
      for(const e of entries) if(hit(e)) hits[e.lv.t] = e;
      // default the selection to this address's schools, replacing whatever was toggled on before
      if(Object.keys(hits).length){ const mine = new Set(Object.values(hits)); for(const e of entries) setOn(e, mine.has(e)); }
      const parts = ['PR','ES','K8','IN','MS','HS'].filter(t => hits[t]).map(t => '<b>'+esc(hits[t].f.properties.school)+'</b>');
      if(parts.length) msg = 'Zoned for: '+parts.join(', ');
      else if(here && here.properties.district_id === dist.id) msg = 'In <b>'+esc(dist.short)+'</b>, but outside its mapped attendance areas.';
      else if(here) msg = 'In <b>'+esc(here.properties.name)+'</b>, not '+esc(dist.short)+'. '+districtNote(here);
      else msg = 'That point is outside the central Ohio districts mapped here.';
    } else {
      const h = entries.find(hit);
      if(h) setOn(h,true);
      else if(here){ extra = L.geoJSON(here, {style:{color:'#14181f', weight:3, fillColor:'#ffe600', fillOpacity:0.15}}).addTo(map); }
      if(!here) msg = 'That point is outside the central Ohio districts mapped here.';
      else if(!region && here.properties.district_id === dist.id) msg = 'In <b>'+esc(dist.short)+'</b>.';
      else msg = 'In <b>'+esc(here.properties.name)+'</b>'+(region ? '' : ', not '+esc(dist.short))+'. '+districtNote(here);
    }
    lastLabel = g.label || q;
    say(msg);
    $('share').hidden = false;
    pin.bindPopup('<b>Matched address</b><br>'+esc(lastLabel));
    if(phone.matches) setSheet('peek');
    fit(L.latLngBounds([pt]), {maxZoom: zoned ? 15 : region ? 13 : 14});
    setLink(q, pt);
  }catch(err){ say('Lookup failed. Check your connection and try again.', true); }
}
$('findForm').addEventListener('submit', ev => {
  ev.preventDefault();
  const q = $('addr').value.trim(); if(!q) return;
  document.activeElement && document.activeElement.blur();
  lookup(q);
});
$('share').addEventListener('click', async () => {
  const b = $('share'), data = {title: document.title, text: res.textContent, url: location.href};
  try{
    if(navigator.share){ await navigator.share(data); return; }
    await navigator.clipboard.writeText(location.href); b.textContent = 'Link copied'; setTimeout(() => b.textContent = 'Share', 2000);
  }catch(err){ if(err && err.name === 'AbortError') return; prompt('Copy this link', location.href); }
});
// a shared link (?q=...&ll=lat,lng) reopens the answer without a lookup
{
  const q = params.get('q'), ll = (params.get('ll') || '').split(',').map(Number);
  if(q){ $('addr').value = q; lookup(q, ll.length === 2 && ll.every(Number.isFinite) ? {lat:ll[0], lng:ll[1], label:q} : null); }
}
})().catch(err => { document.body.insertAdjacentHTML('afterbegin','<p style="padding:16px">Could not load map data: '+String(err.message).replace(/</g,'&lt;')+'</p>'); });
