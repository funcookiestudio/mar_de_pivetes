/** Gerador determinístico (o mesmo LCG dos modelos), para cada ilha sair sempre igual. */
export function seeded(seed: number) {
  let sd = seed;
  const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  const R = (a: number, b: number) => a + (b - a) * rnd();
  /** Cor com leve variação de brilho (±v/2), como `C()` dos modelos. */
  const jit = (hex: number, v = 0.1): number => scale(hex, 1 + (rnd() - 0.5) * v);
  return { rnd, R, jit };
}

/** Multiplica o brilho de uma cor hex por k. */
export function scale(hex: number, k: number): number {
  const r = Math.min(255, Math.round(((hex >> 16) & 255) * k));
  const g = Math.min(255, Math.round(((hex >> 8) & 255) * k));
  const b = Math.min(255, Math.round((hex & 255) * k));
  return (r << 16) | (g << 8) | b;
}
