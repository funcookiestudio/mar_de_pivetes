import type { buildBase } from './base';
import type { buildHull } from './hull';
import { HATCH, type buildDecks } from './decks';
import type { buildCabin } from './cabin';

/**
 * Porão sob o convés principal, entre a antepara de ré (sob a cabine) e a de vante (antes da proa). O piso fica a
 * -1,45: do piso ao forro (o convés, a 0,35) são 1,8 m, o bastante para o jogador (1,75 m) andar de pé.
 */
export const HOLD = { floor: -1.45, aft: -2.3, fwd: 1.4 };
/** Lanterna pendurada no vau de vante do porão, para estibordo, além de onde se anda (fora do caminho da cabeça). */
export const HOLD_LAMP = { x: 1.15, y: -0.15, z: 0.9 };

/**
 * Altura da escada do alçapão em z: do convés (0,35, na borda de ré do vão, por onde se entra vindo da popa) ao piso
 * do porão (borda de vante, de frente para o porão aberto).
 */
export function hatchLadderY(z: number): number {
  const t = Math.max(0, Math.min(1, (z - HATCH.z0) / (HATCH.z1 - HATCH.z0)));
  return 0.35 - t * (0.35 - HOLD.floor);
}

/**
 * Porão: piso, anteparas, forro, vaus, alçapão com braçola e a escada. Vazio (sem carga) e sem o mastro: o mastro
 * principal assenta no convés. A luz vem das lanternas do porão (`stern.ts`).
 */
export function buildHold(c: ReturnType<typeof buildBase> & ReturnType<typeof buildHull> & ReturnType<typeof buildDecks> & ReturnType<typeof buildCabin>) {
  const { Bd, box, dark, darkPlank, edge, gold, wood } = c;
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

  // Alçapão: braçola (moldura) em volta do vão e a escada íngreme até o piso. Entra-se pela borda de ré (soleira
  // baixa) e desce-se de frente para vante; a tampa fica aberta, em pé, na borda de vante.
  {
    const zc = (HATCH.z0 + HATCH.z1) / 2;
    const len = HATCH.z1 - HATCH.z0;
    for (const s of [-1, 1]) box(0.1, 0.16, len + 0.2, dark, s * (HATCH.x + 0.05), 0.43, zc);
    box(2 * HATCH.x + 0.2, 0.16, 0.1, dark, 0, 0.43, HATCH.z1 + 0.05);
    box(2 * HATCH.x + 0.2, 0.06, 0.1, dark, 0, 0.38, HATCH.z0 - 0.05);
    box(2 * HATCH.x + 0.2, 0.03, 0.12, gold, 0, 0.52, HATCH.z1 + 0.05);
    // Tampa aberta, em pé sobre a braçola de vante (presa nas dobradiças)
    box(2 * HATCH.x - 0.05, len - 0.05, 0.06, wood, 0, 0.51 + (len - 0.05) / 2, HATCH.z1 + 0.13);
    for (const k of [-1, 0, 1]) box(0.04, len - 0.1, 0.07, dark, k * 0.3, 0.51 + (len - 0.05) / 2, HATCH.z1 + 0.17);
    // Escada: dois banzos inclinados e degraus chatos (a cada ~22 cm de altura), descendo de ré para vante
    const rise = 0.35 - F;
    const ang = Math.atan2(rise, len);
    const L = Math.hypot(rise, len);
    for (const s of [-1, 1]) {
      const st = box(0.06, 0.16, L + 0.1, dark, s * 0.36, (0.35 + F) / 2, zc);
      st.rotation.x = ang;
    }
    const steps = 8;
    for (let k = 1; k <= steps; k++) {
      const y = 0.35 - (k / (steps + 1)) * rise;
      const z = HATCH.z0 + (k / (steps + 1)) * len;
      box(0.66, 0.04, 0.16, wood, 0, y, z);
    }
  }

  return {};
}
