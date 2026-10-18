import * as THREE from 'three';

/**
 * Funde as ~20 malhas de um peixe articulado em duas (corpo opaco com cor por vértice e nadadeiras translúcidas).
 *
 * As juntas e os pedaços que se mexem continuam na hierarquia, sem malha: só servem de "osso". A cada pose (`swim` chama
 * `skin` do peixe) os vértices de cada pedaço são levados do espaço do osso para o do peixe pela matriz atual dele: a
 * mesma imagem de antes, sem programa de shader novo (não é `SkinnedMesh`) e com 2 chamadas de desenho por peixe em vez
 * de ~20. (Não dá para fazer isso em `onBeforeRender`: o three envia os buffers à GPU antes dele, e a pose atrasaria um quadro.)
 */

interface Part {
  mesh: THREE.Mesh;
  /** Osso que move o pedaço (a própria malha, se ela é animada; senão o pai animado mais próximo). */
  bone: THREE.Object3D;
}

interface RawPart {
  geo: THREE.BufferGeometry;
  bone: THREE.Object3D;
  /** Transformação do espaço da malha original para o do osso (fixa). */
  rel: THREE.Matrix4;
  /** Cor do material original, gravada como cor por vértice (null: usa o atributo `color` da geometria, se houver). */
  color: THREE.Color | null;
}

const m4 = new THREE.Matrix4();
const v3 = new THREE.Vector3();

/** Malha fundida: ossos usados e, por vértice, o osso e a posição no espaço dele. */
export interface SkinnedBatch {
  mesh: THREE.Mesh;
  bones: THREE.Object3D[];
  /** Índice do osso de cada vértice. */
  boneOf: Uint16Array;
  /** Posição de cada vértice no espaço do osso (xyz). */
  local: Float32Array;
}

/** Monta uma malha única (sem índice) a partir de `parts`. Com `withColor`, grava o atributo `color`. */
export function buildBatch(parts: RawPart[], material: THREE.Material, withColor: boolean): SkinnedBatch | null {
  if (!parts.length) return null;
  let verts = 0;
  for (const p of parts) verts += p.geo.attributes.position.count;
  const pos = new Float32Array(verts * 3);
  const col = withColor ? new Float32Array(verts * 3) : null;
  const local = new Float32Array(verts * 3);
  const boneOf = new Uint16Array(verts);
  const bones: THREE.Object3D[] = [];
  let o = 0;
  const c = new THREE.Color();
  for (const p of parts) {
    let bi = bones.indexOf(p.bone);
    if (bi < 0) bi = bones.push(p.bone) - 1;
    const a = p.geo.attributes.position;
    const ca = p.geo.attributes.color;
    for (let i = 0; i < a.count; i++, o++) {
      v3.fromBufferAttribute(a, i).applyMatrix4(p.rel);
      local[o * 3] = v3.x;
      local[o * 3 + 1] = v3.y;
      local[o * 3 + 2] = v3.z;
      boneOf[o] = bi;
      if (col) {
        if (p.color) c.copy(p.color);
        else if (ca) c.setRGB(ca.getX(i), ca.getY(i), ca.getZ(i));
        else c.setRGB(1, 1, 1);
        col[o * 3] = c.r;
        col[o * 3 + 1] = c.g;
        col[o * 3 + 2] = c.b;
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(pos, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', posAttr);
  // O material é `flatShading` (normal pelas derivadas), então o valor não é lido; mas sem o atributo o three compila
  // outra variante do programa (`vertexNormals`), uma a mais por material e fora da pré-compilação
  geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(verts * 3), 3));
  if (col) geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return { mesh: new THREE.Mesh(geo, material), bones, boneOf, local };
}

/** Leva cada vértice do espaço do osso para o espaço da malha (matriz mundial do osso relativa à da malha). */
export function skin(b: SkinnedBatch): void {
  const mesh = b.mesh;
  const inv = new THREE.Matrix4().copy(mesh.matrixWorld).invert();
  const mats: Float32Array[] = [];
  for (const bone of b.bones) {
    m4.multiplyMatrices(inv, bone.matrixWorld);
    mats.push(Float32Array.from(m4.elements));
  }
  const pos = mesh.geometry.attributes.position as THREE.BufferAttribute;
  const arr = pos.array as Float32Array;
  const { boneOf, local } = b;
  for (let i = 0, n = boneOf.length; i < n; i++) {
    const e = mats[boneOf[i]];
    const x = local[i * 3], y = local[i * 3 + 1], z = local[i * 3 + 2];
    arr[i * 3] = e[0] * x + e[4] * y + e[8] * z + e[12];
    arr[i * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
    arr[i * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
  }
  pos.needsUpdate = true;
}

export interface FishRig {
  g: THREE.Group;
  pv: THREE.Object3D[];
  tl: THREE.Object3D;
  rip: [THREE.Mesh, number][];
  pf: [THREE.Object3D, number][];
  jv: THREE.Object3D | null;
}

/**
 * Funde as malhas de `fish` (em repouso, com o grupo `g` na hierarquia) em duas: as de material `finMat` (translúcidas)
 * e todas as outras (opacas, com a cor do material gravada por vértice) usando `bodyMat`.
 * Devolve as malhas fundidas (já filhas de `g`) e `refresh`, que leva os vértices à pose atual das juntas.
 */
export function mergeFishMeshes(fish: FishRig, bodyMat: THREE.Material, finMat: THREE.Material): { meshes: THREE.Mesh[]; refresh: () => void } {
  const { g } = fish;
  g.updateMatrixWorld(true);
  const animated = new Set<THREE.Object3D>([...fish.pv, fish.tl, ...fish.pf.map((p) => p[0])]);
  if (fish.jv) animated.add(fish.jv);
  for (const [m] of fish.rip) animated.add(m);

  const all: Part[] = [];
  g.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    let bone: THREE.Object3D = m;
    if (!animated.has(m)) {
      let p: THREE.Object3D | null = m.parent;
      while (p && !animated.has(p)) p = p.parent;
      bone = p ?? g;
    }
    all.push({ mesh: m, bone });
  });

  const raw = (p: Part, colored: boolean): RawPart => {
    const geo = p.mesh.geometry;
    const rel = new THREE.Matrix4().copy(p.bone.matrixWorld).invert().multiply(p.mesh.matrixWorld);
    const mat = p.mesh.material as THREE.MeshStandardMaterial;
    return { geo: geo.index ? geo.toNonIndexed() : geo, bone: p.bone, rel, color: colored && !mat.vertexColors ? mat.color : null };
  };
  const bodyParts: RawPart[] = [];
  const finParts: RawPart[] = [];
  for (const p of all) {
    if (p.mesh.material === finMat) finParts.push(raw(p, false));
    else bodyParts.push(raw(p, true));
  }

  const out: THREE.Mesh[] = [];
  const batches: SkinnedBatch[] = [];
  for (const [parts, mat, colored] of [[bodyParts, bodyMat, true], [finParts, finMat, false]] as const) {
    const batch = buildBatch(parts, mat, colored);
    if (!batch) continue;
    const { mesh } = batch;
    g.add(mesh);
    g.updateMatrixWorld(true);
    skin(batch);
    // Limite fixo do peixe todo (o corpo se curva pouco): esfera em volta dos vértices em repouso, com folga
    mesh.geometry.computeBoundingSphere();
    mesh.geometry.boundingSphere!.radius *= 1.3;
    out.push(mesh);
    batches.push(batch);
  }
  // As malhas originais somem; as que giram (nadadeiras de `rip`) viram um Object3D vazio no mesmo lugar, que segue
  // como osso (um Mesh escondido ainda entraria na pré-compilação de shaders e criaria programas à toa)
  const keep = new Set<THREE.Material>([bodyMat, finMat]);
  const swapped = new Map<THREE.Object3D, THREE.Object3D>();
  for (const p of all) {
    if (!keep.has(p.mesh.material as THREE.Material)) (p.mesh.material as THREE.Material).dispose();
    p.mesh.geometry.dispose();
    if (p.mesh === p.bone) {
      const h = new THREE.Object3D();
      h.position.copy(p.mesh.position);
      h.quaternion.copy(p.mesh.quaternion);
      h.scale.copy(p.mesh.scale);
      p.mesh.parent?.add(h);
      p.mesh.removeFromParent();
      swapped.set(p.mesh, h);
    } else {
      p.mesh.removeFromParent();
    }
  }
  fish.rip.forEach((e) => {
    const h = swapped.get(e[0]);
    if (h) e[0] = h as THREE.Mesh;
  });
  for (const b of batches) b.bones.forEach((bone, i) => (b.bones[i] = swapped.get(bone) ?? bone));
  const refresh = () => {
    g.updateMatrixWorld(true);
    for (const b of batches) skin(b);
  };
  return { meshes: out, refresh };
}
