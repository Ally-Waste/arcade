// Shader patches over stock three.js materials (WebGL only): fog that thins with height, the facade atlas on
// buildings, the painted ground on terrain, and sky glints on glass and water. Each patch keeps the stock
// lighting, shadows, tone mapping and colour-space output.
import * as THREE from "three";
import { FOG, SKY, SUN } from "./look.js";

const sunDir = new THREE.Vector3(...SUN.toward);
const shared = {
  sunDir: { value: sunDir },
  sunColour: { value: new THREE.Color(SUN.colour) },
  skyZenith: { value: new THREE.Color(SKY.zenith) },
  skyHorizon: { value: new THREE.Color(SKY.horizon) },
  fogLift: { value: FOG.lift },
};
const own = () => ({ fogReach: { value: 1 } });

const WORLD_VARYINGS = "varying vec3 vWorld;\nvarying vec3 vWorldNormal;\n";
const worldVertex = `
#ifdef USE_INSTANCING
  vWorld = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal);
#else
  vWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
#endif
`;
// Stock smoothstep fog over view depth, with both ends pushed out by height above the bay.
const heightFog = `
#ifdef USE_FOG
  float fogStretch = (1.0 + max(vWorld.y, 0.0) / fogLift) * fogReach;
  float fogFactor = smoothstep(fogNear * fogStretch, fogFar * fogStretch, vFogDepth);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogFactor);
#endif
`;
const skyReflection = `
vec3 skyIn(vec3 r) {
  vec3 sky = mix(skyHorizon, skyZenith, clamp(r.y * 1.6, 0.0, 1.0));
  return sky + sunColour * pow(max(dot(r, sunDir), 0.0), 48.0) * 2.5;
}
`;
const PARS = `${WORLD_VARYINGS}uniform vec3 sunDir;\nuniform vec3 sunColour;\nuniform vec3 skyZenith;\nuniform vec3 skyHorizon;\nuniform float fogLift;\nuniform float fogReach;\n${skyReflection}`;

// Adds the world-position varyings and height fog; `extra` patches the rest of the shader.
// `material.userData.uniforms` holds the patch uniforms; fogReach stretches the fog for scenery seen from far off.
function patch(material, key, extra = () => {}, uniforms = {}) {
  material.userData.uniforms = { ...own(), ...uniforms };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared, material.userData.uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${WORLD_VARYINGS}`)
      .replace("#include <fog_vertex>", `#include <fog_vertex>\n${worldVertex}`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${PARS}`)
      .replace("#include <fog_fragment>", heightFog);
    extra(shader);
  };
  material.customProgramCacheKey = () => key;
  return material;
}

export function withHeightFog(material, reach = 1) {
  patch(material, "height-fog");
  material.userData.uniforms.fogReach.value = reach;
  return material;
}
export const reachFog = (material, reach) => {
  material.userData.uniforms.fogReach.value = reach;
  return material;
};

// Buildings: `facade` is (atlas cell, reflectivity, cornice) per vertex, `top` the roofline in floors above the
// base, `trim` the trim colour. The atlas holds weights, not colours: red is wall, green is trim, blue is glass.
// Cell 255 draws the vertex colour alone (kerbs, paint, rails); cell 254 is a roof.
export function buildingMaterial(atlas, cells) {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, map: atlas, shadowSide: THREE.DoubleSide });
  return patch(material, "facade", (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nattribute vec3 facade;\nattribute float top;\nattribute vec3 trim;\nvarying vec3 vFacade;\nvarying float vTop;\nvarying vec3 vTrim;",
      )
      .replace("#include <color_vertex>", "#include <color_vertex>\nvFacade = facade;\nvTop = top;\nvTrim = trim;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vFacade;\nvarying float vTop;\nvarying vec3 vTrim;\nvec3 facadeWeights;")
      .replace(
        "#include <map_fragment>",
        `
facadeWeights = vec3(1.0, 0.0, 0.0);
float cell = floor(vFacade.x + 0.5);
if (cell < 253.5) {
  vec2 uv = vMapUv;
  float row = uv.y < 1.0 ? 0.0 : 0.5;
  vec2 g = uv * vec2(${(1 / cells).toFixed(6)}, 0.5);
  vec2 auv = vec2((cell + fract(uv.x)) * ${(1 / cells).toFixed(6)}, row + fract(uv.y) * 0.5);
  facadeWeights = textureGrad(map, auv, dFdx(g), dFdy(g)).rgb;
  // Below the base is plinth; the top of the wall is a cornice with a shadow line under it.
  if (uv.y < 0.0) facadeWeights = vec3(0.72, 0.0, 0.0);
  float fromTop = vTop - uv.y;
  float cornice = vFacade.z / 255.0;
  float band = step(fromTop, 0.16) * cornice;
  float under = step(0.16, fromTop) * step(fromTop, 0.24) * cornice;
  facadeWeights = mix(facadeWeights, vec3(0.0, 1.0, 0.0), band);
  facadeWeights *= 1.0 - 0.45 * under;
  // Ground grime: walls darken toward the street.
  facadeWeights *= mix(0.78, 1.0, smoothstep(-0.2, 0.6, uv.y));
}
`,
      )
      .replace(
        "#include <color_fragment>",
        `
vec3 glassTone = mix(vec3(0.10, 0.12, 0.14), vec3(0.30, 0.36, 0.42), vFacade.y / 255.0);
diffuseColor.rgb = vColor * facadeWeights.r + vTrim * facadeWeights.g + glassTone * facadeWeights.b;
if (cell > 253.5 && cell < 254.5) diffuseColor.rgb = vColor * (0.92 + 0.08 * fract(sin(dot(floor(vWorld.xz * 0.7), vec2(12.9898, 78.233))) * 43758.5453));
`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
{
  vec3 n = normalize(vWorldNormal);
  vec3 view = normalize(vWorld - cameraPosition);
  vec3 r = reflect(view, n);
  float fres = 0.35 + 0.65 * pow(1.0 - max(dot(-view, n), 0.0), 3.0);
  totalEmissiveRadiance += facadeWeights.b * skyIn(r) * fres * (0.18 + 0.5 * vFacade.y / 255.0);
}
`,
      );
  });
}

// Terrain: the map is a 1 px/m mask, red the surface class (0 street, ½ sidewalk, 1 park), green the shade near
// building walls. The colours and the asphalt grain come from world position.
export function terrainMaterial(mask, colours) {
  const uniforms = Object.fromEntries(Object.entries(colours).map(([k, v]) => [k, { value: new THREE.Color(v) }]));
  const material = new THREE.MeshLambertMaterial({ map: mask });
  return patch(
    material,
    "terrain",
    (shader) => {
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>\nuniform vec3 asphalt;\nuniform vec3 asphaltWorn;\nuniform vec3 sidewalk;\nuniform vec3 park;
float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise2(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash2(i), hash2(i + vec2(1, 0)), f.x), mix(hash2(i + vec2(0, 1)), hash2(i + vec2(1, 1)), f.x), f.y);
}`,
        )
        .replace(
          "#include <map_fragment>",
          `
vec2 m = texture2D(map, vMapUv).rg;
float aa = fwidth(m.r) + 0.02;
float walk = smoothstep(0.25 - aa, 0.25 + aa, m.r);
float green = smoothstep(0.75 - aa, 0.75 + aa, m.r);
float patches = noise2(vWorld.xz * 0.08) * 0.6 + noise2(vWorld.xz * 0.5) * 0.4;
vec3 road = mix(asphalt, asphaltWorn, smoothstep(0.35, 0.8, patches)) * (0.97 + 0.06 * noise2(vWorld.xz * 3.0));
vec3 walkCol = sidewalk * (0.96 + 0.05 * noise2(vWorld.xz * 0.9));
vec3 parkCol = park * (0.85 + 0.25 * noise2(vWorld.xz * 0.35));
diffuseColor.rgb = mix(mix(road, walkCol, walk), parkCol, green) * (1.0 - 0.32 * m.g);
`,
        );
    },
    uniforms,
  );
}

// Bay water: the sky in a rippled mirror, brightest toward the low sun.
export function waterMaterial(colour) {
  const material = new THREE.MeshLambertMaterial({ color: colour });
  return patch(material, "water", (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <emissivemap_fragment>",
      `#include <emissivemap_fragment>
{
  vec2 p = vWorld.xz;
  vec3 n = normalize(vec3(sin(p.x * 0.21 + p.y * 0.07) * 0.05 + sin(p.x * 0.9 - p.y * 0.6) * 0.025, 1.0,
    sin(p.y * 0.17 - p.x * 0.05) * 0.05 + sin(p.y * 1.1 + p.x * 0.4) * 0.025));
  vec3 view = normalize(vWorld - cameraPosition);
  vec3 r = reflect(view, n);
  float fres = 0.08 + 0.7 * pow(1.0 - max(dot(-view, n), 0.0), 4.0);
  totalEmissiveRadiance += skyIn(r) * fres * 0.6;
}
`,
    );
  });
}

export { sunDir };
