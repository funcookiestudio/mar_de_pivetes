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

export function leaveCrew(): void {
  crewState.slot = -1;
}
