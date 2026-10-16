/** Funções comuns das ilhas desenhadas (portadas dos modelos low poly): ruído suave, gaussiana e smoothstep. */
export const hyp = Math.hypot;

/** Smoothstep de a até b (aceita a > b, invertendo). */
export const ss = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Gaussiana centrada em (a, b) com largura s. */
export const g2 = (x: number, z: number, a: number, b: number, s: number): number =>
  Math.exp(-((x - a) ** 2 + (z - b) ** 2) / (s * s));

/** Ruído de senos (determinístico, sem tabela): o mesmo dos modelos. */
export const nz = (x: number, z: number): number =>
  Math.sin(x * 0.31 + 1.3) * Math.cos(z * 0.27) + 0.5 * Math.sin(x * 0.77 + z * 0.53) + 0.25 * Math.sin(x * 1.9 - z * 1.7);
