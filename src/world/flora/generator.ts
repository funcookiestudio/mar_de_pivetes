import * as THREE from 'three';

let seed = 7;
const R = () => {
  seed |= 0;
  seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const rr = (a: number, b: number) => a + R() * (b - a);
const pick = <T,>(a: T[]): T => a[Math.floor(R() * a.length)];

const mats: { [key: number]: THREE.MeshStandardMaterial } = {};
const mat = (c: number) =>
  mats[c] || (mats[c] = new THREE.MeshStandardMaterial({ color: c, flatShading: true, roughness: 0.9 }));

const mesh = (geo: THREE.BufferGeometry, c: number) => {
  const m = new THREE.Mesh(geo, mat(c));
  m.castShadow = true;
  return m;
};

const LG = new THREE.SphereGeometry(1, 5, 3).translate(0, 0, 1);
const CG = new THREE.ConeGeometry(1, 2, 3).rotateX(Math.PI / 2).translate(0, 0, 1);
const SG = new THREE.CylinderGeometry(0.025, 0.04, 1, 4).translate(0, 0.5, 0);
const IG = new THREE.IcosahedronGeometry(1, 0);
const CAP = new THREE.SphereGeometry(1, 7, 3, 0, Math.PI * 2, 0, Math.PI / 2);
const STEM = new THREE.CylinderGeometry(0.6, 0.8, 1, 6).translate(0, 0.5, 0);

function leaf(
  g: THREE.Group,
  c: number,
  len: number,
  wid: number,
  yaw: number,
  pitch: number,
  y = 0,
  geo = LG
) {
  const m = mesh(geo, c);
  m.scale.set(wid, geo === LG ? wid * 0.3 : wid, len / 2);
  m.rotation.order = 'YXZ';
  m.rotation.y = yaw;
  m.rotation.x = -pitch;
  m.position.y = y;
  g.add(m);
}

function stem(g: THREE.Group, h: number, c = 0x3f8f3a) {
  const m = mesh(SG, c);
  m.scale.y = h;
  g.add(m);
}

const G1 = [0x5aa83a, 0x7cc243, 0x3f8f3a, 0x2f7a3a, 0x8ed14a];

export function grass(): THREE.Group {
  const g = new THREE.Group(),
    n = 7 + (R() * 7) | 0,
    h = rr(0.7, 1.3),
    a = pick(G1),
    b = pick(G1);
  for (let i = 0; i < n; i++)
    leaf(g, i % 2 ? a : b, h * rr(0.6, 1.2), 0.07, rr(0, 6.28), rr(0.8, 1.4), 0, CG);
  return g;
}

export function bush(c1: number, c2: number, len: number, wid: number): THREE.Group {
  const g = new THREE.Group(),
    n = 8 + (R() * 4) | 0;
  for (let i = 0; i < n; i++)
    leaf(
      g,
      i % 2 ? c1 : c2,
      len * rr(0.7, 1.1),
      wid,
      (i * 6.28) / n + rr(-0.2, 0.2),
      rr(0.15, 0.7),
      (i % 3) * 0.04
    );
  return g;
}

export function flower(
  petal: number,
  center: number,
  np: number,
  hh: number,
  size: number,
  tip?: number
): THREE.Group {
  const g = new THREE.Group();
  stem(g, hh);
  for (let i = 0; i < 3; i++)
    leaf(g, pick(G1), 0.5, 0.12, rr(0, 6.28), rr(0.3, 0.8), rr(0, 0.2));
  const h = new THREE.Group();
  h.position.y = hh;
  h.rotation.set(rr(-0.3, 0.3), 0, rr(-0.3, 0.3));
  g.add(h);
  for (let i = 0; i < np; i++)
    leaf(h, tip && i % 2 ? tip : petal, size, size * 0.42, (i * 6.28) / np, 0.12);
  const c = mesh(IG, center);
  c.scale.setScalar(size * 0.22);
  h.add(c);
  return g;
}

export function poppy(c: number): THREE.Group {
  const g = new THREE.Group();
  stem(g, 0.7, 0x4a9a3a);
  const h = new THREE.Group();
  h.position.y = 0.7;
  g.add(h);
  for (let i = 0; i < 6; i++) leaf(h, c, 0.4, 0.28, i * 1.05, 0.95);
  const k = mesh(IG, 0x3b2418);
  k.scale.setScalar(0.07);
  k.position.y = 0.12;
  h.add(k);
  for (let i = 0; i < 3; i++) leaf(g, pick(G1), 0.5, 0.12, rr(0, 6.28), 0.5);
  return g;
}

export function hydrangea(cols: number[]): THREE.Group {
  const g = new THREE.Group();
  stem(g, 0.55);
  for (let i = 0; i < 5; i++)
    leaf(g, pick(G1), 0.45, 0.13, i * 1.26, 0.4, 0.05);
  for (let i = 0; i < 16; i++) {
    const m = mesh(IG, pick(cols));
    m.scale.setScalar(rr(0.07, 0.11));
    m.position.set(rr(-0.3, 0.3), 0.65 + rr(-0.05, 0.35), rr(-0.3, 0.3));
    m.rotation.set(R() * 3, R() * 3, 0);
    g.add(m);
  }
  return g;
}

export function mushroom(c: number, s: number): THREE.Group {
  const g = new THREE.Group();
  const st = mesh(STEM, 0xf3e6cf);
  st.scale.set(0.12 * s, 0.2 * s, 0.12 * s);
  g.add(st);
  const cp = mesh(CAP, c);
  cp.scale.set(0.3 * s, 0.2 * s, 0.3 * s);
  cp.position.y = 0.17 * s;
  g.add(cp);
  return g;
}

export function rock(c: number, s: number): THREE.Mesh {
  const m = mesh(new THREE.DodecahedronGeometry(1, 0), c);
  m.scale.set(s, s * 0.55, s * 0.8);
  m.position.y = s * 0.25;
  m.rotation.y = R() * 6;
  return m;
}

export function clover(c: number): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < 7; i++) {
    const m = mesh(IG, c);
    m.scale.set(0.2, 0.05, 0.2);
    m.position.set(rr(-0.4, 0.4), 0.05, rr(-0.4, 0.4));
    m.rotation.y = R() * 6;
    g.add(m);
  }
  return g;
}

export const floraMakers = [
  () => grass(),
  () => grass(),
  () => grass(),
  () => bush(0x6bbf3f, 0x3f8f3a, 1.1, 0.22),
  () => bush(0x5aa83a, 0x8ed14a, 0.9, 0.25),
  () => bush(0xe0627a, 0xc9486a, 0.8, 0.3),
  () => bush(0xff7fa0, 0xd9506f, 0.7, 0.28),
  () => flower(0xff6fa0, 0xffd23f, 5, 1.0, 0.32),
  () => flower(0xffffff, 0xf2b630, 6, 0.9, 0.3, 0xf6a5c8),
  () => flower(0xff9fc0, 0xffe08a, 5, 0.7, 0.28),
  () => flower(0x5aa9e6, 0xffffff, 5, 0.8, 0.26),
  () => flower(0xb57be0, 0xffd23f, 6, 0.8, 0.28),
  () => poppy(0xf26b21),
  () => poppy(0xe63a2e),
  () => hydrangea([0x9a5fc4, 0xb57be0, 0x7e4aa8]),
  () => hydrangea([0xff6fa0, 0xff9fc0, 0xe04a86]),
  () => hydrangea([0xffffff, 0xf5d6e8, 0xf6a5c8]),
];

export const rockMakers = [
  () => rock(0xa07d4e, 0.22),
  () => rock(0x8a6a40, 0.16),
];

export const smallFloraMakers = [
  () => mushroom(0x5aa9e6, 1),
  () => mushroom(0xe8c58f, 0.9),
  () => mushroom(0xe8c58f, 1.1),
  () => mushroom(0xe8573a, 0.8),
  () => clover(0x4aa043),
  () => clover(0x6bbf3f),
];
