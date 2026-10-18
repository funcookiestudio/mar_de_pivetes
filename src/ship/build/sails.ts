import * as THREE from 'three';
import { clamp, D2 } from '../../core/math';
import type { SailObject, RigObject } from '../shipTypes';
import type { buildBase } from './base';
import type { buildHull } from './hull';
import type { buildDecks } from './decks';
import type { buildCabin } from './cabin';
import type { buildStairs } from './stairs';
import type { buildStern } from './stern';
import type { buildHelmStation } from './helmStation';

const T = THREE;

/** Mastros e sistema de velas: içar, rotacionar e cordas dinâmicas. */
export function buildSails(c: ReturnType<typeof buildBase> & ReturnType<typeof buildHull> & ReturnType<typeof buildDecks> & ReturnType<typeof buildCabin> & ReturnType<typeof buildStairs> & ReturnType<typeof buildStern> & ReturnType<typeof buildHelmStation>) {
  const { G, L, M, QD_Y, S, add, box, cyl, dark, edge, gold, inter, iron, own, rope, rp, sailM, ship, wood } = c;

  /* Mastros: dois segmentos afilados, anéis de ferro, calcês e ponteira */
  const masts = [
    [0.2, 10, 0.24, 0.35],
    [-3.3, 6.4, 0.17, QD_Y + 0.18]
  ];
  masts.forEach(([z, h, r, y0]) => {
    cyl(r * 0.78, r, h * 0.62, 10, wood, 0, y0 + h * 0.31, z);
    cyl(r * 0.45, r * 0.78, h * 0.42, 8, wood, 0, y0 + h * 0.79, z);
    for (const t of [0.1, 0.3, 0.5]) {
      add(new T.TorusGeometry(r * (1 - 0.35 * t) + 0.02, 0.025, 4, 10), iron, 0, y0 + h * t, z).rotation.x = Math.PI / 2;
    }
    add(new T.TorusGeometry(r * 0.74, 0.035, 4, 10), gold, 0, y0 + h * 0.62, z).rotation.x = Math.PI / 2;
    box(r * 3.4, 0.1, r * 3.4, dark, 0, y0 + h * 0.62, z);
    add(new T.IcosahedronGeometry(r * 0.5, 0), gold, 0, y0 + h + 0.05, z);
  });

  /* Sistema de velas: içar (d), rotacionar, cordas dinâmicas */
  const sails: SailObject[] = [];
  const rigs: RigObject[] = [];
  const NX = 18, NY = 12;
  const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
  const gR = M('#d9b24a', { roughness: 0.7 });
  const rR = M('#52321b', { roughness: 0.7 });

  const grid = (nx: number, ny: number) => {
    const g = new T.PlaneGeometry(1, 1, nx, ny);
    const uv = g.attributes.uv;
    const n = uv.count;
    const c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const u = uv.getX(i);
      const t = 1 - uv.getY(i);
      let k = 0.94 + 0.06 * (Math.floor(u * 6) % 2) - 0.12 * t;
      if (Math.abs(t - 0.33) < 0.03 || Math.abs(t - 0.66) < 0.03) k -= 0.07;
      c.set([0.97 * k, 0.92 * k, 0.8 * k], i * 3);
    }
    g.setAttribute('color', new T.BufferAttribute(c, 3));
    return g;
  };

  const dr = (r: number, m?: THREE.Material) => {
    const o = add(new T.CylinderGeometry(r, r, 1, 4), m || rp, 0, 0, 0, ship, false);
    o.frustumCulled = false;
    return o;
  };

  const setR = (o: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3) => {
    const d = b.clone().sub(a);
    const l = d.length() || 0.001;
    o.position.copy(a).addScaledVector(d, 0.5);
    o.scale.y = l;
    o.quaternion.setFromUnitVectors(V(0, 1, 0), d.divideScalar(l));
  };

  const rc: Record<string, THREE.Vector3> = {};
  const rail = (k: number, q: number) => {
    const key = k + ':' + q.toFixed(2);
    if (!rc[key]) {
      const y = L(S, q) + 0.05;
      const x = k * edge(q, y - 0.05);
      box(0.2, 0.1, 0.14, iron, x, y, q);
      rc[key] = V(x, y + 0.06, q);
    }
    return rc[key];
  };

  const rig = (name: string, z: number, lim: number, grp: number) => {
    const piv = grp ? new T.Group() : null;
    if (piv) {
      piv.position.set(0, 0, z);
      ship.add(piv);
    }
    const r: RigObject = { name, z, piv, a: 0, t: 0, lim: lim * D2 };
    rigs.push(r);
    return r;
  };

  const sq = (name: string, rg: RigObject, y: number, w: number, h: number, top: number, yb: number, ix: number) => {
    if (!rg.ri) {
      rg.ri = 1;
      [1, -1].forEach((k) =>
        inter.push({ t: 'rot', rg, k, pos: rail(k, rg.z - 2.2), label: 'Braço · mastro ' + rg.name })
      );
    }
    const z = rg.z, P2 = rg.piv || ship;
    const g = grid(NX, NY);
    const p = g.attributes.position;
    const uv = g.attributes.uv;
    const n = p.count;
    const m = add(g, M('#ffffff', { vertexColors: true, flatShading: false }), 0, 0, 0.3, P2);
    const hl = w / 2 + 0.4;
    m.frustumCulled = false;

    // Fixos em relação ao pivô da verga (que gira): `buildTail` funde estes por material dentro do pivô
    const fixed = (o: THREE.Mesh) => {
      o.userData.staticInPivot = true;
      return o;
    };
    [1, -1].forEach((k) => {
      fixed(cyl(0.1, 0.05, hl, 8, wood, (k * hl) / 2, y, 0.3, P2)).rotation.z = (k * Math.PI) / 2;
      fixed(box(0.16, 0.16, 0.16, gold, k * hl, y, 0.3, P2));
    });
    fixed(box(0.22, 0.22, 0.4, dark, 0, y, 0.14, P2));

    const bun = add(new T.CylinderGeometry(1, 1, 1, 10), sailM, 0, y, 0.46, P2);
    bun.rotation.z = Math.PI / 2;

    const mt = Math.min(top, y + 1.5);
    const bk = V(0, Math.min(top - 0.05, y + 1.1), z);
    const cx = [-0.45, 0, 0.45][ix];
    box(0.14, 0.14, 0.14, iron, 0, bk.y, z + 0.26);

    if (ix === 0) {
      box(1.15, 0.06, 0.22, dark, 0, 1.25, z - 0.28);
    }
    box(0.05, 0.18, 0.05, iron, cx, 1.34, z - 0.30);
    box(1.15, 0.06, 0.22, dark, 0, bk.y - 0.4, z - 0.28);
    box(0.04, 0.04, 0.06, iron, cx, bk.y - 0.4, z - 0.26);
    add(new T.TorusGeometry(0.04, 0.012, 4, 8), gold, cx, bk.y - 0.4, z - 0.30).rotation.x = Math.PI / 2;

    const hs = own(dr(0.02, gR));
    setR(hs, V(0, bk.y, z + 0.05), V(cx, bk.y - 0.4, z - 0.30));

    const hsBot = own(dr(0.02, gR));
    setR(hsBot, V(cx, bk.y - 0.4, z - 0.30), V(cx, 1.34, z - 0.30));

    const LF = [dr(0.022), dr(0.022)];
    const BR = ix === 0 ? [own(dr(0.026, rR)), own(dr(0.026, rR))] : [];
    const CL = [own(dr(0.022, gR)), own(dr(0.022, gR))];
    const SS = [dr(0.03), dr(0.03)];
    const BU = own(dr(0.022, gR));
    const HY = own(dr(0.02, gR));

    const so: SailObject = {
      name,
      d: 0,
      t: 0,
      rg,
      rop: BR,
      hr: hs,
      sq: 1,
      ar: w * h * 0.9,
      ps: 0,
      pt: 0,
      fl: 0.1,
      gl: [
        G(m, 's'),
        G(hs, 'h'),
        G(hsBot, 'h'),
        G(BU, 'h'),
        G(HY, 'h'),
        ...CL.map((o) => G(o, 'h')),
        ...BR.map((o) => G(o, 'r'))
      ],
      upd(tt: number, wd: number, fs: number, tan = 0) {
        const d = this.d;
        const a = rg.a;
        const c = Math.cos(a);
        const s2 = Math.sin(a);
        const W2 = (x: number, yl: number, zl: number) => V(x * c + zl * s2, yl, -x * s2 + zl * c + z);
        const hh = Math.max(0.001, h * d);

        const isInflated = Math.abs(wd) > 0.35;
        const billowBoost = isInflated ? 1.0 + (Math.abs(wd) - 0.35) * 0.9 : 0.4 + 0.6 * Math.abs(wd);
        const bl = Math.sign(wd || 1) * (0.12 * w) * Math.pow(d, 0.72) * billowBoost;
        const fa = (0.012 + 0.06 * fs) * Math.min(1, d * 1.5);
        const ph = z * 1.7 + y;
        const on = d > 0.015;

        m.visible = on;
        [BU, ...CL, ...SS].forEach((o) => (o.visible = on));

        for (let i = 0; i < n; i++) {
          const u = uv.getX(i);
          const t = 1 - uv.getY(i);
          const uShifted = clamp(u - tan * 0.07 * (1 - t * 0.4), 0, 1);
          const belly = Math.sin(Math.PI * uShifted) * Math.sin(Math.PI * (0.04 + 0.88 * t)) * (0.35 + 0.85 * Math.pow(t, 0.65));
          const widthPull = 1 - 0.04 * Math.pow(belly, 1.4);
          const vx = (u - 0.5) * w * (0.8 + 0.2 * t) * widthPull;
          const flutter = fa * t * Math.sin(u * 9 + t * 6 - tt * 3.4 + ph);
          let vz = bl * belly + flutter;

          const rCol = 0.22 * (1 - 0.3 * t);
          const zRel = vz + 0.3;
          if (Math.abs(vx) < rCol) {
            const zLimit = Math.sqrt(Math.max(0, rCol * rCol - vx * vx));
            if (zRel < zLimit) {
              vz = zLimit - 0.3;
            }
          }
          p.setXYZ(i, vx, y - t * hh, vz);
        }
        p.needsUpdate = true;
        g.computeVertexNormals();

        const rr = 0.09 + ((0.11 * (1 - d) * h) / 1.5);
        bun.visible = d < 0.985;
        bun.scale.set(rr, w * 0.88, rr);
        bun.position.y = y - rr * 0.7;

        const yc = W2(0, y, 0.3);
        const ib = n - 1 - NX / 2;

        [1, -1].forEach((k, j) => {
          const i = k > 0 ? n - 1 : n - 1 - NX;
          const cr = W2(p.getX(i), p.getY(i), p.getZ(i) + 0.3);
          setR(LF[j], W2(k * (hl - 0.1), y, 0.3), V(0, mt, z));
          if (BR[j]) setR(BR[j], W2(k * hl, y, 0.3), rail(k, z - 2.2));
          setR(CL[j], cr, W2(k * (hl - 0.7), y, 0.3));
          setR(SS[j], cr, rail(k, z - 0.6));
        });

        setR(BU, W2(p.getX(ib), p.getY(ib), p.getZ(ib) + 0.3), yc);
        setR(HY, yc, bk);
      }
    };

    sails.push(so);
    inter.push({ t: 'hoist', sail: so, pos: V(cx, 1.34, z - 0.30), label: 'Talha · ' + name });
  };

  const tr = (name: string, rg: RigObject, tk: number[], hd: number[], cw: number[], ph: number, o: any) => {
    if (!rg.ri) {
      rg.ri = 1;
      [1, -1].forEach((k) =>
        inter.push({ t: 'rot', rg, k, pos: rail(k, o.az), label: 'Escota · ' + rg.name })
      );
    }
    const g = grid(14, 14);
    const p = g.attributes.position;
    const uv = g.attributes.uv;
    const n = p.count;
    const m = add(g, M('#ffffff', { vertexColors: true, flatShading: false }));
    m.frustumCulled = false;

    const a = V(tk[0], tk[1], tk[2]);
    const mastTop = o.mastTop ? V(o.mastTop[0], o.mastTop[1], o.mastTop[2]) : V(o.bk[0], o.bk[1], o.bk[2]);
    const bk = V(o.bk[0], o.bk[1], o.bk[2]);

    if (o.mastTop) {
      const tStay = (a.z - bk.z) / (a.z - mastTop.z);
      bk.copy(a).lerp(mastTop, tStay);
    }

    const hF = o.mastTop ? bk.clone() : V(hd[0], hd[1], hd[2]);
    const cF = V(cw[0], cw[1], cw[2]);
    const h2 = V(), c2 = V(), cb = V(), Lp = V(), Rp = V();

    const SS = [1, -1].map(() => own(dr(0.026, rR)));
    const HY = own(dr(0.028, rp));
    const BM = o.boom ? dr(0.065, wood) : null;
    const GR = [0.2, 0.45, 0.7, 0.9].map(() => own(add(new T.TorusGeometry(0.045, 0.012, 4, 8), iron)));
    const bun = own(dr(0.06, sailM));

    box(0.14, 0.14, 0.14, iron, bk.x, bk.y, bk.z);
    box(0.18, 0.1, 0.12, iron, ...o.ck as [number, number, number]);
    const hs = own(dr(0.02, gR));
    setR(hs, bk, V(o.ck[0], o.ck[1], o.ck[2]));

    const so: SailObject = {
      name,
      d: 0,
      t: 0,
      rg,
      rop: SS,
      hr: hs,
      sq: 0,
      ar: 0.5 * V().crossVectors(hF.clone().sub(a), cF.clone().sub(a)).length(),
      ps: 0,
      pt: 0,
      fl: 0.1,
      gl: [
        G(m, 's'),
        G(bun, 's'),
        G(hs, 'h'),
        G(HY, 'h'),
        ...GR.map((obj) => G(obj, 'h')),
        ...SS.map((obj) => G(obj, 'r'))
      ],
      upd(tt: number, wd: number, fs: number) {
        const d = this.d;
        const isInflated = Math.abs(wd) > 0.4;
        const billowBoost = isInflated ? 1.0 + (Math.abs(wd) - 0.4) * 0.8 : 0.5 + 0.6 * Math.abs(wd);
        const bl = Math.sign(wd || 1) * 0.675 * Math.pow(d, 0.7) * billowBoost;
        const fa = (0.015 + 0.05 * fs) * Math.min(1, d * 1.5);
        const cs = Math.cos(rg.a);
        const sn = Math.sin(rg.a);
        const on = d > 0.015;

        const dx = cF.x - a.x, dz = cF.z - a.z;
        cb.set(a.x + dx * cs - dz * sn, cF.y, a.z + dx * sn + dz * cs);

        if (!o.boom) {
          const yBowsprit = a.y - (a.z - cb.z) * 0.39 + 0.14;
          cb.y = cF.y * d + yBowsprit * (1 - d);
        }

        h2.copy(a).lerp(hF, d);
        c2.copy(cb);
        m.visible = on;
        SS.forEach((r) => (r.visible = true));
        HY.visible = true;
        setR(HY, a, mastTop);

        const rr = 0.025 + 0.055 * (1 - d);
        bun.visible = d < 0.985;
        setR(bun, a, cb);
        bun.scale.x = rr / 0.06;
        bun.scale.z = rr / 0.06;

        GR.forEach((ring, idx) => {
          const tf = [0.2, 0.45, 0.7, 0.9][idx];
          ring.visible = true;
          ring.position.copy(a).lerp(h2, tf);
          ring.rotation.x = Math.PI / 2;
        });

        for (let i = 0; i < n; i++) {
          const u = uv.getX(i);
          const t = uv.getY(i);
          Lp.copy(a).lerp(h2, t);
          Rp.copy(c2).lerp(h2, t);
          Lp.lerp(Rp, u);
          const belly = Math.sin(Math.PI * u) * Math.sin(Math.PI * (0.08 + 0.84 * t));
          const flutter = fa * u * Math.sin(u * 8 + t * 5 - tt * 3.6 + ph);
          p.setXYZ(i, Lp.x + bl * belly + flutter, Lp.y, Lp.z);
        }
        p.needsUpdate = true;
        g.computeVertexNormals();

        [1, -1].forEach((k, j) => setR(SS[j], c2, rail(k, o.az)));
        if (BM) setR(BM, a, cb);
      }
    };

    sails.push(so);
    inter.push({ t: 'hoist', sail: so, pos: V(o.ck[0], o.ck[1], o.ck[2]), label: 'Talha · ' + name });
  };

  const rM = rig('Principal', 0.2, 60, 1);
  const rZ = rig('Mezena', -3.3, 32, 0);
  const rJ = rig('Bujarrona', 0, 25, 0);

  tr('Bujarrona', rJ, [0, 3.1, 9], [0, 7.1, 3.9], [0, 3.2, 5.9], 0, {
    bk: [0, 7.1, 3.9],
    ck: [0, 1.48, 4.7],
    az: 4.7,
    mastTop: [0, 9.8, 0.2]
  });

  box(1.68, 0.07, 0.18, dark, 0, 1.48, 4.7);
  box(0.08, 0.75, 0.08, wood, -0.72, 1.10, 4.7);
  box(0.08, 0.75, 0.08, wood, 0.72, 1.10, 4.7);
  box(0.05, 0.16, 0.05, iron, 0, 1.57, 4.7);
  box(0.04, 0.04, 0.06, iron, 0, 1.48, 4.7);
  add(new T.TorusGeometry(0.04, 0.012, 4, 8), gold, 0, 1.48, 4.7).rotation.x = Math.PI / 2;

  sq('Grande', rM, 5.1, 6.2, 2.9, 10.3, 0.35, 0);
  sq('Gávea', rM, 7.9, 4.8, 2.3, 10.3, 0.35, 1);
  sq('Joanete', rM, 9.6, 3.2, 1.2, 10.3, 0.35, 2);

  box(0.95, 0.06, 0.20, dark, 0, 3.37, -3.52);
  box(0.08, 0.82, 0.08, wood, -0.38, 2.96, -3.52);
  box(0.08, 0.82, 0.08, wood, 0.38, 2.96, -3.52);
  for (const px of [-0.28, 0, 0.28]) box(0.04, 0.16, 0.04, iron, px, 3.46, -3.52);
  box(0.04, 0.04, 0.06, iron, 0.42, 3.37, -3.50);
  add(new T.TorusGeometry(0.04, 0.012, 4, 8), gold, 0.42, 3.37, -3.52).rotation.x = Math.PI / 2;

  tr('Mezena', rZ, [0, 4.75, -3.45], [0, 8.55, -3.45], [0, 4.75, -5.2], 1.3, {
    bk: [0, 8.95, -3.3],
    ck: [0.42, 3.37, -3.52],
    az: -5,
    boom: 1
  });

  rope([0, 1.6, 5.2], [0, 3.1, 9.3], 0.13, wood, 6);
  box(0.36, 0.32, 0.45, dark, 0, 1.48, 5.25);
  add(new T.TorusGeometry(0.2, 0.04, 4, 10), iron, 0, 1.62, 5.25).rotation.x = Math.PI / 2;
  add(new T.TorusGeometry(0.16, 0.035, 4, 10), iron, 0, 3.1, 9.2).rotation.x = Math.PI / 2;
  add(new T.TorusGeometry(0.05, 0.015, 4, 8), gold, 0, 3.14, 9.2).rotation.x = Math.PI / 2;
  rope([0, 3.1, 9.2], [0, 1.0, 5.8], 0.038, iron, 6, 0);

  add(new T.IcosahedronGeometry(0.22, 0), gold, 0, 2.1, 6.02);
  cyl(0.5, 0.38, 0.5, 8, wood, 0, 10.1, 0.2);
  cyl(0.58, 0.58, 0.07, 8, dark, 0, 10.38, 0.2);

  return { THREE, V, dr, masts, rigs, sails, setR };
}
