import * as THREE from 'three';
import type { buildBase } from './base';
import type { buildHull } from './hull';
import type { buildDecks } from './decks';
import { CABIN, CABIN_FURNITURE, cabinFloorAt, type buildCabin } from './cabin';
import { HATCH } from './decks';
import { HOLD, hatchLadderY, holdCeilingAt, holdFloorAt } from './hold';
import type { buildStairs } from './stairs';
import type { buildStern } from './stern';
import type { buildHelmStation } from './helmStation';
import type { buildSails } from './sails';
import type { buildRigging } from './rigging';
import type { buildRopeLadders } from './ropeLadders';

const T = THREE;

/** Âncora guardada pendurada no turco, por fora da amurada de estibordo, perto da proa. */
export const ANCHOR = { x: 1.3, y: 0.78, z: 3.9, davitY: 1.62 };

/** Até onde se anda rumo à proa (o casco já estreita a quase nada aqui). */
const BOW_LIMIT = 5.0;

/** Áreas caminháveis: altura do chão, degraus, amurada e obstáculos. */
export function buildWalkway(c: ReturnType<typeof buildBase> & ReturnType<typeof buildHull> & ReturnType<typeof buildDecks> & ReturnType<typeof buildCabin> & ReturnType<typeof buildStairs> & ReturnType<typeof buildStern> & ReturnType<typeof buildHelmStation> & ReturnType<typeof buildSails> & ReturnType<typeof buildRigging> & ReturnType<typeof buildRopeLadders>) {
  const { L, QD_Y, S, V, W, add, box, cyl, cz, dark, edge, gold, inter, iron, rp, ship, wood } = c;

  /* Caminhada: altura do chão, degraus, amurada e obstáculos */
  const gy = (x: number, z: number, curY = 0.35) => {
    const ax = Math.abs(x);
    // Escada do alçapão: desce do convés (borda de ré do vão) até o piso do porão (borda de vante)
    if (ax < HATCH.x && z >= HATCH.z0 && z <= HATCH.z1) return hatchLadderY(z);
    // Porão: abaixo do convés (o piso sobe com o fundo do casco nas pontas)
    if (curY < -0.6 && z > HOLD.stern && z < HOLD.bow) return holdFloorAt(z);

    // Escadas de acesso laterais ao tombadilho (unidas à malha lateral do casco, entre z = -1.35 e z = -2.42)
    if (z <= -1.35 && z >= -2.42) {
      const hullAtZ = edge(z, curY);
      if (ax >= hullAtZ - 1.32 && ax <= hullAtZ + 0.08) {
        const t = (-1.35 - z) / (2.40 - 1.35);
        return 0.35 + t * (QD_Y - 0.35);
      }
    }

    // Região do tombadilho e da cabine do capitão (z < -2.40)
    if (z < CABIN.front) {
      // No tombadilho superior (curY > 1.25)
      if (curY > 1.25) return QD_Y;
      // Na cabine: degraus junto à porta e o piso rebaixado
      return cabinFloorAt(z);
    }

    return 0.35;
  };

  const ob = [
    // Obstáculos no convés principal (y = 0.35)
    [0, 2.2, 0.36, 0.35],       // Cabrestante da âncora
    [0, 0.2, 0.36, 0.35],       // Mastro principal
    // (As escadas de corda ficam por fora da amurada: nada as representa no convés.)
    // Obstáculos no tombadilho superior (y = 2.55)
    [0, -4.12, 0.42, QD_Y],     // Timão e pedestal do leme
    [0, -3.55, 0.26, QD_Y],     // Bitácula
    [0, -3.3, 0.28, QD_Y],      // Mastro de mezena montado no tombadilho
    // O mastro de mezena não vara o teto da cabine, deixando o salão desimpedido
  ];

  /** Móveis da cabine: caixas [centro x, centro z, meia largura, meia profundidade, altura do piso]. */
  const boxes = Object.values(CABIN_FURNITURE).map((f) => [f.x, f.z, f.hw, f.hd, CABIN.floor]);
  /** Raio do jogador contra os móveis. */
  const BODY = 0.2;
  /** Algo bloqueia o jogador em (x, z) com os pés em y? */
  const hit = (x: number, z: number, y: number) => {
    for (const o of ob) {
      if (o.length > 3 && Math.abs(y - o[3]) > 0.6) continue;
      if (Math.hypot(x - o[0], z - o[1]) < o[2]) return true;
    }
    for (const [bx, bz, hw, hd, by] of boxes) {
      if (Math.abs(y - by) > 0.6) continue;
      if (Math.abs(x - bx) < hw + BODY && Math.abs(z - bz) < hd + BODY) return true;
    }
    return false;
  };

  const walk = {
    g: gy,
    ok: (x: number, z: number, px: number, pz: number, curY = 0.35) => {
      // Proa: o próprio estreitamento do casco (abaixo) limita o avanço, sem parede invisível
      if (z < -5.7 || z > BOW_LIMIT) return 0;
      const y = gy(x, z, curY);
      const prevY = gy(px, pz, curY);
      // No porão anda-se de pé só onde cabe: sob a frente da cabine e rumo à proa o teto fica baixo demais
      if (curY < -0.6 && (z < HOLD.aft || z > HOLD.fwd)) return 0;
      const underHatch = Math.abs(x) < HATCH.x && z >= HATCH.z0 && z <= HATCH.z1;
      if (curY < -0.6 && !underHatch && holdCeilingAt(z) - y < 1.72) return 0;
      // Nada de cair por um vão (o alçapão só se desce pela escada)
      if (prevY - y > 0.5) return 0;

      const stairInnerEdge = edge(-2.38, curY) - 1.30;

      // Bloquear passagem através da balaustrada frontal do tombadilho para o vazio:
      // No tombadilho (curY > 1.25), só pode passar pelas laterais onde ficam as escadas (|x| >= stairInnerEdge):
      if (curY > 1.25 && ((pz < -2.38 && z >= -2.38) || (pz >= -2.38 && z < -2.38))) {
        if (Math.abs(x) < stairInnerEdge) return 0;
      }

      // No piso inferior (curY <= 1.25), a parede da cabine fica em z = -2.38.
      // Só o vão da porta permite entrar e sair da cabine:
      if (curY <= 1.25 && ((pz > -2.38 && z <= -2.38) || (pz <= -2.38 && z > -2.38))) {
        if (Math.abs(x) >= CABIN.doorHalf - 0.08 && Math.abs(x) < stairInnerEdge) return 0;
      }

      if (y - prevY > 0.45 || Math.abs(x) > edge(z, y) - 0.22) return 0;
      return hit(x, z, y) ? 0 : 1;
    },
    ob,
    boxes,
    hit,
    edge: (z: number, y: number) => edge(cz(z), y),
    rY: (z: number) => L(S, cz(z)),
    wr: (z: number) => L(W, cz(z))
  };

  const cap = new T.Group();
  cap.position.set(0, 0.35, 2.2);
  ship.add(cap);
  cyl(0.3, 0.34, 0.7, 8, wood, 0, 0.35, 0, cap);
  cyl(0.37, 0.37, 0.07, 8, gold, 0, 0.73, 0, cap);
  box(1.3, 0.07, 0.07, dark, 0, 0.58, 0, cap);
  box(0.07, 0.07, 1.3, dark, 0, 0.58, 0, cap);

  // Turco da âncora: viga que sai da amurada de estibordo, com a âncora pendurada por fora do costado
  const railX = (z: number) => L(W, cz(z));
  box(0.62, 0.12, 0.16, dark, railX(ANCHOR.z) + 0.16, ANCHOR.davitY + 0.06, ANCHOR.z);
  box(0.14, 0.34, 0.16, dark, railX(ANCHOR.z) - 0.08, ANCHOR.davitY - 0.12, ANCHOR.z);
  cyl(0.06, 0.06, 0.18, 6, iron, ANCHOR.x, ANCHOR.davitY + 0.06, ANCHOR.z).rotation.x = Math.PI / 2;

  const anc = new T.Group();
  anc.position.set(ANCHOR.x, ANCHOR.y, ANCHOR.z);
  // Braços ao longo do costado (não atravessam o casco)
  anc.rotation.y = Math.PI / 2;
  ship.add(anc);
  add(new T.TorusGeometry(0.14, 0.04, 4, 8), iron, 0, 0.82, 0, anc);
  box(0.14, 1.5, 0.14, iron, 0, 0, 0, anc);
  box(0.1, 0.1, 0.9, iron, 0, 0.5, 0, anc);
  for (const k of [1, -1]) {
    const a = box(0.75, 0.12, 0.12, iron, k * 0.3, -0.62, 0, anc);
    a.rotation.z = -k * 0.6;
    box(0.2, 0.2, 0.14, iron, k * 0.62, -0.38, 0, anc);
  }
  const arope = cyl(0.04, 0.04, 1, 5, rp, ANCHOR.x, ANCHOR.davitY - 0.5, ANCHOR.z);
  arope.frustumCulled = false;

  inter.push({ t: 'anchor', pos: V(0, 0.35, 2.2), label: 'Âncora (cabrestante)' });
  inter.push({ t: 'helm', pos: V(0, 3.40, -4.12), label: 'Leme (Timão)' });

  return { anc, arope, cap, walk };
}
