/**
 * Como o jogo começa: em primeira pessoa dentro da cabine do capitão, navio fundeado, velas arriadas e mar calmo de ondas baixas (bom
 * para pescar e explorar o convés).
 * Usado pelo App (valores iniciais dos Ajustes) e pela cena; o jogador muda tudo depois pelos Ajustes ou pelo navio.
 */
export const START = {
  /** Altura das ondas escolhida (m); o mínimo dos Ajustes é 0,2. */
  waveHeight: 0.4,
  /** Crista das ondas (0 = lisa, 1,2 = picada). */
  choppiness: 0.5,
  /** Vento fraco (m/s, Beaufort 3): o mar acompanha o vento, então vento forte levantaria as ondas. */
  windSpeed: 4,
  /** Fração de cada vela içada ao começar (0 = arriadas). */
  sailHoist: 0,
  /** Começa com a âncora no fundo. */
  anchored: true,
  /** Começa em primeira pessoa (a visão livre fica a um toque, no botão de câmera). */
  fpv: true,
  /** Onde o jogador acorda: na cabine do capitão, sobre o tapete, olhando para a porta (coordenadas do navio). */
  spawn: { x: -0.15, z: -3.75, yaw: Math.PI },
} as const;
