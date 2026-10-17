/**
 * Afundamento de um navio sem vida (multiplayer): quanto o casco desce e quanto deita, pelo tempo desde que afundou.
 * Mesma conta para o próprio navio e para os dos outros (cada jogo anima sozinho, a partir da mensagem da sala).
 */

/** Profundidade final (m), adernamento final (rad), afundar a proa (rad) e quanto tempo (s) leva para chegar lá. */
export const SINK = { depth: 9, roll: 0.9, pitch: 0.25, time: 5 };

export interface SinkPose {
  dy: number;
  roll: number;
  pitch: number;
}

/** Pose do afundamento `t` segundos depois do último tiro: deita primeiro, depois desce cada vez mais rápido. */
export function sinkPose(t: number): SinkPose {
  const k = Math.max(0, Math.min(1, t / SINK.time));
  const tilt = 1 - (1 - Math.min(1, k * 1.6)) ** 2;
  return { dy: -SINK.depth * k * k, roll: SINK.roll * tilt, pitch: SINK.pitch * k };
}
