// Stand-ins for the city's materials while the TSL ports land: stock PBR materials with the same signatures.
import * as THREE from "three";

export const withHeightFog = (material) => material;
export const reachFog = (material) => material;
export const buildingMaterial = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
export const terrainMaterial = (mask, colours) => new THREE.MeshStandardMaterial({ color: colours.asphalt, roughness: 0.9 });
export const waterMaterial = (colour) => new THREE.MeshStandardMaterial({ color: colour, roughness: 0.1 });
