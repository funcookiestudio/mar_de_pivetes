import * as THREE from 'three';
import type { LanternItem } from '../shipTypes';
import { LANTERN } from '../lantern';
import { HOLD, HOLD_LAMP } from './hold';
import type { buildBase } from './base';
import type { buildHull } from './hull';
import type { buildDecks } from './decks';
import type { buildCabin } from './cabin';
import type { buildStairs } from './stairs';

const T = THREE;

/** Popa externa: janelas da galeria, frisos, amurada e lanternas. */
export function buildStern(c: ReturnType<typeof buildBase> & ReturnType<typeof buildHull> & ReturnType<typeof buildDecks> & ReturnType<typeof buildCabin> & ReturnType<typeof buildStairs>) {
  const { L, S, W, add, box, cyl, dark, glow, gold, inter, iron, mats, ship, winMat } = c;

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
    lanternGlow.emissiveIntensity = initialOn ? LANTERN.glowOn : LANTERN.glowOff;
    mats.push(lanternGlow);
    box(0.16, 0.24, 0.16, lanternGlow, lx, ly, lz, ship);

    cyl(0.12, 0.12, 0.02, 6, iron, lx, ly + 0.12, lz, ship);
    cyl(0, 0.14, 0.12, 6, gold, lx, ly + 0.18, lz, ship);
    add(new T.SphereGeometry(0.04, 4, 4), gold, lx, ly + 0.25, lz, ship);

    const l = new T.PointLight(LANTERN.color, initialOn ? LANTERN.intensity : 0, LANTERN.distance, LANTERN.decay);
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

    // Lanternas laterais sobre a amurada, entre os canhões (z = 0.3) e a escada de cordas (z = 2.1): um pé de ferro
    // preso no corrimão da borda segura a lanterna logo acima dela.
    const lz = 1.2;
    const railTop = L(S, lz) + 0.1; // topo do corrimão (cabo de 0,07 m sobre a borda)
    const lx = s * (L(W, lz) - 0.03);
    const post = 0.3;
    box(0.16, 0.05, 0.22, iron, lx, railTop + 0.025, lz, ship); // sapata sobre o corrimão
    cyl(0.03, 0.035, post, 5, iron, lx, railTop + post / 2, lz, ship);
    const ly = railTop + post + 0.17;
    addLantern(lx, ly, lz, s, 'Lateral (' + sideName + ')');
  }
  // Lanterna da entrada da cabine: num braço de ferro preso à parede da frente, ao lado da porta
  {
    const wallZ = -2.38;
    const lx = 0.78;
    const ly = 1.72;
    box(0.16, 0.3, 0.04, iron, lx, ly + 0.12, wallZ + 0.03, ship); // chapa na parede
    box(0.05, 0.05, 0.24, iron, lx, ly + 0.27, wallZ + 0.15, ship); // braço
    box(0.03, 0.12, 0.03, iron, lx, ly + 0.2, wallZ + 0.26, ship); // gancho
    addLantern(lx, ly, wallZ + 0.26, 1, 'Entrada da Cabine', false);
  }
  // Lanterna do interior da cabine: arandela na antepara, por dentro, a bombordo da porta (acima da carta),
  // fora da linha dos olhos
  {
    const wallZ = -2.47;
    const lx = -0.95;
    const ly = 1.98;
    box(0.16, 0.3, 0.04, iron, lx, ly + 0.12, wallZ - 0.02, ship);
    box(0.05, 0.05, 0.24, iron, lx, ly + 0.27, wallZ - 0.14, ship);
    box(0.03, 0.12, 0.03, iron, lx, ly + 0.2, wallZ - 0.25, ship);
    // Acesa desde o começo: o jogo começa aqui dentro, ao entardecer
    addLantern(lx, ly, wallZ - 0.25, 0, 'Interior da Cabine', true);
  }
  // Lanternas do porão, acesas: uma na antepara de ré e outra pendurada no vau de vante, para o porão inteiro ficar
  // claro. As duas ficam para o lado, além de onde se anda (o casco estreita junto ao piso), longe da cabeça
  {
    const wallZ = HOLD.aft + 0.05;
    const lx = -1.2;
    const ly = -0.15;
    box(0.16, 0.3, 0.04, iron, lx, ly + 0.12, wallZ + 0.02, ship);
    box(0.05, 0.05, 0.24, iron, lx, ly + 0.27, wallZ + 0.14, ship);
    box(0.03, 0.12, 0.03, iron, lx, ly + 0.2, wallZ + 0.25, ship);
    addLantern(lx, ly, wallZ + 0.25, 0, 'do Porão (ré)', true);
  }
  {
    const lx = HOLD_LAMP.x;
    const ly = HOLD_LAMP.y;
    const lz = HOLD_LAMP.z;
    // Gancho no vau e haste até a lanterna
    box(0.06, 0.04, 0.16, iron, lx, 0.24, lz, ship);
    cyl(0.015, 0.015, 0.24 - (ly + 0.25), 4, iron, lx, (0.24 + ly + 0.25) / 2, lz, ship);
    addLantern(lx, ly, lz, 0, 'do Porão (vante)', true);
  }

  return { lanterns };
}
