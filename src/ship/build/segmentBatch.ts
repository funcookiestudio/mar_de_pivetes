import * as THREE from 'three';

/**
 * Peças que o jogo reposiciona todo quadro (degraus e cordas da escada, por exemplo) numa única `InstancedMesh`:
 * uma chamada de desenho no lugar de dezenas.
 *
 * Cada peça é um `Object3D` "procurador" (fora da cena) com posição, rotação, escala e `visible`, como a malha que ela
 * substitui; quem o move continua igual. `flush()` copia as matrizes dos procuradores para as instâncias (invisível =
 * escala zero). Não projeta sombra e não é cortada pelo frustum (cobre o navio todo).
 */
export class SegmentBatch {
  readonly mesh: THREE.InstancedMesh;
  private readonly proxies: THREE.Object3D[] = [];
  private readonly zero = new THREE.Matrix4().makeScale(0, 0, 0);

  constructor(geometry: THREE.BufferGeometry, material: THREE.Material, capacity: number, parent?: THREE.Object3D) {
    this.mesh = new THREE.InstancedMesh(geometry, material, capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = true;
    this.mesh.count = 0;
    parent?.add(this.mesh);
  }

  /** Cria uma peça (escala inicial dada). Só vale antes da capacidade acabar. */
  alloc(sx = 1, sy = 1, sz = 1): THREE.Object3D {
    if (this.proxies.length >= this.mesh.instanceMatrix.count) throw new Error('SegmentBatch: capacidade esgotada');
    const o = new THREE.Object3D();
    o.scale.set(sx, sy, sz);
    this.proxies.push(o);
    this.mesh.count = this.proxies.length;
    return o;
  }

  get size(): number {
    return this.proxies.length;
  }

  /** Copia o estado atual de cada peça para a instância dela. */
  flush(): void {
    const { proxies, mesh } = this;
    for (let i = 0; i < proxies.length; i++) {
      const o = proxies[i];
      if (o.visible) {
        o.updateMatrix();
        mesh.setMatrixAt(i, o.matrix);
      } else {
        mesh.setMatrixAt(i, this.zero);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.dispose();
  }
}
