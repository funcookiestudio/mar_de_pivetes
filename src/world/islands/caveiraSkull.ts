import * as THREE from 'three';
import { boxCollider, type Collider } from './colliders';
import { ss } from './islandMath';
import { SKULL } from './caveiraIsland';
import { PropBuilder, propMaterial } from './propMesh';
import { seeded } from './seeded';

const T = THREE;

/** Cor hex → componentes 0..1. */
const rgb = (hex: number): [number, number, number] => [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
const lerpHex = (a: number, b: number, t: number) => {
  const A = rgb(a);
  const B = rgb(b);
  return (Math.round((A[0] + (B[0] - A[0]) * t) * 255) << 16) | (Math.round((A[1] + (B[1] - A[1]) * t) * 255) << 8) | Math.round((A[2] + (B[2] - A[2]) * t) * 255);
};

/** Pinta cada triângulo de uma geometria não indexada com a cor que `pick(face)` devolver. */
function paintFaces(g: THREE.BufferGeometry, pick: (f: number) => number): void {
  const n = g.attributes.position.count;
  const cl = new Float32Array(n * 3);
  for (let f = 0; f < n; f += 3) {
    const c = rgb(pick(f));
    for (let k = 0; k < 3; k++) cl.set(c, (f + k) * 3);
  }
  g.setAttribute('color', new T.BufferAttribute(cl, 3));
}

/**
 * Colisão de uma rocha de forma livre: os triângulos são amostrados numa grade de `cell` m e cada coluna vira uma
 * caixa da menor à maior altura ali. Por baixo de uma saliência alta o jogador passa; o topo é chão.
 */
export function columnColliders(pos: readonly number[], cell = 1): Collider[] {
  const cols = new Map<string, [number, number, number, number]>();
  const put = (x: number, y: number, z: number) => {
    const i = Math.floor(x / cell);
    const j = Math.floor(z / cell);
    const k = `${i},${j}`;
    const c = cols.get(k);
    if (!c) cols.set(k, [i, j, y, y]);
    else {
      if (y < c[2]) c[2] = y;
      if (y > c[3]) c[3] = y;
    }
  };
  for (let t = 0; t < pos.length; t += 9) {
    const ax = pos[t], ay = pos[t + 1], az = pos[t + 2];
    const bx = pos[t + 3], by = pos[t + 4], bz = pos[t + 5];
    const cx = pos[t + 6], cy = pos[t + 7], cz = pos[t + 8];
    const e = Math.max(Math.hypot(bx - ax, bz - az), Math.hypot(cx - ax, cz - az), Math.hypot(cx - bx, cz - bz));
    const n = Math.max(1, Math.ceil(e / (cell * 0.5)));
    for (let i = 0; i <= n; i++) {
      for (let j = 0; i + j <= n; j++) {
        const u = i / n;
        const v = j / n;
        const w = 1 - u - v;
        put(ax * w + bx * u + cx * v, ay * w + by * u + cy * v, az * w + bz * u + cz * v);
      }
    }
  }
  const out: Collider[] = [];
  for (const [i, j, y0, y1] of cols.values()) {
    if (y1 - y0 < 0.05) continue;
    out.push(boxCollider((i + 0.5) * cell, (j + 0.5) * cell, cell, cell, 0, y0, y1));
  }
  return out;
}

export interface Skull {
  mesh: THREE.Mesh;
  /** Plantas no alto do crânio. */
  plants: THREE.InstancedMesh;
  /** Brilho dos olhos e da boca (anima em `animate`). */
  glow: THREE.Group;
  colliders: Collider[];
  animate(t: number): void;
}

/**
 * A rocha da caveira do modelo: crânio esculpido numa esfera (órbitas fundas com brilho verde, nariz, maçãs do rosto,
 * testa e têmporas), mandíbula, boca escura com dentes em cima e embaixo, cipós descendo pelas laterais e mato no
 * alto. `groundY` é a altura do chão local (a caveira assenta no platô).
 */
export function buildSkull(groundY: (x: number, z: number) => number): Skull {
  const { rnd, R, jit } = seeded(21);
  const sx = SKULL.x;
  const sz = SKULL.z;
  const sy = groundY(sx, sz) - 0.3;

  // ---- crânio ----
  const g = new T.IcosahedronGeometry(1, 22);
  const p = g.attributes.position;
  const n = p.count;
  const eD = new Float32Array(n);
  const nD = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const dx = p.getX(i);
    const dy = p.getY(i);
    const dz = p.getZ(i);
    let X = dx * 11;
    let Y = 14 + dy * 11;
    let Z = dz * 12.5;
    const lo = ss(-0.1, -0.85, dy);
    X *= 1 - 0.38 * lo;
    Z *= 1 - 0.28 * lo;
    Y = Math.max(Y, 7);
    const sg = X < 0 ? -1 : 1;
    const ax = Math.abs(X);
    if (Z > 0) {
      // órbitas, nariz, maçãs e testa
      const de = Math.exp(-(((ax - 4.4) / 3.6) ** 2 + ((Y - 15.2) / 3.2) ** 2) * 1.1);
      Z -= 4.4 * de;
      eD[i] = de;
      const dn = Math.exp(-((X / 1.7) ** 2 + ((Y - 9.8) / 2.3) ** 2) * 1.2);
      Z -= 3.4 * dn;
      nD[i] = dn;
      X += sg * 1.4 * Math.exp(-(((ax - 7.4) / 3) ** 2 + ((Y - 10) / 2.5) ** 2));
      if (ax < 8) Z += 1.3 * Math.exp(-(((Y - 18.4) / 1.3) ** 2));
    }
    if (ax > 8.5) X -= sg * 1.1 * Math.exp(-(((Y - 14) / 3.5) ** 2 + ((Z - 1) / 4) ** 2));
    const q = (Math.sin(X * 1.3 + Y * 0.7) + Math.cos(Z * 1.1 - Y * 0.9) + 0.6 * Math.sin(X * 2.3 + Z * 1.9 + Y * 1.7)) * 0.3;
    p.setXYZ(i, X + dx * q, Y + dy * q, Z + dz * q);
  }
  g.computeVertexNormals();
  const nr = g.attributes.normal;
  paintFaces(g, (f) => {
    const e = (eD[f] + eD[f + 1] + eD[f + 2]) / 3;
    const nn = (nD[f] + nD[f + 1] + nD[f + 2]) / 3;
    const Y = (p.getY(f) + p.getY(f + 1) + p.getY(f + 2)) / 3;
    const ny = nr.getY(f);
    if (e > 0.55) return jit(0x7dff8c, 0.25);
    if (e > 0.12 || nn > 0.15) return jit(0x211c17, 0.3);
    if ((ny > 0.55 && Y > 20) || (rnd() < 0.05 && Y > 13)) return jit(0x4f8a35, 0.25);
    return lerpHex(jit(0xc4bba3, 0.18), 0x8f8978, rnd() * 0.45);
  });

  // ---- mandíbula ----
  const jg = new T.IcosahedronGeometry(1, 9);
  const jp = jg.attributes.position;
  for (let i = 0; i < jp.count; i++) {
    const dx = jp.getX(i);
    const dy = jp.getY(i);
    const dz = jp.getZ(i);
    const X = dx * 6.3;
    const Y = 1.6 + dy * 2.6;
    const Z = 3.8 + dz * 6;
    const q = (Math.sin(X * 1.7 + Y) + Math.cos(Z * 1.3)) * 0.18;
    jp.setXYZ(i, X + dx * q, Y + dy * q, Z + dz * q);
  }
  jg.computeVertexNormals();
  paintFaces(jg, () => lerpHex(jit(0xbfb69e, 0.2), 0x8f8978, rnd() * 0.4));

  const b = new PropBuilder().addColored(g, sx, sy, sz).addColored(jg, sx, sy, sz);
  // ---- boca escura e dentes ----
  b.box(12, 3.6, 9, sx, sy + 5.6, sz + 2.2, 0x0a0806);
  for (let i = 0; i < 9; i++) {
    const x = -5.6 + i * 1.4;
    const z = 8.2 * Math.sqrt(1 - (x / 7) ** 2);
    const h = R(1.8, 2.6) + (i === 2 || i === 6 ? 1.2 : 0);
    b.seg(sx + x, sy + 7.4, sz + z, sx + x + R(-0.1, 0.1), sy + 7.4 - h, sz + z, 0.55, 0.2, 4, jit(0xe6e0cc, 0.08));
    if (rnd() > 0.2) b.seg(sx + x, sy + 4.2, sz + z - 0.4, sx + x, sy + 4.2 + R(1.4, 2.4), sz + z - 0.4, 0.5, 0.15, 4, jit(0xe0dac6, 0.08));
  }
  // A colisão vem do crânio, da mandíbula, da boca e dos dentes (antes dos cipós, que não bloqueiam)
  const colliders = columnColliders(b.positions, 1);

  // ---- cipós descendo pelas laterais ----
  for (let i = 0; i < 18; i++) {
    const a = R(-1.3, 1.3);
    const x = sx + Math.sin(a) * R(8, 11);
    const z = sz + Math.cos(a) * R(7, 10);
    const y0 = sy + R(15, 23);
    const gy = groundY(x, z) + 0.5;
    const mx = x + R(-0.5, 0.5);
    const mz = z + R(-0.4, 0.8);
    b.seg(x, y0, z, mx, (y0 + gy) / 2, mz, 0.08, 0.07, 4, 0x2f7a2c).seg(mx, (y0 + gy) / 2, mz, mx + R(-0.4, 0.4), gy, mz + R(-0.3, 0.3), 0.07, 0.05, 4, 0x3d8f34);
  }

  const mesh = new T.Mesh(b.build(), propMaterial());
  mesh.name = 'caveira_skull';
  mesh.castShadow = true;
  mesh.receiveShadow = true;

  // ---- mato no alto do crânio ----
  const tops: { x: number; y: number; z: number; s: number; ry: number; c: number }[] = [];
  for (let i = 0; i < 26; i++) {
    const a = R(-1, 1);
    const rr = R(0, 0.7);
    const dx = Math.sin(a) * rr * 9;
    const dz = Math.cos(a) * rr * 10;
    const sf = Math.sqrt(Math.max(0, 1 - (dx / 11) ** 2 - (dz / 12.5) ** 2));
    if (sf > 0.6) {
      const s = R(1.2, 2.2);
      tops.push({ x: sx + dx, y: sy + 14 + sf * 11 - s * 0.3, z: sz + dz, s, ry: rnd() * 6, c: jit(0x3f9a30, 0.2) });
    }
  }
  const plants = new T.InstancedMesh(new T.IcosahedronGeometry(1, 0), new T.MeshStandardMaterial({ flatShading: true, roughness: 0.9 }), tops.length);
  const o = new T.Object3D();
  const col = new T.Color();
  tops.forEach((a, i) => {
    o.position.set(a.x, a.y, a.z);
    o.rotation.set(0, a.ry, 0);
    o.scale.set(a.s, a.s * 0.7, a.s);
    o.updateMatrix();
    plants.setMatrixAt(i, o.matrix);
    plants.setColorAt(i, col.setHex(a.c));
  });
  plants.castShadow = true;
  plants.name = 'caveira_skull_plants';

  // ---- brilho: olhos verdes pulsando e brasa na boca (sem luzes de verdade, que pesam no celular) ----
  const glow = new T.Group();
  glow.name = 'caveira_glow';
  const eyeMat = new T.MeshBasicMaterial({ color: 0x6dff88, transparent: true, opacity: 0.85, depthWrite: false });
  const eyes: THREE.Mesh[] = [];
  for (const s of [-1, 1]) {
    const e = new T.Mesh(new T.IcosahedronGeometry(1.7, 1), eyeMat);
    e.position.set(sx + s * 4.4, sy + 15.2, sz + 6.6);
    e.scale.set(1, 0.9, 0.5);
    glow.add(e);
    eyes.push(e);
  }
  const mouthMat = new T.MeshBasicMaterial({ color: 0xff8a30, transparent: true, opacity: 0.35, depthWrite: false });
  const mouth = new T.Mesh(new T.PlaneGeometry(10, 2.2), mouthMat);
  mouth.position.set(sx, sy + 5.6, sz + 6.72);
  glow.add(mouth);
  const baseEye = new T.Color(0x6dff88);

  return {
    mesh,
    plants,
    glow,
    colliders,
    animate(t) {
      const k = 0.75 + 0.25 * Math.sin(t * 4);
      eyeMat.color.copy(baseEye).multiplyScalar(k);
      for (const e of eyes) e.scale.set(1 + 0.06 * k, 0.9 + 0.05 * k, 0.5);
      mouthMat.opacity = 0.3 + 0.12 * Math.sin(t * 11);
    },
  };
}

