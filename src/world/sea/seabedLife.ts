import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { wrapCell } from '../../core/torus';
import { REBASE_OFFSET } from '../../core/rebaseCore';
import { createArticulatedFishMesh, swim, type ArticulatedFishMesh } from '../fish';

/**
 * Vida no fundo do mar, só desenhada mergulhando: corais (galho, cérebro, leque), esponjas, anêmonas, algas e capim
 * marinho que balançam, pedras, estrelas-do-mar, conchas e ouriços, e cardumes que nadam em volta do mergulhador e
 * fogem dele. Tudo instanciado (uma chamada de desenho por tipo) e espalhado de forma determinística em células de
 * 16 m ao redor da câmera: voltar a um lugar mostra o mesmo recife.
 */

/** `toNonIndexed` só se houver índice (poliedros do three já são sem índice e o aviso polui o console). */
function nonIndexed(g: THREE.BufferGeometry): THREE.BufferGeometry {
  return g.index ? g.toNonIndexed() : g;
}

export type SeabedKind =
  | 'branch' | 'brain' | 'fan' | 'sponge' | 'anemone' | 'kelp' | 'grass' | 'rock' | 'star' | 'shell' | 'urchin';

export const SEABED_KINDS: SeabedKind[] = ['branch', 'brain', 'fan', 'sponge', 'anemone', 'kelp', 'grass', 'rock', 'star', 'shell', 'urchin'];

/** Lado (m) da célula de espalhamento, raio de células ao redor da câmera e tentativas por célula. */
export const LIFE_CELL = 16;
export const LIFE_RING = 3;
export const LIFE_TRIES = 26;
/** Células novas sorteadas por quadro ao andar (a primeira vez, todas de uma vez): o recife chega em 3-4 quadros, sem travar. */
export const LIFE_CELLS_PER_FRAME = 2;
/** Células em volta do mundo (W / 16 = 512). */
const LIFE_CELLS_AROUND = 8192 / LIFE_CELL;
/** Mais raso que isto (m de água) não há vida de fundo: é praia. */
const MIN_DEPTH = 1.2;

export interface SeabedItem {
  kind: SeabedKind;
  x: number;
  y: number;
  z: number;
  rot: number;
  scale: number;
  /** Índice na paleta do tipo. */
  tint: number;
}

/** Sorteio determinístico (mulberry32) para a célula (i, j). */
function cellRng(i: number, j: number): () => number {
  let s = (Math.imul(i, 73856093) ^ Math.imul(j, 19349663) ^ 0x5bd1e995) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Pesos de cada tipo por faixa de fundura: recife colorido no raso, algas e pedras no fundo. */
const ZONES: { upTo: number; w: Partial<Record<SeabedKind, number>> }[] = [
  { upTo: 6, w: { grass: 34, brain: 12, branch: 14, fan: 7, sponge: 6, anemone: 6, star: 8, shell: 7, rock: 6 } },
  { upTo: 14, w: { branch: 14, fan: 13, brain: 10, sponge: 11, anemone: 7, kelp: 18, rock: 10, star: 7, urchin: 6, shell: 4 } },
  { upTo: 99, w: { kelp: 24, rock: 28, sponge: 14, urchin: 14, shell: 10, anemone: 6, star: 4 } },
];

function pick(r: number, depth: number): SeabedKind {
  const zone = ZONES.find((z) => depth <= z.upTo) ?? ZONES[ZONES.length - 1];
  const entries = Object.entries(zone.w) as [SeabedKind, number][];
  let total = 0;
  for (const [, w] of entries) total += w;
  let t = r * total;
  for (const [k, w] of entries) {
    t -= w;
    if (t <= 0) return k;
  }
  return entries[entries.length - 1][0];
}

/** Tamanho típico (m) de cada tipo. */
const SIZE: Record<SeabedKind, [number, number]> = {
  branch: [0.6, 1.4], brain: [0.5, 1.3], fan: [0.7, 1.5], sponge: [0.5, 1.1], anemone: [0.35, 0.7], kelp: [0.8, 1.6],
  grass: [0.6, 1.2], rock: [0.5, 1.8], star: [0.18, 0.32], shell: [0.12, 0.25], urchin: [0.15, 0.28],
};

/**
 * O que nasce na célula (i, j): até `LIFE_TRIES` tentativas, só no fundo do mar (mais de 1,2 m de água), o tipo
 * escolhido pela fundura. `heightAt` é a altura do relevo.
 */
export function cellLife(i: number, j: number, heightAt: (x: number, z: number) => number): SeabedItem[] {
  // Mundo em toro: o sorteio usa o índice canônico (a célula i e i + 512 têm o mesmo recife)
  const rng = cellRng(wrapCell(i, LIFE_CELLS_AROUND), wrapCell(j, LIFE_CELLS_AROUND));
  const out: SeabedItem[] = [];
  for (let k = 0; k < LIFE_TRIES; k++) {
    const x = (i + rng()) * LIFE_CELL;
    const z = (j + rng()) * LIFE_CELL;
    const kindR = rng(), rot = rng() * Math.PI * 2, sr = rng(), tint = rng();
    const h = heightAt(x, z);
    const depth = -h;
    if (depth < MIN_DEPTH) continue;
    const kind = pick(kindR, depth);
    const [s0, s1] = SIZE[kind];
    out.push({ kind, x, y: h - 0.04, z, rot, scale: s0 + (s1 - s0) * sr, tint: Math.floor(tint * 4) });
  }
  return out;
}

/* ---------- Modelos low-poly ---------- */

const PALETTE: Record<SeabedKind, number[]> = {
  branch: [0xff7a8a, 0xffa24a, 0xc77dff, 0xffd166],
  brain: [0xe9a46b, 0xd98ab0, 0x9fd36b, 0xf2c46b],
  fan: [0xb05cff, 0xff5c8a, 0xff9f43, 0xe64980],
  sponge: [0xffd23f, 0xff8c42, 0x9b5de5, 0xf15bb5],
  anemone: [0xff6b9a, 0x7bdff2, 0xfff07c, 0xff9e6d],
  kelp: [0x7cb342, 0x9ccc65, 0x8d9b3a, 0xb0a040],
  grass: [0x5fa04a, 0x77b255, 0x4e8c3a, 0x8cbf5a],
  rock: [0x6b6f75, 0x7d7468, 0x5c6066, 0x857d70],
  star: [0xff7043, 0xe53935, 0xab47bc, 0xffa726],
  shell: [0xf3e5d0, 0xffd6c2, 0xe8d3b0, 0xfff1e0],
  urchin: [0x3b1d4a, 0x2d1b3a, 0x4a2040, 0x1f1a33],
};

function branchGeo(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const add = (len: number, r: number, x: number, y: number, z: number, rx: number, rz: number) => {
    const g = new THREE.CylinderGeometry(r * 0.6, r, len, 5);
    g.translate(0, len / 2, 0);
    g.rotateX(rx);
    g.rotateZ(rz);
    g.translate(x, y, z);
    parts.push(g);
  };
  add(0.5, 0.07, 0, 0, 0, 0, 0);
  add(0.45, 0.05, 0, 0.42, 0, 0.5, 0.4);
  add(0.5, 0.05, 0, 0.42, 0, -0.4, -0.5);
  add(0.4, 0.045, 0, 0.3, 0, 0.6, -0.2);
  add(0.35, 0.04, 0.12, 0.75, 0.12, 0.2, 0.7);
  add(0.3, 0.04, -0.15, 0.72, -0.1, -0.3, -0.6);
  return mergeGeometries(parts.map((g) => nonIndexed(g)))!;
}

function brainGeo(): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(0.5, 1);
  g.scale(1, 0.6, 1);
  g.translate(0, 0.18, 0);
  return nonIndexed(g);
}

function fanGeo(): THREE.BufferGeometry {
  const g = new THREE.CircleGeometry(0.6, 7, 0, Math.PI);
  g.translate(0, 0.05, 0);
  const stem = new THREE.CylinderGeometry(0.03, 0.04, 0.12, 4);
  stem.translate(0, 0.04, 0);
  return mergeGeometries([nonIndexed(g), nonIndexed(stem)])!;
}

function spongeGeo(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const [x, z, h, r] of [[0, 0, 0.8, 0.13], [0.2, 0.08, 0.55, 0.1], [-0.15, 0.14, 0.45, 0.09], [0.05, -0.18, 0.6, 0.1]]) {
    const g = new THREE.CylinderGeometry(r * 1.15, r, h, 6, 1, true);
    g.translate(x, h / 2, z);
    parts.push(nonIndexed(g));
  }
  return mergeGeometries(parts)!;
}

function anemoneGeo(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const body = new THREE.CylinderGeometry(0.16, 0.2, 0.22, 7);
  body.translate(0, 0.11, 0);
  parts.push(nonIndexed(body));
  for (let k = 0; k < 9; k++) {
    const a = (k / 9) * Math.PI * 2;
    const t = new THREE.ConeGeometry(0.03, 0.3, 3);
    t.translate(0, 0.15, 0);
    t.rotateX(0.5);
    t.rotateY(a);
    t.translate(Math.cos(a) * 0.1, 0.2, Math.sin(a) * 0.1);
    parts.push(nonIndexed(t));
  }
  return mergeGeometries(parts)!;
}

/** Fita de alga em pé (balança pelo shader), com 6 gomos. */
function kelpGeo(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const [x, z, h, a] of [[0, 0, 2.6, 0], [0.18, 0.1, 2.0, 1.1], [-0.12, 0.15, 1.6, 2.2]]) {
    const g = new THREE.PlaneGeometry(0.16, h, 1, 6);
    g.translate(0, h / 2, 0);
    g.rotateY(a);
    g.translate(x, 0, z);
    parts.push(nonIndexed(g));
  }
  return mergeGeometries(parts)!;
}

function grassGeo(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * Math.PI * 2;
    const h = 0.35 + (k % 3) * 0.12;
    const g = new THREE.PlaneGeometry(0.05, h, 1, 2);
    g.translate(0, h / 2, 0);
    g.rotateY(a * 1.7);
    g.translate(Math.cos(a) * 0.08, 0, Math.sin(a) * 0.08);
    parts.push(nonIndexed(g));
  }
  return mergeGeometries(parts)!;
}

function rockGeo(): THREE.BufferGeometry {
  const g = nonIndexed(new THREE.DodecahedronGeometry(0.5, 0));
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let k = 0; k < p.count; k++) {
    const x = p.getX(k), y = p.getY(k), z = p.getZ(k);
    const n = 0.85 + 0.3 * Math.abs(Math.sin(x * 7.1 + z * 3.3));
    p.setXYZ(k, x * n * 1.2, Math.max(-0.1, y * n * 0.7), z * n);
  }
  g.translate(0, 0.12, 0);
  return g;
}

function starGeo(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * Math.PI * 2;
    const r = k % 2 ? 0.2 : 0.5;
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    if (k === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  const g = new THREE.ExtrudeGeometry(shape, { depth: 0.08, bevelEnabled: false });
  g.rotateX(-Math.PI / 2);
  g.translate(0, 0.02, 0);
  return nonIndexed(g);
}

function shellGeo(): THREE.BufferGeometry {
  const g = new THREE.ConeGeometry(0.5, 0.35, 7, 1, true, 0, Math.PI);
  g.rotateZ(Math.PI / 2);
  g.rotateY(Math.PI / 2);
  g.translate(0, 0.12, 0);
  return nonIndexed(g);
}

function urchinGeo(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [nonIndexed(new THREE.IcosahedronGeometry(0.35, 0))];
  const ico = new THREE.IcosahedronGeometry(1, 0);
  const p = ico.attributes.position as THREE.BufferAttribute;
  const seen = new Set<string>();
  for (let k = 0; k < p.count; k++) {
    const v = new THREE.Vector3(p.getX(k), p.getY(k), p.getZ(k)).normalize();
    const id = v.toArray().map((n) => n.toFixed(2)).join();
    if (seen.has(id)) continue;
    seen.add(id);
    const s = new THREE.ConeGeometry(0.04, 0.6, 3);
    s.translate(0, 0.55, 0);
    s.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v));
    parts.push(nonIndexed(s));
  }
  const g = mergeGeometries(parts)!;
  g.translate(0, 0.25, 0);
  return g;
}

const GEOMETRY: Record<SeabedKind, () => THREE.BufferGeometry> = {
  branch: branchGeo, brain: brainGeo, fan: fanGeo, sponge: spongeGeo, anemone: anemoneGeo, kelp: kelpGeo,
  grass: grassGeo, rock: rockGeo, star: starGeo, shell: shellGeo, urchin: urchinGeo,
};

/** Tipos que balançam com a correnteza (o shader dobra o topo). */
const SWAYS: Partial<Record<SeabedKind, number>> = { kelp: 0.07, grass: 0.3, fan: 0.05, anemone: 0.12 };

/** Corrente: dobra o vértice pelo quadrado da altura local, com fase pela posição da instância (somada ao deslocamento dos rebases). */
function swayMaterial(amount: number, time: { value: number }, side: THREE.Side): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true, side });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uSeaTime = time;
    shader.uniforms.uRebaseOff = REBASE_OFFSET;
    shader.vertexShader = 'uniform float uSeaTime;\nuniform vec2 uRebaseOff;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      {
        vec4 ip = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        ip.xz += uRebaseOff; // posição "virtual" (sem rebases): a fase do balanço não pisca ao rebasear
        float k = ${amount.toFixed(3)} * transformed.y * transformed.y;
        transformed.x += sin(uSeaTime * 1.3 + ip.x * 0.37 + ip.z * 0.23) * k;
        transformed.z += cos(uSeaTime * 1.05 + ip.x * 0.21 - ip.z * 0.31) * k * 0.7;
      }`
    );
  };
  m.customProgramCacheKey = () => 'seaSway' + amount;
  return m;
}

/* ---------- Cardumes ---------- */

interface School {
  /** Espécie do sistema de pesca (mesmo modelo articulado e mesma animação de nado). */
  species: string;
  n: number;
  /** Escala do modelo (os peixes do mar aberto usam 0,55). */
  size: number;
  /** Centro do cardume e para onde ele vai. */
  cx: number;
  cy: number;
  cz: number;
  tx: number;
  ty: number;
  tz: number;
  radius: number;
  speed: number;
  phase: number;
  retarget: number;
}

/** Cardumes de peixes do recife (e barracudas), com os modelos do sistema de pesca. */
const SCHOOLS = [
  { species: 'peixe_palhaco', n: 7, size: 0.42, radius: 1.6, speed: 1.3 },
  { species: 'cirurgiao', n: 7, size: 0.42, radius: 2.0, speed: 1.1 },
  { species: 'peixe_anjo', n: 5, size: 0.45, radius: 1.8, speed: 0.9 },
  { species: 'barracuda', n: 5, size: 0.5, radius: 2.6, speed: 1.5 },
];

/**
 * Um cardume desenhado com um único peixe-modelo articulado: cada pedaço dele (gomo, nadadeira, olho...) vira uma
 * malha instanciada com um exemplar por peixe. A cada quadro o modelo é posado (posição, rumo e a onda de `swim`,
 * com a fase de cada peixe) e a matriz de cada pedaço é copiada para o exemplar daquele peixe: o mesmo modelo e a
 * mesma animação dos peixes da pesca, com ~20 chamadas de desenho por cardume em vez de ~20 por peixe.
 */
class InstancedSchool {
  readonly group = new THREE.Group();
  private readonly ref: ArticulatedFishMesh;
  private readonly parts: THREE.Mesh[] = [];
  private readonly ims: THREE.InstancedMesh[] = [];

  constructor(species: string, n: number, size: number) {
    this.ref = createArticulatedFishMesh(species);
    this.ref.group.scale.setScalar(size);
    this.ref.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      this.parts.push(m);
      const im = new THREE.InstancedMesh(m.geometry, m.material, n);
      im.frustumCulled = false;
      im.name = 'seabed_fish_' + species;
      this.ims.push(im);
      this.group.add(im);
    });
  }

  /** Posa o peixe `k`: posição, rumo (atan2 de vx, vz), fase da onda de nado e taxa de curva. */
  pose(k: number, x: number, y: number, z: number, heading: number, t: number, turn: number): void {
    const g = this.ref.group;
    g.position.set(x, y, z);
    g.rotation.set(0, heading - Math.PI / 2, -turn * 0.15);
    swim(this.ref.fishObj, t, 1, 1, turn);
    g.updateMatrixWorld(true);
    for (let i = 0; i < this.parts.length; i++) this.ims[i].setMatrixAt(k, this.parts[i].matrixWorld);
  }

  flush(): void {
    for (const im of this.ims) im.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      const mat = m.material as THREE.Material | undefined;
      if (mat) mat.dispose();
    });
  }
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();

/** Vida do fundo do mar ao redor do mergulhador. `heightAt` é a altura do relevo e `surfaceAt` a da água. */
export class SeabedLife {
  readonly group = new THREE.Group();
  private meshes = new Map<SeabedKind, THREE.InstancedMesh>();
  private time = { value: 0 };
  private cellKey = '';
  /** O que nasce em cada célula (o sorteio de uma célula não muda): andando, só as células que entram no raio são sorteadas. */
  private cache = new Map<string, SeabedItem[]>();
  /** Células do raio atual ainda sem sorteio (as mais perto da câmera primeiro) e se as instâncias precisam ser refeitas. */
  private missing: [number, number][] = [];
  private ci = 0;
  private cj = 0;
  private dirty = false;
  /** Quantas células já foram sorteadas (para testes e o painel). */
  computed = 0;
  private schools: School[] = [];
  private renders: InstancedSchool[] = [];
  private fishPos: Float32Array;
  /** Rumo atual de cada peixe (suavizado, para virar sem tremer). */
  private heads: Float32Array;

  constructor(
    private readonly heightAt: (x: number, z: number) => number,
    private readonly surfaceAt: (x: number, z: number) => number,
    capacity = 700
  ) {
    this.group.name = 'seabed_life';
    for (const kind of SEABED_KINDS) {
      const sway = SWAYS[kind];
      const side = kind === 'kelp' || kind === 'grass' || kind === 'fan' || kind === 'shell' || kind === 'sponge' ? THREE.DoubleSide : THREE.FrontSide;
      const mat = sway ? swayMaterial(sway, this.time, side) : new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true, side });
      const im = new THREE.InstancedMesh(GEOMETRY[kind](), mat, capacity);
      im.name = 'seabed_' + kind;
      im.count = 0;
      im.frustumCulled = false;
      this.meshes.set(kind, im);
      this.group.add(im);
    }
    const total = SCHOOLS.reduce((n, s) => n + s.n, 0);
    this.fishPos = new Float32Array(total * 3);
    this.heads = new Float32Array(total);
    for (const s of SCHOOLS) {
      this.schools.push({ ...s, cx: 0, cy: -99, cz: 0, tx: 0, ty: 0, tz: 0, phase: Math.random() * 10, retarget: 0 });
      const r = new InstancedSchool(s.species, s.n, s.size);
      this.renders.push(r);
      this.group.add(r.group);
    }
    this.group.visible = false;
  }

  /** A câmera mudou de célula: lista as células do raio que ainda não foram sorteadas e marca as instâncias para refazer. */
  private retarget(ci: number, cj: number): void {
    this.ci = ci;
    this.cj = cj;
    this.missing = [];
    for (let dj = -LIFE_RING; dj <= LIFE_RING; dj++) {
      for (let di = -LIFE_RING; di <= LIFE_RING; di++) {
        if (!this.cache.has(`${ci + di},${cj + dj}`)) this.missing.push([ci + di, cj + dj]);
      }
    }
    this.missing.sort((a, b) => Math.hypot(b[0] - ci, b[1] - cj) - Math.hypot(a[0] - ci, a[1] - cj));
    this.dirty = true;
  }

  /** Um quadro de trabalho do recife: sorteia algumas células e, com todas prontas, refaz as instâncias de uma vez. */
  private work(): void {
    if (!this.dirty) return;
    const budget = this.cache.size === 0 ? Infinity : LIFE_CELLS_PER_FRAME;
    for (let n = 0; n < budget && this.missing.length; n++) {
      const [i, j] = this.missing.pop()!;
      this.cache.set(`${i},${j}`, cellLife(i, j, this.heightAt));
      this.computed++;
    }
    if (this.missing.length) return;
    this.dirty = false;
    this.refill();
    // Esquece o que ficou longe (uma célula além do raio é guardada: ir e voltar não sorteia de novo)
    for (const key of this.cache.keys()) {
      const [i, j] = key.split(',').map(Number);
      if (Math.abs(i - this.ci) > LIFE_RING + 1 || Math.abs(j - this.cj) > LIFE_RING + 1) this.cache.delete(key);
    }
  }

  /** Refaz as instâncias a partir das células sorteadas do raio atual. */
  private refill(): void {
    const counts = new Map<SeabedKind, number>();
    for (const kind of SEABED_KINDS) counts.set(kind, 0);
    for (let dj = -LIFE_RING; dj <= LIFE_RING; dj++) {
      for (let di = -LIFE_RING; di <= LIFE_RING; di++) {
        for (const it of this.cache.get(`${this.ci + di},${this.cj + dj}`) ?? []) {
          const im = this.meshes.get(it.kind)!;
          const n = counts.get(it.kind)!;
          if (n >= im.instanceMatrix.count) continue;
          // Leques ficam de frente para a corrente; o resto gira à vontade
          _e.set(it.kind === 'star' ? 0 : (it.tint - 1.5) * 0.06, it.rot, 0);
          _q.setFromEuler(_e);
          _m.compose(_p.set(it.x, it.y, it.z), _q, _s.setScalar(it.scale));
          im.setMatrixAt(n, _m);
          im.setColorAt(n, _c.setHex(PALETTE[it.kind][it.tint]));
          counts.set(it.kind, n + 1);
        }
      }
    }
    for (const [kind, im] of this.meshes) {
      im.count = counts.get(kind)!;
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
    }
  }

  /** Rebase do quadro local: as instâncias são refeitas na posição nova (o sorteio é periódico, o recife é o mesmo). */
  rebase(dx: number, dz: number): void {
    this.cellKey = '';
    this.cache.clear();
    for (const s of this.schools) {
      s.cx -= dx; s.tx -= dx; s.cz -= dz; s.tz -= dz;
    }
  }

  /** Quantas peças de cada tipo estão espalhadas agora (para testes e o painel). */
  counts(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const [k, im] of this.meshes) out[k] = im.count;
    return out;
  }

  /** Um quadro: aparece só com `on` (mergulhando); câmera em (x, y, z). */
  update(on: boolean, x: number, y: number, z: number, dt: number): void {
    this.group.visible = on;
    if (!on) return;
    this.time.value += dt;
    const ci = Math.floor(x / LIFE_CELL), cj = Math.floor(z / LIFE_CELL);
    const key = ci + ',' + cj;
    if (key !== this.cellKey) {
      this.cellKey = key;
      this.retarget(ci, cj);
    }
    this.work();
    this.updateFish(x, y, z, dt);
  }

  private clampWater(px: number, py: number, pz: number): number {
    return Math.min(this.surfaceAt(px, pz) - 0.6, Math.max(this.heightAt(px, pz) + 0.7, py));
  }

  private updateFish(x: number, y: number, z: number, dt: number): void {
    let k = 0;
    for (let si = 0; si < this.schools.length; si++) {
      const s = this.schools[si];
      // Longe demais (ou recém-criado): o cardume reaparece perto, fora da vista imediata
      const far = Math.hypot(s.cx - x, s.cz - z) > 30 || s.cy < -98;
      s.retarget -= dt;
      if (far || s.retarget <= 0) {
        const a = Math.random() * Math.PI * 2;
        const d = far ? 14 + Math.random() * 8 : 4 + Math.random() * 10;
        s.tx = x + Math.cos(a) * d;
        s.tz = z + Math.sin(a) * d;
        s.ty = this.clampWater(s.tx, y + (Math.random() - 0.5) * 3, s.tz);
        s.retarget = 4 + Math.random() * 5;
        if (far) {
          s.cx = s.tx;
          s.cz = s.tz;
          s.cy = s.ty;
        }
      }
      // O centro anda até o alvo; foge se o mergulhador chega perto demais
      const dx = s.tx - s.cx, dy = s.ty - s.cy, dz = s.tz - s.cz;
      const dl = Math.hypot(dx, dy, dz) || 1;
      let vx = (dx / dl) * s.speed, vy = (dy / dl) * s.speed * 0.5, vz = (dz / dl) * s.speed;
      const ox = s.cx - x, oy = s.cy - y, oz = s.cz - z;
      const od = Math.hypot(ox, oy, oz);
      if (od < s.radius + 2.5) {
        const f = (s.radius + 2.5 - od) * 2.2;
        vx += (ox / (od || 1)) * f;
        vy += (oy / (od || 1)) * f * 0.4;
        vz += (oz / (od || 1)) * f;
      }
      s.cx += vx * dt;
      s.cz += vz * dt;
      s.cy = this.clampWater(s.cx, s.cy + vy * dt, s.cz);
      s.phase += dt;
      const render = this.renders[si];
      for (let f = 0; f < s.n; f++) {
        // Cada peixe gira devagar numa órbita própria em volta do centro, com ondulação
        const w = 0.35 + (f % 5) * 0.05;
        const a = s.phase * w + f * 2.399;
        const r = s.radius * (0.35 + ((f * 37) % 10) / 15);
        const px = s.cx + Math.cos(a) * r;
        const pz = s.cz + Math.sin(a) * r * 0.6;
        const py = s.cy + Math.sin(a * 1.7 + f) * 0.35;
        // Rumo = velocidade do cardume + a da órbita (o peixe aponta para onde nada)
        const fvx = vx - Math.sin(a) * r * w;
        const fvz = vz + Math.cos(a) * r * 0.6 * w;
        const target = Math.atan2(fvx, fvz);
        let dh = target - this.heads[k];
        dh = Math.atan2(Math.sin(dh), Math.cos(dh));
        const turn = Math.max(-1, Math.min(1, dh * 3));
        this.heads[k] += dh * Math.min(1, dt * 4);
        render.pose(f, px, py, pz, this.heads[k], s.phase * 1.1 + f * 0.73, turn);
        this.fishPos[k * 3] = px;
        this.fishPos[k * 3 + 1] = py;
        this.fishPos[k * 3 + 2] = pz;
        k++;
      }
      render.flush();
    }
  }

  /** Quantos peixes há nos cardumes. */
  get fishCount(): number {
    return this.heads.length;
  }

  /** Posição do peixe `k` (para testes). */
  fishAt(k: number): [number, number, number] {
    return [this.fishPos[k * 3], this.fishPos[k * 3 + 1], this.fishPos[k * 3 + 2]];
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const im of this.meshes.values()) {
      im.geometry.dispose();
      (im.material as THREE.Material).dispose();
    }
    for (const r of this.renders) r.dispose();
  }
}
