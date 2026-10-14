import * as THREE from 'three';
import { cam } from '../../core/renderer';
import type { FishingSystem } from './FishingSystem';
import { T, PI, M, matHemp, matNode, matLeather, matIron, matBrass, matBone, matRed, matCork, rnd, mesh, setSeed } from './materials';
import { RODS } from './rods';

export function buildRod(sys: FishingSystem, k: number): void {
  const S = RODS[k];
  const W = S.w.map(c => M(c));
  const b0 = S.b, N = S.N, SL = S.L, sum = N * (N + 1) / 2;
  setSeed(11 + k * 7);

  if (sys.rod) {
    cam.remove(sys.rod);
    sys.rod = null;
  }

  sys.rod = new T.Group();
  sys.rod.name = 'fishing_rod';
  sys.rod.rotation.order = 'YXZ';
  sys.rod.position.set(0.3, S.r ? -0.14 : -0.22, -0.68);
  cam.add(sys.rod);

  sys.segs = [];
  sys.guides = [];
  sys.spool = null;
  sys.crank = null;

  const cyl = (a: number, b: number, h: number, s: number, m: THREE.Material, y: number, p: THREE.Object3D = sys.rod!) => mesh(new T.CylinderGeometry(a, b, h, s), m, 0, y, 0, p);
  const hr = (y: number) => b0 * (0.98 - y) + 0.0015;

  // Cabo
  cyl(b0, b0 * 1.3, 0.3, 7, W[0], -0.17);
  if (S.g < 3) cyl(b0 * 1.03, b0 * 1.03, 0.03, 7, W[1 % W.length], -0.01);
  if (S.g) for (const y of [-0.29, -0.245, -0.2, -0.06]) cyl(hr(y), hr(y), 0.036, 7, S.g === 1 ? matHemp : matLeather, y);
  if (S.g === 3) cyl(hr(-0.015) + 0.004, hr(-0.015) + 0.004, 0.016, 7, matBrass, -0.015);
  if (S.k) cyl(b0 * 1.45, b0 * 1.35, 0.03, 7, matBrass, -0.33);
  if (S.k === 2) {
    cyl(hr(-0.235) + 0.003, hr(-0.235) + 0.003, 0.04, 7, matRed, -0.235);
    for (const x of [-0.012, 0.012]) mesh(new T.BoxGeometry(0.012, 0.07, 0.004), matRed, x, -0.285, -hr(-0.28) - 0.003, sys.rod);
  }

  // Molinete
  if (S.r) {
    for (const y of [-0.115, -0.165]) cyl(hr(y) + 0.001, hr(y) + 0.001, 0.014, 7, matHemp, y);
    const R = S.r, rg = new T.Group();
    rg.position.set(0, -0.14, -0.058);
    sys.rod.add(rg);

    const drum = R >= 4 ? matBrass : W[2 % W.length];
    const fl = R >= 3 ? matBrass : W[1 % W.length];
    const fr = R >= 5 ? 0.054 : R === 1 ? 0.036 : 0.044;
    cyl(0.01, 0.01, 0.11, 6, matIron, 0, rg).rotation.z = PI / 2;

    sys.spool = new T.Group();
    rg.add(sys.spool);
    cyl(0.03, 0.03, 0.04, 8, drum, 0, sys.spool).rotation.z = PI / 2;
    cyl(0.036, 0.036, 0.036, 8, matHemp, 0, sys.spool).rotation.z = PI / 2;
    for (const s of [-1, 1]) mesh(new T.CylinderGeometry(fr, fr, 0.006, 8), fl, s * 0.024, 0, 0, sys.spool).rotation.z = PI / 2;
    mesh(new T.BoxGeometry(0.034, 0.05, 0.05), W[0], 0, 0, 0.032, rg);

    if (R >= 1) {
      sys.crank = new T.Group();
      const side = k >= 4 ? -1 : 1;
      sys.crank.position.x = 0.057 * side;
      rg.add(sys.crank);
      mesh(new T.BoxGeometry(0.006, 0.065, 0.008), matIron, 0, 0.03, 0, sys.crank);
      mesh(new T.CylinderGeometry(0.011, 0.011, 0.03, 5), R === 5 ? matBone : W[2 % W.length], 0.014 * side, 0.064, 0, sys.crank).rotation.z = PI / 2;
    } else {
      sys.crank = sys.spool;
    }
  } else if (S.q) {
    // Vara com guias mas sem molinete: um nó de linha perto do cabo, de onde a linha parte
    sys.spool = new T.Object3D();
    sys.spool.position.set(0, -0.1, -b0 * 1.25);
    sys.rod.add(sys.spool);
    mesh(new T.SphereGeometry(0.008, 4, 3), matHemp, 0, 0, 0, sys.spool);
  }

  const gi: number[] = [];
  if (S.r) {
    for (let q = 1; q <= S.q; q++) gi.push(Math.floor(q * N / (S.q + 1)));
  }

  let par: THREE.Object3D = sys.rod;
  for (let i = 0; i < N; i++) {
    const j = new T.Group();
    j.position.y = i ? SL : 0;
    j.userData.w = (i + 1) / sum;
    j.rotation.y = (rnd() - 0.5) * 0.02;
    j.rotation.z = (rnd() - 0.5) * 0.02;
    par.add(j);
    sys.segs.push(j);
    par = j;

    const b = b0 * (1 - 0.8 * i / N), bt = b0 * (1 - 0.8 * (i + 1) / N);
    mesh(new T.CylinderGeometry(bt, b, SL, 6), i === N - 1 && S.bn ? matBone : W[i % W.length], 0, SL / 2, 0, j);

    if (i && (S.f === 1 || S.f === 4)) {
      mesh(new T.CylinderGeometry(b + 0.002, b + 0.002, 0.016, 6), i % 3 === 0 && S.f === 1 ? matHemp : matNode, 0, 0.008, 0, j);
    }
    if (i && S.f > 1 && S.f < 4) {
      mesh(new T.CylinderGeometry(b + 0.0025, b + 0.0025, 0.022, 6), matBrass, 0, 0.011, 0, j);
      if (S.f === 3) mesh(new T.CylinderGeometry(bt * 1.1 + 0.0015, bt * 1.1 + 0.0015, 0.01, 6), matBone, 0, SL * 0.5, 0, j);
    }
    if (gi.includes(i)) {
      const gr = Math.max(0.005, 0.0135 - i * 0.0009) * (S.gm ? 1.1 : 1);
      const g = mesh(new T.TorusGeometry(gr, S.gm ? 0.0016 : 0.0022, 4, S.gm ? 8 : 6), [matHemp, matIron, matBrass][S.gm], 0, SL * 0.5, -(b + gr * 0.8), j) as THREE.Mesh;
      g.rotation.x = PI / 2;
      sys.guides.push(g);
    }
  }

  sys.tip = new T.Object3D();
  sys.tip.position.y = SL;
  par.add(sys.tip);
  mesh(new T.SphereGeometry(S.q && S.r ? 0.006 : 0.009, 4, 3), matHemp, 0, SL, 0, par);
  if (!S.r) {
    mesh(new T.CylinderGeometry(0.004, 0.005, 0.03, 5), matHemp, 0, SL - 0.015, 0, par);
  }
}

export function buildBobber(sys: FishingSystem): void {
  mesh(new T.SphereGeometry(0.055, 6, 4), matCork, 0, 0, 0, sys.bob).scale.y = 1.25;
  mesh(new T.CylinderGeometry(0.0095, 0.0095, 0.012, 5), matHemp, 0, 0.055, 0, sys.bob);

  sys.quill = new T.Group();
  sys.bob.add(sys.quill);
  mesh(new T.CylinderGeometry(0.0065, 0.0065, 0.2, 4), matBone, 0, 0.14, 0, sys.quill);
  mesh(new T.CylinderGeometry(0.0072, 0.0072, 0.05, 4), M(0x7a2a1c), 0, 0.215, 0, sys.quill);

  mesh(new T.CylinderGeometry(0.0015, 0.0015, 0.26, 3), matHemp, 0, -0.13, 0, sys.bob);
  mesh(new T.SphereGeometry(0.017, 4, 3), M(0x5a5f66), 0, -0.17, 0, sys.bob);
  mesh(new T.TorusGeometry(0.016, 0.0032, 4, 6, 4.4), matIron, 0, -0.28, 0, sys.bob).rotation.z = PI * 0.8;

  sys.hang = new T.Group();
  sys.hang.position.y = -0.28;
  sys.hang.rotation.order = 'YZX';
  sys.hk = new T.Group();
  sys.hk.rotation.z = PI / 2;
  sys.hang.add(sys.hk);
  sys.bob.add(sys.hang);
  sys.hang.visible = false;
}
