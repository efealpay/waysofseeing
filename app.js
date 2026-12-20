(function(){
'use strict';

var CONCEPTS = {
  WS:  {name:'Ways of seeing', def:'Who made this image and for whom? What we know and believe shapes what we see (John Berger).'},
  CM:  {name:'Context and meaning', def:'Where an image is placed, and next to what, changes what it means (Berger; Saving Banksy).'},
  GZ:  {name:'The gaze', def:'Who looks, who is looked at, and who holds power in the image.'},
  MON: {name:'Monument / counter-monument', def:'Does it glorify, or does it invite reflection? How do people move around it and use it?'},
  OT:  {name:'Another lens', def:'A reading through an idea of the student\u2019s own.'}
};

var $ = function(id){ return document.getElementById(id); };
var esc = function(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){
  return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); };

var state = { items: [], byId: {}, semesters: [], sem: 'all', con: 'all', current: null };

$('conceptDefs').innerHTML = Object.keys(CONCEPTS).filter(function(k){return k!=='OT';}).map(function(k){
  return '<li style="--c:var(--'+k+')"><b>'+esc(CONCEPTS[k].name)+'.</b> '+esc(CONCEPTS[k].def)+'</li>';
}).join('');

/* ---------- map (MapLibre, vector tiles from OpenFreeMap) ---------- */
var dark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
var STYLES = (dark ? ['https://tiles.openfreemap.org/styles/dark'] : [])
  .concat(['https://tiles.openfreemap.org/styles/positron']);
var PLAIN = {version: 8, sources: {}, layers: [{id: 'bg', type: 'background',
  paint: {'background-color': dark ? '#1b1b1b' : '#efede7'}}]};
var styleIdx = 0, plain = false;

var map = new maplibregl.Map({
  container: 'map', style: STYLES[0], center: [32.80, 39.90], zoom: 10.6,
  minZoom: 8, maxZoom: 18.5, attributionControl: {compact: true}, dragRotate: false, pitchWithRotate: false
});
map.touchZoomRotate.disableRotation();
map.addControl(new maplibregl.NavigationControl({showCompass: false}), 'top-left');

function useNextStyle(){
  styleIdx++;
  if (styleIdx < STYLES.length) map.setStyle(STYLES[styleIdx]);
  else if (!plain){ plain = true; map.setStyle(PLAIN); $('mapnote').hidden = false; }
}
map.on('error', function(){
  // a style server that cannot be reached: fall back so the places still show
  if (!map.getSource('places')) useNextStyle();
});
var styleTimer = setTimeout(function(){ if (!map.getSource('places')) useNextStyle(); }, 6000);

function geojson(){
  return {type: 'FeatureCollection', features: visible().map(function(it){
    return {type: 'Feature', geometry: {type: 'Point', coordinates: [it.lng, it.lat]}, properties: {id: it.id, c: it.concept}};
  })};
}

function addPlaces(){
  if (map.getSource('places')) return;
  map.addSource('places', {type: 'geojson', data: geojson(), cluster: true, clusterRadius: 46, clusterMaxZoom: 16});
  map.addLayer({id: 'places-hit', type: 'circle', source: 'places', paint: {'circle-radius': 1, 'circle-opacity': 0}});
  clearTimeout(styleTimer);
  updateMarkers();
}
map.on('style.load', addPlaces);
map.on('load', addPlaces);

var onScreen = {};
function pinEl(it){
  var el = document.createElement('button');
  el.type = 'button'; el.className = 'pin'; el.dataset.id = it.id;
  el.setAttribute('aria-label', it.title);
  el.style.setProperty('--c', 'var(--' + it.concept + ')');
  el.style.backgroundImage = 'url("img/' + it.semester + '/thumb/' + it.id + '.jpg")';
  el.addEventListener('click', function(e){ e.stopPropagation(); open(it.id, true); });
  return el;
}
function clusterEl(n, cid, coords){
  var el = document.createElement('button');
  el.type = 'button'; el.className = 'cluster'; el.textContent = n;
  el.setAttribute('aria-label', n + ' places, zoom in');
  el.addEventListener('click', function(e){
    e.stopPropagation();
    map.getSource('places').getClusterExpansionZoom(cid).then(function(z){
      map.easeTo({center: coords, zoom: Math.min(z + 0.3, 18), duration: 700});
    });
  });
  return el;
}
function updateMarkers(){
  var src = map.getSource('places'); if (!src) return;
  var seen = {};
  map.querySourceFeatures('places').forEach(function(f){
    var p = f.properties, coords = f.geometry.coordinates, key, el;
    key = p.cluster ? 'c' + p.cluster_id : p.id;
    if (seen[key]) return; seen[key] = true;
    if (!onScreen[key]) {
      if (!p.cluster && !state.byId[p.id]) return;
      el = p.cluster ? clusterEl(p.point_count, p.cluster_id, coords) : pinEl(state.byId[p.id]);
      var wrap = document.createElement('div'); wrap.className = 'mk'; wrap.appendChild(el);
      onScreen[key] = new maplibregl.Marker({element: wrap}).setLngLat(coords).addTo(map);
    }
  });
  Object.keys(onScreen).forEach(function(k){ if (!seen[k]) { onScreen[k].remove(); delete onScreen[k]; } });
  highlight(state.current);
}
var raf = 0;
map.on('render', function(){ if (!raf) raf = requestAnimationFrame(function(){ raf = 0; updateMarkers(); }); });

function refreshMap(fit){
  var src = map.getSource('places');
  if (src) src.setData(geojson());
  if (fit) fitVisible();
}
function fitVisible(){
  var v = visible(); if (!v.length) return;
  var b = new maplibregl.LngLatBounds();
  v.forEach(function(it){ b.extend([it.lng, it.lat]); });
  map.fitBounds(b, {padding: 60, maxZoom: 14, duration: 900});
}
function highlight(id){
  document.querySelectorAll('.pin.on').forEach(function(p){ p.classList.remove('on'); });
  if (!id) return;
  var p = document.querySelector('.pin[data-id="' + id + '"]'); if (p) p.classList.add('on');
}

/* ---------- panel ---------- */
function visible(){
  return state.items.filter(function(it){
    return (state.sem === 'all' || it.semester === state.sem) && (state.con === 'all' || it.concept === state.con);
  });
}
function thumb(it){ return 'img/' + it.semester + '/thumb/' + it.id + '.jpg'; }
function photo(it, f){ return 'img/' + it.semester + '/' + f; }

function renderFilters(){
  var sems = [{id:'all', label:'All semesters'}].concat(state.semesters);
  $('semesters').innerHTML = sems.map(function(s){
    return '<button type="button" class="chip" data-sem="'+esc(s.id)+'" aria-pressed="'+(state.sem===s.id)+'">'+esc(s.label)+'</button>';
  }).join('');
  var used = {}; state.items.forEach(function(it){ used[it.concept] = 1; });
  var cons = ['all'].concat(Object.keys(CONCEPTS).filter(function(k){ return used[k]; }));
  $('concepts').innerHTML = cons.map(function(k){
    if (k === 'all') return '<button type="button" class="chip" data-con="all" aria-pressed="'+(state.con==='all')+'">All concepts</button>';
    return '<button type="button" class="chip" data-con="'+k+'" style="--c:var(--'+k+')" aria-pressed="'+(state.con===k)+'"><i></i>'+esc(CONCEPTS[k].name)+'</button>';
  }).join('');
}
function renderList(){
  var v = visible();
  $('count').textContent = v.length + (v.length === 1 ? ' place' : ' places');
  $('list').innerHTML = v.length ? v.map(function(it){
    return '<li><button type="button" data-id="'+esc(it.id)+'" style="--c:var(--'+esc(it.concept)+')">'
      + '<img loading="lazy" src="'+esc(thumb(it))+'" alt="" width="64" height="64">'
      + '<span><b>'+esc(it.title)+'</b><span>'+esc(it.place)+' · '+esc(CONCEPTS[it.concept].name)+'</span></span></button></li>';
  }).join('') : '<li class="empty">No places for this choice yet.</li>';
}
function render(fit){ renderFilters(); renderList(); refreshMap(fit); }

var LOCNOTE = {
  gps: '',
  approx: 'Location given by the student as approximate.',
  landmark: 'Placed at the landmark the student named.',
  campus: 'No coordinates were given; shown at an approximate spot on campus.'
};
function semLabel(id){ var s = state.semesters.filter(function(x){return x.id===id;})[0]; return s ? s.label : id; }

function open(id, fromMap){
  var it = state.byId[id]; if (!it) return;
  state.current = id;
  $('list').hidden = true; $('detail').hidden = false; $('panel').classList.add('reading');
  $('gallery').innerHTML = it.photos.map(function(f, i){
    return '<div class="slide"><img src="'+esc(photo(it, f))+'" alt="'+esc(it.title)+(it.photos.length>1?' — photo '+(i+1):'')+'"'+(i?' loading="lazy"':'')+'></div>';
  }).join('');
  $('dots').innerHTML = it.photos.length > 1 ? it.photos.map(function(_, i){
    return '<button type="button" data-i="'+i+'" aria-label="Photo '+(i+1)+'" aria-current="'+(i===0)+'"></button>';
  }).join('') : '';
  $('dmeta').innerHTML = '<i style="--c:var(--'+esc(it.concept)+')">'+esc(CONCEPTS[it.concept].name)+'</i> '+esc(semLabel(it.semester))+' · '+esc(it.course);
  $('dtitle').textContent = it.title;
  $('dplace').textContent = it.place;
  $('dloc').textContent = LOCNOTE[it.loc] || '';
  $('dtext').innerHTML = it.text.split(/\n\n+/).map(function(p){ return '<p>'+esc(p)+'</p>'; }).join('');
  $('panel').scrollTop = 0;
  if (window.innerWidth <= 820 && !fromMap) $('detail').scrollIntoView({block: 'start'});
  if (location.hash !== '#' + id) history.replaceState(null, '', '#' + id);
  map.flyTo({center: [it.lng, it.lat], zoom: Math.max(map.getZoom(), 15.5), speed: 0.9, curve: 1.4, essential: true});
  map.once('moveend', function(){ highlight(id); });
  highlight(id);
}
function close(){
  state.current = null;
  $('detail').hidden = true; $('list').hidden = false; $('panel').classList.remove('reading');
  history.replaceState(null, '', location.pathname + location.search);
  highlight(null);
}
function step(d){
  var v = visible(); if (!v.length) return;
  var i = v.findIndex(function(it){ return it.id === state.current; });
  open(v[(i + d + v.length) % v.length].id, false);
}

$('semesters').addEventListener('click', function(e){ var b = e.target.closest('[data-sem]'); if (!b) return; state.sem = b.dataset.sem; close(); render(true); });
$('concepts').addEventListener('click', function(e){ var b = e.target.closest('[data-con]'); if (!b) return; state.con = b.dataset.con; close(); render(true); });
$('list').addEventListener('click', function(e){ var b = e.target.closest('[data-id]'); if (b) open(b.dataset.id, false); });
$('back').addEventListener('click', function(){ close(); fitVisible(); });
$('prev').addEventListener('click', function(){ step(-1); });
$('next').addEventListener('click', function(){ step(1); });
$('dots').addEventListener('click', function(e){
  var b = e.target.closest('[data-i]'); if (!b) return;
  var g = $('gallery'); g.scrollTo({left: g.clientWidth * +b.dataset.i, behavior: 'smooth'});
});
$('gallery').addEventListener('scroll', function(){
  var g = $('gallery'), i = Math.round(g.scrollLeft / Math.max(1, g.clientWidth));
  document.querySelectorAll('#dots button').forEach(function(b, j){ b.setAttribute('aria-current', String(j === i)); });
});
document.addEventListener('keydown', function(e){
  if ($('detail').hidden || /input|textarea/i.test(e.target.tagName)) return;
  if (e.key === 'ArrowRight') step(1); else if (e.key === 'ArrowLeft') step(-1); else if (e.key === 'Escape') close();
});
window.addEventListener('hashchange', function(){ var id = location.hash.slice(1); if (id && id !== state.current) open(id, false); });

fetch('data/semesters.json').then(function(r){ return r.json(); }).then(function(sems){
  state.semesters = sems;
  return Promise.all(sems.map(function(s){ return fetch(s.file).then(function(r){ return r.json(); }); }));
}).then(function(files){
  files.forEach(function(f){ state.items = state.items.concat(f.items); });
  state.items.forEach(function(it){ state.byId[it.id] = it; });
  render(false);
  var id = location.hash.slice(1);
  if (id && state.byId[id]) open(id, false); else map.once('idle', fitVisible);
}).catch(function(){
  $('list').innerHTML = '<li class="empty">The places could not be loaded. Please reload the page.</li>';
});
})();
