/**
 * Campo de nuvens procedural: fonte única das constantes e do ruído usados pelo shader do céu (`CLOUD_GLSL`) e,
 * em CPU, pela sombra das nuvens sobre a luz do sol. A versão GLSL em `shaders/skyShader.ts` espelha estas funções.
 */
export const CLOUD_BASE = 1300;
export const CLOUD_TOP = 2500;
/** Deriva do vento sobre as nuvens (m/s em x e z) e subida do ruído (m/s). */
export const CLOUD_WIND_X = 5;
export const CLOUD_WIND_Z = 2;
export const CLOUD_RISE = 0.6;

const fract = (x: number) => x - Math.floor(x);
const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Hash inteiro (igual ao do GLSL: sem os erros de ponto flutuante do fract(sin)). */
function ch(x: number, y: number, z: number): number {
  let h = (Math.imul(x | 0, 1597334673) ^ Math.imul(y | 0, 3812015801 | 0) ^ Math.imul(z | 0, 2798796415 | 0)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0;
  h = (h ^ (h >>> 15)) >>> 0;
  return (h >>> 8) / 16777216;
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

function cn(x: number, y: number, z: number): number {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  let fx = fract(x), fy = fract(y), fz = fract(z);
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  fz = fz * fz * (3 - 2 * fz);
  return mix(
    mix(mix(ch(ix, iy, iz), ch(ix + 1, iy, iz), fx), mix(ch(ix, iy + 1, iz), ch(ix + 1, iy + 1, iz), fx), fy),
    mix(mix(ch(ix, iy, iz + 1), ch(ix + 1, iy, iz + 1), fx), mix(ch(ix, iy + 1, iz + 1), ch(ix + 1, iy + 1, iz + 1), fx), fy),
    fz
  );
}

/** Densidade 0..1 só da forma grossa (sem erosão), no ponto do mundo `(x, y, z)` e tempo `t` (s). */
export function cloudShapeDensity(x: number, y: number, z: number, t: number): number {
  const h = Math.min(1, Math.max(0, (y - CLOUD_BASE) / (CLOUD_TOP - CLOUD_BASE)));
  const qx = x + CLOUD_WIND_X * t, qy = y + t * CLOUD_RISE, qz = z + CLOUD_WIND_Z * t;
  const cov = cn(qx * 0.00028, 7.3, qz * 0.00028) * 0.65 + cn(qx * 0.0009, 3.1, qz * 0.0009) * 0.35;
  const profile = smoothstep(0, 0.1, h) * smoothstep(1, 0.45, h);
  const shape =
    cn(qx * 0.0011, qy * 0.0011, qz * 0.0011) * 0.55 +
    cn(qx * 0.0023, qy * 0.0023, qz * 0.0023) * 0.3 +
    cn(qx * 0.0049, qy * 0.0049, qz * 0.0049) * 0.15;
  return Math.min(1, Math.max(0, (shape * profile - (0.86 - cov * 0.62)) * 3.4));
}

/**
 * Quanto da luz direta do sol chega à câmera (0..1) atravessando as nuvens: integra a densidade ao longo do raio
 * câmera → sol dentro da camada. Nuvem densa no caminho escurece o convés e o mar; céu aberto dá 1.
 */
export function sunTransmittance(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, t: number): number {
  if (sy < 0.08) return 1;
  const t0 = (CLOUD_BASE - cy) / sy;
  const t1 = (CLOUD_TOP - cy) / sy;
  const n = 8;
  const dt = (t1 - t0) / n;
  let tau = 0;
  for (let i = 0; i < n; i++) {
    const s = t0 + dt * (i + 0.5);
    tau += cloudShapeDensity(cx + sx * s, cy + sy * s, cz + sz * s, t) * dt;
  }
  // dt grande (sol baixo) já alonga o caminho; 0.0042 é o mesmo coeficiente de extinção do shader
  return Math.exp(-tau * 0.0042 * 1.6);
}
