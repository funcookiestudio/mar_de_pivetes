import * as THREE from 'three';
import { GRAPHICS, subscribeGraphicsSettings, type IslandDetail } from '../../core/graphicsSettings';
import { buildCaveiraIsland } from './caveiraBuild';
import { buildLuaIsland } from './luaBuild';
import { buildVolcanoIsland } from './volcanoBuild';
import { HAZARDS, moveCollider, WORLD_COLLIDERS, type Collider, type Hazard } from './colliders';
import { PIRATE_OUTPOST, toWorld, type Landmark } from './landmarks';
import { buildPirateDetails } from './pirateDetails';
import { buildPirateDock } from './pirateDock';
import { animateFire, buildPirateOutpost } from './pirateOutpost';
import { applyDetail, buildPirateVegetation } from './pirateVegetation';

/** Além disso (m) da câmera as construções da ilha somem (o relevo continua no terreno distante). */
export const PROPS_VISIBLE_DIST = 900;
/** Vegetação (arbustos, árvores, pedras) só até esta distância (m): de mais longe ela mal ocupa um pixel. */
export const VEGETATION_VISIBLE_DIST = 550;
/** Os enfeites pequenos (capim, conchas, pedrinhas...) só aparecem até esta distância (m) da ilha. */
export const DETAILS_VISIBLE_DIST = 220;

/** Uma ilha desenhada montada em coordenadas locais, pronta para ser posta no mundo pelo seu marco. */
export interface IslandBuild {
  landmark: Landmark;
  /** Tudo da ilha (construções, vegetação, enfeites), em coordenadas locais. */
  root: THREE.Group;
  /** Malhas instanciadas cuja densidade segue o nível de detalhe (ver `applyDetail`). */
  vegetation: THREE.Group;
  /** Enfeites de perto: nenhum no nível baixo, metade no médio. */
  details: THREE.Group;
  /** Colisores fixos (locais). Os da vegetação ficam em `userData.colliders` de cada malha instanciada. */
  colliders: Collider[];
  /** Animações (fogo, olhos, urubus...). `t` em segundos. */
  animate(t: number): void;
  /** Zonas de perigo (locais), como o lago de lava. */
  hazards?: Hazard[];
}

function buildPirateIsland(): IslandBuild {
  const outpost = buildPirateOutpost();
  const vegetation = buildPirateVegetation(outpost.occupied);
  const details = buildPirateDetails(outpost.occupied, outpost.fortY);
  const dock = buildPirateDock();
  const root = new THREE.Group();
  root.name = 'island_pirate';
  root.add(dock.mesh, outpost.mesh, outpost.fire, vegetation, details.group);
  return {
    landmark: PIRATE_OUTPOST,
    root,
    vegetation,
    details: details.group,
    colliders: [...outpost.colliders, ...dock.colliders, ...details.colliders],
    animate: (t) => animateFire(outpost.fire, t),
  };
}

/** Construções, vegetação, enfeites e animais das ilhas desenhadas, montados uma vez na origem de cada ilha. */
export class IslandProps {
  readonly group = new THREE.Group();
  readonly islands: IslandBuild[];
  private level: IslandDetail = GRAPHICS.islandDetail ?? 'high';
  private readonly unsubscribe: () => void;

  constructor() {
    this.group.name = 'island_props';
    this.islands = [buildPirateIsland(), buildCaveiraIsland(), buildLuaIsland(), buildVolcanoIsland()];
    for (const isl of this.islands) {
      const L = isl.landmark;
      isl.root.position.set(L.x, 0, L.z);
      isl.root.rotation.y = L.ry;
      this.group.add(isl.root);
    }
    this.setDetail(this.level);
    this.unsubscribe = subscribeGraphicsSettings((g) => {
      if (g.islandDetail && g.islandDetail !== this.level) this.setDetail(g.islandDetail);
    });
  }

  /** Nível "Detalhe das ilhas" dos Ajustes: densidade da vegetação e dos enfeites, sem reconstruir nada. */
  setDetail(level: IslandDetail): void {
    this.level = level;
    // Enfeites: baixo = nenhum, médio = metade, alto = todos
    const f = level === 'low' ? 0 : level === 'medium' ? 0.5 : 1;
    for (const isl of this.islands) {
      applyDetail(isl.vegetation, level);
      isl.details.traverse((o) => {
        const im = o as THREE.InstancedMesh;
        if (im.isInstancedMesh) im.count = Math.round((im.userData.total as number) * f);
      });
    }
    this.registerColliders();
  }

  /** Colisores no mundo: os fixos e só as árvores e pedras visíveis no nível de detalhe atual. */
  private registerColliders(): void {
    WORLD_COLLIDERS.clear();
    HAZARDS.length = 0;
    for (const isl of this.islands) {
      for (const h of isl.hazards ?? []) {
        const [x, z] = toWorld(isl.landmark, h.x, h.z);
        HAZARDS.push({ ...h, x, z });
      }
    }
    for (const isl of this.islands) {
      const { x, z, ry } = isl.landmark;
      const add = (list: readonly Collider[]) => {
        for (const k of list) WORLD_COLLIDERS.add(moveCollider(k, x, 0, z, ry));
      };
      add(isl.colliders);
      isl.vegetation.traverse((o) => {
        const im = o as THREE.InstancedMesh;
        const list = im.userData.colliders as Collider[] | undefined;
        if (im.isInstancedMesh && list) add(list.slice(0, im.count));
      });
    }
  }

  /** Anima e esconde o que está longe da câmera. `t` em segundos. */
  update(camX: number, camZ: number, t: number): void {
    for (const isl of this.islands) {
      const d = Math.hypot(camX - isl.landmark.x, camZ - isl.landmark.z);
      isl.root.visible = d < PROPS_VISIBLE_DIST;
      isl.vegetation.visible = d < VEGETATION_VISIBLE_DIST;
      isl.details.visible = d < DETAILS_VISIBLE_DIST && this.level !== 'low';
      if (isl.root.visible) isl.animate(t);
    }
  }

  dispose(): void {
    this.unsubscribe();
    WORLD_COLLIDERS.clear();
    HAZARDS.length = 0;
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
    });
  }
}
