import type * as THREE from 'three';

interface DisposeOptions {
  /** Libera também os materiais. Deixe `false` quando os materiais são compartilhados entre objetos. */
  materials?: boolean;
}

/** Libera a memória de GPU (geometrias e, opcionalmente, materiais) de um objeto 3D e de todos os seus filhos. */
export function disposeObject3D(root: THREE.Object3D, { materials = true }: DisposeOptions = {}): void {
  root.traverse((child) => {
    const node = child as THREE.Object3D & {
      geometry?: THREE.BufferGeometry;
      material?: THREE.Material | THREE.Material[];
    };
    node.geometry?.dispose();
    if (!materials || !node.material) return;
    for (const m of Array.isArray(node.material) ? node.material : [node.material]) m.dispose();
  });
}
