import * as THREE from 'three';
import type { buildBase } from './base';
import type { buildHull } from './hull';
import { HATCH, type buildDecks } from './decks';
import type { buildCabin } from './cabin';

const T = THREE;

/**
 * Porão sob o convés principal, entre a antepara de ré (sob a cabine) e a de vante (antes da proa). O piso fica a
 * -1,45: do piso ao forro (o convés, a 0,35) são 1,8 m, o bastante para o jogador (1,75 m) andar de pé.
 */
export const HOLD = { floor: -1.45, aft: -2.3, fwd: 1.4 };

/** Altura da escada do alçapão em z: do convés (0,35, na borda de vante do vão) ao piso do porão (borda de ré). */
export function hatchLadderY(z: number): number {
  const t = Math.max(0, Math.min(1, (HATCH.z1 - z) / (HATCH.z1 - HATCH.z0)));
  return 0.35 - t * (0.35 - HOLD.floor);
}

/** Carga do porão (caixas no plano: centro x, z e meias medidas), também obstáculos para o jogador. */
export const HOLD_CARGO = {
  barrelsAft: { x: -0.72, z: -1.95, hw: 0.32, hd: 0.32 },
  barrelsMid: { x: -0.72, z: -1.15, hw: 0.32, hd: 0.32 },
  barrelsFwd: { x: -0.7, z: -0.4, hw: 0.32, hd: 0.32 },
  cratesAft: { x: 0.75, z: -1.9, hw: 0.32, hd: 0.36 },
  cratesMid: { x: 0.75, z: -1.0, hw: 0.32, hd: 0.32 },
  sacks: { x: 0.72, z: -0.25, hw: 0.3, hd: 0.3 },
  mast: { x: 0, z: 0.2, hw: 0.3, hd: 0.3 },
  shot: { x: -0.5, z: 0.85, hw: 0.28, hd: 0.28 },
  sails: { x: 0.35, z: 1.05, hw: 0.32, hd: 0.2 },
};

/** Porão: piso, anteparas, alçapão com braçola, escada, mastro passante e carga. */
export function buildHold(c: ReturnType<typeof buildBase> & ReturnType<typeof buildHull> & ReturnType<typeof buildDecks> & ReturnType<typeof buildCabin>) {
  const { Bd, add, box, brass, cyl, dark, darkPlank, edge, glow, gold, iron, mats, parchment, rp, ship, wood } = c;
  const F = HOLD.floor;

  // Piso de tábuas de uma antepara à outra, rente ao casco
  {
    const D = Bd();
    const dz = 0.2;
    const n = Math.round((HOLD.fwd - HOLD.aft) / dz);
    for (let i = 0; i < n; i++) {
      const za = HOLD.aft + i * dz;
      const zb = za + dz;
      const a = edge(za, F) + 0.04;
      const b = edge(zb, F) + 0.04;
      for (let m = 0; m < 6; m++) {
        const f = -1 + (2 * m) / 6;
        const g = -1 + (2 * (m + 1)) / 6;
        D.q([a * f, F, za], [b * f, F, zb], [b * g, F, zb], [a * g, F, za], m % 2 ? '#8a6a44' : '#7a5c3a', (i % 3) * 0.012);
      }
    }
    D.mesh();
  }

  // Anteparas de ré e de vante: fiadas de tábuas do piso ao convés, rentes ao casco
  for (const wz of [HOLD.aft, HOLD.fwd]) {
    const courses = 9;
    const hp = (0.35 - F) / courses;
    for (let k = 0; k < courses; k++) {
      const py = F + (k + 0.5) * hp;
      box(2 * edge(wz, py) + 0.1, hp * 1.01, 0.1, k % 2 ? darkPlank : dark, 0, py, wz);
    }
  }

  // Forro de tábuas sob o convés: fecha a fresta entre a borda do convés e o casco (de dentro se via o céu) e,
  // no vão do alçapão, deixa a abertura
  {
    const D = Bd();
    const y = 0.3;
    // Faixas de 0,24 m alinhadas às do convés (o vão do alçapão cai exatamente entre faixas)
    const dz = 0.24;
    for (let za = HOLD.aft, i = 0; za < HOLD.fwd - 1e-6; i++) {
      const zb = Math.min(HOLD.fwd, -2.4 + (Math.floor((za + 2.4) / dz + 1e-6) + 1) * dz);
      const a = edge(za, y) + 0.01;
      const b = edge(zb, y) + 0.01;
      const zm = (za + zb) / 2;
      const col = i % 2 ? '#5a3c22' : '#4e331d';
      if (zm > HATCH.z0 && zm < HATCH.z1) {
        // Faixa do alçapão: só as partes de fora do vão (em metros)
        const h = HATCH.x + 0.1;
        for (const s of [-1, 1]) D.q([s * h, y, za], [s * h, y, zb], [s * b, y, zb], [s * a, y, za], col);
      } else {
        D.q([-a, y, za], [-b, y, zb], [b, y, zb], [a, y, za], col);
      }
      za = zb;
    }
    D.mesh();
  }

  // Vaus (vigas) sob o convés, encostados no forro e afastados da cabeça do jogador
  for (const bz of [-1.9, -0.1, 0.9]) box(2 * edge(bz, 0.28) - 0.05, 0.08, 0.12, dark, 0, 0.3, bz);

  // Mastro principal atravessando o porão até a carlinga no piso
  cyl(0.24, 0.27, 0.35 - F, 8, wood, HOLD_CARGO.mast.x, (0.35 + F) / 2, HOLD_CARGO.mast.z);
  box(0.7, 0.14, 0.7, dark, HOLD_CARGO.mast.x, F + 0.07, HOLD_CARGO.mast.z);

  // Alçapão: braçola (moldura) em volta do vão e a escada íngreme até o piso
  {
    const zc = (HATCH.z0 + HATCH.z1) / 2;
    const len = HATCH.z1 - HATCH.z0;
    for (const s of [-1, 1]) box(0.1, 0.16, len + 0.2, dark, s * (HATCH.x + 0.05), 0.43, zc);
    box(2 * HATCH.x + 0.2, 0.16, 0.1, dark, 0, 0.43, HATCH.z0 - 0.05);
    box(2 * HATCH.x + 0.2, 0.06, 0.1, dark, 0, 0.38, HATCH.z1 + 0.05);
    box(2 * HATCH.x + 0.2, 0.03, 0.12, gold, 0, 0.52, HATCH.z0 - 0.05);
    // Tampa do alçapão aberta, tombada para vante sobre o convés
    box(2 * HATCH.x - 0.05, 0.06, len - 0.05, wood, 0, 0.4, HATCH.z1 + len / 2 + 0.12);
    for (const k of [-1, 0, 1]) box(0.04, 0.07, len - 0.1, dark, k * 0.3, 0.44, HATCH.z1 + len / 2 + 0.12);
    // Escada: dois banzos inclinados e degraus chatos (a cada ~22 cm de altura)
    const rise = 0.35 - F;
    const ang = Math.atan2(rise, len);
    const L = Math.hypot(rise, len);
    for (const s of [-1, 1]) {
      const st = box(0.06, 0.16, L + 0.1, dark, s * 0.36, (0.35 + F) / 2, zc);
      st.rotation.x = -ang;
    }
    const steps = 8;
    for (let k = 1; k <= steps; k++) {
      const y = 0.35 - (k / (steps + 1)) * rise;
      const z = HATCH.z1 - (k / (steps + 1)) * len;
      box(0.66, 0.04, 0.16, wood, 0, y, z);
    }
    // Corrimão de corda de um lado
    const r = add(new T.CylinderGeometry(0.025, 0.025, L, 5), rp, -0.44, (0.35 + F) / 2 + 0.75, zc);
    r.rotation.x = Math.PI / 2 - ang;
  }

  const cg = HOLD_CARGO;
  // Barris deitados e em pé (água, rum, pólvora)
  for (const b of [cg.barrelsAft, cg.barrelsMid, cg.barrelsFwd]) {
    cyl(0.29, 0.29, 0.78, 8, wood, b.x, F + 0.39, b.z);
    for (const y of [0.12, 0.66]) cyl(0.3, 0.3, 0.05, 8, iron, b.x, F + y, b.z);
    cyl(0.27, 0.27, 0.02, 8, dark, b.x, F + 0.785, b.z);
  }
  add(new T.CylinderGeometry(0.22, 0.22, 0.6, 8), wood, cg.barrelsAft.x + 0.05, F + 0.78 + 0.22, cg.barrelsAft.z, ship).rotation.z = Math.PI / 2;
  // Caixotes empilhados
  box(0.62, 0.62, 0.7, wood, cg.cratesAft.x, F + 0.31, cg.cratesAft.z);
  box(0.5, 0.45, 0.5, darkPlank, cg.cratesAft.x - 0.03, F + 0.62 + 0.225, cg.cratesAft.z + 0.05);
  box(0.62, 0.55, 0.62, darkPlank, cg.cratesMid.x, F + 0.275, cg.cratesMid.z);
  for (const b of [cg.cratesAft, cg.cratesMid]) box(0.64, 0.05, 0.05, dark, b.x, F + 0.3, b.z + b.hd + 0.005);
  // Sacos de mantimentos
  for (const [dx, dz, dy] of [[-0.12, -0.1, 0], [0.12, 0.1, 0], [0, 0, 0.28]]) {
    add(new T.IcosahedronGeometry(0.22, 0), parchment, cg.sacks.x + dx, F + 0.2 + dy, cg.sacks.z + dz).scale.set(1, 0.75, 1.2);
  }
  // Pirâmide de balas de canhão
  for (let l = 0; l < 3; l++) {
    const nPer = 3 - l;
    for (let i = 0; i < nPer; i++) {
      for (let j = 0; j < nPer; j++) {
        add(new T.IcosahedronGeometry(0.09, 1), iron, cg.shot.x + (i - (nPer - 1) / 2) * 0.18, F + 0.09 + l * 0.15, cg.shot.z + (j - (nPer - 1) / 2) * 0.18);
      }
    }
  }
  box(0.6, 0.06, 0.6, dark, cg.shot.x, F + 0.03, cg.shot.z);
  // Velas de reserva enroladas e uma bobina de cabo
  for (const k of [0, 1]) {
    const v = cyl(0.16, 0.16, 0.62, 8, parchment, cg.sails.x, F + 0.16 + k * 0.28, cg.sails.z + (k ? 0.04 : -0.04));
    v.rotation.z = Math.PI / 2;
  }
  add(new T.TorusGeometry(0.22, 0.07, 5, 10), rp, -0.1, F + 0.08, 1.15).rotation.x = Math.PI / 2;

  // Candeeiro aceso sobre um caixote (a lanterna do porão, com luz, fica em stern.ts com as outras)
  const holdGlow = glow.clone() as THREE.MeshStandardMaterial;
  holdGlow.emissiveIntensity = 1.1;
  mats.push(holdGlow);
  box(0.1, 0.12, 0.1, holdGlow, cg.cratesMid.x, F + 0.61, cg.cratesMid.z);
  cyl(0.07, 0.08, 0.04, 6, brass, cg.cratesMid.x, F + 0.57, cg.cratesMid.z);

  return {};
}
