import * as THREE from 'three';
import { floraMakers, rockMakers, smallFloraMakers } from './generator';
import { baseH } from '../terrain/heightField';

export class FloraManager {
  private scene: THREE.Scene;
  private floraGroup: THREE.Group;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.floraGroup = new THREE.Group();
    this.scene.add(this.floraGroup);
  }

  private getBiome(h: number): 'sand' | 'grass' | 'rock' | 'water' {
    if (h < 0) return 'water';
    if (h < 1.5) return 'sand';
    if (h < 13.0) return 'grass';
    return 'rock';
  }

  public populateChunk(cx: number, cz: number, chunkWorldSize: number) {
    const halfSize = chunkWorldSize / 2;
    const minX = cx * chunkWorldSize - halfSize;
    const minZ = cz * chunkWorldSize - halfSize;

    const numAttempts = Math.floor(chunkWorldSize * chunkWorldSize * 0.05);

    for (let i = 0; i < numAttempts; i++) {
      const x = minX + Math.random() * chunkWorldSize;
      const z = minZ + Math.random() * chunkWorldSize;
      const h = baseH(x, z);
      const biome = this.getBiome(h);

      if (biome === 'grass') {
        if (Math.random() < 0.5) this.placePlant(x, z, h);
        else if (Math.random() < 0.08) this.placeRock(x, z, h);
      } else if (biome === 'sand') {
        if (Math.random() < 0.04) this.placeRock(x, z, h);
      }
    }
  }

  private placePlant(x: number, z: number, y: number) {
    const maker = Math.random() < 0.8
      ? floraMakers[Math.floor(Math.random() * floraMakers.length)]
      : smallFloraMakers[Math.floor(Math.random() * smallFloraMakers.length)];

    const plant = maker();
    plant.position.set(x, y, z);
    plant.rotation.y = Math.random() * Math.PI * 2;
    this.floraGroup.add(plant);
  }

  private placeRock(x: number, z: number, y: number) {
    const maker = rockMakers[Math.floor(Math.random() * rockMakers.length)];
    const rock = maker();
    rock.position.set(x, y, z);
    rock.rotation.y = Math.random() * Math.PI * 2;
    this.floraGroup.add(rock);
  }

  public clear() {
    while (this.floraGroup.children.length > 0) {
      this.floraGroup.remove(this.floraGroup.children[0]);
    }
  }
}
