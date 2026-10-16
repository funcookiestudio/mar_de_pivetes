import * as THREE from 'three';
import { PIER, pirateHeight } from './pirateIsland';
import { PropBuilder, propMaterial } from './propMesh';

const PLANK_A = 0x8b6a43;
const PLANK_B = 0x7a5b39;
const PILE = 0x4a331f;

/** Estaca do píer até o fundo (em coordenadas locais da ilha). */
function pile(b: PropBuilder, x: number, z: number): void {
  const top = PIER.deckY + 0.15;
  const floor = Math.min(-0.5, pirateHeight(x, z)) - 0.3;
  const len = top - floor;
  b.cyl(0.22, 0.26, len, 6, x, top - len / 2, z, PILE);
}

/**
 * Píer do posto pirata (do modelo): passarela ao longo da praia, quatro dedos de 11 m rumo ao mar, estacas até o fundo
 * e a rampa que desce da vila. Coordenadas locais da ilha; uma malha só.
 */
export function buildPirateDock(): THREE.Mesh {
  const b = new PropBuilder();
  const { walk, fingers, finger, deckY } = PIER;
  const n = Math.round((walk.x1 - walk.x0) / 1.2);
  for (let i = 0; i < n; i++) b.box(1.2, 0.3, walk.depth, walk.x0 + i * 1.2 + 0.6, deckY, walk.z, i % 2 ? PLANK_A : PLANK_B);
  for (const x of fingers) {
    for (let j = 0; j < 10; j++) b.box(finger.width, 0.3, 1.1, x, deckY, finger.z0 + j * 1.1 + 0.55, j % 2 ? PLANK_A : PLANK_B);
    for (let z = 30; z <= 39; z += 3) for (const s of [-1, 1]) pile(b, x + s * 1.2, z);
  }
  for (let x = walk.x0; x <= walk.x1; x += 3) for (const z of [24.9, 28.1]) pile(b, x, z);
  // Rampa da vila até a passarela
  b.box(2.6, 0.2, 12.7, 0, 1.15, 19, PLANK_A, 0, 0.063);
  const mesh = new THREE.Mesh(b.build(), propMaterial());
  mesh.name = 'pirate_dock';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}
