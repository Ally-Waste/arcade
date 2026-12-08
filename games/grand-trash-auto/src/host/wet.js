// Wet streets. The road is dark and glossy, with puddles where the surface
// dips; at full quality the town is drawn a second time, upside down and at
// half size, and that picture is laid into the road as its reflection:
// sharp in the puddles, smeared towards the viewer on the damp asphalt
// between them. Without the second picture the road still has its puddles,
// its gloss and the reflections of the sky.

import * as THREE from "three";
import { noiseTexture } from "./fx.js";

export const wetUniforms = {
  tReflect: { value: null },
  tWetNoise: { value: noiseTexture },
  uReflMatrix: { value: new THREE.Matrix4() },
  uReflOn: { value: 0 }, // how strongly the mirrored picture shows; 0 when it is not being drawn
};

// Make a road material wet. `damp` is how wet it is between the puddles.
export function wetMaterial(m, { damp = 1 } = {}) {
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, wetUniforms, { uDamp: { value: damp } });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform mat4 uReflMatrix;\nvarying vec3 vWetPos;\nvarying vec4 vWetUv;")
      .replace("#include <project_vertex>", "#include <project_vertex>\n\tvec4 wetWorld = modelMatrix * vec4( transformed, 1.0 );\n\tvWetPos = wetWorld.xyz;\n\tvWetUv = uReflMatrix * wetWorld;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", /* glsl */ `#include <common>
        uniform sampler2D tReflect;
        uniform sampler2D tWetNoise;
        uniform float uReflOn, uDamp;
        varying vec3 vWetPos;
        varying vec4 vWetUv;
        float wetPuddle;`)
      .replace("#include <color_fragment>", /* glsl */ `#include <color_fragment>
        {
          vec2 q = vWetPos.xz;
          float n = texture2D( tWetNoise, q * 0.017 ).r * 0.62 + texture2D( tWetNoise, q * 0.061 + 0.37 ).g * 0.38;
          wetPuddle = smoothstep( 0.5, 0.57, n );
          diffuseColor.rgb *= mix( 1.0, mix( 0.62, 0.4, wetPuddle ), uDamp );
        }`)
      .replace("#include <roughnessmap_fragment>", /* glsl */ `#include <roughnessmap_fragment>
        roughnessFactor = mix( roughnessFactor, mix( roughnessFactor * 0.5, 0.04, wetPuddle ), uDamp );`)
      .replace("#include <normal_fragment_maps>", /* glsl */ `#include <normal_fragment_maps>
        normal = normalize( mix( normal, nonPerturbedNormal, wetPuddle * 0.94 ) );`)
      .replace("#include <opaque_fragment>", /* glsl */ `
        if ( uReflOn > 0.0 ) {
          vec2 ruv = vWetUv.xy / vWetUv.w;
          vec3 toEye = normalize( cameraPosition - vWetPos );
          // More mirror the flatter the road is seen, as on real water, but
          // with a floor so the lights still show from the chase camera.
          float glance = 0.2 + 0.8 * pow( clamp( 1.0 - toEye.y, 0.0, 1.0 ), 2.5 );
          float rough = 1.0 - wetPuddle;
          vec2 wob = ( texture2D( tWetNoise, vWetPos.xz * 0.31 ).ba - 0.5 ) * 0.02 * rough;
          vec3 mirror = vec3( 0.0 );
          for ( int i = 0; i < 5; i ++ ) {
            float o = ( float( i ) - 2.0 ) * 0.03 * ( 0.12 + 0.88 * rough );
            mirror += textureLod( tReflect, ruv + wob + vec2( 0.0, o ), 0.4 + 2.4 * rough ).rgb;
          }
          outgoingLight += mirror * 0.2 * glance * mix( 0.42, 1.0, wetPuddle ) * uReflOn * uDamp;
        }
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => "wet-road";
  return m;
}

const BIAS = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);

// The second, mirrored picture of the town.
export class Mirror {
  constructor() {
    this.target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
    wetUniforms.tReflect.value = this.target.texture;
    this.camera = new THREE.PerspectiveCamera();
    this.camera.layers.set(0);
    this.on = false;
    this.rot = new THREE.Matrix4();
    this.eye = new THREE.Vector3();
    this.look = new THREE.Vector3();
  }

  // Lay this mirror's last picture into the road (several views, a mirror each).
  use() {
    wetUniforms.tReflect.value = this.target.texture;
    if (this.matrix) wetUniforms.uReflMatrix.value.copy(this.matrix);
  }

  setSize(w, h) {
    this.target.setSize(Math.max(4, Math.round(w)), Math.max(4, Math.round(h)));
  }

  // Draw the scene from the camera's mirror image under the road. `hidden`
  // are things that have no place in a puddle (the sky dome rides with the
  // real camera; its colour comes in as the background).
  render(renderer, scene, camera, hidden = []) {
    camera.updateMatrixWorld();
    const v = this.camera;
    this.eye.setFromMatrixPosition(camera.matrixWorld);
    this.rot.extractRotation(camera.matrixWorld);
    this.look.set(0, 0, -1).applyMatrix4(this.rot).add(this.eye);
    v.position.set(this.eye.x, -this.eye.y, this.eye.z);
    v.up.set(0, 1, 0).applyMatrix4(this.rot);
    v.up.y *= -1;
    v.lookAt(this.look.x, -this.look.y, this.look.z);
    // Only what is near enough to show in the road is drawn: the fog has the rest.
    v.fov = camera.fov;
    v.aspect = camera.aspect;
    v.near = camera.near;
    v.far = 140;
    v.updateProjectionMatrix();
    v.updateMatrixWorld();
    this.matrix = (this.matrix ?? new THREE.Matrix4()).copy(BIAS).multiply(v.projectionMatrix).multiply(v.matrixWorldInverse);
    wetUniforms.uReflMatrix.value.copy(this.matrix);

    const shown = hidden.map((o) => o.visible);
    for (const o of hidden) o.visible = false;
    const shadows = renderer.shadowMap.autoUpdate;
    // Last frame's shadows will do (once there has been a last frame).
    if (this.primed) renderer.shadowMap.autoUpdate = false;
    this.primed = true;
    const before = renderer.getRenderTarget();
    // The road itself is in this picture (seen from underneath, so never
    // actually drawn), and must not be holding the picture it is drawn into.
    wetUniforms.tReflect.value = null;
    renderer.setRenderTarget(this.target);
    renderer.render(scene, v);
    renderer.setRenderTarget(before);
    wetUniforms.tReflect.value = this.target.texture;
    renderer.shadowMap.autoUpdate = shadows;
    hidden.forEach((o, i) => (o.visible = shown[i]));
  }
}
