// Every stop's pile, built once at load, because a pile takes tens of milliseconds to build and must never cost the
// frame it shows on. Each is a real heap (the junk models' own pile layout) on the sidewalk behind the curb, its
// front rank spilling over the curb into the gutter, as deep as the sidewalk allows.
import * as THREE from "three";
import { junkPieceMesh, layJunkPile } from "./junk-models.js";

const SIDEWALK_H = 0.15; // m the sidewalk stands above the street
const SPILL = 0.3; // m the front of a pile reaches past the curb

// dispatch from dispatch.js; heightAt(x, z). Per job: its pieces (mesh, kind, world matrix on the curb), the top of
// the heap first, which is the order the crew clears them.
export function buildPiles(dispatch, { heightAt }) {
  return dispatch.jobs.map((job, j) => {
    const depth = Math.max(1.6, Math.min(3, job.sidewalk - 0.5 + SPILL));
    const laid = layJunkPile(job.pile.items, j + 1, { width: 6, depth });
    const yaw = Math.atan2(-job.out.x, -job.out.z); // the pile's street side toward the street
    const back = laid.footprint.depth / 2 - SPILL;
    const place = new THREE.Matrix4().makeRotationY(yaw).setPosition(job.curb.x + job.out.x * back, 0, job.curb.z + job.out.z * back);
    const at = new THREE.Vector3();
    const pieces = laid.pieces.map((p) => {
      const home = place.clone().multiply(p.matrix);
      at.setFromMatrixPosition(home);
      // The sidewalk's height under the piece; a piece hanging over the curb sits on it all the same.
      home.elements[13] += heightAt(at.x, at.z) + SIDEWALK_H;
      // The piece's real top as it stands in the pile (a couch on end, a leaning mattress), for the clearing order.
      const top = new THREE.Box3().setFromBufferAttribute(p.geometry.attributes.position).applyMatrix4(home).max.y;
      return { kind: p.kind, home, top, mesh: junkPieceMesh(p) };
    });
    pieces.sort((a, b) => b.top - a.top);
    return { job, pieces, footprint: laid.footprint };
  });
}
