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
const dist = manifest.districts.find(d => d.slug === params.get('d')) || manifest.districts[0];
const byId = id => manifest.districts.find(d => d.id === id);

// ---- chrome
document.title = dist.short + (dist.zone_type==='zoned' ? ' school zones' : ' school district');
$('title').textContent = dist.zone_type === 'zoned' ? dist.short + ' school zones' : dist.short + ' school district';
$('sub').textContent = dist.zone_type === 'zoned'
  ? dist.name.replace(/ School District$/, ' Schools') + ' attendance areas. Toggle any school, or look up an address.'
  : dist.short + ' Local and the districts around it. Look up an address to see which district it\'s in.';
$('nav').innerHTML = manifest.districts.filter(d => d !== dist)
  .map(d => '<a href="?d='+esc(d.slug)+'">'+esc(d.short)+(d.zone_type==='zoned'?' attendance zones':' district map')+' &rarr;</a>').join('');
if(dist.note){ $('note').innerHTML = dist.note; $('note').hidden = false; }
if(dist.zone_type !== 'zoned') $('labelsWrap').hidden = true;
$('src').innerHTML = 'Boundaries: <a href="'+esc(dist.source.url)+'" target="_blank" rel="noopener">'+esc(dist.source.name)+'</a>, layer '+esc(dist.source.layer)
  +', pulled '+esc(dist.pulled)+'. Always confirm placement with the district before enrolling. Address lookup uses OpenStreetMap Nominatim.';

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

// ---- load only this district's data
const need = [];
let zonesFC = null, outlinesFC = null;
if(dist.zones_file) need.push(getJSON(dist.zones_file).then(j => zonesFC = j));
if(dist.neighbors.length || dist.zone_type !== 'zoned') need.push(getJSON(manifest.outlines.file).then(j => outlinesFC = j));
await Promise.all(need);

let home;
if(dist.zone_type === 'zoned'){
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
} else {
  const short = d => (byId(d.properties.district_id)?.short) || d.properties.name.replace(/ (City|Local) School District$/,'');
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
let pin = null;
const res = $('result');
$('findForm').addEventListener('submit', async ev => {
  ev.preventDefault();
  const q = $('addr').value.trim(); if(!q) return;
  res.textContent = 'Looking up...';
  try{
    const url = 'https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=us&viewbox=-83.1,40.25,-82.6,39.9&q=' + encodeURIComponent(q + (/oh|ohio/i.test(q)?'':', Ohio'));
    const j = await (await fetch(url, {headers:{'Accept':'application/json'}})).json();
    if(!j.length){ res.textContent = 'Address not found. Try adding the city.'; return; }
    const pt = [parseFloat(j[0].lat), parseFloat(j[0].lon)];
    if(pin) map.removeLayer(pin);
    pin = L.circleMarker(pt, {radius:8, color:'#14181f', weight:3, fillColor:'#ffe600', fillOpacity:1}).addTo(map);
    map.setView(pt, dist.zone_type==='zoned' ? 15 : 14);
    const hit = e => inside(pt, e.f.geometry);
    if(dist.zone_type === 'zoned'){
      const hits = {};
      for(const e of entries) if(hit(e)){ hits[e.lv.t] = e; e.cb.checked = true; toggle(e,true); }
      const parts = ['ES','K8','MS','HS'].filter(t => hits[t]).map(t => '<b>'+esc(hits[t].f.properties.school)+'</b>');
      res.innerHTML = parts.length ? 'Zoned for: '+parts.join(', ') : 'That point is outside the district\'s mapped attendance areas.';
    } else {
      const h = entries.find(hit);
      if(h){ h.cb.checked = true; toggle(h,true); }
      res.innerHTML = h ? (h.isHome ? 'In <b>'+esc(dist.short)+'</b>.' : 'In <b>'+esc(h.row.textContent.replace(/Zoom$/,''))+'</b>, not '+esc(dist.short)+'.') : 'Outside the districts shown on this map.';
    }
    pin.bindPopup(esc(j[0].display_name)).openPopup();
  }catch(err){ res.textContent = 'Lookup failed. Check your connection and try again.'; }
});
})().catch(err => { document.body.insertAdjacentHTML('afterbegin','<p style="padding:16px">Could not load map data: '+String(err.message).replace(/</g,'&lt;')+'</p>'); });
