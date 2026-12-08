import * as THREE from "three";

// On the title screen a mouse steers the greeting's gaze. The cursor is cast
// onto an upright plane `reach` metres in front of the character, facing the
// camera, so a cursor over the eyes means eye contact and the gaze sweeps
// with the cursor across the screen. When the cursor leaves the stage or
// rests for `idle` seconds, the target eases back to the camera over `ease`.
export const CURSOR_GAZE = { reach: 3, idle: 4, ease: 0.6 };

const ray = new THREE.Raycaster(),
  plane = new THREE.Plane(),
  facing = new THREE.Vector3(),
  anchor = new THREE.Vector3();

// The plane is upright, so only the character's ground position matters.
export function cursorPoint(camera, ndc, character, out) {
  facing.subVectors(camera.position, character).setY(0).normalize();
  plane.setFromNormalAndCoplanarPoint(
    facing,
    anchor.copy(character).addScaledVector(facing, CURSOR_GAZE.reach),
  );
  ray.setFromCamera(ndc, camera);
  return ray.ray.intersectPlane(plane, out);
}

// How far the target has moved from the camera toward the cursor, 0 to 1.
export const cursorWeight = (weight, dt, following) =>
  THREE.MathUtils.clamp(weight + (following ? dt : -dt) / CURSOR_GAZE.ease, 0, 1);

export function cursorGaze(stage) {
  if (!matchMedia("(pointer: fine)").matches) return null;
  const ndc = new THREE.Vector2(),
    point = new THREE.Vector3();
  let over = false,
    still = Infinity,
    weight = 0;
  stage.addEventListener("pointermove", (event) => {
    if (event.pointerType === "touch") return;
    const r = stage.getBoundingClientRect();
    ndc.set(
      ((event.clientX - r.left) / r.width) * 2 - 1,
      1 - ((event.clientY - r.top) / r.height) * 2,
    );
    over = true;
    still = 0;
  });
  stage.addEventListener("pointerleave", () => (over = false));
  return {
    target(dt, camera, character) {
      still += dt;
      weight = cursorWeight(weight, dt, over && still < CURSOR_GAZE.idle);
      if (!weight) return camera.position;
      cursorPoint(camera, ndc, character, point);
      return point.lerp(camera.position, 1 - THREE.MathUtils.smoothstep(weight, 0, 1));
    },
  };
}
