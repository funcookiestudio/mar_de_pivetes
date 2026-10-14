import * as THREE from 'three';
import type { InteractionPoint } from '../shipTypes';

const T = THREE;

/** Materiais, helpers de geometria e estado base do navio. */
export function buildBase() {
  const mats: THREE.Material[] = [];
  const ship = new T.Group();
  const inter: InteractionPoint[] = [];

  const M = (c: string, o: any = {}) => {
    const m = new T.MeshStandardMaterial(
      Object.assign({ color: c, flatShading: true, roughness: 0.9, metalness: 0, side: T.DoubleSide }, o)
    );
    mats.push(m);
    return m;
  };

  const wood = M('#6d4325');
  const dark = M('#3a2413');
  const gold = M('#dcab3b', { roughness: 0.6 });
  const iron = M('#2b2e35', { roughness: 0.6 });
  const rp = M('#cdb68a');
  const sailM = M('#f0e4c6');
  const blk = M('#17171b');
  const wht = M('#f1ece0');
  const vc = M('#ffffff', { vertexColors: true });
  const winMat = M('#251b14', { roughness: 0.5 });
  const glow = M('#ffd36a', { emissive: '#ffb43a', emissiveIntensity: 0.9 });
  const redVelvet = M('#8b1e1e', { roughness: 0.7 });
  const parchment = M('#dfc99c', { roughness: 0.85 });
  const brass = M('#d4af37', { roughness: 0.35, metalness: 0.6 });
  const warmWin = M('#f4b042', { roughness: 0.25, emissive: '#e69516', emissiveIntensity: 0.8 });
  const darkPlank = M('#2c1a0e', { roughness: 0.85 });
  const bookGreen = M('#224433', { roughness: 0.7 });
  const bookBrown = M('#4a2c11', { roughness: 0.7 });

  const add = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, p: THREE.Object3D = ship, cast = true) => {
    const o = new T.Mesh(g, m);
    o.position.set(x, y, z);
    o.castShadow = cast;
    o.receiveShadow = true;
    p.add(o);
    return o;
  };

  const box = (w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0, p: THREE.Object3D = ship, cast = true) =>
    add(new T.BoxGeometry(w, h, d), m, x, y, z, p, cast);

  const cyl = (a: number, b: number, h: number, s: number, m: THREE.Material, x = 0, y = 0, z = 0, p: THREE.Object3D = ship, cast = true) =>
    add(new T.CylinderGeometry(a, b, h, s), m, x, y, z, p, cast);

  const rope = (a: number[], b: number[], r = 0.03, m = rp, s = 5, sag = 0) => {
    const A = new T.Vector3(...a as [number, number, number]);
    const B2 = new T.Vector3(...b as [number, number, number]);
    const c = A.clone().lerp(B2, 0.5);
    c.y -= sag;
    return add(
      new T.TubeGeometry(
        sag ? new T.QuadraticBezierCurve3(A, c, B2) : new T.LineCurve3(A, B2),
        sag ? 10 : 1,
        r,
        s,
        false
      ),
      m, 0, 0, 0, ship, false
    );
  };

  const lp = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i] - v) * t);

  const own = (o: any) => {
    o.material = o.material.clone();
    mats.push(o.material);
    return o;
  };
  const G = (o: any, t: string) => ({ o, t, k: 0 });

  return { G, M, add, blk, bookBrown, bookGreen, box, brass, cyl, dark, darkPlank, glow, gold, inter, iron, lp, mats, own, parchment, redVelvet, rope, rp, sailM, ship, vc, wht, winMat, wood };
}
