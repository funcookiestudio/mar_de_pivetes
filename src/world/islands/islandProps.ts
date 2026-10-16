import * as THREE from 'three';
import { PIRATE_OUTPOST } from './landmarks';
import { buildPirateDock } from './pirateDock';
import { animateFire, buildPirateOutpost } from './pirateOutpost';
import { buildPirateVegetation } from './pirateVegetation';

/** Além disso (m) da câmera as construções e a vegetação da ilha somem (o relevo continua no terreno distante). */
export const PROPS_VISIBLE_DIST = 900;

/** Construções, vegetação e píer das ilhas desenhadas, montados uma vez e posicionados na origem de cada ilha. */
export class IslandProps {
  readonly group = new THREE.Group();
  private readonly pirate = new THREE.Group();
  private readonly fire: THREE.Mesh;

  constructor() {
    this.group.name = 'island_props';
    const outpost = buildPirateOutpost();
    this.fire = outpost.fire;
    this.pirate.add(buildPirateDock(), outpost.mesh, outpost.fire, buildPirateVegetation(outpost.occupied));
    this.pirate.position.set(PIRATE_OUTPOST.x, 0, PIRATE_OUTPOST.z);
    this.group.add(this.pirate);
  }

  /** Anima a fogueira e esconde a ilha longe da câmera. `t` em segundos. */
  update(camX: number, camZ: number, t: number): void {
    const d = Math.hypot(camX - PIRATE_OUTPOST.x, camZ - PIRATE_OUTPOST.z);
    this.pirate.visible = d < PROPS_VISIBLE_DIST;
    if (this.pirate.visible) animateFire(this.fire, t);
  }

  dispose(): void {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
    });
  }
}
