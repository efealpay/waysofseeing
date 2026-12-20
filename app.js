(function(){
'use strict';

var CONCEPTS = {
  WS:  {name:'Ways of seeing', def:'Who made this image, and for whom? What we know and believe shapes what we see.'},
  CM:  {name:'Context and meaning', def:'Where an image is placed, and next to what, changes what it means.'},
  GZ:  {name:'The gaze', def:'Who looks, who is looked at, and who holds power in the image.'},
  MON: {name:'Monument / counter-monument', def:'Does it glorify, or invite reflection? How do people move around it and use it?'},
  OT:  {name:'Another lens', def:'A reading through an idea of the student\u2019s own.'}
};

var $ = function(id){ return document.getElementById(id); };
var esc = function(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){
  return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); };
var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
var store = {
  get: function(k){ try { return localStorage.getItem(k); } catch(e){ return null; } },
  set: function(k, v){ try { localStorage.setItem(k, v); } catch(e){} }
};

var state = { items: [], byId: {}, semesters: [], sem: 'all', con: 'all', current: null };

/* ---------- map ---------- */
var dark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
var STYLES = (dark ? ['https://tiles.openfreemap.org/styles/dark'] : [])
  .concat(['https://tiles.openfreemap.org/styles/positron']);
var PLAIN = {version: 8, sources: {}, layers: [{id: 'bg', type: 'background',
  paint: {'background-color': dark ? '#1b1b1b' : '#efede7'}}]};
var styleIdx = 0, plain = false, styleOk = false;

var map = new maplibregl.Map({
  container: 'map', style: STYLES[0], center: [32.80, 39.90], zoom: 10.6,
  minZoom: 8, maxZoom: 18.5, attributionControl: {compact: true},
  dragRotate: false, pitchWithRotate: false, fadeDuration: 250
});
map.touchZoomRotate.disableRotation();
map.addControl(new maplibregl.NavigationControl({showCompass: false}), 'top-left');
map.scrollZoom.setWheelZoomRate(1/300);

function useNextStyle(){
  styleIdx++;
  if (styleIdx < STYLES.length) map.setStyle(STYLES[styleIdx]);
  else if (!plain){ plain = true; map.setStyle(PLAIN); $('mapnote').hidden = false; }
}
map.on('style.load', function(){ styleOk = true; });
map.on('error', function(){ if (!styleOk) useNextStyle(); });
setTimeout(function(){ if (!styleOk) useNextStyle(); }, 7000);

/* ---------- clustering (supercluster) and photo markers ---------- */
var index = null;
var onScreen = {};          // key -> {marker, el, kind, lngLat}
var MAXCLUSTER = 16;

function buildIndex(){
  index = new Supercluster({radius: 58, maxZoom: MAXCLUSTER, minPoints: 2});
  index.load(visible().map(function(it){
    return {type: 'Feature', geometry: {type: 'Point', coordinates: [it.lng, it.lat]}, properties: {id: it.id}};
  }));
}

function thumbUrl(it){ return 'img/' + it.semester + '/thumb/' + it.id + '.jpg'; }

function pinEl(it){
  var wrap = document.createElement('div'); wrap.className = 'mk';
  var b = document.createElement('button');
  b.type = 'button'; b.className = 'tile'; b.dataset.id = it.id;
  b.style.setProperty('--c', 'var(--' + it.concept + ')');
  b.setAttribute('aria-label', it.title + ' — ' + CONCEPTS[it.concept].name);
  b.innerHTML = '<span class="ph"><img alt="" src="' + esc(thumbUrl(it)) + '" draggable="false"></span>'
    + '<span class="tip">' + esc(it.title) + '</span>';
  b.addEventListener('click', function(e){ e.stopPropagation(); open(it.id, true); });
  wrap.appendChild(b);
  return wrap;
}
function clusterEl(f){
  var wrap = document.createElement('div'); wrap.className = 'mk mkc';
  var b = document.createElement('button');
  b.type = 'button'; b.className = 'stack';
  var n = f.properties.point_count;
  b.setAttribute('aria-label', n + ' places here. Zoom in');
  var leaves = index.getLeaves(f.properties.cluster_id, 3);
  b.innerHTML = leaves.map(function(l, i){
    var it = state.byId[l.properties.id];
    return '<span class="card c' + i + '" style="--c:var(--' + it.concept + ')"><img alt="" src="' + esc(thumbUrl(it)) + '" draggable="false"></span>';
  }).reverse().join('') + '<span class="num">' + n + '</span>';
  var cid = f.properties.cluster_id, coords = f.geometry.coordinates;
  b.addEventListener('click', function(e){
    e.stopPropagation();
    var z = Math.min(index.getClusterExpansionZoom(cid), MAXCLUSTER + 1);
    map.easeTo({center: coords, zoom: Math.max(z, map.getZoom() + 1), duration: 900, easing: easeInOut});
  });
  wrap.appendChild(b);
  return wrap;
}
function easeInOut(t){ return t < .5 ? 4*t*t*t : 1 - Math.pow(-2*t + 2, 3) / 2; }

function px(ll){ return map.project(ll); }
function nearest(list, p, maxd){
  var best = null, bd = maxd * maxd;
  list.forEach(function(o){
    var q = px(o.lngLat), d = (q.x - p.x)*(q.x - p.x) + (q.y - p.y)*(q.y - p.y);
    if (d < bd){ bd = d; best = o; }
  });
  return best;
}
function inner(o){ return o.el.firstChild; }

var lastZ = null;
function updateMarkers(){
  if (!index) return;
  var z = Math.floor(map.getZoom());
  var b = map.getBounds();
  var w = b.getWest(), s = b.getSouth(), e = b.getEast(), n = b.getNorth();
  var dx = (e - w) * 0.25, dy = (n - s) * 0.25;
  var feats = index.getClusters([w - dx, Math.max(-85, s - dy), e + dx, Math.min(85, n + dy)], z);
  var want = {};
  feats.forEach(function(f){
    var key = f.properties.cluster ? 'c' + f.properties.cluster_id + '@' + z : f.properties.id;
    want[key] = f;
  });
  var removed = [], created = [];
  Object.keys(onScreen).forEach(function(k){ if (!want[k]) { removed.push(onScreen[k]); delete onScreen[k]; } });
  Object.keys(want).forEach(function(k){
    if (onScreen[k]) return;
    var f = want[k], isC = !!f.properties.cluster;
    var el = isC ? clusterEl(f) : pinEl(state.byId[f.properties.id]);
    var marker = new maplibregl.Marker({element: el, anchor: isC ? 'center' : 'bottom'}).setLngLat(f.geometry.coordinates).addTo(map);
    var o = {marker: marker, el: el, kind: isC ? 'c' : 'p', lngLat: f.geometry.coordinates};
    onScreen[k] = o; created.push(o);
  });
  if (!removed.length && !created.length) return;
  var zoomingIn = lastZ !== null && z > lastZ, zoomingOut = lastZ !== null && z < lastZ;
  lastZ = z;

  var oldClusters = removed.filter(function(o){ return o.kind === 'c'; });
  var newClusters = created.filter(function(o){ return o.kind === 'c'; });

  // markers leaving: fly into the cluster that now holds them, or fade
  removed.forEach(function(o){
    if (reduce) { o.marker.remove(); return; }
    var target = zoomingIn ? null : nearest(newClusters, px(o.lngLat), 160);
    var from = px(o.lngLat), anim;
    o.el.style.pointerEvents = 'none'; o.el.style.zIndex = 0;
    if (target){
      var to = px(target.lngLat), lift = o.kind === 'p' ? 34 : 0;
      anim = inner(o).animate([
        {transform: 'translate(0,0) scale(1)', opacity: 1},
        {transform: 'translate(' + (to.x - from.x) + 'px,' + (to.y - from.y + lift) + 'px) scale(.45)', opacity: 0}
      ], {duration: 380, easing: 'cubic-bezier(.5,0,.75,0)', fill: 'forwards'});
    } else {
      anim = inner(o).animate([{opacity: 1, transform: 'scale(1)'}, {opacity: 0, transform: 'scale(.7)'}],
        {duration: 220, easing: 'ease-in', fill: 'forwards'});
    }
    anim.onfinish = function(){ o.marker.remove(); };
  });

  // markers arriving: spring out of the cluster they came from, or pop in
  created.forEach(function(o){
    if (reduce) return;
    var src = zoomingOut ? null : nearest(oldClusters, px(o.lngLat), 200);
    var lift = o.kind === 'p' ? 34 : 0;
    if (src){
      var a = px(src.lngLat), p = px(o.lngLat);
      inner(o).animate([
        {transform: 'translate(' + (a.x - p.x) + 'px,' + (a.y - p.y + lift) + 'px) scale(.45)', opacity: 0},
        {offset: .35, opacity: 1},
        {transform: 'translate(0,0) scale(1)', opacity: 1}
      ], {duration: 560, easing: 'cubic-bezier(.22,1.25,.36,1)'});
    } else {
      inner(o).animate([
        {transform: 'translateY(8px) scale(.6)', opacity: 0},
        {transform: 'translateY(0) scale(1)', opacity: 1}
      ], {duration: 420, delay: Math.random() * 120, easing: 'cubic-bezier(.22,1.25,.36,1)', fill: 'backwards'});
    }
  });
  highlight(state.current);
}

var raf = 0;
function schedule(){ if (!raf) raf = requestAnimationFrame(function(){ raf = 0; updateMarkers(); }); }
map.on('move', schedule);
map.on('moveend', schedule);
map.on('resize', schedule);

function resetMarkers(){
  Object.keys(onScreen).forEach(function(k){ onScreen[k].marker.remove(); });
  onScreen = {}; lastZ = null;
  buildIndex(); updateMarkers();
}
function fitVisible(){
  var v = visible(); if (!v.length) return;
  var bb = new maplibregl.LngLatBounds();
  v.forEach(function(it){ bb.extend([it.lng, it.lat]); });
  map.fitBounds(bb, {padding: {top: 90, bottom: 60, left: 70, right: 70}, maxZoom: 14, duration: 1100, easing: easeInOut});
}
function highlight(id){
  document.querySelectorAll('.tile.on').forEach(function(p){ p.classList.remove('on'); p.parentNode.classList.remove('top'); });
  if (!id) return;
  var p = document.querySelector('.tile[data-id="' + id + '"]');
  if (p){ p.classList.add('on'); p.parentNode.classList.add('top'); }
}

/* ---------- panel ---------- */
function visible(){
  return state.items.filter(function(it){
    return (state.sem === 'all' || it.semester === state.sem) && (state.con === 'all' || it.concept === state.con);
  });
}
function photoUrl(it, f){ return 'img/' + it.semester + '/' + f; }
function usedConcepts(){
  var used = {}; state.items.forEach(function(it){ used[it.concept] = 1; });
  return Object.keys(CONCEPTS).filter(function(k){ return used[k]; });
}

function renderStatic(){
  var cons = usedConcepts();
  $('introIdeas').innerHTML = cons.map(function(k){
    return '<li style="--c:var(--' + k + ')"><b>' + esc(CONCEPTS[k].name) + '</b><span>' + esc(CONCEPTS[k].def) + '</span></li>';
  }).join('');
  $('legend').innerHTML = cons.map(function(k){
    return '<span style="--c:var(--' + k + ')"><i></i>' + esc(CONCEPTS[k].name) + '</span>';
  }).join('');
  var n = state.items.length, s = state.semesters.length;
  $('stats').innerHTML = '<b>' + n + '</b> images · <b>' + s + '</b> ' + (s === 1 ? 'semester' : 'semesters') + ' · <b>' + cons.length + '</b> ideas';
}
function renderFilters(){
  var sems = [{id:'all', label:'All semesters'}].concat(state.semesters);
  $('semesters').innerHTML = sems.map(function(s){
    return '<button type="button" class="chip" data-sem="'+esc(s.id)+'" aria-pressed="'+(state.sem===s.id)+'">'+esc(s.label)+'</button>';
  }).join('');
  $('concepts').innerHTML = ['all'].concat(usedConcepts()).map(function(k){
    if (k === 'all') return '<button type="button" class="chip" data-con="all" aria-pressed="'+(state.con==='all')+'">All ideas</button>';
    return '<button type="button" class="chip" data-con="'+k+'" style="--c:var(--'+k+')" aria-pressed="'+(state.con===k)+'"><i></i>'+esc(CONCEPTS[k].name)+'</button>';
  }).join('');
}
function renderList(){
  var v = visible();
  $('count').textContent = v.length + (v.length === 1 ? ' place' : ' places');
  $('list').innerHTML = v.length ? v.map(function(it){
    return '<li><button type="button" data-id="'+esc(it.id)+'" style="--c:var(--'+esc(it.concept)+')">'
      + '<img loading="lazy" src="'+esc(thumbUrl(it))+'" alt="" width="72" height="72">'
      + '<span><em>'+esc(CONCEPTS[it.concept].name)+'</em><b>'+esc(it.title)+'</b><span>'+esc(it.place)+'</span></span></button></li>';
  }).join('') : '<li class="empty">No places for this choice yet.</li>';
}
function render(){ renderFilters(); renderList(); resetMarkers(); }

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
  $('detail').style.setProperty('--c', 'var(--' + it.concept + ')');
  $('gallery').innerHTML = it.photos.map(function(f, i){
    return '<button type="button" class="slide" data-i="'+i+'" aria-label="Open photo '+(i+1)+' full screen">'
      + '<img src="'+esc(photoUrl(it, f))+'" alt="'+esc(it.title)+(it.photos.length>1?' — photo '+(i+1):'')+'"'+(i?' loading="lazy"':'')+'></button>';
  }).join('');
  $('gallery').scrollLeft = 0;
  $('gcount').textContent = it.photos.length > 1 ? '1 / ' + it.photos.length : '';
  $('dots').innerHTML = it.photos.length > 1 ? it.photos.map(function(_, i){
    return '<button type="button" data-i="'+i+'" aria-label="Photo '+(i+1)+'" aria-current="'+(i===0)+'"></button>';
  }).join('') : '';
  $('dmeta').innerHTML = '<i>'+esc(CONCEPTS[it.concept].name)+'</i><span>'+esc(semLabel(it.semester))+' · '+esc(it.course)+'</span>';
  $('dtitle').textContent = it.title;
  $('dplace').textContent = it.place;
  $('dloc').textContent = LOCNOTE[it.loc] || '';
  $('dtext').innerHTML = it.text.split(/\n\n+/).map(function(p){ return '<p>'+esc(p)+'</p>'; }).join('');
  $('panel').scrollTop = 0;
  if (window.innerWidth <= 820 && !fromMap) $('detail').scrollIntoView({block: 'start'});
  if (location.hash !== '#' + id) history.replaceState(null, '', '#' + id);
  map.flyTo({center: [it.lng, it.lat], zoom: Math.max(map.getZoom(), MAXCLUSTER + 0.6), speed: 0.8, curve: 1.5, essential: true,
    padding: {top: 80, bottom: 0, left: 0, right: 0}});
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

/* ---------- lightbox ---------- */
var lb = { seq: [], i: 0, open: false, lastFocus: null };
function lbSequence(){
  var seq = [];
  visible().forEach(function(it){ it.photos.forEach(function(f, j){ seq.push({it: it, j: j}); }); });
  return seq;
}
function lbShow(dir){
  var e = lb.seq[lb.i], it = e.it;
  var img = new Image();
  img.src = 'img/' + it.semester + '/full/' + it.photos[e.j];
  img.onerror = function(){ img.onerror = null; img.src = photoUrl(it, it.photos[e.j]); };
  img.alt = it.title + (it.photos.length > 1 ? ' — photo ' + (e.j + 1) : '');
  img.className = 'lbimg';
  var stage = $('lbstage');
  var old = stage.querySelector('.lbimg:not(.out)');
  stage.appendChild(img);
  if (!reduce && dir) {
    img.animate([{opacity: 0, transform: 'translateX(' + dir * 48 + 'px)'}, {opacity: 1, transform: 'none'}],
      {duration: 340, easing: 'cubic-bezier(.2,.8,.2,1)'});
  }
  if (old) {
    old.classList.add('out');
    if (reduce) old.remove();
    else old.animate([{opacity: 1, transform: 'none'}, {opacity: 0, transform: 'translateX(' + -dir * 48 + 'px)'}],
      {duration: 240, fill: 'forwards'}).onfinish = function(){ old.remove(); };
  }
  $('lbcap').innerHTML = '<i style="--c:var(--' + it.concept + ')">' + esc(CONCEPTS[it.concept].name) + '</i>'
    + '<b>' + esc(it.title) + '</b><span>' + esc(it.place) + '</span>';
  $('lbn').textContent = (lb.i + 1) + ' / ' + lb.seq.length;
  if (it.id !== state.current) open(it.id, true);
  return img;
}
function lbOpen(id, j, fromEl){
  lb.seq = lbSequence();
  lb.i = Math.max(0, lb.seq.findIndex(function(e){ return e.it.id === id && e.j === j; }));
  lb.lastFocus = document.activeElement;
  var box = $('lightbox');
  box.hidden = false; lb.open = true; document.body.classList.add('lbon');
  $('lbstage').innerHTML = '';
  var img = lbShow(0);
  if (!reduce){
    box.animate([{opacity: 0}, {opacity: 1}], {duration: 260});
    var grow = function(){
      var t = img.getBoundingClientRect();
      if (!fromEl || !t.width){ img.animate([{opacity: 0, transform: 'scale(.96)'}, {opacity: 1, transform: 'none'}], {duration: 360, easing: 'cubic-bezier(.2,.8,.2,1)'}); return; }
      var nw = img.naturalWidth || t.width, nh = img.naturalHeight || t.height, k = Math.min(t.width / nw, t.height / nh);
      t = {left: t.left + (t.width - nw*k)/2, top: t.top + (t.height - nh*k)/2, width: nw*k, height: nh*k};
      var r = fromEl.getBoundingClientRect(), s = Math.max(r.width / t.width, r.height / t.height);
      img.animate([
        {transform: 'translate(' + (r.left + r.width/2 - (t.left + t.width/2)) + 'px,' + (r.top + r.height/2 - (t.top + t.height/2)) + 'px) scale(' + s + ')'},
        {transform: 'none'}
      ], {duration: 460, easing: 'cubic-bezier(.2,.8,.2,1)'});
    };
    if (img.complete) grow(); else img.addEventListener('load', grow, {once: true});
  }
  $('lbClose').focus();
}
function lbClose(){
  if (!lb.open) return;
  lb.open = false;
  var box = $('lightbox');
  var done = function(){ box.hidden = true; document.body.classList.remove('lbon'); $('lbstage').innerHTML = ''; };
  if (reduce) done(); else box.animate([{opacity: 1}, {opacity: 0}], {duration: 200}).onfinish = done;
  var e = lb.seq[lb.i];
  if (e){ var g = $('gallery'); g.scrollLeft = g.clientWidth * e.j; }
  if (lb.lastFocus && lb.lastFocus.focus) lb.lastFocus.focus({preventScroll: true});
}
function lbStep(d){
  if (lb.seq.length < 2) return;
  lb.i = (lb.i + d + lb.seq.length) % lb.seq.length;
  lbShow(d);
}
$('lbClose').addEventListener('click', lbClose);
$('lbPrev').addEventListener('click', function(){ lbStep(-1); });
$('lbNext').addEventListener('click', function(){ lbStep(1); });
$('lbstage').addEventListener('click', function(e){ if (e.target === this) lbClose(); });
(function(){
  var x0 = null, y0 = null;
  $('lightbox').addEventListener('touchstart', function(e){ x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, {passive: true});
  $('lightbox').addEventListener('touchend', function(e){
    if (x0 === null) return;
    var dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) lbStep(dx < 0 ? 1 : -1);
    else if (dy > 90) lbClose();
    x0 = null;
  });
})();

/* ---------- intro ---------- */
function showIntro(){
  var el = $('intro'); el.hidden = false; el.scrollTop = 0;
  if (!reduce){
    el.animate([{opacity: 0}, {opacity: 1}], {duration: 260});
    el.querySelector('.introcard').animate([{opacity: 0, transform: 'translateY(18px) scale(.98)'}, {opacity: 1, transform: 'none'}],
      {duration: 520, easing: 'cubic-bezier(.2,.8,.2,1)'});
  }
  $('introGo').focus({preventScroll: true});
}
function hideIntro(){
  var el = $('intro'); if (el.hidden) return;
  store.set('wos-intro', '1');
  var done = function(){ el.hidden = true; };
  if (reduce) done(); else el.animate([{opacity: 1}, {opacity: 0}], {duration: 220}).onfinish = done;
  $('aboutBtn').focus({preventScroll: true});
}
$('aboutBtn').addEventListener('click', showIntro);
$('introGo').addEventListener('click', hideIntro);
$('introX').addEventListener('click', hideIntro);
$('intro').addEventListener('click', function(e){ if (e.target === this) hideIntro(); });

/* ---------- events ---------- */
$('semesters').addEventListener('click', function(e){ var b = e.target.closest('[data-sem]'); if (!b) return; state.sem = b.dataset.sem; close(); render(); fitVisible(); });
$('concepts').addEventListener('click', function(e){ var b = e.target.closest('[data-con]'); if (!b) return; state.con = b.dataset.con; close(); render(); fitVisible(); });
$('list').addEventListener('click', function(e){ var b = e.target.closest('[data-id]'); if (b) open(b.dataset.id, false); });
$('list').addEventListener('mouseover', function(e){ var b = e.target.closest('[data-id]'); highlight(b ? b.dataset.id : state.current); });
$('list').addEventListener('mouseleave', function(){ highlight(state.current); });
$('back').addEventListener('click', function(){ close(); fitVisible(); });
$('prev').addEventListener('click', function(){ step(-1); });
$('next').addEventListener('click', function(){ step(1); });
$('gallery').addEventListener('click', function(e){
  var s = e.target.closest('.slide'); if (!s || !state.current) return;
  lbOpen(state.current, +s.dataset.i, s.querySelector('img'));
});
$('dots').addEventListener('click', function(e){
  var b = e.target.closest('[data-i]'); if (!b) return;
  var g = $('gallery'); g.scrollTo({left: g.clientWidth * +b.dataset.i, behavior: 'smooth'});
});
$('gallery').addEventListener('scroll', function(){
  var g = $('gallery'), i = Math.round(g.scrollLeft / Math.max(1, g.clientWidth));
  document.querySelectorAll('#dots button').forEach(function(b, j){ b.setAttribute('aria-current', String(j === i)); });
  var n = g.children.length; if (n > 1) $('gcount').textContent = (i + 1) + ' / ' + n;
});
document.addEventListener('keydown', function(e){
  if (!$('intro').hidden){ if (e.key === 'Escape') hideIntro(); return; }
  if (lb.open){
    if (e.key === 'ArrowRight') lbStep(1); else if (e.key === 'ArrowLeft') lbStep(-1); else if (e.key === 'Escape') lbClose();
    return;
  }
  if ($('detail').hidden || /input|textarea/i.test(e.target.tagName)) return;
  if (e.key === 'ArrowRight') step(1); else if (e.key === 'ArrowLeft') step(-1); else if (e.key === 'Escape') close();
});
window.addEventListener('hashchange', function(){ var id = location.hash.slice(1); if (id && id !== state.current) open(id, false); });

/* ---------- load ---------- */
fetch('data/semesters.json').then(function(r){ return r.json(); }).then(function(sems){
  state.semesters = sems;
  return Promise.all(sems.map(function(s){ return fetch(s.file).then(function(r){ return r.json(); }); }));
}).then(function(files){
  files.forEach(function(f){ state.items = state.items.concat(f.items); });
  state.items.forEach(function(it){ state.byId[it.id] = it; });
  renderStatic(); render();
  var id = location.hash.slice(1);
  if (id && state.byId[id]) open(id, false);
  else {
    setTimeout(fitVisible, 300);
    if (!store.get('wos-intro')) showIntro();
  }
}).catch(function(){
  $('list').innerHTML = '<li class="empty">The places could not be loaded. Please reload the page.</li>';
});
})();
