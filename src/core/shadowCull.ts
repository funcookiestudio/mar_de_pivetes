import * as THREE from 'three';

/**
 * Sombras de peças pequenas: cada malha que projeta sombra é desenhada duas vezes (a da câmera e a do mapa de sombra
 * do sol), mas uma peça de poucos centímetros não deixa sombra que se note. `disableTinyShadows` desliga o
 * `castShadow` de quem cabe numa esfera de raio `maxRadius` (m, no espaço do mundo no momento da chamada).
 */

/** Raio (m) abaixo do qual uma malha deixa de projetar sombra. */
export const TINY_SHADOW_RADIUS = 0.12;

const sphere = new THREE.Sphere();
const scale = new THREE.Vector3();

/** Raio mundial aproximado da malha (esfera da geometria vezes a maior escala), ou Infinity sem geometria. */
export function meshWorldRadius(m: THREE.Mesh): number {
  const g = m.geometry;
  if (!g) return Infinity;
  if (!g.boundingSphere) g.computeBoundingSphere();
  if (!g.boundingSphere) return Infinity;
  m.updateWorldMatrix(true, false);
  sphere.copy(g.boundingSphere);
  m.matrixWorld.decompose(new THREE.Vector3(), new THREE.Quaternion(), scale);
  return sphere.radius * Math.max(scale.x, scale.y, scale.z);
}

/** Desliga `castShadow` das malhas de `root` com raio menor que `maxRadius`. Devolve quantas mudaram. */
export function disableTinyShadows(root: THREE.Object3D, maxRadius: number = TINY_SHADOW_RADIUS): number {
  root.updateMatrixWorld(true);
  let n = 0;
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.castShadow || (m as THREE.InstancedMesh).isInstancedMesh) return;
    if (meshWorldRadius(m) < maxRadius) {
      m.castShadow = false;
      n++;
    }
  });
  return n;
}
