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

var state = { items: [], byId: {}, semesters: [], sem: 'all', con: 'all', q: '', terms: [], view: 'map', current: null };

/* ---------- text helpers ---------- */
// Same-length folding, so positions in the folded text match the original: "Kavaklıdere" is found by "kavaklidere".
var FOLD = {'ı':'i','İ':'i','’':"'",'‘':"'",'“':'"','”':'"'};
function fold(s){
  var out = '';
  for (var i = 0; i < s.length; i++){
    var c = s[i];
    out += FOLD[c] || (c < '\u0080' ? c.toLowerCase() : (c.normalize('NFD')[0] || c).toLowerCase()[0]);
  }
  return out;
}
function hl(s){                       // escape, and mark the search words
  s = String(s == null ? '' : s);
  var words = state.terms.filter(function(t){ return t.length > 1; });
  if (!words.length) return esc(s);
  var f = fold(s), hits = [];
  words.forEach(function(t){ var i = -1; while ((i = f.indexOf(t, i + 1)) > -1) hits.push([i, i + t.length]); });
  hits.sort(function(a, b){ return a[0] - b[0]; });
  var out = '', at = 0;
  hits.forEach(function(h){
    if (h[1] <= at) return;
    var from = Math.max(at, h[0]);
    out += esc(s.slice(at, from)) + '<mark>' + esc(s.slice(from, h[1])) + '</mark>'; at = h[1];
  });
  return out + esc(s.slice(at));
}
function excerpt(it){                 // the opening lines, or the passage that matches the search
  var t = it.text.replace(/\s+/g, ' '), start = 0;
  if (state.terms.length){
    var f = fold(t);
    for (var i = 0; i < state.terms.length; i++){
      var at = state.terms[i].length > 1 ? f.indexOf(state.terms[i]) : -1;
      if (at > 90){ start = t.indexOf(' ', at - 50) + 1; break; }
      if (at > -1) break;
    }
  }
  var cut = t.slice(start, start + 260);
  if (start + 260 < t.length) cut = cut.slice(0, cut.lastIndexOf(' ')) + '…';
  return (start ? '… ' : '') + cut;
}
function idea(k){ return '<span class="idea" style="--c:var(--' + esc(k) + ')"><i></i>' + esc(CONCEPTS[k].name) + '</span>'; }
function photosN(it){ return it.photos.length + (it.photos.length === 1 ? ' photo' : ' photos'); }
function ratio(it, i){ var z = it.sizes && it.sizes[i || 0]; return z ? z[0] / z[1] : 1; }
var small = window.matchMedia('(max-width:820px)');

/* ---------- map ---------- */
var theme = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
var TILES = 'https://tiles.openfreemap.org/styles/';
var tries = [], styleOk = false, styleTimer = 0;
function stylesFor(t){ return t === 'dark' ? [TILES + 'dark', TILES + 'positron'] : [TILES + 'positron']; }
function plainStyle(){
  return {version: 8, sources: {}, layers: [{id: 'bg', type: 'background', paint: {'background-color': theme === 'dark' ? '#17181b' : '#eceef1'}}]};
}
tries = stylesFor(theme);

var map = new maplibregl.Map({
  container: 'map', style: tries.shift(), center: [32.80, 39.90], zoom: 10.6,
  minZoom: 8, maxZoom: 18.5, attributionControl: {compact: true},
  dragRotate: false, pitchWithRotate: false, fadeDuration: 250
});
map.touchZoomRotate.disableRotation();
map.addControl(new maplibregl.NavigationControl({showCompass: false}), 'top-left');
map.scrollZoom.setWheelZoomRate(1/300);

function watchStyle(){ styleOk = false; clearTimeout(styleTimer); styleTimer = setTimeout(function(){ if (!styleOk) nextStyle(); }, 7000); }
function nextStyle(){                  // the next street map in line, or a plain ground when none loads
  if (tries.length){ watchStyle(); map.setStyle(tries.shift(), {diff: false}); }
  else { styleOk = true; clearTimeout(styleTimer); map.setStyle(plainStyle(), {diff: false}); $('mapnote').hidden = false; }
}
map.on('style.load', function(){ styleOk = true; clearTimeout(styleTimer); });
map.on('error', function(){ if (!styleOk) nextStyle(); });
watchStyle();

/* ---------- light and dark ---------- */
function labelTheme(){
  var to = 'Switch to ' + (theme === 'dark' ? 'light' : 'dark') + ' mode';
  $('themeBtn').setAttribute('aria-label', to); $('themeBtn').title = to;
  document.querySelector('meta[name="theme-color"]').content = theme === 'dark' ? '#000000' : '#ffffff';
}
$('themeBtn').addEventListener('click', function(){
  theme = theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = theme; store.set('wos-theme', theme);
  labelTheme(); $('mapnote').hidden = true;
  tries = stylesFor(theme); nextStyle();
});
labelTheme();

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
  var wrap = document.createElement('div'); wrap.className = 'mk'; wrap.style.setProperty('--c0', 'var(--' + it.concept + ')');
  var b = document.createElement('button');
  b.type = 'button'; b.className = 'tile mount'; b.dataset.id = it.id;
  b.style.setProperty('--c', 'var(--' + it.concept + ')');
  b.setAttribute('aria-label', it.title + ', ' + CONCEPTS[it.concept].name + ', ' + it.place);
  b.innerHTML = '<img alt="" src="' + esc(thumbUrl(it)) + '" draggable="false">';
  b.addEventListener('click', function(e){ e.stopPropagation(); open(it.id, {fromMap: true}); });
  b.addEventListener('pointerenter', function(e){ if (e.pointerType === 'mouse') peekSoon(it, b); });
  b.addEventListener('pointerleave', hidePeek);
  b.addEventListener('focus', function(){ if (b.matches(':focus-visible')) showPeek(it, b); });
  b.addEventListener('blur', hidePeek);
  wrap.appendChild(b);
  return wrap;
}
function mixStrip(ids){                // a stack's strip is split between the ideas inside it
  var n = {}, at = 0, stops = [];
  ids.forEach(function(id){ var k = state.byId[id].concept; n[k] = (n[k] || 0) + 1; });
  Object.keys(CONCEPTS).forEach(function(k){
    if (!n[k]) return;
    var to = at + n[k] / ids.length * 100;
    stops.push('var(--' + k + ') ' + at.toFixed(1) + '% ' + to.toFixed(1) + '%'); at = to;
  });
  return '<i class="mix" style="background:linear-gradient(90deg,' + stops.join(',') + ')"></i>';
}
function clusterEl(f){
  var wrap = document.createElement('div'); wrap.className = 'mk mkc';
  var b = document.createElement('button');
  b.type = 'button'; b.className = 'stack';
  var cid = f.properties.cluster_id, coords = f.geometry.coordinates;
  var ids = index.getLeaves(cid, Infinity).map(function(l){ return l.properties.id; });
  b.dataset.ids = ids.join(' ');
  b.setAttribute('aria-label', ids.length + ' places here. Open the stack');
  b.innerHTML = ids.slice(0, 3).map(function(id, i){
    var it = state.byId[id];
    return '<span class="card mount c' + i + '"><img alt="" src="' + esc(thumbUrl(it)) + '" draggable="false">' + (i ? '' : mixStrip(ids)) + '</span>';
  }).reverse().join('') + '<span class="num">' + ids.length + '</span>';
  var zoomIn = function(){
    hideTray();
    var z = Math.min(index.getClusterExpansionZoom(cid), MAXCLUSTER + 1);
    map.easeTo({center: coords, zoom: Math.max(z, map.getZoom() + 1), duration: 900, easing: easeInOut});
  };
  var stack = {ids: ids, el: b, zoomIn: zoomIn}, pointer = '';
  b.addEventListener('pointerdown', function(e){ pointer = e.pointerType; });
  b.addEventListener('click', function(e){
    e.stopPropagation();
    if (e.detail === 0 || (pointer && pointer !== 'mouse')) showTray(stack, true, e.detail === 0); else zoomIn();
  });
  b.addEventListener('pointerenter', function(e){ if (e.pointerType === 'mouse') traySoon(stack); });
  b.addEventListener('pointerleave', function(e){ if (e.pointerType === 'mouse') trayLeave(); });
  wrap.appendChild(b);
  return wrap;
}

/* ---------- preview card and stack tray ---------- */
var peekTimer = 0, trayTimer = 0, trayFor = null, traySticky = false;
function beside(box, anchor){          // next to the marker, on the side with room, always inside the map
  var w = $('mapwrap').getBoundingClientRect(), a = anchor.getBoundingClientRect(), gap = 10, edge = 10;
  var bw = box.offsetWidth, bh = box.offsetHeight;
  var l = a.left - w.left, t = a.top - w.top, x, y = t + a.height / 2 - bh / 2;
  if (l + a.width + gap + bw + edge <= w.width) x = l + a.width + gap;
  else if (l - gap - bw >= edge) x = l - gap - bw;
  else {
    x = l + a.width / 2 - bw / 2;
    y = t - gap - bh >= edge ? t - gap - bh : t + a.height + gap;
  }
  box.style.left = Math.round(Math.max(edge, Math.min(x, w.width - bw - edge))) + 'px';
  box.style.top = Math.round(Math.max(edge, Math.min(y, w.height - bh - edge))) + 'px';
}
function appear(box){
  if (!reduce) box.animate([{opacity: 0, transform: 'scale(.97)'}, {opacity: 1, transform: 'none'}], {duration: 150, easing: 'ease-out'});
}
function showPeek(it, anchor){
  clearTimeout(peekTimer);
  if (map.isMoving() || !anchor.isConnected || it.id === state.current) return;
  hideTray();
  var p = $('peek');
  p.style.setProperty('--c', 'var(--' + it.concept + ')');
  p.innerHTML = '<img alt="" style="aspect-ratio:' + Math.max(.86, ratio(it)).toFixed(3) + ';background-image:url(' + esc(thumbUrl(it)) + ')" src="' + esc(photoUrl(it, it.photos[0])) + '">'
    + '<div>' + idea(it.concept) + '<b>' + hl(it.title) + '</b><span class="pl">' + hl(it.place) + '</span>'
    + '<p class="ex">' + hl(excerpt(it)) + '</p><span class="m">' + esc(semLabel(it.semester)) + ', ' + photosN(it) + '</span></div>';
  p.hidden = false; beside(p, anchor); appear(p);
}
function peekSoon(it, anchor){ clearTimeout(peekTimer); peekTimer = setTimeout(function(){ showPeek(it, anchor); }, 90); }
function hidePeek(){ clearTimeout(peekTimer); $('peek').hidden = true; }

function trayPreview(it){
  var d = $('tray').querySelector('.tprev'); if (!d) return;
  d.innerHTML = '<img alt="" src="' + esc(photoUrl(it, it.photos[0])) + '" style="background-image:url(' + esc(thumbUrl(it)) + ')">'
    + '<div>' + idea(it.concept) + '<b>' + hl(it.title) + '</b><span class="pl">' + hl(it.place) + '</span><p class="ex">' + hl(excerpt(it)) + '</p></div>';
  $('tray').querySelectorAll('[data-id]').forEach(function(b){ b.classList.toggle('on', b.dataset.id === it.id); });
}
function showTray(stack, sticky, focus){
  clearTimeout(trayTimer);
  if (map.isMoving() || !stack.el.isConnected) return;
  if (trayFor === stack){ traySticky = traySticky || sticky; if (focus) $('tray').querySelector('[data-id]').focus(); return; }
  hidePeek();
  trayFor = stack; traySticky = !!sticky;
  var t = $('tray'), its = stack.ids.map(function(id){ return state.byId[id]; });
  its.sort(function(a, b){ return state.items.indexOf(a) - state.items.indexOf(b); });
  t.style.setProperty('--cols', Math.max(3, Math.min(4, its.length)));
  t.innerHTML = '<div class="thead"><b>' + its.length + ' places here</b><button type="button" class="tzoom">Zoom in</button></div>'
    + '<ul>' + its.map(function(it){
      return '<li><button type="button" data-id="' + esc(it.id) + '" style="--c:var(--' + it.concept + ')"><span class="mount"><img alt="" src="' + esc(thumbUrl(it)) + '"></span>'
        + '<span class="tt"><b>' + esc(it.title) + '</b><span>' + esc(it.place) + '</span></span></button></li>';
    }).join('') + '</ul><div class="tprev" aria-hidden="true"></div>';
  t.hidden = false; trayPreview(its[0]); beside(t, stack.el); appear(t);
  stack.el.classList.add('open');
  if (focus) t.querySelector('[data-id]').focus();
}
function traySoon(stack){ clearTimeout(trayTimer); trayTimer = setTimeout(function(){ showTray(stack, false); }, 110); }
function trayLeave(){ clearTimeout(trayTimer); if (!traySticky) trayTimer = setTimeout(hideTray, 260); }
function hideTray(){
  clearTimeout(trayTimer);
  if (!trayFor) return;
  trayFor.el.classList.remove('open');
  trayFor = null; traySticky = false; $('tray').hidden = true;
}
$('tray').addEventListener('pointerenter', function(){ clearTimeout(trayTimer); });
$('tray').addEventListener('pointerleave', function(e){ if (e.pointerType === 'mouse') trayLeave(); });
['pointerover', 'focusin'].forEach(function(ev){
  $('tray').addEventListener(ev, function(e){ var b = e.target.closest('[data-id]'); if (b) trayPreview(state.byId[b.dataset.id]); });
});
$('tray').addEventListener('click', function(e){
  var b = e.target.closest('[data-id]');
  if (b) open(b.dataset.id, {fromMap: true});
  else if (e.target.closest('.tzoom')) trayFor.zoomIn();
});
document.addEventListener('pointerdown', function(e){
  if (trayFor && !e.target.closest('#tray') && !trayFor.el.contains(e.target)) hideTray();
});
map.on('movestart', function(){ hidePeek(); hideTray(); });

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
var needFit = false;
function fitVisible(){
  if (state.view !== 'map'){ needFit = true; return; }
  needFit = false;
  var v = visible(); if (!v.length) return;
  var bb = new maplibregl.LngLatBounds();
  v.forEach(function(it){ bb.extend([it.lng, it.lat]); });
  map.fitBounds(bb, {padding: {top: 90, bottom: 50, left: 70, right: 70}, maxZoom: 14, duration: 1100, easing: easeInOut});
}
// the lowest zoom, from street level up, at which this place stands on its own
function soloZoom(it){
  for (var z = 15; z <= MAXCLUSTER; z++){
    var alone = index.getClusters([it.lng - .02, it.lat - .02, it.lng + .02, it.lat + .02], z)
      .some(function(f){ return f.properties.id === it.id; });
    if (alone) return z + .05;
  }
  return MAXCLUSTER + 1.05;
}
function flyTo(it){
  map.flyTo({center: [it.lng, it.lat], zoom: Math.max(map.getZoom(), soloZoom(it)), offset: [0, 34], speed: 0.9, curve: 1.5, essential: true});
  map.once('moveend', function(){ if (state.current === it.id) highlight(it.id); });
}
function highlight(id){
  document.querySelectorAll('.mk .on').forEach(function(p){ p.classList.remove('on'); p.parentNode.classList.remove('top'); });
  document.querySelector('.app').classList.toggle('picked', !!state.current);
  if (!id) return;
  // look only at live markers: ones that are animating away are still in the page
  var k = Object.keys(onScreen).filter(function(k){ var d = inner(onScreen[k]).dataset; return d.id === id || (' ' + d.ids + ' ').indexOf(' ' + id + ' ') > -1; })[0];
  var p = k && inner(onScreen[k]);
  if (p){ p.classList.add('on'); p.parentNode.classList.add('top'); }
}

/* ---------- panel ---------- */
function visible(){
  return state.items.filter(function(it){
    return (state.sem === 'all' || it.semester === state.sem) && (state.con === 'all' || it.concept === state.con)
      && state.terms.every(function(t){ return it.find.indexOf(t) > -1; });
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
  var n = state.items.length, s = state.semesters.length;
  var stats = '<b>' + n + '</b> images, <b>' + s + '</b> ' + (s === 1 ? 'semester' : 'semesters') + ', <b>' + cons.length + '</b> ideas';
  document.querySelectorAll('[data-stats]').forEach(function(p){ p.innerHTML = stats; });
}
function renderFilters(){
  var sems = [{id:'all', label:'All semesters'}].concat(state.semesters);
  $('semesters').innerHTML = sems.map(function(s){
    return '<button type="button" class="chip" data-sem="'+esc(s.id)+'" aria-pressed="'+(state.sem===s.id)+'">'+esc(s.label)+'</button>';
  }).join('');
  $('concepts').innerHTML = ['all'].concat(usedConcepts()).map(function(k){
    if (k === 'all') return '<button type="button" class="chip" data-con="all" aria-pressed="'+(state.con==='all')+'">All ideas</button>';
    return '<button type="button" class="chip" data-con="'+k+'" style="--c:var(--'+k+')" aria-pressed="'+(state.con===k)+'"><i></i>'+esc(CONCEPTS[k].name)+' <small>'+state.items.filter(function(it){ return it.concept === k && (state.sem === 'all' || it.semester === state.sem); }).length+'</small></button>';
  }).join('');
}
var EMPTY = function(){
  return '<div class="empty"><p>No places match ' + (state.q ? '“' + esc(state.q) + '”' : 'this choice') + (state.q && (state.sem !== 'all' || state.con !== 'all') ? ' with these filters' : '') + '.</p>'
    + '<button type="button" class="chip" data-clear>Show all places</button></div>';
};
function renderList(){
  var v = visible();
  $('count').textContent = v.length + (v.length === 1 ? ' place' : ' places');
  $('list').innerHTML = v.length ? v.map(function(it){
    return '<li><button type="button" data-id="'+esc(it.id)+'" style="--c:var(--'+esc(it.concept)+')">'
      + '<span class="mount"><img loading="lazy" src="'+esc(thumbUrl(it))+'" alt="" width="72" height="72"></span>'
      + '<span class="lt">'+idea(it.concept)+'<b>'+hl(it.title)+'</b><span class="pl">'+hl(it.place)+'</span><span class="ex">'+hl(excerpt(it))+'</span></span></button></li>';
  }).join('') : '<li>' + EMPTY() + '</li>';
}

/* ---------- contact sheet ---------- */
var sheetDirty = true;
function renderSheet(){
  if (state.view !== 'sheet'){ sheetDirty = true; return; }
  sheetDirty = false;
  var v = visible();
  $('cards').innerHTML = v.length ? v.map(function(it){
    return '<article class="cd'+(it.id === state.current ? ' on' : '')+'" data-id="'+esc(it.id)+'" style="--c:var(--'+esc(it.concept)+')">'
      + '<button type="button" class="cdopen" aria-label="Read: '+esc(it.title)+'">'
      + '<span class="mount"><img loading="lazy" alt="" src="'+esc(photoUrl(it, it.photos[0]))+'" style="aspect-ratio:'+ratio(it).toFixed(4)+'"></span>'
      + '<span class="cdmeta">'+idea(it.concept)+'<span>'+esc(semLabel(it.semester))+(it.photos.length > 1 ? ', '+photosN(it) : '')+'</span></span>'
      + '<b class="cdt">'+hl(it.title)+'</b><span class="ex">'+hl(excerpt(it))+'</span></button>'
      + '<button type="button" class="cdloc" title="Show on the map"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-6.5-6.2-6.5-11.2a6.5 6.5 0 0 1 13 0C18.5 14.8 12 21 12 21z"/><circle cx="12" cy="9.8" r="2.3"/></svg>'
      + '<span>'+hl(it.place)+'</span><span class="sr">. Show on the map</span></button></article>';
  }).join('') : EMPTY();
  layoutSheet();
}
function layoutSheet(){                // columns of uneven heights, filled in reading order
  var box = $('cards'), cards = [].slice.call(box.querySelectorAll('.cd')), W = box.clientWidth;
  if (!cards.length || !W){ box.style.height = ''; return; }
  var sm = small.matches, gap = sm ? 14 : 30, rowGap = sm ? 22 : 40;
  var n = sm ? 2 : Math.max(2, Math.min(6, Math.floor((W + gap) / (264 + gap)))), w = (W - gap * (n - 1)) / n;
  cards.forEach(function(c){ c.style.width = w + 'px'; });
  var hs = cards.map(function(c){ return c.offsetHeight; }), cols = [];
  for (var i = 0; i < n; i++) cols.push(0);
  cards.forEach(function(c, i){
    var k = 0; cols.forEach(function(h, j){ if (h < cols[k] - 1) k = j; });
    c.style.transform = 'translate(' + (k * (w + gap)).toFixed(1) + 'px,' + cols[k].toFixed(1) + 'px)';
    cols[k] += hs[i] + rowGap;
  });
  box.style.height = Math.max.apply(null, cols) + 'px';
}
var sheetW = 0;
new ResizeObserver(function(){ var w = $('cards').clientWidth; if (w && w !== sheetW){ sheetW = w; layoutSheet(); } }).observe($('cards'));
if (document.fonts && document.fonts.ready) document.fonts.ready.then(layoutSheet);
if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', layoutSheet);

function render(){ renderFilters(); renderList(); renderSheet(); resetMarkers(); }

/* ---------- views and addresses ---------- */
var scrolls = {map: 0, sheet: 0};
function base(){ return state.view === 'sheet' ? '#contact-sheet' : location.pathname + location.search; }
function setView(v){
  if (v === state.view) return;
  hidePeek(); hideTray();
  if (small.matches) scrolls[state.view] = window.scrollY;
  state.view = v; $('app').dataset.view = v;
  $('vMap').setAttribute('aria-pressed', String(v === 'map')); $('vSheet').setAttribute('aria-pressed', String(v === 'sheet'));
  $('sheet').hidden = v !== 'sheet'; $('mapwrap').inert = v === 'sheet';
  $('backLabel').textContent = v === 'sheet' ? 'Contact sheet' : 'All places';
  if (!state.current) history.replaceState(null, '', base());
  if (small.matches) window.scrollTo(0, scrolls[v]);
  if (v === 'sheet'){
    if (sheetDirty) renderSheet(); else layoutSheet();
    markCard(true);
  } else {
    map.resize();
    if (state.current) flyTo(state.byId[state.current]); else if (needFit) fitVisible();
    updateMarkers();
  }
  facts();
}
function markCard(scroll){
  document.querySelectorAll('.cd.on').forEach(function(c){ c.classList.remove('on'); });
  var c = state.current && document.querySelector('.cd[data-id="' + state.current + '"]');
  if (!c) return;
  c.classList.add('on');
  if (scroll && state.view === 'sheet' && !small.matches) c.scrollIntoView({block: 'nearest', behavior: reduce ? 'auto' : 'smooth'});
}

var LOCNOTE = {
  gps: '',
  approx: 'Location given by the student as approximate.',
  landmark: 'Placed at the landmark the student named.',
  campus: 'No coordinates were given; shown at an approximate spot on campus.'
};
function semLabel(id){ var s = state.semesters.filter(function(x){return x.id===id;})[0]; return s ? s.label : id; }

var lastFocus = null;
function facts(){                      // place, coordinates, semester
  var it = state.byId[state.current]; if (!it) return;
  var c = it.loc === 'campus' ? '' : Math.abs(it.lat).toFixed(4) + '° ' + (it.lat < 0 ? 'S' : 'N') + ', ' + Math.abs(it.lng).toFixed(4) + '° ' + (it.lng < 0 ? 'W' : 'E');
  $('dfacts').innerHTML = '<div><b>' + hl(it.place) + '</b>'
    + (c ? '<span class="co">' + c + '</span>' : '')
    + (LOCNOTE[it.loc] ? '<span>' + esc(LOCNOTE[it.loc]) + '</span>' : '')
    + '<span>' + esc(semLabel(it.semester)) + ', ' + esc(it.course) + '</span></div>'
    + '<div class="fa">' + (state.view === 'sheet' ? '<button type="button" class="chip" data-tomap>Show on the map</button>' : '')
    + (c ? '<a class="chip" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&amp;query=' + it.lat + ',' + it.lng + '">Google Maps</a>' : '') + '</div>';
}
function open(id, o){
  var it = state.byId[id]; if (!it) return;
  o = o || {};
  var had = state.current, a = document.activeElement;
  if (!had) lastFocus = a && a !== document.body ? a : null;
  state.current = id; hidePeek(); hideTray();
  $('list').hidden = true; $('detail').hidden = false; $('panel').classList.add('reading'); document.body.classList.add('reading-on');
  $('detail').style.setProperty('--c', 'var(--' + it.concept + ')');
  $('gallery').innerHTML = it.photos.map(function(f, i){
    return '<button type="button" class="slide" data-i="'+i+'" aria-label="Open photo '+(i+1)+' full screen">'
      + '<img src="'+esc(photoUrl(it, f))+'" alt="'+esc(it.title)+(it.photos.length>1?', photo '+(i+1):'')+'"'+(i?' loading="lazy"':'')+'></button>';
  }).join('');
  $('gallery').scrollLeft = 0;
  $('gcount').textContent = it.photos.length > 1 ? '1 / ' + it.photos.length : '';
  $('strip').innerHTML = it.photos.length > 1 ? it.photos.map(function(f, i){
    return '<button type="button" data-i="'+i+'" aria-label="Photo '+(i+1)+'" aria-current="'+(i===0)+'"><img alt="" src="'+esc(photoUrl(it, f))+'"></button>';
  }).join('') : '';
  var v = visible(), at = v.indexOf(it);
  $('dpos').textContent = at > -1 ? (at + 1) + ' of ' + v.length : '';
  $('didea').innerHTML = idea(it.concept);
  $('dtitle').innerHTML = hl(it.title);
  facts();
  $('dtext').innerHTML = it.text.split(/\n\n+/).map(function(p){ return '<p>'+hl(p)+'</p>'; }).join('');
  $('panel').scrollTop = 0;
  if (small.matches && state.view === 'map' && !o.fromMap) $('detail').scrollIntoView({block: 'start'});
  if (location.hash !== '#' + id){
    if (had) history.replaceState(null, '', '#' + id); else history.pushState(null, '', '#' + id);
  }
  if (!had && !lb.open) $('dtitle').focus({preventScroll: true});
  markCard(true);
  highlight(id);
  if (state.view === 'map') flyTo(it);
}
function close(quiet){
  if (!state.current) return;
  state.current = null;
  $('detail').hidden = true; $('list').hidden = false; $('panel').classList.remove('reading'); document.body.classList.remove('reading-on');
  history.replaceState(null, '', base());
  markCard(); highlight(null);
  if (!quiet && lastFocus && lastFocus.isConnected) lastFocus.focus({preventScroll: true});
  lastFocus = null;
}
function step(d){
  var v = visible(); if (!v.length) return;
  var i = v.findIndex(function(it){ return it.id === state.current; });
  open(v[(i + d + v.length) % v.length].id, {fromMap: true});
}
function route(){                      // the address decides: #contact-sheet, #<place>, or the map
  var h = location.hash.slice(1);
  if (state.byId[h]){ if (h !== state.current) open(h); return; }
  if (state.current) close();
  setView(h === 'contact-sheet' ? 'sheet' : 'map');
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
  $('lbcap').innerHTML = idea(it.concept)
    + '<b>' + esc(it.title) + '</b><span class="pl">' + esc(it.place) + '</span>';
  $('lbn').textContent = (lb.i + 1) + ' / ' + lb.seq.length;
  if (it.id !== state.current) open(it.id, {fromMap: true});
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
function hideIntro(e){
  var el = $('intro'); if (el.hidden) return;
  store.set('wos-intro', '1');
  var done = function(){ el.hidden = true; };
  if (reduce) done(); else el.animate([{opacity: 1}, {opacity: 0}], {duration: 220}).onfinish = done;
  if (e && e.detail > 0) document.activeElement.blur(); else $('aboutBtn').focus({preventScroll: true});
}
$('aboutBtn').addEventListener('click', showIntro);
$('introGo').addEventListener('click', hideIntro);
$('introX').addEventListener('click', hideIntro);
$('intro').addEventListener('click', function(e){ if (e.target === this) hideIntro(); });

/* ---------- events ---------- */
function refilter(){ close(true); render(); fitVisible(); if (state.view === 'sheet') $('sheet').scrollTop = 0; }
function search(q){
  state.q = q.trim(); state.terms = fold(state.q).split(/\s+/).filter(Boolean);
}
$('semesters').addEventListener('click', function(e){ var b = e.target.closest('[data-sem]'); if (!b) return; state.sem = b.dataset.sem; refilter(); });
$('concepts').addEventListener('click', function(e){ var b = e.target.closest('[data-con]'); if (!b) return; state.con = b.dataset.con; refilter(); });
var qTimer = 0;
$('q').addEventListener('input', function(){ clearTimeout(qTimer); qTimer = setTimeout(function(){ search($('q').value); refilter(); }, 220); });
document.addEventListener('click', function(e){
  if (!e.target.closest('[data-clear]')) return;
  $('q').value = ''; search(''); state.sem = state.con = 'all'; refilter();
});
$('vMap').addEventListener('click', function(){ setView('map'); });
$('vSheet').addEventListener('click', function(){ setView('sheet'); });
$('cards').addEventListener('click', function(e){
  var c = e.target.closest('.cd'); if (!c) return;
  if (e.target.closest('.cdloc')){ setView('map'); open(c.dataset.id); }
  else if (e.target.closest('.cdopen')) open(c.dataset.id);
});
$('dfacts').addEventListener('click', function(e){ if (e.target.closest('[data-tomap]')) setView('map'); });
$('list').addEventListener('click', function(e){ var b = e.target.closest('[data-id]'); if (b) open(b.dataset.id); });
$('list').addEventListener('mouseover', function(e){ var b = e.target.closest('[data-id]'); highlight(b ? b.dataset.id : state.current); });
$('list').addEventListener('mouseleave', function(){ highlight(state.current); });
$('back').addEventListener('click', function(){ close(); if (state.view === 'map') fitVisible(); });
$('prev').addEventListener('click', function(){ step(-1); });
$('next').addEventListener('click', function(){ step(1); });
$('gallery').addEventListener('click', function(e){
  var s = e.target.closest('.slide'); if (!s || !state.current) return;
  lbOpen(state.current, +s.dataset.i, s.querySelector('img'));
});
$('strip').addEventListener('click', function(e){
  var b = e.target.closest('[data-i]'); if (!b) return;
  var g = $('gallery'); g.scrollTo({left: g.clientWidth * +b.dataset.i, behavior: 'smooth'});
});
$('gallery').addEventListener('scroll', function(){
  var g = $('gallery'), i = Math.round(g.scrollLeft / Math.max(1, g.clientWidth));
  document.querySelectorAll('#strip button').forEach(function(b, j){ b.setAttribute('aria-current', String(j === i)); });
  var n = g.children.length; if (n > 1) $('gcount').textContent = (i + 1) + ' / ' + n;
});
document.addEventListener('keydown', function(e){
  if (!$('intro').hidden){ if (e.key === 'Escape') hideIntro(); return; }
  if (lb.open){
    if (e.key === 'ArrowRight') lbStep(1); else if (e.key === 'ArrowLeft') lbStep(-1); else if (e.key === 'Escape') lbClose();
    return;
  }
  if (e.key === 'Escape' && trayFor){ var el = trayFor.el; hideTray(); el.focus({preventScroll: true}); return; }
  if ($('detail').hidden || /input|textarea/i.test(e.target.tagName)) return;
  if (e.key === 'ArrowRight') step(1); else if (e.key === 'ArrowLeft') step(-1); else if (e.key === 'Escape') close();
});
window.addEventListener('hashchange', route);

/* ---------- load ---------- */
var FRESH = {cache: 'no-cache'};        // ask the server each time, so a new place shows at once
fetch('data/semesters.json', FRESH).then(function(r){ return r.json(); }).then(function(sems){
  state.semesters = sems;
  return Promise.all(sems.map(function(s){ return fetch(s.file, FRESH).then(function(r){ return r.json(); }); }));
}).then(function(files){
  files.forEach(function(f){ state.items = state.items.concat(f.items); });
  state.items.forEach(function(it){
    state.byId[it.id] = it;
    it.find = fold([it.title, it.place, CONCEPTS[it.concept].name, it.text].join(' ')).replace(/\s+/g, ' ');
  });
  renderStatic(); render();
  var h = location.hash.slice(1);
  if (state.byId[h]) open(h);
  else {
    needFit = true;
    if (h === 'contact-sheet') setView('sheet'); else setTimeout(fitVisible, 300);
    if (!store.get('wos-intro')) showIntro();
  }
}).catch(function(){
  $('list').innerHTML = '<li><div class="empty"><p>The places could not be loaded. Reload the page to try again.</p></div></li>';
});
})();
