import * as THREE from 'three';
import type { buildBase } from './base';
import type { buildHull } from './hull';
import type { buildDecks } from './decks';
import type { buildCabin } from './cabin';

const T = THREE;

/** Escadas de acesso ao tombadilho, balaustrada e decoração do convés principal. */
export function buildStairs(c: ReturnType<typeof buildBase> & ReturnType<typeof buildHull> & ReturnType<typeof buildDecks> & ReturnType<typeof buildCabin>) {
  const { QD_Y, Z, add, box, cyl, dark, edge, gold, wood } = c;

  /* === ESCADAS DE ACESSO AO TOMBADILHO (Unidas à malha lateral do barco) === */
  // As escadas sobem de z = -1.35 (y = 0.35) até z = -2.40 (y = 2.55) unidas à borda do casco
  const stairSteps = 8;
  const sZ0 = -1.35, sZ1 = -2.40;
  const sY0 = 0.35, sY1 = QD_Y;
  const dZ = (sZ1 - sZ0) / stairSteps;
  const dY = (sY1 - sY0) / stairSteps;
  const wStep = 1.20; // Largura ampliada para 120 cm (1.20m), proporcionando excelente espaço para o player

  for (const s of [1, -1]) {
    // Degraus e espelhos unidos diretamente à malha lateral da amurada
    for (let k = 0; k < stairSteps; k++) {
      const stepZ = sZ0 + (k + 0.5) * dZ;
      const stepY = sY0 + (k + 1) * dY;
      const hullAtStep = edge(stepZ, stepY);
      const outerX = hullAtStep + 0.05; // Penetra 5cm na malha lateral eliminando qualquer vão
      const innerX = hullAtStep - wStep;
      const stepW = outerX - innerX;
      const stepMidX = s * (innerX + outerX) * 0.5;

      // Piso do degrau (tread)
      box(stepW, 0.048, Math.abs(dZ) + 0.025, wood, stepMidX, stepY, stepZ);
      // Espelho frontal do degrau (riser)
      box(stepW, dY + 0.02, 0.04, dark, stepMidX, stepY - dY * 0.5, stepZ - dZ * 0.5);
      // Viga de união rente ao casco
      box(0.08, 0.16, Math.abs(dZ) + 0.03, dark, s * (hullAtStep - 0.01), stepY + 0.04, stepZ);
    }

    // Viga inclinada (stringer) e corrimão no lado interno da escada
    const midHullAtStairs = edge((sZ0 + sZ1) * 0.5, (sY0 + sY1) * 0.5);
    const inRailX = s * (midHullAtStairs - wStep);
    const lenStr = Math.hypot(sZ1 - sZ0, sY1 - sY0);
    const str = box(0.06, 0.14, lenStr, dark, inRailX, (sY0 + sY1) * 0.5, (sZ0 + sZ1) * 0.5);
    str.rotation.x = Math.atan2(sY1 - sY0, -(sZ1 - sZ0));

    const postHeight = 0.72;
    for (const postT of [0.08, 0.5, 0.92]) {
      const pZ = sZ0 + postT * (sZ1 - sZ0);
      const pY = sY0 + postT * (sY1 - sY0) + postHeight * 0.5;
      cyl(0.025, 0.03, postHeight, 6, dark, inRailX, pY, pZ);
      add(new T.SphereGeometry(0.04, 4, 4), gold, inRailX, pY + postHeight * 0.5 + 0.02, pZ);
    }
    const handrail = box(0.06, 0.06, lenStr + 0.08, wood, inRailX, (sY0 + sY1) * 0.5 + postHeight, (sZ0 + sZ1) * 0.5);
    handrail.rotation.x = Math.atan2(sY1 - sY0, -(sZ1 - sZ0));
  }

  /* === BALAUSTRADA DO TOMBADILHO (Borda frontal superior em z = -2.40) === */
  // Balaustrada central entre as duas escadas laterais
  const stairLandingX = edge(Z(3), QD_Y) - wStep;
  const balW = (stairLandingX - 0.08) * 2;
  box(balW, 0.06, 0.10, dark, 0, QD_Y + 0.72, Z(3)); // Corrimão superior
  box(balW, 0.04, 0.08, dark, 0, QD_Y + 0.06, Z(3)); // Rodapé da balaustrada
  for (let bx = -balW * 0.46; bx <= balW * 0.46; bx += 0.20) {
    cyl(0.025, 0.025, 0.62, 6, wood, bx, QD_Y + 0.38, Z(3)); // Balaústres
  }
  // Postes de canto junto à passagem de cada escada
  for (const s of [1, -1]) {
    const postX = s * (stairLandingX - 0.06);
    box(0.12, 0.72, 0.12, dark, postX, QD_Y + 0.38, Z(3));
    add(new T.SphereGeometry(0.06, 4, 4), gold, postX, QD_Y + 0.78, Z(3));
  }

  /* === CONVÉS PRINCIPAL (Decorações removidas para convés limpo) === */
  // Escotilha de carga principal com enxadrezado de madeira (z = -0.9)
  box(1.24, 0.14, 1.24, dark, 0, 0.42, -0.9); // Moldura alta da carlinga
  box(1.10, 0.04, 1.10, wood, 0, 0.48, -0.9);
  // Grelha vazada de ventilação do porão
  for (let gi = -0.42; gi <= 0.45; gi += 0.14) {
    box(0.035, 0.03, 0.98, dark, gi, 0.51, -0.9);
    box(0.98, 0.03, 0.035, dark, 0, 0.51, -0.9 + gi);
  }

  return {  };
}
