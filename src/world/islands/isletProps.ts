import * as THREE from 'three';
import { cylCollider, moveCollider, type Collider } from './colliders';
import { ISLET_DEFS, isletHeight, type IsletDef } from './isletLayout';
import { instanced, palmGeometry, spaceOut, type Inst } from './pirateVegetation';
import { PropBuilder, propMaterial } from './propMesh';
import { seeded } from './seeded';
import { nearestImage, wrapDelta } from '../../core/torus';

/**
 * Palmeiras e pedras das ilhotas (`isletLayout.ts`). Cada ilhota é um grupo com 2 malhas instanciadas (palmeiras e
 * pedras), na origem dela e visível só perto da câmera: a ilhota é pequena e o resto do mundo está a km, então no
 * máximo uma aparece por vez (≤ 2 chamadas de desenho). As geometrias e o material são compartilhados.
 */
export interface Islet {
  def: IsletDef;
  group: THREE.Group;
  /** Colisores em coordenadas locais da ilhota (troncos e pedras). */
  colliders: Collider[];
}

function rockGeometry(): THREE.BufferGeometry {
  return new PropBuilder().add(new THREE.DodecahedronGeometry(1, 0), 0, 0, 0, 0xffffff).build();
}

const ROCK_COLORS = [0x8a8a84, 0x77746d, 0x9a968c, 0x6e6c66];

/** Posições e colisores de uma ilhota: palmeiras no alto, pedras junto da costa. Determinístico por `def.seed`. */
export function buildIslet(def: IsletDef, palmGeo: THREE.BufferGeometry, rockGeo: THREE.BufferGeometry): Islet {
  const { rnd, R, jit } = seeded(def.seed);
  const colliders: Collider[] = [];
  const group = new THREE.Group();
  group.name = `islet_${def.seed}`;
  const palms: Inst[] = [];
  const palmsAt: [number, number][] = [];
  for (let t = 0; palms.length < def.palms && t < 4000; t++) {
    const a = rnd() * Math.PI * 2;
    const d = def.r * 0.65 * Math.sqrt(rnd());
    const x = Math.cos(a) * d;
    const z = Math.sin(a) * d;
    const h = isletHeight(def, x, z);
    if (h < 0.8 || !spaceOut(palmsAt, x, z, 7)) continue;
    const s = R(0.8, 1.3);
    palms.push({ p: [x, h - 0.15, z], s: [s, s, s], ry: rnd() * 6.28, c: jit(0xffffff, 0.25) });
    colliders.push(cylCollider(x, z, 0.28 * s, h - 0.5, h + 4.6 * s));
  }
  const rocks: Inst[] = [];
  const rocksAt: [number, number][] = [];
  for (let t = 0; rocks.length < def.rocks && t < 4000; t++) {
    const a = rnd() * Math.PI * 2;
    const d = def.r * R(0.45, 1.05);
    const x = Math.cos(a) * d;
    const z = Math.sin(a) * d;
    const h = isletHeight(def, x, z);
    if (h < -0.6 || !spaceOut(rocksAt, x, z, 5)) continue;
    const s = R(0.9, 2.2);
    rocks.push({ p: [x, h + s * 0.15, z], s: [s * 1.2, s * 0.8, s], ry: rnd() * 6.28, c: jit(ROCK_COLORS[(rnd() * 4) | 0], 0.15) });
    colliders.push(cylCollider(x, z, s * 0.95, h - 1, h + s * 0.9));
  }
  group.add(instanced(palmGeo, propMaterial(), palms, true, 'islet_palms'), instanced(rockGeo, propMaterial(), rocks, false, 'islet_rocks'));
  return { def, group, colliders };
}

/** Todas as ilhotas, com a visibilidade por distância embrulhada (mundo em toro). */
export class IsletProps {
  readonly group = new THREE.Group();
  readonly islets: Islet[];
  private readonly geos: THREE.BufferGeometry[];

  constructor() {
    this.group.name = 'islet_props';
    const palmGeo = palmGeometry();
    const rockGeo = rockGeometry();
    this.geos = [palmGeo, rockGeo];
    this.islets = ISLET_DEFS.map((d) => buildIslet(d, palmGeo, rockGeo));
    for (const i of this.islets) {
      i.group.visible = false;
      this.group.add(i.group);
    }
  }

  /** Colisores no mundo (para `WORLD_COLLIDERS`). */
  colliders(): Collider[] {
    return this.islets.flatMap((i) => i.colliders.map((k) => moveCollider(k, i.def.x, 0, i.def.z, 0)));
  }

  /** Mostra só as ilhotas perto da câmera (`dist` m do centro, mais o raio), na imagem mais próxima. */
  update(camX: number, camZ: number, dist: number): void {
    for (const i of this.islets) {
      const d = Math.hypot(wrapDelta(camX, i.def.x), wrapDelta(camZ, i.def.z));
      i.group.visible = d < dist + i.def.r;
      if (i.group.visible) i.group.position.set(nearestImage(i.def.x, camX), 0, nearestImage(i.def.z, camZ));
    }
  }

  dispose(): void {
    for (const g of this.geos) g.dispose();
  }
}
