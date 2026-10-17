import * as THREE from 'three';
import { C, facingRy, PI, type Ctx } from './marinhaKit';
import { KEEP, type FortParts } from './marinhaFort';
import { PLATEAU_Y } from './marinhaIsland';
import { PropBuilder } from './propMesh';

const T = THREE;

/** Soldado da Marinha (calça branca, casaca azul com talabarte, tricórnio preto, mosquete) ou trabalhador do cais. */
function person(worker: boolean, shirt: number): PropBuilder {
  const b = new PropBuilder();
  const pants = worker ? 0x6b5030 : C.white;
  b.box(0.15, 0.78, 0.17, -0.1, 0.39, 0, pants).box(0.15, 0.78, 0.17, 0.1, 0.39, 0, pants);
  b.box(0.17, 0.12, 0.24, -0.1, 0.06, 0.03, C.black).box(0.17, 0.12, 0.24, 0.1, 0.06, 0.03, C.black);
  b.box(0.46, 0.6, 0.28, 0, 1.08, 0, shirt);
  if (!worker) {
    b.box(0.07, 0.64, 0.3, 0.02, 1.08, 0, C.white, 0, 0, 0.55).box(0.07, 0.64, 0.3, -0.02, 1.08, 0, C.white, 0, 0, -0.55).box(0.48, 0.07, 0.3, 0, 0.8, 0, C.black);
    b.box(0.1, 0.1, 0.02, 0.1, 1.2, 0.15, C.gold);
  }
  b.box(0.12, 0.55, 0.14, -0.3, 1.06, 0, shirt, 0, 0, 0.06).box(0.12, 0.55, 0.14, 0.3, 1.06, 0.06, shirt, 0, -0.35, -0.06);
  b.add(new T.IcosahedronGeometry(0.14, 0), -0.3, 0.74, 0, C.skin).add(new T.IcosahedronGeometry(0.14, 0), 0.34, 0.8, 0.22, C.skin);
  b.add(new T.IcosahedronGeometry(0.15, 0), 0, 1.52, 0, C.skin);
  if (worker) {
    b.add(new T.CylinderGeometry(0.3, 0.3, 0.04, 8), 0, 1.65, 0, 0xd8b860).add(new T.CylinderGeometry(0.14, 0.16, 0.12, 8), 0, 1.71, 0, 0xd8b860);
  } else {
    b.box(0.4, 0.05, 0.4, 0, 1.64, 0, C.black, PI / 4).box(0.3, 0.12, 0.3, 0, 1.7, 0, C.black, PI / 4).box(0.42, 0.02, 0.05, 0, 1.655, 0.19, C.white);
    b.box(0.04, 1.15, 0.05, 0.36, 0.95, 0.28, 0x5b4128, 0, -0.1).box(0.03, 0.3, 0.03, 0.36, 1.62, 0.34, 0x9aa0a8, 0, -0.1);
  }
  return b;
}

/** Soldados ao lado dos canhões, nas torres, no pátio e trabalhadores no cais. */
export function buildPeople(c: Ctx, fort: FortParts): void {
  const { out, groundY, rnd, R } = c;
  const put = (x: number, y: number, z: number, ry: number, worker = false, shirt = worker ? (rnd() > 0.5 ? C.white : C.red) : C.navy) => {
    out.group(person(worker, shirt), x, y, z, ry);
  };
  // Um soldado de cada lado de cada canhão, voltado para fora
  fort.cannons.forEach((s, i) => {
    const tx = Math.cos(s.ry);
    const tz = -Math.sin(s.ry);
    put(s.x + tx * 1.15, PLATEAU_Y, s.z + tz * 1.15, s.ry + R(-0.3, 0.3));
    if (i % 2 === 0) put(s.x - tx * 1.2 - Math.sin(s.ry) * 0.9, PLATEAU_Y, s.z - tz * 1.2 - Math.cos(s.ry) * 0.9, s.ry + PI + R(-0.4, 0.4));
  });
  for (const p of fort.posts) put(p.x, p.y, p.z, p.ry + R(-0.4, 0.4));
  // Pátio: perto da torre e das casas
  for (const [x, z] of [[-6, -9], [9, -8], [-12, -14], [18, -13], [4, -3], [-20, -7], [26, -17], [-2, -22]]) put(x, groundY(x, z), z, facingRy(KEEP.x - x, KEEP.z - z) + R(-1.2, 1.2));
  // Cais: soldados de guarda e trabalhadores com a carga
  for (const [x, z] of [[-5, 18], [4, 20], [-12, 22], [12, 13]]) put(x, groundY(x, z), z, R(0, 6));
  for (const [x, z] of [[-3, 21.8], [5.5, 18.6], [-15.5, 18.8], [9.8, 12.2], [28, 13.6], [31, 10]]) put(x, groundY(x, z), z, R(0, 6), true);
  for (const [x, z] of [[18.2, 19.6], [3.3, 28.5], [37.8, 31]]) put(x, 1.55, z, R(0, 6), true);
  put(36.6, 1.55, 24, -1.2);
}
