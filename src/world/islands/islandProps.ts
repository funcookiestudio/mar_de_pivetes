import * as THREE from 'three';
import { GRAPHICS, subscribeGraphicsSettings, type IslandDetail } from '../../core/graphicsSettings';
import { WORLD_COLLIDERS, type Collider } from './colliders';
import { PIRATE_OUTPOST } from './landmarks';
import { buildPirateDetails } from './pirateDetails';
import { buildPirateDock } from './pirateDock';
import { animateFire, buildPirateOutpost } from './pirateOutpost';
import { applyDetail, buildPirateVegetation } from './pirateVegetation';

/** Além disso (m) da câmera as construções e a vegetação da ilha somem (o relevo continua no terreno distante). */
export const PROPS_VISIBLE_DIST = 900;
/** Os enfeites pequenos (capim, conchas, pedrinhas...) só aparecem até esta distância (m) da ilha. */
export const DETAILS_VISIBLE_DIST = 220;

/** Construções, vegetação, enfeites e píer das ilhas desenhadas, montados uma vez na origem de cada ilha. */
export class IslandProps {
  readonly group = new THREE.Group();
  private readonly pirate = new THREE.Group();
  private readonly fire: THREE.Mesh;
  private readonly vegetation: THREE.Group;
  private readonly details: THREE.Group;
  private level: IslandDetail = GRAPHICS.islandDetail ?? 'high';
  /** Colisores fixos da ilha pirata (coordenadas locais): construções, píer e peças do posto. */
  private readonly staticColliders: Collider[];
  private readonly unsubscribe: () => void;

  constructor() {
    this.group.name = 'island_props';
    const outpost = buildPirateOutpost();
    this.fire = outpost.fire;
    this.vegetation = buildPirateVegetation(outpost.occupied);
    const details = buildPirateDetails(outpost.occupied, outpost.fortY);
    this.details = details.group;
    const dock = buildPirateDock();
    this.staticColliders = [...outpost.colliders, ...dock.colliders, ...details.colliders];
    this.pirate.add(dock.mesh, outpost.mesh, outpost.fire, this.vegetation, this.details);
    this.pirate.position.set(PIRATE_OUTPOST.x, 0, PIRATE_OUTPOST.z);
    this.group.add(this.pirate);
    this.setDetail(this.level);
    this.unsubscribe = subscribeGraphicsSettings((g) => {
      if (g.islandDetail && g.islandDetail !== this.level) this.setDetail(g.islandDetail);
    });
  }

  /** Nível "Detalhe das ilhas" dos Ajustes: densidade da vegetação e dos enfeites, sem reconstruir nada. */
  setDetail(level: IslandDetail): void {
    this.level = level;
    applyDetail(this.vegetation, level);
    // Enfeites: baixo = nenhum, médio = metade, alto = todos
    const f = level === 'low' ? 0 : level === 'medium' ? 0.5 : 1;
    this.details.traverse((o) => {
      const im = o as THREE.InstancedMesh;
      if (im.isInstancedMesh) im.count = Math.round((im.userData.total as number) * f);
    });
    this.registerColliders();
  }

  /** Colisores no mundo: os fixos e só as palmeiras e pedras visíveis no nível de detalhe atual. */
  private registerColliders(): void {
    const { x, z } = PIRATE_OUTPOST;
    WORLD_COLLIDERS.clear();
    WORLD_COLLIDERS.addAll(this.staticColliders, x, 0, z);
    this.vegetation.traverse((o) => {
      const im = o as THREE.InstancedMesh;
      const list = im.userData.colliders as Collider[] | undefined;
      if (im.isInstancedMesh && list) WORLD_COLLIDERS.addAll(list.slice(0, im.count), x, 0, z);
    });
  }

  /** Anima a fogueira e esconde o que está longe da câmera. `t` em segundos. */
  update(camX: number, camZ: number, t: number): void {
    const d = Math.hypot(camX - PIRATE_OUTPOST.x, camZ - PIRATE_OUTPOST.z);
    this.pirate.visible = d < PROPS_VISIBLE_DIST;
    this.details.visible = d < DETAILS_VISIBLE_DIST && this.level !== 'low';
    if (this.pirate.visible) animateFire(this.fire, t);
  }

  dispose(): void {
    this.unsubscribe();
    WORLD_COLLIDERS.clear();
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
    });
  }
}
