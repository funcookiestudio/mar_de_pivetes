/**
 * Anel de vida em volta da bússola, dividido ao meio: a metade esquerda é a vida do jogador (verde, coração na base) e a
 * direita, a do casco do navio (azul, chaves cruzadas na base). Cada metade enche de baixo para cima. Geometria pura,
 * em unidades do mostrador (viewBox 0..100, centro 50,50).
 */
export const RING = { cx: 50, cy: 50, r: 56.5, width: 7.5, from: 22, to: 172 };

export type Side = 'left' | 'right';

/** Ponto do anel a `deg` graus da base (0 = embaixo, 180 = em cima), pelo lado esquerdo ou direito. */
export function ringPoint(side: Side, deg: number, r = RING.r): [number, number] {
  const a = (deg * Math.PI) / 180;
  const dx = Math.sin(a) * r;
  return [RING.cx + (side === 'left' ? -dx : dx), RING.cy + Math.cos(a) * r];
}

const f = (n: number): string => n.toFixed(2);

/** Caminho do arco da metade `side` entre dois ângulos (da base): o fundo (`frac` 1) ou o trecho cheio (`frac` 0..1). */
export function arcPath(side: Side, frac = 1): string {
  const k = Math.max(0, Math.min(1, frac));
  const end = RING.from + (RING.to - RING.from) * k;
  const [x1, y1] = ringPoint(side, RING.from);
  const [x2, y2] = ringPoint(side, end);
  // Da base para cima: pela esquerda é sentido horário na tela (sweep 1); pela direita, anti-horário (sweep 0)
  return `M${f(x1)} ${f(y1)} A${RING.r} ${RING.r} 0 ${end - RING.from > 180 ? 1 : 0} ${side === 'left' ? 1 : 0} ${f(x2)} ${f(y2)}`;
}

export const VITAL_COLORS = {
  player: { ok: '#38ef7d', low: '#f59e0b', crit: '#ff4d4d' },
  ship: { ok: '#3aa8ff', low: '#f59e0b', crit: '#ff4d4d' },
} as const;

/** Cor da metade: a própria cor acima de 30%, âmbar até 15% e vermelha abaixo. */
export function vitalColor(kind: keyof typeof VITAL_COLORS, pct: number): string {
  const c = VITAL_COLORS[kind];
  return pct > 30 ? c.ok : pct > 15 ? c.low : c.crit;
}
