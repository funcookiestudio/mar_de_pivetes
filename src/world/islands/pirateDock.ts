import * as THREE from 'three';
import { PIER, pirateHeight } from './pirateIsland';
import type { Collider } from './colliders';
import { PropBuilder, propMaterial } from './propMesh';
import { seeded } from './seeded';

const PLANK_A = 0x8b6a43;
const PLANK_B = 0x7a5b39;
const PILE = 0x4a331f;
/** Tons das tábuas soltas (madeira gasta, umas mais claras, outras mais escuras). */
const PLANKS = [0x8b6a43, 0x7a5b39, 0x94734a, 0x6f5234, 0x856544];
const JOIST = 0x3e2a18;

/** Tábuas do píer: largura, fresta entre elas, espessura (m). */
export const DOCK_PLANK = { width: 0.2, gap: 0.025, thick: 0.07 };
/**
 * Distância (m) da câmera ao centro da ilha até onde o píer aparece em tábuas soltas; além disso, o assoalho liso
 * (frestas finas tremulam de longe).
 */
export const DOCK_DETAIL_DIST = 75;

const RAMP = 0.063;

/** Estaca do píer até o fundo (em coordenadas locais da ilha). */
function pile(b: PropBuilder, x: number, z: number): void {
  const top = PIER.deckY + 0.15;
  const floor = Math.min(-0.5, pirateHeight(x, z)) - 0.3;
  const len = top - floor;
  b.solidCyl(0.22, 0.26, len, 6, x, top - len / 2, z, PILE);
}

/** Estacas e corrimãos da rampa: iguais de perto e de longe. */
function frame(b: PropBuilder): void {
  const { walk, fingers } = PIER;
  for (const x of fingers) for (let z = 30; z <= 39; z += 3) for (const s of [-1, 1]) pile(b, x + s * 1.2, z);
  for (let x = walk.x0; x <= walk.x1; x += 3) for (const z of [24.9, 28.1]) pile(b, x, z);
  for (const s of [-1, 1]) {
    for (let k = 0; k <= 4; k++) {
      const z = 13 + k * 3;
      const y = 1.25 - Math.tan(RAMP) * (z - 19);
      b.cyl(0.06, 0.06, 0.95, 5, s * 1.2, y + 0.45, z, PILE);
    }
    b.box(0.08, 0.08, 12.7, s * 1.2, 2.15, 19, PLANK_B, 0, RAMP);
    b.collideBox(0.12, 1, 12.7 * Math.cos(RAMP), s * 1.2, 1.75, 19, 0, -Math.tan(RAMP));
  }
}

/** Assoalho liso de longe: blocos de 1,1–1,2 m, sem frestas (o modelo original). */
function smoothDeck(b: PropBuilder): void {
  const { walk, fingers, finger, deckY } = PIER;
  const n = Math.round((walk.x1 - walk.x0) / 1.2);
  for (let i = 0; i < n; i++) b.box(1.2, 0.3, walk.depth, walk.x0 + i * 1.2 + 0.6, deckY, walk.z, i % 2 ? PLANK_A : PLANK_B);
  for (const x of fingers) {
    for (let j = 0; j < 10; j++) b.box(finger.width, 0.3, 1.1, x, deckY, finger.z0 + j * 1.1 + 0.55, j % 2 ? PLANK_A : PLANK_B);
  }
  b.box(2.6, 0.2, 12.7, 0, 1.15, 19, PLANK_A, 0, RAMP);
}

/**
 * Assoalho de perto: tábuas soltas de 20 cm com fresta de 2,5 cm, com pequenas diferenças de altura, giro e tom, sobre
 * vigas escuras (que fecham o fundo das frestas). Na passarela as tábuas atravessam a largura; nos dedos e na rampa
 * também, de borda a borda.
 */
function plankDeck(b: PropBuilder): void {
  const { walk, fingers, finger, deckY } = PIER;
  const { width, gap, thick } = DOCK_PLANK;
  const { rnd, R } = seeded(41);
  const top = deckY + 0.15;
  const y = top - thick / 2;
  const tone = () => PLANKS[(rnd() * PLANKS.length) | 0];
  const step = width + gap;
  // Passarela: tábuas ao longo de z (atravessando os 3,4 m), uma ao lado da outra em x
  const nw = Math.floor((walk.x1 - walk.x0) / step);
  const ox = walk.x0 + (walk.x1 - walk.x0 - nw * step + gap) / 2;
  for (let i = 0; i < nw; i++) {
    b.box(width, thick, walk.depth - R(0, 0.06), ox + i * step + width / 2, y + R(-0.008, 0.008), walk.z + R(-0.02, 0.02), tone(), R(-0.006, 0.006));
  }
  for (const dz of [-1.3, 0, 1.3]) b.box(walk.x1 - walk.x0, 0.2, 0.16, (walk.x0 + walk.x1) / 2, top - thick - 0.1, walk.z + dz, JOIST);
  // Dedos: tábuas ao longo de x (atravessando os 2,2 m), uma atrás da outra em z
  const nf = Math.floor(finger.len / step);
  for (const x of fingers) {
    for (let j = 0; j < nf; j++) {
      b.box(finger.width - R(0, 0.05), thick, width, x + R(-0.015, 0.015), y + R(-0.008, 0.008), finger.z0 + gap + j * step + width / 2, tone(), R(-0.006, 0.006));
    }
    for (const dx of [-0.8, 0, 0.8]) b.box(0.16, 0.2, finger.len, x + dx, top - thick - 0.1, finger.z0 + finger.len / 2, JOIST);
  }
  // Rampa da vila: tábuas de borda a borda, seguindo a inclinação
  const rampTop = 1.25;
  const nr = Math.floor(12.7 / step);
  for (let j = 0; j < nr; j++) {
    const z = 19 - 12.7 / 2 + gap + j * step + width / 2;
    const yr = rampTop - Math.tan(RAMP) * (z - 19) - thick / 2;
    b.box(2.6 - R(0, 0.05), thick, width, R(-0.015, 0.015), yr + R(-0.008, 0.008), z, tone(), R(-0.006, 0.006), RAMP);
  }
  for (const dx of [-0.9, 0.9]) b.box(0.16, 0.2, 12.7, dx, rampTop - thick - 0.1, 19, JOIST, 0, RAMP);
}

/**
 * Píer do posto pirata (do modelo): passarela ao longo da praia, um dedo de 11 m rumo ao mar de cada lado de cada uma das 9 vagas, estacas até o fundo
 * e a rampa que desce da vila. Coordenadas locais da ilha. De perto o assoalho é de tábuas soltas com frestas; de longe,
 * liso (`DOCK_DETAIL_DIST`): cada nível é uma malha só, com as estacas e os corrimãos. Tábuas e rampa são chão para o
 * jogador (colisores contínuos, ninguém tropeça nas frestas); as estacas o bloqueiam (dá para nadar entre elas).
 */
export function buildPirateDock(): { object: THREE.LOD; near: THREE.Mesh; far: THREE.Mesh; colliders: Collider[] } {
  const { walk, fingers, finger, deckY } = PIER;
  const near = new PropBuilder();
  const far = new PropBuilder();
  plankDeck(near);
  smoothDeck(far);
  frame(near);
  frame(far);
  // Colisores: chão contínuo das tábuas e da rampa, estacas e corrimãos (os de `frame`, uma vez só)
  const cols = new PropBuilder();
  cols.collideBox(walk.x1 - walk.x0, 0.3, walk.depth, (walk.x0 + walk.x1) / 2, deckY, walk.z);
  for (const x of fingers) cols.collideBox(finger.width, 0.3, finger.len, x, deckY, finger.z0 + finger.len / 2);
  cols.collideBox(2.6, 0.2 / Math.cos(RAMP), 12.7 * Math.cos(RAMP), 0, 1.15, 19, 0, -Math.tan(RAMP));
  const mesh = (b: PropBuilder, name: string) => {
    const m = new THREE.Mesh(b.build(), propMaterial());
    m.name = name;
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  };
  const nearMesh = mesh(near, 'pirate_dock');
  const farMesh = mesh(far, 'pirate_dock_far');
  const object = new THREE.LOD();
  object.name = 'pirate_dock_lod';
  object.addLevel(nearMesh, 0);
  object.addLevel(farMesh, DOCK_DETAIL_DIST);
  return { object, near: nearMesh, far: farMesh, colliders: [...cols.colliders, ...far.colliders] };
}
