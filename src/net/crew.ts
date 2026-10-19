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


/** O timão do navio (as mesmas coordenadas do convés) e o alcance para assumi-lo. */
export const WHEEL = { x: 0, y: 3.4, z: -4.12, reach: 1.3 };

/** O tripulante em (x, y, z) do convés está ao alcance do timão? */
export function nearWheel(x: number, y: number, z: number): boolean {
  return Math.hypot(x - WHEEL.x, z - WHEEL.z) <= WHEEL.reach && Math.abs(y - WHEEL.y) < 1.5;
}

/** Leme do tripulante no timão: segue a direção pedida (−1..1) a 2,8/s e volta devagar ao centro sem comando. */
export function wheelStep(v: number, steer: number, dt: number): number {
  const n = steer !== 0 ? v + steer * dt * 2.8 : v - Math.sign(v) * Math.min(Math.abs(v), dt * 1.2);
  return Math.max(-1, Math.min(1, n));
}

/** Timão assumido pelo tripulante (e o último valor mandado ao dono). */
export const crewWheel = { on: false, v: 0, sent: 0, sentAt: 0 };

export function leaveCrew(): void {
  crewState.slot = -1;
  if (crewWheel.on) {
    crewOrders.send?.({ k: 'helm', v: 0 });
    crewWheel.on = false;
    crewWheel.v = crewWheel.sent = 0;
  }
}
