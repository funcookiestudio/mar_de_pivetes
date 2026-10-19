import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { shipModel } from '../ship';
import { LANTERN } from '../lantern';
import { paintStripe } from '../factionStyle';
import type { Faction } from '../../net/faction';

/**
 * Peças do navio dos outros jogadores, montadas uma vez a partir do navio local e compartilhadas por todos os navios
 * remotos (cada um só tem as próprias velas, de poucos vértices).
 *
 * - Perto: as malhas estáticas do navio local fundidas uma única vez, com a cor de cada material no vértice: uma
 *   malha para madeira e pano, uma para os metais e uma por brilho (vidro das lanternas, janelas). Ficam de fora as
 *   velas e cordas que se mexem, as escadas de corda e as luzes.
 * - Longe: casco, mastros e vergas numa malha só, com cor por vértice.
 */

export interface TemplatePart {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  /** Posição da peça no navio. */
  matrix: THREE.Matrix4;
}

export interface RemoteShipTemplate {
  parts: TemplatePart[];
  /** Peça da madeira e do pano (`parts[hullPart]`) em cada lado: só muda a cor da faixa do casco. */
  hullPart: number;
  hullByFaction: Record<Faction, THREE.BufferGeometry>;
  far: { geometry: THREE.BufferGeometry; material: THREE.Material };
  sailMaterial: THREE.Material;
  /** Topo do mastro grande (a parte que cai quando o velame é destruído): triângulos separados do resto do molde. */
  mastTop: THREE.BufferGeometry;
  /** Geometrias criadas aqui (as demais são do navio local). */
  owned: THREE.BufferGeometry[];
  ownedMats: THREE.Material[];
  source: typeof shipModel;
}

function collectObjects(root: unknown, out: Set<THREE.Object3D>) {
  const seen = new Set<unknown>();
  const stack: unknown[] = [root];
  while (stack.length) {
    const v = stack.pop();
    if (!v || typeof v !== 'object' || seen.has(v)) continue;
    seen.add(v);
    if ((v as THREE.Object3D).isObject3D) {
      (v as THREE.Object3D).traverse((d) => out.add(d));
      continue;
    }
    if (v instanceof THREE.Material || v instanceof THREE.BufferGeometry) continue;
    for (const k of Object.keys(v)) stack.push((v as Record<string, unknown>)[k]);
  }
}

/** Onde o mastro grande parte: a emenda (calcês) entre os dois segmentos, e a faixa em Z que o topo ocupa. */
export const MAST_BREAK = { y: 6.5, z: 0.2, reach: 1.2 };

/** Separa de `g` (sem índice) os triângulos do topo do mastro grande (centro acima de `MAST_BREAK.y` e perto do eixo dele). */
export function splitMastTop(g: THREE.BufferGeometry): { rest: THREE.BufferGeometry; top: THREE.BufferGeometry | null } {
  const pos = g.attributes.position, nor = g.attributes.normal, col = g.attributes.color;
  const keep: number[] = [], take: number[] = [];
  for (let t = 0; t < pos.count; t += 3) {
    const cy = (pos.getY(t) + pos.getY(t + 1) + pos.getY(t + 2)) / 3;
    const cz = (pos.getZ(t) + pos.getZ(t + 1) + pos.getZ(t + 2)) / 3;
    (cy > MAST_BREAK.y && Math.abs(cz - MAST_BREAK.z) < MAST_BREAK.reach ? take : keep).push(t);
  }
  if (!take.length) return { rest: g, top: null };
  const pick = (starts: number[]) => {
    const out = new THREE.BufferGeometry();
    for (const [name, a, size] of [['position', pos, 3], ['normal', nor, 3], ['color', col, 3]] as const) {
      if (!a) continue;
      const arr = new Float32Array(starts.length * 3 * size);
      let o = 0;
      for (const t of starts) for (let v = 0; v < 3; v++) for (let c = 0; c < size; c++) arr[o++] = a.getComponent(t + v, c);
      out.setAttribute(name, new THREE.BufferAttribute(arr, size));
    }
    return out;
  };
  const rest = pick(keep), top = pick(take);
  g.dispose();
  return { rest, top };
}

function buildTemplate(model: typeof shipModel): RemoteShipTemplate {
  const root = model.ship;
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();

  // Escadas e cabo da âncora mudam o tempo todo: ficam de fora
  const skip = new Set<THREE.Object3D>();
  // A bandeira vai em cada navio, com as velas (cada lado tem a sua)
  collectObjects([model.ladders, model.arope, model.fl], skip);
  const lanternMats = new Set<THREE.Material>(model.lanterns.map((l) => l.mat));

  // Um material para a madeira e o pano, outro para os metais e um por brilho (vidro das lanternas, janelas)
  const base = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9, metalness: 0, side: THREE.DoubleSide });
  const metal = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.4, metalness: 0.55, side: THREE.DoubleSide });
  const ownedMats: THREE.Material[] = [base, metal];
  const glows = new Map<string, THREE.MeshStandardMaterial>();
  const buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const tops: THREE.BufferGeometry[] = [];
  const m4 = new THREE.Matrix4();
  const col = new THREE.Color();

  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || skip.has(m) || Array.isArray(m.material)) return;
    // Velas e cordas dinâmicas (o navio as marca sem recorte por câmera)
    if (!m.frustumCulled) return;
    for (let p: THREE.Object3D | null = m; p && p !== root; p = p.parent) if (!p.visible) return;
    const src = m.material as THREE.MeshStandardMaterial;
    let target: THREE.Material = src.metalness > 0.3 ? metal : base;
    if (src.emissive && src.emissive.getHex() !== 0 && src.emissiveIntensity > 0) {
      const key = lanternMats.has(src) ? 'lanterna' : src.uuid;
      let g = glows.get(key);
      if (!g) {
        g = src.clone();
        g.vertexColors = true;
        g.color.set(0xffffff);
        if (lanternMats.has(src)) g.emissiveIntensity = LANTERN.glowOn;
        glows.set(key, g);
        ownedMats.push(g);
      }
      target = g;
    }
    m4.multiplyMatrices(inv, m.matrixWorld);
    const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal' && name !== 'color') g.deleteAttribute(name);
    g.morphAttributes = {};
    if (!g.attributes.normal) g.computeVertexNormals();
    g.applyMatrix4(m4);
    // Cor do material na cor de cada vértice (vezes a cor que o vértice já tinha)
    col.copy(src.color);
    const n = g.attributes.position.count;
    const old = g.attributes.color;
    const c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const k = old ? [old.getX(i), old.getY(i), old.getZ(i)] : [1, 1, 1];
      c.set([col.r * k[0], col.g * k[1], col.b * k[2]], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    // O topo do mastro grande vai à parte (cai quando o velame é destruído), sempre no material da madeira
    const { rest, top } = splitMastTop(g);
    if (top) tops.push(top);
    let list = buckets.get(target);
    if (!list) buckets.set(target, (list = []));
    if (rest.attributes.position.count) list.push(rest);
  });

  const parts: TemplatePart[] = [];
  const owned: THREE.BufferGeometry[] = [];
  for (const [material, geos] of buckets) {
    const merged = geos.length > 1 ? mergeGeometries(geos, false) : geos[0];
    if (geos.length > 1) geos.forEach((g) => g.dispose());
    if (!merged) continue;
    merged.computeBoundingSphere();
    owned.push(merged);
    parts.push({ geometry: merged, material, matrix: new THREE.Matrix4() });
  }

  // Faixa do casco de cada lado: a peça da madeira em duas versões (mesmo material, mesmo número de desenhos)
  const hullPart = parts.findIndex((p) => p.material === base);
  const variant = (f: Faction) => {
    const g = parts[hullPart].geometry.clone();
    paintStripe(g.attributes.color.array as Float32Array, f);
    owned.push(g);
    return g;
  };
  const hullByFaction = { pirata: variant('pirata'), marinha: variant('marinha') };

  const mastTop = tops.length > 1 ? mergeGeometries(tops, false)! : (tops[0] ?? new THREE.BufferGeometry());
  if (tops.length > 1) tops.forEach((g) => g.dispose());
  mastTop.computeBoundingSphere();
  owned.push(mastTop);

  const far = buildFar();
  owned.push(far.geometry);
  ownedMats.push(far.material);
  // Velas e bandeira com cor por vértice (a cor de cada lado vai nos vértices de cada navio)
  const sailMaterial = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  ownedMats.push(sailMaterial);
  return { parts, hullPart, hullByFaction, far, sailMaterial, mastTop, owned, ownedMats, source: model };
}

/** Casco (proa em ponta), mastros e vergas numa geometria com cor por vértice. */
function buildFar(): { geometry: THREE.BufferGeometry; material: THREE.Material } {
  const paint = (g: THREE.BufferGeometry, hex: number) => {
    const c = new THREE.Color(hex);
    const n = g.attributes.position.count;
    const a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    return g.index ? g.toNonIndexed() : g;
  };
  const outline = new THREE.Shape();
  outline.moveTo(0, 6.2);
  outline.quadraticCurveTo(1.5, 3.5, 1.45, 0);
  outline.lineTo(1.25, -5.4);
  outline.lineTo(-1.25, -5.4);
  outline.lineTo(-1.45, 0);
  outline.quadraticCurveTo(-1.5, 3.5, 0, 6.2);
  const hull = new THREE.ExtrudeGeometry(outline, { depth: 2.4, bevelEnabled: false, curveSegments: 3 });
  // A forma está no plano XY (y = comprimento); deita no navio: comprimento em Z, altura de −1,1 a 1,3
  hull.rotateX(Math.PI / 2);
  hull.translate(0, 1.3, 0);
  hull.scale(1, 1, 1);
  const mast = (z: number, y0: number, h: number, r: number) => {
    const g = new THREE.CylinderGeometry(r * 0.6, r, h, 5, 1, true);
    g.translate(0, y0 + h / 2, z);
    return g;
  };
  const yard = (z: number, y: number, w: number) => {
    const g = new THREE.BoxGeometry(w, 0.14, 0.14);
    g.translate(0, y, z);
    return g;
  };
  const parts = [
    paint(hull, 0x4a2f1c),
    paint(mast(0.2, 0.35, 10, 0.24), 0x6b4a2e),
    paint(mast(-3.3, 2.7, 6.4, 0.17), 0x6b4a2e),
    paint(yard(0.5, 5.1, 6.2), 0x6b4a2e),
    paint(yard(0.5, 7.9, 4.8), 0x6b4a2e),
    paint(yard(0.5, 9.6, 3.2), 0x6b4a2e),
  ];
  for (const p of parts) for (const k of Object.keys(p.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'color') p.deleteAttribute(k);
  const geometry = mergeGeometries(parts, false)!;
  parts.forEach((p) => p.dispose());
  geometry.computeBoundingSphere();
  return { geometry, material: new THREE.MeshLambertMaterial({ vertexColors: true }) };
}

let cached: RemoteShipTemplate | null = null;

/** O molde atual (refeito se o navio local foi remontado). */
export function remoteShipTemplate(): RemoteShipTemplate {
  if (cached && cached.source !== shipModel) disposeRemoteShipTemplate();
  return (cached ??= buildTemplate(shipModel));
}

export function disposeRemoteShipTemplate(): void {
  if (!cached) return;
  cached.owned.forEach((g) => g.dispose());
  cached.ownedMats.forEach((m) => m.dispose());
  cached = null;
}

/**
 * Velas do navio remoto em coordenadas do navio: três redondas no mastro grande (caem da verga até `h × pano`),
 * bujarrona e mezena (encolhem rumo ao topo). Devolve as posições de `SAIL_VERTS` vértices.
 */
const SQUARES: [number, number, number][] = [
  [5.1, 6.2, 2.9],
  [7.9, 4.8, 2.3],
  [9.6, 3.2, 1.2],
];
const TRIS: [number, number, number][][] = [
  [[0, 3.1, 9], [0, 7.1, 3.9], [0, 3.2, 5.9]],
  [[0, 4.75, -3.45], [0, 8.55, -3.45], [0, 4.75, -5.2]],
];
/** Topo de cada triângulo (para onde a vela encolhe). */
const TRI_TOP = [1, 1];
export const SAIL_VERTS = SQUARES.length * 6 + TRIS.length * 3;

export function writeSails(out: Float32Array, sail: number): void {
  const k = Math.max(0.04, Math.min(1, sail));
  let i = 0;
  const put = (x: number, y: number, z: number) => {
    out[i++] = x;
    out[i++] = y;
    out[i++] = z;
  };
  const bulge = 0.35 * k;
  for (const [y, w, h] of SQUARES) {
    const yb = y - h * k;
    const z = 0.5;
    put(-w / 2, y, z); put(-w / 2, yb, z + bulge); put(w / 2, y, z);
    put(w / 2, y, z); put(-w / 2, yb, z + bulge); put(w / 2, yb, z + bulge);
  }
  TRIS.forEach((t, j) => {
    const top = t[TRI_TOP[j]];
    for (const p of t) put(top[0] + (p[0] - top[0]) * k, top[1] + (p[1] - top[1]) * k, top[2] + (p[2] - top[2]) * k);
  });
}
