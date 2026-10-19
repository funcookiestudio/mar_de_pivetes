import type { CrewCmd } from './protocol';

/**
 * Tripulante (multiplayer): o jogador subiu no navio de outro e vai junto. A posição fica nas coordenadas daquele
 * navio (as mesmas do próprio, o modelo é igual) e é o que vai na rede (`aboard` = vaga do navio).
 */
export const crewState = {
  /** Vaga do navio em que está (-1: em nenhum navio de outro). */
  slot: -1,
  x: 0,
  y: 0,
  z: 0,
  /** Rumo do olhar nas coordenadas do navio (rad). */
  yaw: 0,
};

/**
 * Ordens do tripulante: com `slot >= 0` (a bordo do navio de outro) as ordens de leme, velas, vergas, âncora e canhões
 * não valem no próprio navio, vão ao dono (`routeCrewCmd`). `send` e `hostAnchor` são ligados pelo `combatSystem`.
 */
export const crewOrders = {
  send: null as ((cmd: CrewCmd) => void) | null,
  /** Extensão (0..1) da âncora do navio em que está a bordo, para alternar. */
  hostAnchor: null as (() => number) | null,
};

/** Dono do navio: leme preso por ordem de tripulante (o teclado do dono solta). */
export const crewCtl = { helm: 0, hold: false };

/** Tripulante a bordo e conectado: manda a ordem ao dono e devolve true; senão false (a ordem vale no próprio navio). */
export function routeCrewCmd(cmd: CrewCmd): boolean {
  if (crewState.slot < 0 || !crewOrders.send) return false;
  crewOrders.send(cmd);
  return true;
}

export function leaveCrew(): void {
  crewState.slot = -1;
}
