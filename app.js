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

var state = { items: [], semesters: [], sem: 'all', con: 'all', current: null };
var markers = {};

// concept definitions in the About box
$('conceptDefs').innerHTML = Object.keys(CONCEPTS).filter(function(k){return k!=='OT';}).map(function(k){
  return '<li style="--c:var(--'+k+')"><b>'+esc(CONCEPTS[k].name)+'.</b> '+esc(CONCEPTS[k].def)+'</li>';
}).join('');

// map
var dark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
var map = L.map('map', {zoomControl: true, attributionControl: true}).setView([39.90, 32.80], 11);
L.tileLayer('https://{s}.basemaps.cartocdn.com/' + (dark ? 'dark_all' : 'light_all') + '/{z}/{x}/{y}{r}.png', {
  subdomains: 'abcd', maxZoom: 19,
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>'
}).addTo(map);

var cluster = L.markerClusterGroup({
  showCoverageOnHover: false, maxClusterRadius: 44, spiderfyOnMaxZoom: true,
  iconCreateFunction: function(c){
    return L.divIcon({html: '<div class="cluster">'+c.getChildCount()+'</div>', className: '', iconSize: [44,44]});
  }
});
map.addLayer(cluster);

function thumb(it){ return 'img/' + it.semester + '/thumb/' + it.id + '.jpg'; }
function photo(it, f){ return 'img/' + it.semester + '/' + f; }

function makeMarker(it){
  var icon = L.divIcon({
    className: '', iconSize: [44,44], iconAnchor: [22,22],
    html: '<div class="pin" data-id="'+esc(it.id)+'" style="--c:var(--'+esc(it.concept)+');background-image:url(\''+esc(thumb(it))+'\')"></div>'
  });
  var m = L.marker([it.lat, it.lng], {icon: icon, title: it.title, alt: it.title, keyboard: true});
  m.on('click', function(){ open(it.id, true); });
  return m;
}

function visible(){
  return state.items.filter(function(it){
    return (state.sem === 'all' || it.semester === state.sem) && (state.con === 'all' || it.concept === state.con);
  });
}

function renderFilters(){
  var sems = [{id:'all', label:'All semesters'}].concat(state.semesters);
  $('semesters').innerHTML = sems.map(function(s){
    return '<button type="button" class="chip" data-sem="'+esc(s.id)+'" aria-pressed="'+(state.sem===s.id)+'">'+esc(s.label)+'</button>';
  }).join('');
  var used = {}; state.items.forEach(function(it){ used[it.concept] = (used[it.concept]||0) + 1; });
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
      + '<img loading="lazy" src="'+esc(thumb(it))+'" alt="">'
      + '<span><b>'+esc(it.title)+'</b><span>'+esc(it.place)+' · '+esc(CONCEPTS[it.concept].name)+'</span></span></button></li>';
  }).join('') : '<li class="empty">No places for this choice yet.</li>';
}

function renderMarkers(fit){
  cluster.clearLayers();
  var v = visible(), layers = v.map(function(it){ return markers[it.id]; });
  cluster.addLayers(layers);
  if (fit && v.length) map.fitBounds(L.latLngBounds(v.map(function(it){ return [it.lat, it.lng]; })), {padding:[40,40], maxZoom: 14});
}

function render(fit){ renderFilters(); renderList(); renderMarkers(fit); }

var LOCNOTE = {
  gps: '',
  approx: 'Location given by the student as approximate.',
  landmark: 'Placed at the landmark the student named.',
  campus: 'No coordinates were given; shown at an approximate spot on campus.'
};

function semLabel(id){ var s = state.semesters.filter(function(x){return x.id===id;})[0]; return s ? s.label : id; }

function highlight(id){
  document.querySelectorAll('.pin.on').forEach(function(p){ p.classList.remove('on'); });
  var p = document.querySelector('.pin[data-id="'+id+'"]'); if (p) p.classList.add('on');
}

function open(id, fromMap){
  var it = state.items.filter(function(x){ return x.id === id; })[0];
  if (!it) return;
  state.current = id;
  $('list').hidden = true; $('detail').hidden = false; $('panel').classList.add('reading');
  $('gallery').innerHTML = it.photos.map(function(f, i){
    return '<img src="'+esc(photo(it, f))+'" alt="'+esc(it.title)+(it.photos.length>1?' — photo '+(i+1):'')+'"'+(i?' loading="lazy"':'')+'>';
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
  if (window.innerWidth <= 820) $('detail').scrollIntoView({block:'start'});
  if (location.hash !== '#' + id) history.replaceState(null, '', '#' + id);
  var m = markers[id];
  if (!fromMap) cluster.zoomToShowLayer(m, function(){ map.panTo([it.lat, it.lng]); highlight(id); });
  else { map.panTo([it.lat, it.lng]); setTimeout(function(){ highlight(id); }, 50); }
  setTimeout(function(){ highlight(id); }, 400);
}

function close(){
  state.current = null;
  $('detail').hidden = true; $('list').hidden = false; $('panel').classList.remove('reading');
  history.replaceState(null, '', location.pathname + location.search);
  highlight('');
}

function step(d){
  var v = visible(); if (!v.length) return;
  var i = v.findIndex(function(it){ return it.id === state.current; });
  open(v[(i + d + v.length) % v.length].id, false);
}

// events
$('semesters').addEventListener('click', function(e){ var b = e.target.closest('[data-sem]'); if (!b) return; state.sem = b.dataset.sem; close(); render(true); });
$('concepts').addEventListener('click', function(e){ var b = e.target.closest('[data-con]'); if (!b) return; state.con = b.dataset.con; close(); render(true); });
$('list').addEventListener('click', function(e){ var b = e.target.closest('[data-id]'); if (b) open(b.dataset.id, false); });
$('back').addEventListener('click', close);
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

// load data: data/semesters.json lists one JSON file per semester
fetch('data/semesters.json').then(function(r){ return r.json(); }).then(function(sems){
  state.semesters = sems;
  return Promise.all(sems.map(function(s){ return fetch(s.file).then(function(r){ return r.json(); }); }));
}).then(function(files){
  files.forEach(function(f){ state.items = state.items.concat(f.items); });
  state.items.forEach(function(it){ markers[it.id] = makeMarker(it); });
  render(true);
  var id = location.hash.slice(1); if (id) open(id, false);
}).catch(function(){
  $('list').innerHTML = '<li class="empty">The places could not be loaded. Please reload the page.</li>';
});
})();
