import type { Faction } from '../../net/faction';
import { MARINHA, PIRATE_OUTPOST, toWorld, type Landmark } from './landmarks';
import { NAVY_BERTH_SPACING, NAVY_BERTHS, NAVY_PIER } from './marinhaIsland';
import { BERTH_SPACING, BERTHS, PIER } from './pirateIsland';

/** Onde o jogador fica de pé ao lado do navio atracado: no dedo do píer, olhando para o navio. */
export interface FootSpot {
  x: number;
  z: number;
  /** Altura do assoalho do píer. */
  y: number;
  /** Rumo do olhar (o mesmo de `fpvView.yaw`: a câmera olha para (−sin, −cos)). */
  yaw: number;
}

/** Vaga de um navio no píer do lado, no mundo: posição e rumo do casco e onde o dono fica de pé. */
export interface Berth {
  x: number;
  z: number;
  heading: number;
  foot: FootSpot;
}

/**
 * Vaga local (proa para +z local) de uma ilha no mundo. O dono fica no dedo a leste da vaga (+x local), 3 m para a
 * popa do meio do casco, olhando para o navio (−x local).
 */
function berthsOf(L: Landmark, list: readonly { x: number; z: number; heading: number }[], spacing: number, deckTop: number): Berth[] {
  return list.map((b) => {
    const [x, z] = toWorld(L, b.x, b.z);
    const [fx, fz] = toWorld(L, b.x + spacing / 2, b.z - 3);
    const [lx, lz] = toWorld(L, b.x, b.z - 3);
    return { x, z, heading: b.heading + L.ry, foot: { x: fx, z: fz, y: deckTop, yaw: Math.atan2(fx - lx, fz - lz) } };
  });
}

/** Vagas de cada lado: as do píer do posto pirata e as do cais da Marinha (9 cada). */
export const FACTION_BERTHS: Record<Faction, readonly Berth[]> = {
  pirata: berthsOf(PIRATE_OUTPOST, BERTHS, BERTH_SPACING, PIER.deckY + 0.15),
  marinha: berthsOf(MARINHA, NAVY_BERTHS, NAVY_BERTH_SPACING, NAVY_PIER.deckTop),
};

/** Ilha de cada lado (a da Marinha é montada sob demanda: o jogo espera ela chegar antes de pôr alguém no cais). */
export const FACTION_HOME: Record<Faction, Landmark> = { pirata: PIRATE_OUTPOST, marinha: MARINHA };
