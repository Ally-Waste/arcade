// Every stop's pile, built once at load, because a pile takes tens of milliseconds to build and must never cost the
// frame it shows on. Each is a real heap (the junk models' own pile layout) on the sidewalk behind the curb, its
// front rank spilling over the curb into the gutter, as deep as the sidewalk allows.
import * as THREE from "three";
import { junkPieceMesh, layJunkPile } from "./junk-models.js";

const SIDEWALK_H = 0.15; // m the sidewalk stands above the street
const SPILL = 0.3; // m the front of a pile reaches past the curb

// dispatch from dispatch.js; heightAt(x, z). Per job: its pieces (mesh, kind, whether it is one of the scored items,
// world matrix on the curb), the top of the heap first, which is the order the crew clears them.
export function buildPiles(dispatch, { heightAt }) {
  return dispatch.jobs.map((job, j) => {
    const depth = Math.max(1.6, Math.min(3, job.sidewalk - 0.5 + SPILL));
    const laid = layJunkPile(job.look, j + 1, { width: 6, depth });
    const yaw = Math.atan2(-job.out.x, -job.out.z); // the pile's street side toward the street
    const back = laid.footprint.depth / 2 - SPILL;
    const place = new THREE.Matrix4().makeRotationY(yaw).setPosition(job.curb.x + job.out.x * back, 0, job.curb.z + job.out.z * back);
    const scored = [...job.pile.items];
    const at = new THREE.Vector3();
    const pieces = laid.pieces.map((p) => {
      const home = place.clone().multiply(p.matrix);
      at.setFromMatrixPosition(home);
      // The sidewalk's height under the piece; a piece hanging over the curb sits on it all the same.
      home.elements[13] += heightAt(at.x, at.z) + SIDEWALK_H;
      const k = scored.indexOf(p.kind);
      if (k >= 0) scored.splice(k, 1);
      return { kind: p.kind, scored: k >= 0, home, top: home.elements[13] + p.size[1], mesh: junkPieceMesh(p) };
    });
    pieces.sort((a, b) => b.top - a.top);
    return { job, pieces, footprint: laid.footprint };
  });
}
