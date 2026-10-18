import * as THREE from 'three';
import type { buildBase } from './base';
import type { buildHull } from './hull';
import type { buildDecks } from './decks';
import type { buildCabin } from './cabin';
import type { buildStairs } from './stairs';
import type { buildStern } from './stern';
import type { buildHelmStation } from './helmStation';
import type { buildSails } from './sails';

const T = THREE;

/** Cordame e bandeira Jolly Roger. */
export function buildRigging(c: ReturnType<typeof buildBase> & ReturnType<typeof buildHull> & ReturnType<typeof buildDecks> & ReturnType<typeof buildCabin> & ReturnType<typeof buildStairs> & ReturnType<typeof buildStern> & ReturnType<typeof buildHelmStation> & ReturnType<typeof buildSails>) {
  const { L, S, THREE, add, blk, cyl, edge, iron, lp, masts, rope, ship, wht, wood } = c;

  /* Cordame */
  masts.forEach(([z, h, r, y0]) => {
    if (z === 0.2) return;
    for (const s of [1, -1]) {
      const top = [0, y0 + h * 0.66, z];
      const P = [-0.9, -0.4, 0.1].map((d) => {
        const q = z + d, y = L(S, q);
        return [s * edge(q, y), y, q];
      });
      P.forEach((p) => {
        rope(top, p);
        add(new T.TorusGeometry(0.1, 0.035, 4, 8), iron, p[0], p[1] + 0.05, p[2]).rotation.x = Math.PI / 2;
      });
      for (const t of [0.2, 0.32, 0.44, 0.56, 0.68, 0.8]) {
        rope(lp(top, P[0], t), lp(top, P[2], t), 0.022);
      }
    }
  });

  /* Bandeira Jolly Roger */
  const jolly = () => {
    const g = new T.Group();
    const pl = (w: number, h: number, m: THREE.Material, x: number, y: number, z: number, rz = 0) => {
      const o = add(new T.PlaneGeometry(w, h), m, x, y, z, g);
      o.rotation.z = rz;
    };
    pl(0.95, 0.1, wht, 0, 0, 0.004, Math.PI / 4);
    pl(0.95, 0.1, wht, 0, 0, 0.004, -Math.PI / 4);
    pl(0.22, 0.14, wht, 0, -0.17, 0.008);
    add(new T.CircleGeometry(0.26, 7), wht, 0, 0.05, 0.008, g);
    for (const x of [-0.1, 0.1]) add(new T.CircleGeometry(0.07, 5), blk, x, 0.08, 0.012, g);
    return g;
  };

  cyl(0.03, 0.03, 1.4, 4, wood, 0, 11.05, 0.2);
  const fl = new T.Group(), cl = new T.Group(), j1 = jolly(), j2 = jolly();
  fl.position.set(0, 10.85, 0.2);
  cl.rotation.y = Math.PI / 2;
  cl.position.z = -0.95;
  j2.rotation.y = Math.PI;
  cl.add(new T.Mesh(new T.PlaneGeometry(1.9, 1.2), blk), j1, j2);
  // Bandeira da Marinha no mesmo mastro (multiplayer): pano azul com cruz branca; só uma das duas aparece
  const navy = new T.Group();
  navy.rotation.y = Math.PI / 2;
  navy.position.z = -0.95;
  navy.visible = false;
  const navyM = c.M('#1f3f8f');
  navy.add(new T.Mesh(new T.PlaneGeometry(1.9, 1.2), navyM));
  for (const x of [0.01, -0.01]) {
    const band = (w: number, h: number) => {
      const m = new T.Mesh(new T.PlaneGeometry(w, h), wht);
      m.position.z = x;
      navy.add(m);
    };
    band(1.9, 0.22);
    band(0.22, 1.2);
  }
  fl.add(cl, navy);
  ship.add(fl);

  return { fl, flagJolly: cl, flagNavy: navy };
}
