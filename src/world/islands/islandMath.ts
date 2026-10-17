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

/** Hash inteiro 2D → [0, 1). */
const hash2 = (i: number, j: number): number => {
  let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/** Ruído de valor suave 2D em [0, 1] (sem tabela; determinístico). */
export const vnoise = (x: number, z: number): number => {
  const i = Math.floor(x);
  const j = Math.floor(z);
  const u = x - i;
  const v = z - j;
  const su = u * u * (3 - 2 * u);
  const sv = v * v * (3 - 2 * v);
  const a = hash2(i, j);
  const b = hash2(i + 1, j);
  const c = hash2(i, j + 1);
  const d = hash2(i + 1, j + 1);
  return a + (b - a) * su + (c - a) * sv + (a - b - c + d) * su * sv;
};

/** Ruído em cristas (0..1): vales finos e cumes afiados, para encostas rochosas. */
export const ridge = (x: number, z: number): number => 1 - Math.abs(2 * vnoise(x, z) - 1);

/** Mistura linear de duas cores 0xRRGGBB (k de 0 a 1). */
export const mixHex = (a: number, b: number, k: number): number => {
  const t = Math.min(1, Math.max(0, k));
  const r = Math.round(((a >> 16) & 255) * (1 - t) + ((b >> 16) & 255) * t);
  const g = Math.round(((a >> 8) & 255) * (1 - t) + ((b >> 8) & 255) * t);
  const bl = Math.round((a & 255) * (1 - t) + (b & 255) * t);
  return (r << 16) | (g << 8) | bl;
};
