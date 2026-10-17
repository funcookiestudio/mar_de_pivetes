/**
 * Mira pelo centro da tela: das peças ao alcance, a que fica mais perto do raio do olhar. Lógica pura, sem cena.
 */

/** Alcance (m) dos olhos até a peça; raio (m) em volta da peça que ainda conta como "olhando para ela". */
export const GAZE = { reach: 2.4, radius: 0.28, minAngle: 0.1 };

export interface GazeTarget {
  x: number;
  y: number;
  z: number;
}

/**
 * Direção do olhar para o rumo `yaw` e a inclinação `pit` da câmera em primeira pessoa (rotação YXZ do three.js:
 * com yaw = 0 olha para −z; pit > 0 olha para cima).
 */
export function gazeDir(yaw: number, pit: number, out: { x: number; y: number; z: number }): { x: number; y: number; z: number } {
  const c = Math.cos(pit);
  out.x = -Math.sin(yaw) * c;
  out.y = Math.sin(pit);
  out.z = -Math.cos(yaw) * c;
  return out;
}

/**
 * Índice da peça mirada: dentro do alcance, à frente, e cujo desvio do raio do olhar cabe no raio dela (ou num
 * ângulo mínimo, para peças pequenas de longe). Entre várias, a de menor desvio angular. −1 se nenhuma.
 */
export function pickByGaze(
  targets: readonly GazeTarget[],
  ex: number, ey: number, ez: number,
  dir: { x: number; y: number; z: number },
  reach: number = GAZE.reach
): number {
  let best = -1;
  let bestA = Infinity;
  for (let i = 0; i < targets.length; i++) {
    const t = targets[i];
    const dx = t.x - ex, dy = t.y - ey, dz = t.z - ez;
    const d = Math.hypot(dx, dy, dz);
    if (d > reach || d < 1e-4) continue;
    const cos = (dx * dir.x + dy * dir.y + dz * dir.z) / d;
    if (cos <= 0) continue;
    const a = Math.acos(Math.min(1, cos));
    const tol = Math.max(GAZE.minAngle, Math.atan2(GAZE.radius, d));
    if (a <= tol && a < bestA) {
      bestA = a;
      best = i;
    }
  }
  return best;
}
