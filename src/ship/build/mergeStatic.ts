import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Percorre objetos simples, arrays e Object3D alcançáveis a partir de `root`, anotando cada Object3D encontrado. */
function collectReferenced(root: unknown, out: Set<THREE.Object3D>) {
  const seen = new Set<unknown>();
  const stack: unknown[] = [root];
  while (stack.length) {
    const v = stack.pop();
    if (!v || typeof v !== 'object' || seen.has(v)) continue;
    seen.add(v);
    if ((v as THREE.Object3D).isObject3D) {
      out.add(v as THREE.Object3D);
      continue;
    }
    if (v instanceof THREE.Material || v instanceof THREE.BufferGeometry) continue;
    for (const k of Object.keys(v)) stack.push((v as Record<string, unknown>)[k]);
  }
}

const attrKey = (g: THREE.BufferGeometry) =>
  `${g.index ? 'i' : 'n'}|${Object.keys(g.attributes).sort().join(',')}|${g.groups.length}`;

/**
 * Funde as malhas estáticas do navio em uma malha por material (menos draw calls, mesma imagem).
 *
 * Fica de fora tudo que o jogo usa depois: objetos alcançáveis a partir de `refs` (velas, mastros, escadas,
 * lanternas, âncora, timão...), seus ancestrais e descendentes. Só funde malhas cujos ancestrais até `root`
 * são grupos que ninguém referencia, então a transformação de cada malha é fixa em relação a `root`.
 * Com `only`, funde apenas as malhas marcadas: serve para um grupo que gira (o pivô de uma verga), onde `root` é o
 * próprio grupo e só o que foi marcado como fixo nele entra.
 */
export function mergeStaticMeshes(
  root: THREE.Object3D,
  refs: unknown,
  /** Se dado, só malhas para as quais devolve true podem ser fundidas (as demais ficam como estão). */
  only?: (m: THREE.Mesh) => boolean,
): { before: number; after: number } {
  const protectedObjs = new Set<THREE.Object3D>();
  collectReferenced(refs, protectedObjs);
  const keep = new Set<THREE.Object3D>();
  for (const o of protectedObjs) {
    o.traverse((d) => keep.add(d));
    for (let p = o.parent; p && p !== root; p = p.parent) keep.add(p);
  }

  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();

  const buckets = new Map<string, THREE.Mesh[]>();
  let before = 0;
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    before++;
    if (keep.has(m) || (only && !only(m)) || Array.isArray(m.material) || (m as THREE.SkinnedMesh).isSkinnedMesh || (m as THREE.InstancedMesh).isInstancedMesh) return;
    if (m.geometry.morphAttributes && Object.keys(m.geometry.morphAttributes).length) return;
    const key = [m.material.uuid, attrKey(m.geometry), m.castShadow, m.receiveShadow, m.frustumCulled, m.renderOrder, m.layers.mask, m.visible].join('|');
    let b = buckets.get(key);
    if (!b) buckets.set(key, (b = []));
    b.push(m);
  });

  let after = before;
  const m4 = new THREE.Matrix4();
  for (const meshes of buckets.values()) {
    if (meshes.length < 2) continue;
    const geos = meshes.map((m) => {
      const g = m.geometry.clone();
      g.applyMatrix4(m4.multiplyMatrices(inv, m.matrixWorld));
      return g;
    });
    const merged = mergeGeometries(geos, false);
    geos.forEach((g) => g.dispose());
    if (!merged) continue;
    const first = meshes[0];
    const mesh = new THREE.Mesh(merged, first.material);
    mesh.castShadow = first.castShadow;
    mesh.receiveShadow = first.receiveShadow;
    mesh.frustumCulled = first.frustumCulled;
    mesh.renderOrder = first.renderOrder;
    mesh.layers.mask = first.layers.mask;
    mesh.visible = first.visible;
    root.add(mesh);
    for (const m of meshes) {
      m.removeFromParent();
      m.geometry.dispose();
    }
    after += 1 - meshes.length;
  }
  return { before, after };
}
