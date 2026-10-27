import * as THREE from "three";
import { sampleCollection } from "./collection-motion.js";

const tint = new THREE.Color("#b8f570");
const TARGET = new THREE.Vector3();
const DUMMY = new THREE.Object3D();

// A bounded, explicitly owned effect system. No per-frame meshes or geometries.
export class CollectionEffects {
  constructor(scene, { onArrival = () => {} } = {}) {
    this.scene = scene;
    this.onArrival = onArrival;
    this.flights = [];
    this.flashes = [];
    this.time = 0;
    this.strength = 0;
    this.root = new THREE.Group();
    this.root.name = "magnetic field";
    scene.add(this.root);
    this.rings = [];
    for (let i = 0; i < 3; i++) {
      const m = new THREE.MeshBasicMaterial({
        color: "#75bd37",
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(new THREE.TorusGeometry(1, 0.013, 6, 100), m);
      mesh.rotation.x = Math.PI / 2;
      mesh.position.y = 0.12;
      this.root.add(mesh);
      this.rings.push(mesh);
    }
    // Curved dashed field lines bow away from the body, keeping obstacles legible.
    this.arcs = [];
    for (let i = 0; i < 6; i++) {
      const points = [];
      for (let j = 0; j <= 48; j++) {
        const a = (j / 48) * Math.PI * 1.6,
          theta = (i / 6) * Math.PI * 2;
        const r = 0.65 + Math.sin(a * 0.625) * 1.05;
        points.push(
          new THREE.Vector3(
            Math.cos(theta) * r,
            0.28 + Math.sin(a) * 0.7 + Math.sin(a * 0.625) * 0.7,
            Math.sin(theta) * r,
          ),
        );
      }
      const g = new THREE.BufferGeometry().setFromPoints(points);
      const m = new THREE.LineDashedMaterial({
        color: "#8cd344",
        transparent: true,
        opacity: 0,
        dashSize: 0.13,
        gapSize: 0.1,
        depthWrite: false,
      });
      const line = new THREE.Line(g, m);
      line.computeLineDistances();
      this.root.add(line);
      this.arcs.push(line);
    }
    this.orbital = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.027, 6, 4),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(1.8, 2.3, 0.8),
        transparent: true,
        opacity: 0.8,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
      32,
    );
    this.orbital.frustumCulled = false;
    this.root.add(this.orbital);
    // The light stays in the scene at zero intensity. A light that appears
    // mid-run changes the renderer's light count and recompiles every
    // standard material at once, which froze the game on the first magnet.
    this.light = new THREE.PointLight("#b7ef74", 0, 5, 2);
    scene.add(this.light);
    this.sparkMaterial = new THREE.MeshBasicMaterial({
      color: new THREE.Color(2, 2.4, 1),
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.sparks = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.035, 6, 4),
      this.sparkMaterial,
      128,
    );
    this.sparks.frustumCulled = false;
    this.sparks.count = 0;
    scene.add(this.sparks);
    this.trailGeometry = new THREE.BufferGeometry();
    this.trailPoints = new Float32Array(24 * 18 * 6);
    this.trailGeometry.setAttribute(
      "position",
      new THREE.BufferAttribute(this.trailPoints, 3).setUsage(
        THREE.DynamicDrawUsage,
      ),
    );
    this.trailGeometry.setDrawRange(0, 0);
    this.trail = new THREE.LineSegments(
      this.trailGeometry,
      new THREE.LineBasicMaterial({
        color: "#b1e974",
        transparent: true,
        opacity: 0.8,
        depthWrite: false,
      }),
    );
    this.trail.frustumCulled = false;
    scene.add(this.trail);
  }
  collect(mesh, event, release) {
    if (this.flights.length >= 24) this.finish(this.flights.shift(), false);
    mesh.visible = true;
    this.flights.push({
      mesh,
      release,
      from: mesh.position.clone(),
      time: 0,
      duration: event.magnetic ? 0.62 : 0.32,
      magnet: !!event.magnetic,
      event,
      history: [],
      rotation: mesh.rotation.y,
    });
  }
  finish(flight, feedback = true) {
    if (feedback) {
      const p = flight.mesh.position;
      for (let i = 0; i < 10; i++)
        this.flashes.push({
          x: p.x,
          y: p.y + 0.3,
          z: p.z,
          vx: (Math.random() - 0.5) * 3,
          vy: Math.random() * 2,
          vz: (Math.random() - 0.5) * 3,
          life: 0.32,
          total: 0.32,
        });
      this.flashes = this.flashes.slice(-128);
      this.onArrival(flight.event);
    }
    flight.mesh.scale.setScalar(1);
    flight.mesh.rotation.set(0, 0, 0);
    flight.release(flight.mesh);
  }
  update(dt, model, lowMotion = false, collectionTarget = null) {
    this.time += dt;
    this.strength = THREE.MathUtils.damp(
      this.strength,
      model.magnet > 0 ? 1 : 0,
      model.magnet > 0 ? 8 : 5,
      dt,
    );
    const t = this.time,
      s = this.strength,
      expiry =
        model.magnet > 0 && model.magnet < 2 ? 0.7 + 0.3 * Math.sin(t * 15) : 1;
    this.root.visible = s > 0.005;
    this.root.position.set(model.x, model.y, 2);
    this.light.position.set(model.x + 0.4, model.y + 0.8, 2.6);
    for (let i = 0; i < 3; i++) {
      const phase = (t * 0.7 + i / 3) % 1;
      this.rings[i].scale.setScalar(0.6 + phase * 2.2);
      this.rings[i].material.opacity = s * (1 - phase) * 0.62 * expiry;
    }
    this.arcs.forEach((a, i) => {
      a.rotation.y = t * (i % 2 ? -0.6 : 0.6);
      a.material.opacity = s * 0.5 * expiry;
    });
    this.light.intensity = s * 0.7 * expiry;
    this.orbital.count = lowMotion ? 8 : 32;
    for (let i = 0; i < this.orbital.count; i++) {
      const a = t * (1.6 + (i % 3) * 0.3) + i * 2.399,
        r = 0.7 + (((i * 7) % 11) / 11) * 0.7;
      DUMMY.position.set(
        Math.cos(a) * r,
        0.4 + (((i * 5) % 13) / 13) * 1.25,
        Math.sin(a) * r,
      );
      DUMMY.scale.setScalar(s * (0.6 + 0.4 * Math.sin(t * 3 + i)));
      DUMMY.updateMatrix();
      this.orbital.setMatrixAt(i, DUMMY.matrix);
    }
    this.orbital.instanceMatrix.needsUpdate = true;
    TARGET.set(model.x + 0.36, model.y + (model.slide > 0 ? 0.55 : 1.1), 2.04);
    if (collectionTarget) TARGET.copy(collectionTarget);
    let cursor = 0;
    for (let i = this.flights.length - 1; i >= 0; i--) {
      const f = this.flights[i];
      f.time += dt;
      const progress = Math.min(1, f.time / f.duration),
        p = sampleCollection(f, progress, TARGET, lowMotion);
      f.mesh.position.set(p.x, p.y, p.z);
      f.mesh.scale.setScalar(p.scale);
      f.mesh.rotation.set(
        p.roll * 0.5,
        f.rotation + Math.sin(progress * Math.PI) * 0.15,
        p.roll,
      );
      if (f.magnet && !lowMotion) {
        f.history.push(new THREE.Vector3(p.x, p.y + 0.45 * p.scale, p.z));
        if (f.history.length > 18) f.history.shift();
        for (let j = 1; j < f.history.length; j++) {
          const a = f.history[j - 1],
            b = f.history[j];
          this.trailPoints.set([a.x, a.y, a.z, b.x, b.y, b.z], cursor);
          cursor += 6;
        }
      }
      if (progress >= 1) {
        this.finish(f);
        this.flights.splice(i, 1);
      }
    }
    this.trailGeometry.attributes.position.needsUpdate = true;
    this.trailGeometry.setDrawRange(0, cursor / 3);
    this.flashes = this.flashes.filter((p) => p.life > 0);
    this.sparks.count = this.flashes.length;
    this.flashes.forEach((p, i) => {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vy -= 3 * dt;
      DUMMY.position.set(p.x, p.y, p.z);
      DUMMY.scale.setScalar(Math.max(0, p.life / p.total));
      DUMMY.updateMatrix();
      this.sparks.setMatrixAt(i, DUMMY.matrix);
    });
    this.sparks.instanceMatrix.needsUpdate = true;
  }
  // Shows every effect object for one compile pass so no shader is built
  // during play.
  async warm(renderer, scene, camera) {
    this.root.visible = true;
    this.sparks.count = 1;
    this.trailGeometry.setDrawRange(0, 2);
    await renderer.compileAsync(scene, camera);
    this.root.visible = false;
    this.sparks.count = 0;
    this.trailGeometry.setDrawRange(0, 0);
  }
  reset() {
    for (const f of this.flights) this.finish(f, false);
    this.flights = [];
    this.flashes = [];
    this.strength = 0;
    this.root.visible = false;
    this.sparks.count = 0;
    this.trailGeometry.setDrawRange(0, 0);
  }
  dispose() {
    this.reset();
    for (const root of [this.root, this.sparks, this.trail]) {
      root.traverse((o) => {
        o.geometry?.dispose();
        o.material?.dispose();
      });
      this.scene.remove(root);
    }
    this.scene.remove(this.light);
  }
}
