(async () => {
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const $ = id => document.getElementById(id);
const getJSON = async u => { const r = await fetch(u); if(!r.ok) throw new Error(u+' '+r.status); return r.json(); };

const LEVELS = [
  {t:'HS', name:'High schools', on:true,  colors:['#c1121f','#0b4f8a','#2a9d3a','#7b2cbf','#e76f51']},
  {t:'MS', name:'Middle schools', on:false, colors:['#7b2cbf','#e76f51','#118ab2','#ef476f','#5c7c0e']},
  {t:'ES', name:'Elementary schools', on:false, colors:['#e63946','#1d3557','#f4a261','#2a9d8f','#8338ec','#fb8500','#3a86ff','#6a994e','#bc4749','#ff006e','#264653','#9c6644','#577590']},
  {t:'K8', name:'K-8 schools', on:false, colors:['#e63946','#1d3557','#f4a261','#2a9d8f','#8338ec','#fb8500']}
];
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
$('title').textContent = region ? 'Central Ohio school districts' : dist.short + (zoned ? ' school zones' : ' school district');
$('sub').textContent = region
  ? 'All '+manifest.outlines.count+' districts in '+manifest.outlines.counties.join(', ')+' counties. Look up an address to see its district.'
  : zoned
  ? dist.name.replace(/ School District$/, ' Schools') + ' attendance areas. Toggle any school, or look up an address.'
  : dist.short + ' Local and the districts around it. Look up an address to see which district it\'s in.';
const navLink = d => '<a href="?d='+esc(d.slug)+'">'+esc(d.short)+(d.zone_type==='zoned'?' attendance zones':' district map')+' &rarr;</a>';
$('nav').innerHTML = (region ? '' : '<a href="./">All districts &rarr;</a>') + manifest.districts.filter(d => d !== dist).map(navLink).join('');
if(!region && dist.note){ $('note').innerHTML = dist.note; $('note').hidden = false; }
if(!zoned) $('labelsWrap').hidden = true;
$('src').innerHTML = 'Boundaries: <a href="'+esc(srcInfo.source.url)+'" target="_blank" rel="noopener">'+esc(srcInfo.source.name)+'</a>, layer '+esc(srcInfo.source.layer)
  +', pulled '+esc(srcInfo.pulled)+'. Always confirm placement with the district before enrolling. Address lookup uses OpenStreetMap Nominatim.';

// ---- map
const map = L.map('map');
const bases = {
  osm: L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {maxZoom:19, attribution:'&copy; OpenStreetMap contributors'}),
  light: L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', {maxZoom:20, subdomains:'abcd', attribution:'&copy; OpenStreetMap contributors &copy; CARTO'}),
  sat: L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {maxZoom:19, attribution:'Imagery &copy; Esri'})
};
let base = bases.osm.addTo(map);
$('base').addEventListener('change', e => { map.removeLayer(base); base = bases[e.target.value].addTo(map); base.bringToBack(); });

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
const entries = [];
const groupsEl = $('groups');
function group(name, items, build){
  const sec = document.createElement('div'); sec.className = 'grp';
  sec.innerHTML = '<div class="grp-h"><strong>'+esc(name)+'</strong>'+(items.length>1?'<span><button class="mini" data-act="all">All</button><button class="mini" data-act="none">None</button></span>':'')+'</div>';
  const mine = [];
  items.forEach((it,i) => { const e = build(it,i); mine.push(e); entries.push(e); sec.appendChild(e.row); });
  sec.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', () => {
    const on = b.dataset.act === 'all'; mine.forEach(e => { e.cb.checked = on; toggle(e,on); });
  }));
  groupsEl.appendChild(sec);
  return mine;
}
function rowFor(label, color, on){
  const row = document.createElement('label'); row.className = 'row';
  row.innerHTML = '<input type="checkbox"'+(on?' checked':'')+'><span class="sw" style="background:'+color+'33;border-color:'+color+'"></span><span>'+esc(label)+'</span><button class="zoom" type="button">Zoom</button>';
  return row;
}
function wire(e, on){
  e.cb = e.row.querySelector('input');
  e.cb.addEventListener('change', () => toggle(e, e.cb.checked));
  e.row.querySelector('.zoom').addEventListener('click', ev => {
    ev.preventDefault(); e.cb.checked = true; toggle(e,true); map.fitBounds(e.layer.getBounds(), {padding:[20,20]});
  });
  if(on) e.layer.addTo(map);
  return e;
}

// what we can say about a district: link to its zones if loaded, else say they aren't
function districtNote(f){
  const d = byId(f.properties.district_id);
  if(!d) return 'Attendance zones aren\'t available for this district yet.';
  if(d.zone_type === 'zoned') return '<a href="?d='+esc(d.slug)+'">See attendance zones</a>';
  return 'One campus for the whole district. <a href="?d='+esc(d.slug)+'">District map</a>';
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
    group(lv.name, list, (f,i) => {
      const p = f.properties, color = lv.colors[i % lv.colors.length];
      const layer = L.geoJSON(f, {style:{color, weight: lv.t==='HS'?3:2, fillColor:color, fillOpacity:0.18}});
      const site = p.school_url ? '<br><a href="'+esc(p.school_url)+'" target="_blank" rel="noopener">School website</a>' : '';
      layer.bindPopup('<b>'+esc(p.school)+'</b><br>'+esc(p.school_address)+site);
      layer.bindTooltip(p.school, {sticky:true, className:'zl'});
      return wire({f, layer, lv, row: rowFor(p.school, color, lv.on)}, lv.on);
    });
  }
  const all = L.featureGroup(entries.map(e => e.layer));
  map.fitBounds(all.getBounds(), {padding:[10,10]});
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
  map.fitBounds(L.featureGroup(entries.map(e => e.layer)).getBounds(), {padding:[10,10]});
} else {
  const feat = id => outlinesFC.features.find(f => f.properties.district_id === id);
  const mk = (f, color, isHome) => {
    const layer = L.geoJSON(f, {style:{color, weight: isHome?4:2, fillColor:color, fillOpacity: isHome?0.22:0.12, dashArray: isHome?null:'6 4'}});
    layer.bindPopup('<b>'+esc(f.properties.name)+'</b>'); layer.bindTooltip(short(f), {sticky:true, className:'zl'});
    return wire({f, layer, isHome, row: rowFor(short(f), color, true)}, true);
  };
  [home] = group('This district', [feat(dist.id)], f => mk(f,'#0b4f8a',true));
  group('Neighboring districts', dist.neighbors.map(feat).filter(Boolean).sort((a,b)=>short(a).localeCompare(short(b))), (f,i) => mk(f, NEIGHBOR_COLORS[i % NEIGHBOR_COLORS.length], false));
  map.fitBounds(home.layer.getBounds().pad(0.35));
  home.layer.bringToFront();
}

// ---- address lookup (swapped to the Census geocoder in a later issue)
let pin = null, extra = null;
const res = $('result');
$('findForm').addEventListener('submit', async ev => {
  ev.preventDefault();
  const q = $('addr').value.trim(); if(!q) return;
  res.textContent = 'Looking up...';
  try{
    const url = 'https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=us&viewbox=-83.9,40.6,-82.1,39.4&q=' + encodeURIComponent(q + (/oh|ohio/i.test(q)?'':', Ohio'));
    const j = await (await fetch(url, {headers:{'Accept':'application/json'}})).json();
    if(!j.length){ res.textContent = 'Address not found. Try adding the city.'; return; }
    const pt = [parseFloat(j[0].lat), parseFloat(j[0].lon)];
    if(pin) map.removeLayer(pin);
    if(extra){ map.removeLayer(extra); extra = null; }
    pin = L.circleMarker(pt, {radius:8, color:'#14181f', weight:3, fillColor:'#ffe600', fillOpacity:1}).addTo(map);
    map.setView(pt, zoned ? 15 : region ? 13 : 14);
    const hit = e => inside(pt, e.f.geometry);
    const here = outlinesFC.features.find(f => inside(pt, f.geometry)); // district of this point, anywhere in the region
    let msg;
    if(zoned){
      const hits = {};
      for(const e of entries) if(hit(e)){ hits[e.lv.t] = e; e.cb.checked = true; toggle(e,true); }
      const parts = ['ES','K8','MS','HS'].filter(t => hits[t]).map(t => '<b>'+esc(hits[t].f.properties.school)+'</b>');
      if(parts.length) msg = 'Zoned for: '+parts.join(', ');
      else if(here && here.properties.district_id === dist.id) msg = 'In <b>'+esc(dist.short)+'</b>, but outside its mapped attendance areas.';
      else if(here) msg = 'In <b>'+esc(here.properties.name)+'</b>, not '+esc(dist.short)+'. '+districtNote(here);
      else msg = 'That point is outside the central Ohio districts mapped here.';
    } else {
      const h = entries.find(hit);
      if(h){ h.cb.checked = true; toggle(h,true); }
      else if(here){ extra && map.removeLayer(extra); extra = L.geoJSON(here, {style:{color:'#14181f', weight:3, fillColor:'#ffe600', fillOpacity:0.15}}).addTo(map); }
      if(!here) msg = 'That point is outside the central Ohio districts mapped here.';
      else if(!region && here.properties.district_id === dist.id) msg = 'In <b>'+esc(dist.short)+'</b>.';
      else msg = 'In <b>'+esc(here.properties.name)+'</b>'+(region ? '' : ', not '+esc(dist.short))+'. '+districtNote(here);
    }
    res.innerHTML = msg;
    pin.bindPopup(esc(j[0].display_name)).openPopup();
  }catch(err){ res.textContent = 'Lookup failed. Check your connection and try again.'; }
});
})().catch(err => { document.body.insertAdjacentHTML('afterbegin','<p style="padding:16px">Could not load map data: '+String(err.message).replace(/</g,'&lt;')+'</p>'); });
