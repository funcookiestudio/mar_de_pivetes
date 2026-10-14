import * as THREE from 'three';
import type { LanternItem } from '../shipTypes';
import type { buildBase } from './base';
import type { buildHull } from './hull';
import type { buildDecks } from './decks';
import type { buildCabin } from './cabin';
import type { buildStairs } from './stairs';

const T = THREE;

/** Popa externa: janelas da galeria, frisos, amurada e lanternas. */
export function buildStern(c: ReturnType<typeof buildBase> & ReturnType<typeof buildHull> & ReturnType<typeof buildDecks> & ReturnType<typeof buildCabin> & ReturnType<typeof buildStairs>) {
  const { L, S, add, box, cyl, dark, edge, glow, gold, inter, iron, mats, ship, winMat } = c;

  /* === POPA EXTERNA: Janelas da galeria, frisos dourados e amurada superior === */
  for (const x of [-0.95, 0, 0.95]) {
    box(0.50, 0.58, 0.10, winMat, x, 1.65, -6.02);
    box(0.54, 0.05, 0.12, dark, x, 1.65, -6.03); // Cruzeta
    box(0.05, 0.62, 0.12, dark, x, 1.65, -6.03);
    box(0.56, 0.04, 0.14, gold, x, 1.34, -6.04); // Peitoril dourado
  }
  box(2.8, 0.12, 0.14, gold, 0, 2.55, -6.04); // Friso da linha do convés superior
  box(2.6, 0.14, 0.16, dark, 0, 3.45, -6.04); // Corrimão de popa superior (taffrail)
  box(2.2, 0.12, 0.14, gold, 0, 1.15, -6.04);
  box(0.14, 2.5, 0.55, dark, 0, 0.05, -6.3); // Leme subaquático

  const lanterns: LanternItem[] = [];
  const addLantern = (lx: number, ly: number, lz: number, s: number, nameSuffix: string, initialOn = false) => {
    const idx = lanterns.length;
    box(0.16, 0.02, 0.16, iron, lx, ly - 0.17, lz, ship);
    cyl(0.14, 0.08, 0.06, 6, gold, lx, ly - 0.14, lz, ship);
    cyl(0.12, 0.12, 0.02, 6, iron, lx, ly - 0.10, lz, ship);

    const lanternGlow = glow.clone() as THREE.MeshStandardMaterial;
    lanternGlow.emissiveIntensity = initialOn ? 0.9 : 0.05;
    mats.push(lanternGlow);
    box(0.16, 0.24, 0.16, lanternGlow, lx, ly, lz, ship);

    cyl(0.12, 0.12, 0.02, 6, iron, lx, ly + 0.12, lz, ship);
    cyl(0, 0.14, 0.12, 6, gold, lx, ly + 0.18, lz, ship);
    add(new T.SphereGeometry(0.04, 4, 4), gold, lx, ly + 0.25, lz, ship);

    const l = new T.PointLight(0xffaa44, initialOn ? 3.0 : 0, 24);
    l.position.set(lx, ly, lz);
    ship.add(l);

    lanterns.push({
      light: l,
      mat: lanternGlow,
      on: initialOn,
      index: idx,
      pos: new T.Vector3(lx, ly, lz)
    });

    inter.push({
      t: 'lantern',
      index: idx,
      pos: new T.Vector3(lx, ly, lz),
      label: 'Lanterna ' + nameSuffix
    });
  };

  // Lanternas de popa elevadas no novo tombadilho e laterais (com suportes estruturais sólidos na malha do casco)
  for (const s of [1, -1]) {
    const sideName = s > 0 ? 'Estibordo' : 'Bombordo';
    
    // Suporte de ferro robusto na popa conectando a lanterna (z = -5.92) ao painel traseiro (z = -6.04)
    box(0.10, 0.28, 0.12, iron, s * 1.42, 3.68, -6.00, ship); // Flange de fixação na parede
    box(0.06, 0.06, 0.18, iron, s * 1.42, 3.65, -5.92, ship); // Braço de suporte horizontal
    addLantern(s * 1.42, 3.75, -5.92, s, 'Popa (' + sideName + ')');

    // Lanternas laterais posicionadas na amurada entre os canhões (z = 0.3) e a escada de cordas (z = 2.1) -> lz = 1.2
    const lz = 1.2;
    const lDeckY = L(S, lz);
    const lRailY = lDeckY + 0.38;
    const lWidth = edge(lz, lRailY);
    const lx = s * lWidth;
    const ly = lRailY + 0.05;

    // Suporte de ferro robusto fixado na amurada lateral (penetrando e ancorado na malha)
    box(0.20, 0.06, 0.10, iron, lx - s * 0.07, ly - 0.12, lz, ship);
    box(0.06, 0.14, 0.06, iron, lx - s * 0.14, ly - 0.05, lz, ship);

    addLantern(lx, ly, lz, s, 'Lateral (' + sideName + ')');
  }
  // Lanternas da cabine do capitão (entrada e interior aconchegante)
  const lzCabin = -2.32;
  const lyCabin = 1.70;
  const hullWidthCabin = edge(lzCabin, lyCabin);
  addLantern(hullWidthCabin * 0.95, lyCabin, lzCabin, 1, 'Entrada da Cabine', false);
  addLantern(0, 2.30, -3.90, 0, 'Interior da Cabine', false);

  return { lanterns };
}
