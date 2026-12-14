// ===================== Doorstep Dash: level sandbox (Nov 2026) =====================
// A free-camera view of one level (Sloan's Lake by default; ?level=<name or stop> picks another), with the map sandbox's
// panel and Mark up mode. level-sandbox.html loads the game's code and map-sandbox.js as the map sandbox does, puts this
// file in front, and points the sandbox at the level instead of the route map. Every box in the level gets the
// Faceted + soft style from building-style.js; ?soft=0 shows the level as the game builds it. The level stands still
// (no residents, bags or traffic), so it's a set to look at and mark up. Nothing here is loaded by the game.
const LVQ = new URLSearchParams(location.search);
const LVI = (() => { const want = (LVQ.get('level') || 'sloans').toLowerCase().replace(/[^a-z0-9]/g, '');
  const i = /^\d+$/.test(want) ? ROUTE[+want - 1] : MAPS.findIndex(m => (m.hood + m.name).toLowerCase().replace(/[^a-z0-9]/g, '').includes(want));
  return MAPS[i] ? i : MAPS.findIndex(m => m.kind === 'wrap'); })();
let LV = null, LVF = [];
// Door detail (Fern, 10 Nov 2026): every door gets raised panels; full-height doors also get a lever handle on a rose,
// a kick plate and a peephole. The short doors in the cut-down walls nearest the camera keep just the upper panel.
// The doors are the game's dark green slabs (wrapDoor); the detail goes on the hall side, the side the crew stands on.
function lvDoorDetail(){
  const leaves = [];
  LV.world.scene.traverse(m => { if (!m.isMesh || !m.geometry || m.geometry.type !== 'BoxGeometry' || Array.isArray(m.material) || !m.material.color) return;
    const k = m.material.color; if (!(k.g > k.r && k.g > k.b && k.g < 0.3)) return;   // the doors' dark green
    const p = m.geometry.parameters, thin = Math.min(p.width, p.depth), wide = Math.max(p.width, p.depth);
    if (thin > 0.09 || wide < 0.8 || wide > 1.0 || p.height < 0.5 || p.height > 1.7) return;
    leaves.push({m, w: wide, h: p.height, t: thin, alongX: p.width > p.depth}); });
  const dark = new THREE.MeshStandardMaterial({color: new THREE.Color(C.dg).convertSRGBToLinear().multiplyScalar(0.72), roughness: 0.8});
  const light = new THREE.MeshStandardMaterial({color: new THREE.Color(C.dg).convertSRGBToLinear().multiplyScalar(1.12), roughness: 0.75});
  const metal = new THREE.MeshStandardMaterial({color: new THREE.Color(0xd2cdc3).convertSRGBToLinear(), roughness: 0.35, metalness: 0.6});
  const g = new THREE.Group(); g.name = 'lvDoorDetail';
  // the game may give doors handles of its own (meshes named 'doorHandle'): those doors don't get a second one here
  const own = []; LV.world.scene.traverse(m => { if (m.name === 'doorHandle') own.push(m.getWorldPosition(new THREE.Vector3())); });
  leaves.forEach(({m, w, h, t, alongX}) => {
    const c = m.position, y0 = c.y - h/2, wp = m.getWorldPosition(new THREE.Vector3());
    const full = h >= 1.3, handled = own.some(p => p.distanceTo(wp) < 0.8);
    // which side is the hall: the side the door's stand spot is on
    const d = LV.doors.reduce((a, q) => { const k = Math.hypot(q.x - c.x, q.z - c.z); return k < a.k ? {q, k} : a; }, {q: null, k: 9}).q;
    const s = d ? Math.sign(alongX ? d.z - c.z : d.x - c.x) || 1 : 1, ux = alongX ? 1 : 0, uz = alongX ? 0 : 1, nx = alongX ? 0 : s, nz = alongX ? s : 0;
    const put = (geo, mt, du, y, dn) => { const me = new THREE.Mesh(geo, mt); me.position.set(c.x + ux*du + nx*(t/2 + dn), y, c.z + uz*du + nz*(t/2 + dn)); me.rotation.y = alongX ? 0 : Math.PI/2; me.castShadow = true; me.receiveShadow = true; g.add(me); return me; };
    const panel = (pw, ph, y) => { put(new THREE.BoxGeometry(pw, ph, 0.02), dark, 0, y, 0.01); put(new THREE.BoxGeometry(pw - 0.07, ph - 0.07, 0.02), light, 0, y, 0.022); };
    if (full){
      panel(w*0.6, h*0.34, y0 + h*0.7); panel(w*0.6, h*0.3, y0 + h*0.28);
      const hx = w*0.33, hy = y0 + h*0.5;   // the handle, on the side away from the hinge
      if (!handled){ put(new THREE.CylinderGeometry(0.045, 0.045, 0.02, 14).rotateX(Math.PI/2), metal, hx, hy, 0.01);
        put(new THREE.BoxGeometry(0.16, 0.035, 0.035), metal, hx - 0.07, hy, 0.04); }
      put(new THREE.BoxGeometry(w*0.82, 0.1, 0.012), metal, 0, y0 + 0.07, 0.006);                                  // kick plate
      put(new THREE.CylinderGeometry(0.018, 0.018, 0.02, 10).rotateX(Math.PI/2), metal, 0, y0 + h*0.86, 0.01);       // peephole
    } else panel(w*0.6, h*0.42, y0 + h*0.62);
  });
  LV.world.scene.add(g); return leaves.length;
}
function lvBuild(){
  LV = buildMap(MAPS[LVI], LVI, 'solo', 7);
  if (typeof BS !== 'undefined' && BS && BS.enabled){ LV.doorDetail = lvDoorDetail(); bsSoften(LV.world.scene); }
  window.lvLevel = LV;   // (for checking from the console)
  LV.lvC = LV.box.getCenter(new THREE.Vector3()); LV.lvS = LV.box.getSize(new THREE.Vector3());
  // the floors, laid out side by side as the game lays them (the wrap: the garage in front, floors 1-3 in a row behind)
  if (MAPS[LVI].kind === 'wrap'){ const N = LV.floors, PX = 12.8*WS; LVF = [{n: 'Garage', x: 0, z: 0}]; for (let f = 1; f < N; f++) LVF.push({n: 'Floor ' + f, x: (f - 1 - (N - 2)/2)*PX, z: -11.2*WS}); }
  else LVF = [];
  return {world: LV.world, stops: [], segs: [], stats: {}, edgeAudit: [], truck: {g: new THREE.Group(), x: 0, z: 0, h: 0}, arrow: {visible: false}};
}
function lvViews(){ const c = LV.lvC, r = Math.max(LV.lvS.x, LV.lvS.z);
  const v = {all: {x: c.x, z: c.z, d: r*1.15, pol: 0.75, az: 0.35}, top: {x: c.x, z: c.z, d: r*1.35, pol: 0.02, az: 0}};
  LVF.forEach((f, i) => { v['fl' + i] = {x: f.x, z: f.z, d: 17, pol: 0.82, az: 0.35}; }); return v; }
function lvTitle(){ return [MAPS[LVI].hood, MAPS[LVI].name].filter(Boolean).join(' · ') + (SB_VIEW_ONLY ? '' : typeof BS !== 'undefined' && BS && BS.enabled ? ' · Faceted + soft' : ' · today'); }   // (view-only: just the stop's name)
function lvFloorButtons(){ return LVF.map((f, i) => `<button data-v="fl${i}">${f.n}</button>`).join(''); }
// a plain name for a pinned spot: which floor it's on (or near), and where exactly
function lvWhere(p){
  if (!p) return 'off the level';
  let best = null, bd = 1e9; LVF.forEach(f => { const d = Math.hypot(p.x - f.x, p.z - f.z); if (d < bd){ bd = d; best = f; } });
  const at = !best ? MAPS[LVI].hood : bd < 6.5*WS ? 'on the ' + best.n.toLowerCase() : bd < 9*WS ? 'next to the ' + best.n.toLowerCase() : 'outside the building';
  return `${at} [x ${p.x.toFixed(1)}, y ${p.y.toFixed(1)}, z ${p.z.toFixed(1)}]`;
}
