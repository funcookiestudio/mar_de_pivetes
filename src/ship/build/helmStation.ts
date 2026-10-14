import * as THREE from 'three';
import type { buildBase } from './base';
import type { buildHull } from './hull';
import type { buildDecks } from './decks';
import type { buildCabin } from './cabin';
import type { buildStairs } from './stairs';
import type { buildStern } from './stern';

const T = THREE;

/** Posto do leme: timão, bitácula e carlinga do mastro de mezena. */
export function buildHelmStation(c: ReturnType<typeof buildBase> & ReturnType<typeof buildHull> & ReturnType<typeof buildDecks> & ReturnType<typeof buildCabin> & ReturnType<typeof buildStairs> & ReturnType<typeof buildStern>) {
  const { QD_Y, add, box, brass, cyl, dark, gold, iron, own, ship, wood } = c;

  /* === POSTO DO LEME (TIMÃO & BITÁCULA) ELEVADO NO TOMBADILHO === */
  const wh = new T.Group();
  const whm: any[] = [];
  wh.position.set(0, 3.40, -4.12); // Centro do timão elevado a y = 3.40m
  ship.add(wh);

  // Pedestal do timão (apoiado no convés a y = QD_Y = 2.55)
  box(0.36, 0.95, 0.26, dark, 0, 3.00, -3.85);
  box(0.42, 0.08, 0.32, wood, 0, 2.59, -3.85); // Base do pedestal
  box(0.40, 0.06, 0.30, gold, 0, 3.47, -3.85); // Guarnição superior
  cyl(0.07, 0.07, 0.32, 8, iron, 0, 3.40, -3.98).rotation.x = Math.PI / 2; // Eixo
  whm.push(own(add(new T.TorusGeometry(0.5, 0.06, 4, 12), wood, 0, 0, 0, wh)));
  const hub = own(cyl(0.12, 0.12, 0.2, 8, gold, 0, 0, 0, wh));
  hub.rotation.x = Math.PI / 2;
  whm.push(hub);
  for (let k = 0; k < 4; k++) {
    const sp = own(box(0.07, 1.4, 0.07, wood, 0, 0, 0, wh));
    sp.rotation.z = (k * Math.PI) / 4;
    whm.push(sp);
  }

  // Bitácula náutica com bússola em frente ao timão
  cyl(0.15, 0.17, 0.58, 8, dark, 0, 2.84, -3.55); // Pedestal cilíndrico
  cyl(0.14, 0.14, 0.12, 8, brass, 0, 3.18, -3.55); // Cúpula de latão
  add(new T.SphereGeometry(0.12, 8, 8, 0, Math.PI * 2, 0, Math.PI / 2), brass, 0, 3.24, -3.55);
  // Esferas compensadoras de Kelvin em latão
  add(new T.SphereGeometry(0.05, 6, 6), brass, -0.19, 3.18, -3.55);
  add(new T.SphereGeometry(0.05, 6, 6), brass, 0.19, 3.18, -3.55);

  // Carlinga reforçada de apoio do mastro de mezena montada SOBRE o tombadilho (não fura o teto da cabine)
  box(0.60, 0.16, 0.60, dark, 0, QD_Y + 0.08, -3.3);
  box(0.52, 0.06, 0.52, wood, 0, QD_Y + 0.16, -3.3);
  add(new T.TorusGeometry(0.22, 0.04, 4, 10), iron, 0, QD_Y + 0.18, -3.3).rotation.x = Math.PI / 2;

  return { wh, whm };
}
