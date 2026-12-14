// ===================== Doorstep Dash: route map sandbox (Nov 2026) =====================
// A free-camera viewer of the game's own route map, with Mark up mode. It runs inside the game's code, in place of its
// start-up line (map-sandbox.html does the swap), so it always shows the map exactly as buildOverworld() builds it.
// The makeover designed here now lives in index.html (see "The route map makeover"). Nothing here is loaded by the game.

// ---------- the sandbox viewer: a free camera, stop labels, a panel and screenshots ----------
const SBQ = new URLSearchParams(location.search), SB_BEFORE = false;   // (the before/after toggle went away when the makeover moved into the game)
// View-only (Dec 2026, the map explorer for the board): with ?view=1, or anywhere but this Mac (localhost / 127.0.0.1),
// there's no Mark up, Save or saved list, and nothing is ever sent to the markup receivers on 127.0.0.1.
const SB_VIEW_ONLY = SBQ.get('view') === '1' || !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
// the site's top folder (/ on its own site, /doorstep-dash/ in a subfolder): this page lives in <top>/design/
const SB_ROOT = location.pathname.replace(/design\/[^/]*$/, '');
if (SB_VIEW_ONLY) document.body.classList.add('sbViewOnly');
OW = buildOverworld();
{ const T = OW.truck; T.g.position.set(T.x, 0, T.z); T.g.rotation.y = T.h; OW.arrow.visible = false; }   // the truck parked at the yard
const SB_STOPS = OW.stops.filter(Boolean);   // (the stops on the map: OW.stops keeps a slot per level, empty for those off the route)
document.body.appendChild(renderer.domElement);
const sbCam = new THREE.PerspectiveCamera(36, 1, 0.5, 900);
const sbCtl = new THREE.MapControls(sbCam, renderer.domElement);
Object.assign(sbCtl, {enableDamping:true, dampingFactor:0.12, screenSpacePanning:false, maxPolarAngle:1.42, minDistance:3, maxDistance:240, zoomSpeed:1.3});
// a stop's view: look across the street at its building, from a little to one side
const SB_VIEWS = {all:{x:2, z:2, d:150, pol:0.72, az:0.35}, top:{x:2, z:2, d:170, pol:0.02, az:0}, downtown:{x:9, z:-8, d:46, pol:0.9, az:0.6}};
SB_STOPS.forEach(s => { const az = Math.atan2(s.x - s.mx, s.z - s.mz); SB_VIEWS['stop' + s.i] = {x:(s.x + s.mx)/2, z:(s.z + s.mz)/2, d:21, pol:0.92, az:az + 0.55}; });
// (a few stops turn the camera to take in their own pieces: the lake, the rail platform, the green)
const SB_STOP_VIEW = {"Sloan's Lake":{x:-36.5, z:-1.5, d:30, pol:0.85, az:0.35}, 'Union Station':{x:-8.5, z:-22.5, d:23, pol:0.86, az:2.45}, 'Lowry':{x:40, z:-6.5, d:23, pol:0.9, az:0.35}, 'Hale':{x:37, z:10.5, d:22, pol:0.9, az:-0.5}};
SB_STOPS.forEach(s => { const v = SB_STOP_VIEW[MAPS[s.i].hood]; if (v) SB_VIEWS['stop' + s.i] = v; });
let sbFly = null;
function sbGo(v, instant){
  const V = typeof v === 'string' ? SB_VIEWS[v] : v, T = new THREE.Vector3(V.x, 0, V.z), d = V.d*(sbCam.aspect < 1.3 && !V.exact ? Math.pow(1.3/sbCam.aspect, 0.75) : 1);   // (further back on a tall phone screen)
  const P = T.clone().add(new THREE.Vector3().setFromSphericalCoords(d, V.pol, V.az));
  if (instant) { sbCtl.target.copy(T); sbCam.position.copy(P); sbFly = null; sbCtl.update(); return; }
  sbFly = {t:0, T0:sbCtl.target.clone(), P0:sbCam.position.clone(), T, P};
}
function sbResize(w = innerWidth, h = innerHeight){ renderer.setSize(w, h); sbCam.aspect = w/h; sbCam.updateProjectionMatrix(); }
addEventListener('resize', () => sbResize());
// ?cam=x,z,distance,tilt,turn (a markup's saved view) or ?view=<name>
{ const cm = (SBQ.get('cam') || '').split(',').map(Number); sbResize(); sbGo(cm.length === 5 && cm.every(Number.isFinite) ? {x:cm[0], z:cm[1], d:cm[2], pol:cm[3], az:cm[4], exact:true} : SB_VIEWS[SBQ.get('view')] ? SBQ.get('view') : 'all', true); }

// the panel
const sbUI = document.body.appendChild(Object.assign(document.createElement('div'), {id:'sbui'})), order = ROUTE.slice();
sbUI.innerHTML = `<div class="panel"><h1>Map sandbox</h1><button class="min" title="Hide or show the panel">–</button>
  <div class="sub">The game's route map · <span class="fps"></span></div>
  <div class="row"><button data-v="all">Whole map</button><button data-v="top">From above</button><button data-v="downtown">Downtown</button></div>
  <div class="row">${order.map(i => `<button data-v="stop${i}">${hoodOf(MAPS[i])}</button>`).join('')}</div>
  <div class="row"><button class="mkGo">✏️ Mark up this view</button></div>
  <div class="help mkHow">Mark up: draw and write on this view, then Save. It's stored for Claude and you're back on the map, so you can mark up as many views as you like. Tell Claude "go" when you're done.</div>
  <div class="mkQ"></div>
  <div class="row"><button class="lab on">Labels</button><button class="spin">Slow spin</button></div>
  <div class="help">Drag to move. Scroll or pinch to zoom. Right-drag (or two fingers) to turn and tilt.</div></div>`;
sbUI.querySelectorAll('[data-v]').forEach(b => b.onclick = () => sbGo(b.dataset.v));
if (innerWidth < 560) { sbUI.querySelector('.panel').classList.add('closed'); sbUI.querySelector('.min').textContent = '+'; }   // (phones: tap + for the stops)
sbUI.querySelector('.min').onclick = e => { const p = sbUI.querySelector('.panel'); p.classList.toggle('closed'); e.target.textContent = p.classList.contains('closed') ? '+' : '–'; };
sbUI.querySelector('.lab').onclick = e => { e.target.classList.toggle('on'); sbUI.classList.toggle('nolabels'); };
sbUI.querySelector('.spin').onclick = e => { sbCtl.autoRotate = !sbCtl.autoRotate; sbCtl.autoRotateSpeed = 0.6; e.target.classList.toggle('on', sbCtl.autoRotate); };
const sbLabs = SB_STOPS.map(s => { const d = document.createElement('div'); d.className = 'sbLab'; d.innerHTML = `${hoodOf(MAPS[s.i])}<small>${MAPS[s.i].name}</small>`; d.onclick = () => sbGo('stop' + s.i); sbUI.appendChild(d); return {d, v:new THREE.Vector3(s.mx, (s.my || 2) + 1.2, s.mz)}; });
function sbPlaceLabels(w = innerWidth, h = innerHeight){
  const v = new THREE.Vector3();
  sbLabs.forEach(L => { v.copy(L.v).project(sbCam); const off = v.z > 1 || Math.abs(v.x) > 1.1 || Math.abs(v.y) > 1.1; L.d.style.display = off ? 'none' : ''; if (!off) { L.d.style.left = ((v.x + 1)/2*w) + 'px'; L.d.style.top = ((1 - v.y)/2*h) + 'px'; } });
}

// the haze starts a little past whatever the camera looks at, so the town stays crisp from any distance
const sbFog = OW.world.scene.fog, sbFog0 = {near:sbFog.near, far:sbFog.far};
function sbHaze(){ const d = sbCam.position.distanceTo(sbCtl.target); sbFog.near = Math.max(sbFog0.near, d*0.9); sbFog.far = Math.max(sbFog0.far, d*2.6); sbCam.far = Math.max(400, d*4); sbCam.updateProjectionMatrix(); }
// the loop: moving traffic, the camera, the labels
let sbLast = performance.now(), sbN = 0, sbT = 0; const sbFps = sbUI.querySelector('.fps');
function sbFrame(now){
  requestAnimationFrame(sbFrame);
  const dt = Math.min(0.05, (now - sbLast)/1000); sbLast = now;
  if (!window.__sbFreeze) updateTraffic(dt);
  if (sbFly) { sbFly.t = Math.min(1, sbFly.t + dt/0.9); const k = sbFly.t*sbFly.t*(3 - 2*sbFly.t); sbCtl.target.lerpVectors(sbFly.T0, sbFly.T, k); sbCam.position.lerpVectors(sbFly.P0, sbFly.P, k); if (sbFly.t >= 1) sbFly = null; }
  sbCtl.update(); sbCtl.target.x = Math.max(-90, Math.min(90, sbCtl.target.x)); sbCtl.target.z = Math.max(-90, Math.min(90, sbCtl.target.z));
  sbHaze(); renderer.render(OW.world.scene, sbCam); sbPlaceLabels();
  sbN++; sbT += dt; if (sbT > 0.5) { sbFps.textContent = Math.round(sbN/sbT) + ' fps'; sbN = 0; sbT = 0; }
}
requestAnimationFrame(sbFrame);

// Screenshots for review: render one view at a fixed size, with its name in the corner, as a PNG data URL.
window.sbShot = (view, title, note, w = 1600, h = 1000) => {
  sbResize(w, h); renderer.setPixelRatio(1); sbGo(view, true); sbCtl.update();
  window.__sbFreeze = true; sbHaze(); renderer.render(OW.world.scene, sbCam);
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.drawImage(renderer.domElement, 0, 0, w, h);
  x.font = '700 34px system-ui, sans-serif'; const tw = Math.max(x.measureText(title).width, note ? (x.font = '500 22px system-ui, sans-serif', x.measureText(note).width) : 0);
  x.fillStyle = 'rgba(255,255,255,.94)'; x.beginPath(); x.roundRect ? x.roundRect(24, 24, tw + 48, note ? 98 : 64, 18) : x.rect(24, 24, tw + 48, note ? 98 : 64); x.fill();
  x.fillStyle = '#7eb141'; x.beginPath(); x.arc(52, 56, 9, 0, 7); x.fill();
  x.fillStyle = '#424c00'; x.font = '700 34px system-ui, sans-serif'; x.fillText(title, 70, 68);
  if (note) { x.fillStyle = '#6b7254'; x.font = '500 22px system-ui, sans-serif'; x.fillText(note, 48, 104); }
  const url = c.toDataURL('image/png');
  window.__sbFreeze = false; renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); sbResize();
  return url;
};

// ---------- Mark up: draw on the map, drop numbered notes, save one picture for Claude (Fern, Nov 2026) ----------
// The view holds still while marking. Each pin and each line's ends are also found on the map (where they touch the
// ground, or a building for a pin), named ("Sloan's Lake shore, by the Sloan's Lake stop"), and listed under the
// picture with their map position, plus a link that opens the sandbox at exactly this view.
// Save sends both pictures, the notes and the camera to tools/markup/serve.py, which files them in recordings/markup/
// for Claude to work through when Fern says go, and drops straight back to moving the map.
const MK = {on:false, tool:'pen', col:'#e7000b', sz:4, marks:[], cur:null, saved:true};
const MK_COLS = [['#e7000b', 'Red: fix this'], ['#2f9e44', 'Green: add here'], ['#1c7ed6', 'Blue: move to here'], ['#e8b923', 'Gold: look here']];
const MK_RECV = `http://127.0.0.1:${SBQ.get('recv') || 8823}`;   // (the markup receiver)
const mkCv = document.body.appendChild(Object.assign(document.createElement('canvas'), {id:'mkCanvas'}));
const mkX = mkCv.getContext('2d');
const mkBar = document.body.appendChild(Object.assign(document.createElement('div'), {id:'mkBar'}));
mkBar.innerHTML = `<div class="mkRow">
  ${MK_COLS.map(([c, t], k) => `<button class="mkCol${k ? '' : ' on'}" data-c="${c}" title="${t}" style="--c:${c}"></button>`).join('')}
  <span class="mkSep"></span>
  <button class="mkTool on" data-t="pen" title="Draw freehand">✏️ Draw</button><button class="mkTool" data-t="circle" title="Drag to draw a circle">◯ Circle</button><button class="mkTool" data-t="arrow" title="Drag to draw an arrow">➜ Arrow</button><button class="mkTool" data-t="pin" title="Tap to add a numbered note">📍 Note</button><button class="mkTool" data-t="erase" title="Rub out a mark (the eraser end of a stylus works too)">🧽 Erase</button>
  <span class="mkSep"></span>
  <span class="mkSzG" title="Line size"><button class="mkThin" title="Thinner ([)">−</button><span class="mkSz">4</span><button class="mkThick" title="Thicker (])">+</button></span>
  <span class="mkSep"></span>
  <button class="mkUndo" title="Take back the last mark">↶ Undo</button><button class="mkClear" title="Remove every mark">Clear</button>
  <span class="mkSep"></span>
  <button class="mkSave" title="Store this view for Claude and go back to the map">💾 Save</button><button class="mkDone" title="Back to the map without saving">Cancel</button></div>
  <div class="mkHint">Red: fix this · Green: add here · Blue: move to here · Gold: look here. Draw, circle, add arrows, or tap 📍 Note and then the map.<br>
  Keys: <span class="k">1</span>–<span class="k">4</span> colors · <span class="k">D</span> draw · <span class="k">O</span> circle · <span class="k">A</span> arrow · <span class="k">N</span> note · <span class="k">E</span> erase · <span class="k">[</span><span class="k">]</span> size · <span class="k">Z</span> undo · <span class="k">S</span> save · <span class="k">Esc</span> cancel. Pen side button: hold to erase. <span class="mkPress">Pen pressure: draw a line to check</span></div>
  <ol class="mkList"></ol>`;
// the note for the whole view, and a little "Saved" message that shows after going back to the map
const mkSide = document.body.appendChild(Object.assign(document.createElement('div'), {id:'mkSide'}));
mkSide.innerHTML = `<b>Note for this view</b><textarea rows="4" placeholder="What should change here? (optional)"></textarea><small>Save stores the picture, this note and the camera for Claude, then takes you back to the map.</small>`;
const mkVNote = mkSide.querySelector('textarea');
mkVNote.oninput = () => { MK.saved = false; };
const mkToast = document.body.appendChild(Object.assign(document.createElement('div'), {id:'mkToast'}));
let mkToastT = 0;
function mkSay(t, ms = 3200){ mkToast.textContent = t; mkToast.classList.add('on'); clearTimeout(mkToastT); mkToastT = setTimeout(() => mkToast.classList.remove('on'), ms); }
const mkNote = document.body.appendChild(Object.assign(document.createElement('div'), {id:'mkNote'}));
mkNote.innerHTML = `<b></b><textarea rows="3" placeholder="What should change here?"></textarea><div><button class="ok">Add note</button><button class="del">Remove</button><button class="cancel">Cancel</button></div>`;
const mkOut = document.body.appendChild(Object.assign(document.createElement('div'), {id:'mkOut'}));
mkOut.innerHTML = `<b></b><p></p><button class="ok">OK</button> <button class="dl">Download it instead</button>`;
mkOut.querySelector('.ok').onclick = () => { mkOut.style.display = 'none'; };

// where on the map a screen point lands: the ground (y = 0), or for pins the first thing it hits
const mkRay = new THREE.Raycaster(), mkV = new THREE.Vector2(), mkPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
function mkWorld(px, py, solid){
  sbCam.updateMatrixWorld(); mkV.set(px/innerWidth*2 - 1, -(py/innerHeight)*2 + 1); mkRay.setFromCamera(mkV, sbCam);
  if (solid) { OW.world.scene.updateMatrixWorld(); const hit = mkRay.intersectObjects(OW.world.scene.children, true).find(h => h.object.visible && !h.object.isSprite && h.distance > 0.5 && !(h.object.material && h.object.material.transparent)); if (hit) return hit.point.clone(); }
  const p = new THREE.Vector3(); return mkRay.ray.intersectPlane(mkPlane, p) ? p : null;
}
// a plain name for a spot on the map, from the stops, water, parks, roads and districts near it
function mkWhere(p){
  if (!p) return 'off the map';
  const x = p.x, z = p.z, out = [];
  const st = SB_STOPS.map(s => ({s, d:Math.hypot(x - s.mx, z - s.mz)})).sort((a, b) => a.d - b.d)[0];
  if (st && st.d < 3.2) out.push(`the ${hoodOf(MAPS[st.s.i])} building`); else if (st && st.d < 9) out.push(`by the ${hoodOf(MAPS[st.s.i])} stop`);
  const park = PARKS.find(q => x > q.x0 - 1 && x < q.x1 + 1 && z > q.z0 - 1 && z < q.z1 + 1);
  for (const l of WATER.lakes) { const e = Math.hypot((x - l.x)/l.rx, (z - l.z)/l.rz), name = l.t || (park && park.t ? `${park.t} lake` : 'the little lake');
    if (e < 1) { out.push(`on ${name}`); break; } if (e < 1.45) { out.push(`${name} shore`); break; } }
  for (const rv of WATER.rivers) { let d = 1e9; rv.segs.forEach(s => { d = Math.min(d, segDist(s, x, z)); }); if (d < rv.w) { out.push(`in ${rv.t}`); break; } if (d < rv.w + 2.2) { out.push(`${rv.t} bank`); break; } }
  if (park && park.t && !out.some(o => o.includes(park.t))) out.push(park.t);
  let rd = null, rdD = 1e9; OW.segs.forEach(s => { const t = ROADS[s.ri] && ROADS[s.ri].t, d = segDist(s, x, z); if (t && d < rdD) { rdD = d; rd = t; } });
  const anyD = Math.min(...OW.segs.map(s => segDist(s, x, z)));
  if (anyD < ROAD_HALF) out.push(rd && rdD < ROAD_HALF ? `on ${rd}` : 'on a side street'); else if (anyD < ROAD_HALF + WALK_OUT + 0.1) out.push(rd && rdD < ROAD_HALF + WALK_OUT + 0.1 ? `${rd} sidewalk` : 'a side-street sidewalk');
  else if (rd && rdD < 5) out.push(`near ${rd}`);
  if (sbIn(DT, x, z) && out.length < 2) out.push('downtown');
  if (Math.hypot(x, z) > 50) out.push(x < -40 ? 'the western mountains' : 'the hills at the edge');
  return (out.length ? out.slice(0, 3).join(', ') : 'open ground') + ` [x ${x.toFixed(1)}, z ${z.toFixed(1)}]`;
}
// the camera, as a link that reopens the sandbox at exactly this view
function mkCam(){
  const off = new THREE.Spherical().setFromVector3(sbCam.position.clone().sub(sbCtl.target)), r = v => Math.round(v*1000)/1000;
  return {x:r(sbCtl.target.x), z:r(sbCtl.target.z), d:r(off.radius), pol:r(off.phi), az:r(off.theta)};
}
function mkViewLink(){
  const c = mkCam();
  return `${location.origin}${SB_ROOT.slice(0, -1)}/design/map-sandbox?cam=${[c.x, c.z, c.d, c.pol, c.az].map(v => v.toFixed(2)).join(',')}${SB_BEFORE ? '&v=before' : ''}`;
}

function mkSize(){ const r = Math.min(devicePixelRatio || 1, 2); mkCv.width = innerWidth*r; mkCv.height = innerHeight*r; mkCv.style.width = innerWidth + 'px'; mkCv.style.height = innerHeight + 'px'; mkX.setTransform(r, 0, 0, r, 0, 0); mkDraw(); }
addEventListener('resize', mkSize);
function mkArrowHead(x, a, b, w){ const ang = Math.atan2(b[1] - a[1], b[0] - a[0]), L = 10 + w*2.4; x.beginPath(); x.moveTo(b[0], b[1]); x.lineTo(b[0] - L*Math.cos(ang - 0.45), b[1] - L*Math.sin(ang - 0.45)); x.lineTo(b[0] - L*Math.cos(ang + 0.45), b[1] - L*Math.sin(ang + 0.45)); x.closePath(); x.fill(); }
function mkPaint(x, marks, s = 1){   // (s: scale, for the saved picture)
  x.lineCap = x.lineJoin = 'round';
  marks.forEach(m => {
    if (m.kind === 'pin') return;
    const k = (m.sz || 4)/4;   // (the size setting; 4 is the old fixed width)
    x.strokeStyle = x.fillStyle = m.col; x.lineWidth = 5*k*s; x.shadowColor = 'rgba(255,255,255,.9)'; x.shadowBlur = 3*s;
    const P = m.pts.map(([a, b, pr]) => [a*s, b*s, pr ?? 0.5]);
    if (m.kind === 'circle') {   // dragged corner to corner, like the review page
      const [a, b] = [P[0], P[P.length - 1]]; x.beginPath(); x.ellipse((a[0] + b[0])/2, (a[1] + b[1])/2, Math.abs(b[0] - a[0])/2 + 1, Math.abs(b[1] - a[1])/2 + 1, 0, 0, 7); x.stroke();
    } else if (m.pen && m.kind === 'pen' && P.length > 2) {   // a stylus line: each short piece as wide as the pressure there
      x.shadowBlur = 0; x.save(); x.strokeStyle = 'rgba(255,255,255,.85)'; x.lineWidth = 11*k*s; x.beginPath(); P.forEach(([a, b], i) => i ? x.lineTo(a, b) : x.moveTo(a, b)); x.stroke(); x.restore();   // one soft white edge under it all
      for (let i = 1; i < P.length; i++) { const p0 = P[i - 1], p1 = P[i], m0 = i > 1 ? [(P[i - 2][0] + p0[0])/2, (P[i - 2][1] + p0[1])/2] : p0, m1 = [(p0[0] + p1[0])/2, (p0[1] + p1[1])/2];
        x.lineWidth = (1.5 + 8*Math.pow((p0[2] + p1[2])/2, 0.75))*k*s; x.beginPath(); x.moveTo(m0[0], m0[1]); x.quadraticCurveTo(p0[0], p0[1], m1[0], m1[1]); if (i === P.length - 1) x.lineTo(p1[0], p1[1]); x.stroke(); }
    } else {   // a smooth curve through the midpoints, so even a finger's line reads as one stroke
      x.beginPath(); x.moveTo(P[0][0], P[0][1]);
      if (m.kind === 'arrow' || P.length < 3) P.slice(1).forEach(([a, b]) => x.lineTo(a, b)); else { for (let i = 1; i < P.length - 1; i++) x.quadraticCurveTo(P[i][0], P[i][1], (P[i][0] + P[i + 1][0])/2, (P[i][1] + P[i + 1][1])/2); x.lineTo(P[P.length - 1][0], P[P.length - 1][1]); }
      if (P.length === 1) x.lineTo(P[0][0] + 0.1, P[0][1]); x.stroke();
    }
    if (m.kind === 'arrow' && P.length > 1) mkArrowHead(x, P[0], P[P.length - 1], 5*k*s);
    x.shadowBlur = 0;
  });
  marks.filter(m => m.kind === 'pin').forEach(m => {   // numbered pins on top
    const [a, b] = [m.pts[0][0]*s, m.pts[0][1]*s], r = 13*s;
    x.fillStyle = m.col; x.strokeStyle = '#fff'; x.lineWidth = 3*s;
    x.beginPath(); x.moveTo(a, b); x.arc(a, b - r*1.9, r, Math.PI*0.72, Math.PI*2.28); x.closePath(); x.fill(); x.stroke();
    x.fillStyle = '#fff'; x.font = `800 ${15*s}px system-ui, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(m.n, a, b - r*1.9 + 0.5*s);
    x.textAlign = 'left'; x.textBaseline = 'alphabetic';
  });
}
function mkDraw(){ mkX.clearRect(0, 0, innerWidth, innerHeight); if (MK.on) mkPaint(mkX, MK.cur ? [...MK.marks, MK.cur] : MK.marks); }
function mkList(){
  const pins = MK.marks.filter(m => m.kind === 'pin');
  mkBar.querySelector('.mkList').innerHTML = pins.map(m => `<li style="--c:${m.col}" data-n="${m.n}"><b>${m.n}</b> ${m.note ? m.note.replace(/[<&]/g, c => c === '<' ? '&lt;' : '&amp;') : '<i>(no note yet)</i>'}</li>`).join('');
  mkBar.querySelectorAll('.mkList li').forEach(li => li.onclick = () => mkEdit(MK.marks.find(m => m.kind === 'pin' && m.n === +li.dataset.n)));
}
function mkRenumber(){ let n = 0; MK.marks.forEach(m => { if (m.kind === 'pin') m.n = ++n; }); }

// the note box for a pin: new pins open it straight away; tapping a pin (or its line in the list) edits it
let mkEditing = null;
function mkEdit(pin, fresh){
  mkEditing = {pin, fresh}; mkNote.querySelector('b').textContent = `Note ${pin.n}`; const ta = mkNote.querySelector('textarea'); ta.value = pin.note || '';
  mkNote.querySelector('.del').style.display = fresh ? 'none' : ''; mkNote.querySelector('.ok').textContent = fresh ? 'Add note' : 'Save note';
  const [a, b] = pin.pts[0]; mkNote.style.display = 'block';
  mkNote.style.left = Math.max(16, Math.min(innerWidth - mkNote.offsetWidth - 16, a - mkNote.offsetWidth/2)) + 'px';
  mkNote.style.top = (b + 16 + mkNote.offsetHeight < innerHeight - 16 ? b + 16 : Math.max(16, b - 60 - mkNote.offsetHeight)) + 'px';
  setTimeout(() => ta.focus(), 30);
}
function mkCloseNote(){ mkNote.style.display = 'none'; mkEditing = null; mkDraw(); mkList(); }
mkNote.querySelector('.ok').onclick = () => { if (!mkEditing) return; mkEditing.pin.note = mkNote.querySelector('textarea').value.trim(); MK.saved = false; mkCloseNote(); };
mkNote.querySelector('.del').onclick = () => { if (!mkEditing) return; MK.marks.splice(MK.marks.indexOf(mkEditing.pin), 1); mkRenumber(); MK.saved = false; mkCloseNote(); };
mkNote.querySelector('.cancel').onclick = () => { if (mkEditing && mkEditing.fresh) { MK.marks.splice(MK.marks.indexOf(mkEditing.pin), 1); mkRenumber(); } mkCloseNote(); };
mkNote.querySelector('textarea').onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); mkNote.querySelector('.ok').click(); } if (e.key === 'Escape') mkNote.querySelector('.cancel').click(); };

// Drawing with a stylus, a finger or the mouse, tuned for tablets:
// - a stylus draws with pressure (press harder for a thicker line), and every sample the tablet reports is used
//   (getCoalescedEvents), so fast strokes stay smooth;
// - once a stylus has touched the screen, fingers stop drawing (so a resting palm leaves no marks);
// - the stylus's eraser end, or the Erase tool, rubs out whole marks it touches;
// - a quick two-finger tap takes back the last mark, as in most drawing apps.
const mkTouches = new Map(); let mkTwo = null;
const mkPressed = e => (e.pointerType === 'pen' || (e.pressure > 0 && e.pressure !== 0.5)) && e.pressure > 0;
const mkPt = e => [e.clientX, e.clientY, mkPressed(e) ? e.pressure : 0.5];
const mkErasing = e => MK.tool === 'erase' || e.buttons & 32 || e.button === 5 || e.button === 2 || e.buttons & 2;   // (eraser end, or the pen's lower side button = right button)
function mkEraseAt(x, y){
  const ring = m => { const [a, b] = [m.pts[0], m.pts[m.pts.length - 1]], rx = Math.abs(b[0] - a[0])/2 + 1, ry = Math.abs(b[1] - a[1])/2 + 1, cx = (a[0] + b[0])/2, cy = (a[1] + b[1])/2, t = Math.atan2((y - cy)/ry, (x - cx)/rx);
    return Math.hypot(cx + rx*Math.cos(t) - x, cy + ry*Math.sin(t) - y) < 14; };   // (near the circle's line, not inside it)
  const hit = [...MK.marks].reverse().find(m => m.kind === 'circle' ? ring(m) : m.pts.some(([a, b], k) => { if (m.kind === 'pin') return Math.hypot(a - x, b - 22 - y) < 20 || Math.hypot(a - x, b - y) < 12;
    const q = m.pts[k + 1]; if (!q) return Math.hypot(a - x, b - y) < 14; const dx = q[0] - a, dy = q[1] - b, L2 = dx*dx + dy*dy || 1, t = Math.max(0, Math.min(1, ((x - a)*dx + (y - b)*dy)/L2)); return Math.hypot(a + dx*t - x, b + dy*t - y) < 14; }));
  if (hit) { MK.marks.splice(MK.marks.indexOf(hit), 1); mkRenumber(); MK.saved = false; mkDraw(); mkList(); }
}
mkCv.addEventListener('pointerdown', e => {
  if (!MK.on || mkEditing) return; e.preventDefault();
  if (document.activeElement === mkVNote) mkVNote.blur();   // (back to drawing: the keys work as shortcuts again)
  if (e.pointerType === 'pen') MK.pen = true;
  if (e.pointerType === 'touch') {
    mkTouches.set(e.pointerId, {x:e.clientX, y:e.clientY, t:performance.now(), moved:false});
    if (mkTouches.size === 2) { mkTwo = {t:performance.now(), ok:true}; if (MK.cur && MK.cur.touch) { MK.cur = null; mkDraw(); } return; }   // (two fingers: a gesture, not a line)
    if (MK.pen || mkTouches.size > 1) return;   // palm rejection: with a stylus about, fingers don't draw
  }
  if (e.button === 1) { mkBar.querySelector('.mkUndo').click(); return; }   // (the pen's upper side button, as a middle click)
  try { mkCv.setPointerCapture(e.pointerId); } catch (err) {}   // (keeps the stroke if the pen slides off the edge)
  const pt = mkPt(e);
  if (mkErasing(e)) { MK.erasing = e.pointerId; mkEraseAt(pt[0], pt[1]); return; }
  if (MK.tool === 'pin') {
    const hitPin = MK.marks.find(m => m.kind === 'pin' && Math.hypot(m.pts[0][0] - pt[0], m.pts[0][1] - 25 - pt[1]) < 22);
    if (hitPin) { mkEdit(hitPin); return; }
    const pin = {kind:'pin', col:MK.col, pts:[pt], w:mkWorld(pt[0], pt[1], true), note:''}; MK.marks.push(pin); mkRenumber(); MK.saved = false; mkDraw(); mkEdit(pin, true); return;
  }
  MK.cur = {kind:MK.tool, col:MK.col, sz:MK.sz, pts:[pt], id:e.pointerId, touch:e.pointerType === 'touch', pen:mkPressed(e)}; mkDraw();
});
mkCv.addEventListener('pointermove', e => {
  const T = mkTouches.get(e.pointerId); if (T && Math.hypot(e.clientX - T.x, e.clientY - T.y) > 12) { T.moved = true; if (mkTwo) mkTwo.ok = false; }
  if (MK.erasing === e.pointerId) { mkEraseAt(e.clientX, e.clientY); return; }
  if (!MK.cur || MK.cur.id !== e.pointerId) return;
  const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
  for (const c of (evs.length ? evs : [e])) {
    const pt = mkPt(c); if (mkPressed(c)) { MK.cur.pen = true; mkPressureSeen(c.pressure); }
    if (MK.cur.kind === 'arrow' || MK.cur.kind === 'circle') MK.cur.pts = [MK.cur.pts[0], pt];
    else { const l = MK.cur.pts[MK.cur.pts.length - 1]; if (Math.hypot(pt[0] - l[0], pt[1] - l[1]) > 1.5) MK.cur.pts.push(pt); }
  }
  mkDraw();
});
const mkEnd = e => {
  if (e && e.pointerType === 'touch') {
    mkTouches.delete(e.pointerId);
    if (mkTwo && mkTouches.size === 0) { if (mkTwo.ok && performance.now() - mkTwo.t < 400) mkBar.querySelector('.mkUndo').click(); mkTwo = null; return; }
  }
  if (e && MK.erasing === e.pointerId) { MK.erasing = null; return; }
  const m = MK.cur; if (!m || (e && m.id !== e.pointerId)) return; MK.cur = null;
  const a = m.pts[0], b = m.pts[m.pts.length - 1], len = m.pts.reduce((s, p, i) => i ? s + Math.hypot(p[0] - m.pts[i - 1][0], p[1] - m.pts[i - 1][1]) : 0, 0);
  if (len < 6) { mkDraw(); return; }   // (a tap, not a line)
  // what the line covers: its two ends, and for a loop (a circle round something) its middle
  const loop = m.kind === 'circle' || (m.kind === 'pen' && Math.hypot(a[0] - b[0], a[1] - b[1]) < Math.max(30, len*0.18));
  if (loop) { const c = m.pts.reduce((s, p) => [s[0] + p[0]/m.pts.length, s[1] + p[1]/m.pts.length], [0, 0]); m.loop = true; m.w = [mkWorld(c[0], c[1], true)]; }
  else m.w = [mkWorld(a[0], a[1]), mkWorld(b[0], b[1])];
  MK.marks.push(m); MK.saved = false; mkDraw(); };
mkCv.addEventListener('pointerup', mkEnd); mkCv.addEventListener('pointercancel', mkEnd);
mkCv.addEventListener('contextmenu', e => e.preventDefault());   // (no long-press menus while drawing)

// The cursor: a dot in the current color (a ring for Erase), so with a pen tablet you can see where the pen is
// before it touches down.
function mkCursor(){
  const c = MK.col, svg = MK.tool === 'erase' ? `<svg xmlns='http://www.w3.org/2000/svg' width='28' height='28'><circle cx='14' cy='14' r='11' fill='rgba(255,255,255,.5)' stroke='#424c00' stroke-width='2'/></svg>`
    : MK.tool === 'pin' ? `<svg xmlns='http://www.w3.org/2000/svg' width='24' height='32'><path d='M12 31 C4 19 2 15 2 11 a10 10 0 0 1 20 0 c0 4-2 8-10 20z' fill='${c}' stroke='white' stroke-width='2'/></svg>`
    : `<svg xmlns='http://www.w3.org/2000/svg' width='20' height='20'><circle cx='10' cy='10' r='${Math.min(8, 2.5 + MK.sz*0.6)}' fill='${c}' stroke='white' stroke-width='2'/></svg>`;
  const hot = MK.tool === 'pin' ? '12 31' : MK.tool === 'erase' ? '14 14' : '10 10';
  mkCv.style.cursor = `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${hot}, crosshair`;
}
// Keys for every tool, so a drawing tablet's shortcut buttons can be set to them (and they're handy on a keyboard).
const MK_KEYS = {'1':'col0', '2':'col1', '3':'col2', '4':'col3', 'd':'pen', 'p':'pen', 'o':'circle', 'a':'arrow', 'n':'pin', 'e':'erase', '[':'thin', ']':'thick', 'z':'undo', 's':'save', 'Escape':'done'};
addEventListener('keydown', e => {
  if (!MK.on || mkEditing || e.target.tagName === 'TEXTAREA') return;
  const k = MK_KEYS[e.key.length === 1 ? e.key.toLowerCase() : e.key]; if (!k) return;
  if (k === 'save' && !(e.metaKey || e.ctrlKey) && e.key !== 's' && e.key !== 'S') return;
  e.preventDefault();
  if (k.startsWith('col')) mkBar.querySelectorAll('.mkCol')[+k[3]].click();
  else if (['pen', 'circle', 'arrow', 'pin', 'erase'].includes(k)) mkBar.querySelector(`.mkTool[data-t=${k}]`).click();
  else mkBar.querySelector({undo:'.mkUndo', save:'.mkSave', done:'.mkDone', thin:'.mkThin', thick:'.mkThick'}[k]).click();
});
// a quiet check that pen pressure is coming through: the first stroke with varying pressure turns it green
const mkPressures = new Set();
function mkPressureSeen(p){ mkPressures.add(Math.round(p*20)); if (mkPressures.size > 3) { const el = mkBar.querySelector('.mkPress'); if (el && !el.classList.contains('ok')) { el.classList.add('ok'); el.textContent = '✓ Pen pressure on'; } } }

// the toolbar
mkBar.querySelectorAll('.mkCol').forEach(b => b.onclick = () => { MK.col = b.dataset.c; mkBar.querySelectorAll('.mkCol').forEach(o => o.classList.toggle('on', o === b)); mkCursor(); });
mkBar.querySelectorAll('.mkTool').forEach(b => b.onclick = () => { MK.tool = b.dataset.t; mkBar.querySelectorAll('.mkTool').forEach(o => o.classList.toggle('on', o === b)); mkCursor(); });
function mkSetSize(v){ MK.sz = Math.max(1, Math.min(16, v)); mkBar.querySelector('.mkSz').textContent = MK.sz; mkCursor(); }
mkBar.querySelector('.mkThin').onclick = () => mkSetSize(MK.sz - 1);
mkBar.querySelector('.mkThick').onclick = () => mkSetSize(MK.sz + 1);
mkBar.querySelector('.mkUndo').onclick = () => { MK.marks.pop(); mkRenumber(); MK.saved = false; mkDraw(); mkList(); };
mkBar.querySelector('.mkClear').onclick = () => { if (MK.marks.length && !confirm('Remove every mark on this view?')) return; MK.marks = []; MK.saved = true; mkDraw(); mkList(); };
mkBar.querySelector('.mkDone').onclick = () => { if ((MK.marks.length || mkVNote.value.trim()) && !MK.saved && !confirm('Go back without saving? Your marks and note will be cleared.')) return; mkMode(false); };
mkBar.querySelector('.mkSave').onclick = () => mkSave();
function mkMode(on){
  if (on && SB_VIEW_ONLY) return;   // (view-only: no marking up)
  MK.on = on; document.body.classList.toggle('marking', on); sbCtl.enabled = !on; sbCtl.autoRotate = false;
  sbUI.querySelector('.spin').classList.remove('on');
  if (on) { sbFly = null; mkSize(); mkList(); mkCursor(); } else { MK.marks = []; MK.cur = null; MK.saved = true; mkVNote.value = ''; mkCloseNote(); mkDraw(); }
}

// the notes, as text: what Claude reads (each mark, what's there, and where)
const mkColName = c => ({'#e7000b':'red', '#2f9e44':'green', '#1c7ed6':'blue', '#e8b923':'gold'})[c] || c;
// each mark in words: pins by number, drawings by letter (the letters are drawn next to them in the picture)
function mkMarks(){
  const pins = MK.marks.filter(m => m.kind === 'pin').map(m => ({n:m.n, colour:mkColName(m.col), note:m.note || '', where:mkWhere(m.w)}));
  const drawings = MK.marks.filter(m => m.kind !== 'pin').map((m, i) => ({letter:String.fromCharCode(65 + i), colour:mkColName(m.col), kind:m.kind === 'arrow' ? 'arrow' : m.loop ? 'circle' : 'line',
    ...(m.kind === 'arrow' || !m.loop ? {from:mkWhere(m.w[0]), to:mkWhere(m.w[1])} : {around:mkWhere(m.w[0])})}));
  return {pins, drawings};
}
function mkText(){
  const d = new Date(), when = d.toLocaleDateString('en-US', {month:'short', day:'numeric', year:'numeric'}) + ' ' + d.toLocaleTimeString('en-US', {hour:'numeric', minute:'2-digit'});
  const lines = [`Doorstep Dash map markup (${SB_BEFORE ? "today's map" : 'makeover'}), ${when}`, `View: ${mkViewLink()}`];
  const note = mkVNote.value.trim(), {pins, drawings} = mkMarks();
  if (note) lines.push('', 'Note: ' + note);
  if (pins.length) { lines.push('', 'Notes:'); pins.forEach(p => lines.push(`${p.n}. (${p.colour}) ${p.note || '(no note)'}  · where: ${p.where}`)); }
  if (drawings.length) { lines.push('', 'Drawings:'); drawings.forEach(m => lines.push(`${m.letter}. ${m.colour} ${m.kind === 'circle' ? 'circle, around: ' + m.around : m.kind + ', from: ' + m.from + '  → to: ' + m.to}`)); }
  return lines.join('\n');
}
// the picture: the map as it is now, the marks, letters on the drawings, and the notes written out underneath
let mkSaving = false;
async function mkSave(){
  if (SB_VIEW_ONLY) return;
  if (mkSaving || (!MK.marks.length && !mkVNote.value.trim() && !confirm('Nothing drawn or written yet. Save this view anyway?'))) return;
  const s = Math.min(devicePixelRatio || 1, 2), W = innerWidth*s, H = innerHeight*s, text = mkText(), lh = 26*s, pad = 24*s;
  // (long notes wrap onto more lines rather than squeezing)
  const ms = document.createElement('canvas').getContext('2d'), rows = [];
  text.split('\n').forEach((t, i) => { ms.font = `${i === 0 ? 800 : 500} ${(i === 0 ? 18 : 15)*s}px system-ui, sans-serif`; let line = '';
    t.split(' ').forEach(w => { const tryL = line ? line + ' ' + w : w; if (line && ms.measureText(tryL).width > W - pad*2) { rows.push([line, i]); line = '   ' + w; } else line = tryL; }); rows.push([line, i]); });
  const notesH = pad*2 + rows.length*lh, c = document.createElement('canvas'); c.width = W; c.height = H + notesH; const x = c.getContext('2d');
  sbHaze(); renderer.render(OW.world.scene, sbCam); x.drawImage(renderer.domElement, 0, 0, W, H);
  const v = document.createElement('canvas'); v.width = W; v.height = H; v.getContext('2d').drawImage(renderer.domElement, 0, 0, W, H);
  const viewUrl = v.toDataURL('image/jpeg', 0.88);
  // the stop labels, as they show on screen
  sbLabs.forEach(L => { if (L.d.style.display === 'none' || sbUI.classList.contains('nolabels')) return; const r = L.d.getBoundingClientRect(); x.font = `700 ${13*s}px system-ui, sans-serif`;
    const tw = x.measureText(hoodOf(MAPS[SB_STOPS[sbLabs.indexOf(L)].i])).width; x.fillStyle = 'rgba(255,255,255,.95)'; x.beginPath(); (x.roundRect ? x.roundRect(r.left*s, r.top*s, tw + 30*s, 24*s, 12*s) : x.rect(r.left*s, r.top*s, tw + 30*s, 24*s)); x.fill();
    x.fillStyle = '#7eb141'; x.beginPath(); x.arc(r.left*s + 13*s, r.top*s + 12*s, 4.5*s, 0, 7); x.fill(); x.fillStyle = '#424c00'; x.fillText(hoodOf(MAPS[SB_STOPS[sbLabs.indexOf(L)].i]), r.left*s + 22*s, r.top*s + 17*s); });
  mkPaint(x, MK.marks, s);
  MK.marks.filter(m => m.kind !== 'pin').forEach((m, i) => { const [a, b] = m.pts[m.pts.length - 1]; x.font = `800 ${16*s}px system-ui, sans-serif`; x.lineWidth = 4*s; x.strokeStyle = '#fff'; x.fillStyle = m.col;
    const L = String.fromCharCode(65 + i); x.strokeText(L, a*s + 8*s, b*s - 8*s); x.fillText(L, a*s + 8*s, b*s - 8*s); });
  x.fillStyle = '#ffffff'; x.fillRect(0, H, W, notesH); x.fillStyle = '#7eb141'; x.fillRect(0, H, W, 4*s);
  rows.forEach(([t, k], i) => { x.fillStyle = k === 0 ? '#424c00' : t.startsWith('View:') ? '#6b7254' : '#2b2f22'; x.font = `${k === 0 ? 800 : 500} ${(k === 0 ? 18 : 15)*s}px system-ui, sans-serif`; x.fillText(t, pad, H + pad + (i + 0.8)*lh, W - pad*2); });
  const url = c.toDataURL('image/png');
  window.__mkLast = {text, url, view:viewUrl};
  // off to the markup receiver (tools/markup/serve.py), then straight back to moving the map
  const {pins, drawings} = mkMarks(), cam = mkCam();
  const body = {note:mkVNote.value.trim(), map:SB_BEFORE ? 'before' : 'makeover', looking_at:mkWhere(sbCtl.target), cam, link:mkViewLink(), screen:[innerWidth, innerHeight], pins, drawings, text, view:viewUrl, marked:url};
  mkSaving = true; const btn = mkBar.querySelector('.mkSave'); btn.textContent = 'Saving…';
  try {
    const r = await fetch(MK_RECV + '/save', {method:'POST', body:JSON.stringify(body)}); if (!r.ok) throw new Error(r.status);
    const j = await r.json(); MK.saved = true; mkMode(false); mkSay(`Saved view #${j.n} for Claude ✓  Keep exploring, or mark up another view.`); mkQueue();
  } catch (e) {
    mkOut.querySelector('b').textContent = 'Not saved yet';
    mkOut.querySelector('p').innerHTML = 'The markup saver isn\'t running on this Mac, so this view couldn\'t be stored. Ask Claude to start it (<code>python3 tools/markup/serve.py</code>), then press Save again. Your marks are still here.';
    mkOut.style.display = 'block';
  } finally { mkSaving = false; btn.textContent = '💾 Save'; }
}
// as a last resort: download the marked picture and copy the notes text, to paste into the chat by hand
mkOut.querySelector('.dl').onclick = () => {
  const L = window.__mkLast; if (!L) return; const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '').replace(/(\d{8})(\d{4})/, '$1-$2');
  const a = Object.assign(document.createElement('a'), {href:L.url, download:`map-markup-${stamp}.png`}); document.body.appendChild(a); a.click(); a.remove();
  if (navigator.clipboard) navigator.clipboard.writeText(L.text).catch(() => {});
  MK.saved = true; mkOut.style.display = 'none'; mkMode(false); mkSay('Downloaded the picture (the notes text is copied too).');
};

// the saved list in the panel: what's waiting for Claude, to fly back to or delete
const mkEsc = t => String(t).replace(/[<&"]/g, c => ({'<':'&lt;', '&':'&amp;', '"':'&quot;'})[c]);
let mkSavedList = [];
async function mkQueue(){
  if (SB_VIEW_ONLY) return;   // (view-only: never asks the receiver on 127.0.0.1)
  const el = sbUI.querySelector('.mkQ');
  try {
    mkSavedList = (await (await fetch(MK_RECV + '/list', {cache:'no-store'})).json()).markups;
    el.innerHTML = mkSavedList.length ? `<div class="mkQh">${mkSavedList.length} saved for Claude</div><ul>${mkSavedList.map(m => `<li><button class="go" data-n="${m.n}" title="Go back to this view"><img src="${MK_RECV}/${m.view}" alt="">#${m.n} ${mkEsc(m.note || (m.pins && m.pins[0] && m.pins[0].note) || m.looking_at.replace(/ \[.*/, ''))}</button><button class="x" data-n="${m.n}" title="Delete this markup">×</button></li>`).join('')}</ul>`
      : '<div class="mkQh">Nothing saved yet.</div>';
  } catch (e) { el.innerHTML = '<div class="mkQh warn">The markup saver isn\'t running, so Save can\'t store anything. Ask Claude to start it.</div>'; }
}
sbUI.querySelector('.mkQ').addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return; const m = mkSavedList.find(q => q.n === +b.dataset.n); if (!m) return;
  if (b.classList.contains('go')) return sbGo({...m.cam, exact:true});
  if (!confirm(`Delete markup #${m.n}? Claude won't see it.`)) return;
  if (SB_VIEW_ONLY) return;
  try { await fetch(`${MK_RECV}/delete/${m.n}`, {method:'POST'}); } catch (err) {}
  mkQueue();
});
mkQueue();
mkSize();
window.mkWorld = mkWorld; window.mkMode = mkMode; window.MK = MK; window.mkText = mkText; window.mkSave = mkSave; window.mkWhere = mkWhere;
sbUI.querySelector('.mkGo').onclick = () => mkMode(true);
if (SB_VIEW_ONLY) sbUI.querySelectorAll('.mkGo, .mkHow, .mkQ').forEach(el => el.closest('.row, .help, .mkQ').remove());   // (view-only: the Mark up button, its help and the saved list go)
// (for testing: step the traffic and lights without drawing)
window.sbStep = dt => updateTraffic(dt);
window.sbLight = sbLight; window.__g = {bridgeY, inWater, BRIDGES, segDist}; window.sbAudit = () => OW.edgeAudit;
window.sbViews = SB_VIEWS; window.sbGo = sbGo; window.sbCam = sbCam; window.sbCtl = sbCtl; window.sbStats = OW.stats; window.sbOW = OW; window.sbMAPS = MAPS; window.sbRenderer = renderer;

