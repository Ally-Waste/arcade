// The landmarks' facades: windowed masonry and a glass curtain wall in world space. A compact stand-in for
// slop-sanfrancisco js/tsl-materials.js createPreWarBuildingMaterial({ paint: true }) and createCurtainWallMaterial
// (MIT, see NOTICE.md), which landmarks.js calls with the same options: the window grid runs along the wall's world
// axis, floors count up from the landmark's base, a share of windows is lit by the interior glow at dusk. No room
// interiors, AC units or shopfronts.
import * as THREE from "three/webgpu";
import { abs, color, float, floor, fract, fwidth, max, mix, normalWorld, positionWorld, step, uniform, vec2 } from "three/tsl";
import { canyonSkyAONode, cityUniforms, filteredPulse, gridLine, hash2D, noise2D } from "./tsl-common.js";

// u along the wall (metres), v up from `base`; roof where the normal points up
function wallFrame(base) {
  const n = normalWorld;
  const alongZ = step(abs(n.z), abs(n.x));
  const isRoof = step(0.75, abs(n.y));
  const u = mix(positionWorld.x, positionWorld.z, alongZ);
  const v = positionWorld.y.sub(base);
  return { u, v, isRoof, wall: float(1.0).sub(isRoof) };
}

// A row-and-column window grid: cell ids, a filtered window mask (ratioX by ratioY of each bay) and the lit share.
function windows(u, v, width, height, ratioX, ratioY, lit, seed) {
  const gu = u.div(width);
  const gv = v.div(height);
  const hx = (1 - ratioX) / 2;
  const hy = (1 - ratioY) / 2;
  const win = filteredPulse(fract(gu), hx, 1 - hx, fwidth(gu)).mul(filteredPulse(fract(gv), hy, 1 - hy, fwidth(gv)));
  const cell = vec2(floor(gu), floor(gv));
  const lit01 = step(hash2D(cell.add(seed)), lit);
  return { win, cell, lit: lit01, gv };
}

// Masonry with punched windows. surface: 0 brick, 1 stucco, 2 painted siding, 3 stone / concrete panels; lit: the
// share of windows lit at dusk. setBase(y) puts the floors on the landmark's ground.
export function masonryMaterial(wallHex, trimHex, surface = 3, lit = 0.35, { floorHeight = 3.8, windowWidth = 2.7, windowRatioX = 0.5, windowRatioY = 0.58, seed = 1 } = {}) {
  const mat = new THREE.MeshStandardNodeMaterial({ metalness: 0.04, roughness: 0.8 });
  const base = uniform(0);
  const { u, v, isRoof, wall } = wallFrame(base);
  const w = windows(u, v, windowWidth, floorHeight, windowRatioX, windowRatioY, lit, seed);
  const aboveGround = step(1.0, w.gv);
  const glass = w.win.mul(wall).mul(aboveGround);
  const cWall = color(wallHex);
  const cTrim = color(trimHex);
  const grime = noise2D(vec2(u.mul(0.15), v.mul(0.05))).mul(0.16).add(0.92);
  // surface joints: brick courses (7.5 cm) & head joints, panel joints every half storey & bay, none on stucco
  const brick = surface === 0 ? gridLine(v, 0.075, 0.006).mul(0.35) : float(0);
  const panel = surface === 3 ? max(gridLine(v, floorHeight / 2, 0.02), gridLine(u, windowWidth, 0.02)).mul(0.25) : float(0);
  const siding = surface === 2 ? gridLine(v, 0.2, 0.012).mul(0.3) : float(0);
  const joints = brick.add(panel).add(siding);
  // a sill & lintel in the trim colour round each window, a cornice band at every floor line
  const hy = (1 - windowRatioY) / 2;
  const fv = fract(v.div(floorHeight));
  const sill = step(hy - 0.07, fv).mul(step(fv, hy)).mul(step(abs(fract(u.div(windowWidth)).sub(0.5)), windowRatioX / 2 + 0.06));
  const masonry = mix(cWall.mul(grime), cTrim, sill.mul(aboveGround).mul(0.85)).mul(float(1).sub(joints));
  const roof = color(0x6a6560).mul(grime);
  const pane = mix(color(0x162432), cityUniforms.uSkyHorizonColor.mul(0.35), 0.3);
  mat.colorNode = mix(mix(masonry, pane, glass), roof, isRoof);
  mat.roughnessNode = mix(float(0.82), float(0.12), glass);
  mat.metalnessNode = mix(float(0.04), float(0.5), glass);
  mat.emissiveNode = color(0xffcf86).mul(glass).mul(w.lit).mul(max(cityUniforms.uInteriorGlow.sub(0.45), 0.0).mul(1.6));
  mat.aoNode = canyonSkyAONode();
  mat.userData.setBase = (y) => (base.value = y);
  return mat;
}

// Glass between mullions, a spandrel band at each floor, a share of lit panes at dusk.
export function curtainWallMaterial({ glassTint = 0x162c42, frameTint = 0x26323e, windowWidth = 2.8, floorHeight = 3.8, mullionThickness = 0.075, spandrelRatio = 0.2, litProbability = 0.36, reflectivity = 0.92, seed = 1 } = {}) {
  const mat = new THREE.MeshStandardNodeMaterial({ metalness: 0.6, roughness: 0.15 });
  const base = uniform(0);
  const { u, v, isRoof, wall } = wallFrame(base);
  const mullions = max(gridLine(u, windowWidth, mullionThickness), gridLine(v, floorHeight, mullionThickness));
  const fv = fract(v.div(floorHeight));
  const spandrel = step(fv, spandrelRatio);
  const frame = max(mullions, spandrel).mul(wall);
  const cell = vec2(floor(u.div(windowWidth)), floor(v.div(floorHeight)));
  const lit = step(hash2D(cell.add(seed)), litProbability);
  const tint = color(glassTint).mul(hash2D(cell.add(seed + 7)).mul(0.25).add(0.85));
  const pane = mix(tint, cityUniforms.uSkyHorizonColor.mul(0.45), 0.25);
  mat.colorNode = mix(mix(pane, color(frameTint), frame), color(0x5d6064), isRoof);
  mat.metalnessNode = mix(float(reflectivity * 0.8), float(0.3), max(frame, isRoof));
  mat.roughnessNode = mix(float(0.08), float(0.5), max(frame, isRoof));
  mat.emissiveNode = color(0xfff0d8).mul(float(1).sub(frame)).mul(wall).mul(lit).mul(max(cityUniforms.uInteriorGlow.sub(0.45), 0.0).mul(1.2));
  mat.aoNode = canyonSkyAONode();
  mat.userData.setBase = (y) => (base.value = y);
  return mat;
}
