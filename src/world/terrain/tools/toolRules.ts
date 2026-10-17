/**
 * Regras das ferramentas de terreno (pá e bomba), sem cena: alcance, quanto cada golpe tira ou põe, limites do buraco
 * e do monte, a mira no relevo e o arco da bomba. Testáveis à parte.
 */

/** Pá: cada golpe mexe numa bacia deste raio (m) e desta profundidade no centro (m). */
export const SHOVEL = {
  RADIUS: 0.95,
  DEPTH: 0.4,
  /** Distância máxima (m) dos olhos até o ponto do chão. */
  REACH: 3.2,
  /** Duração do golpe (s): segurando o botão, um golpe atrás do outro. */
  SWING: 0.42,
  /** Mais fundo que isto (m) abaixo do chão original não se cava; mais alto que isto não se aterra. */
  MAX_DIG: 3,
  MAX_FILL: 2.5,
  /** Pás de terra que dá para carregar (cavar enche, aterrar gasta). */
  DIRT_CAP: 12,
} as const;

/** Picareta: quebra pedra (onde a pá não entra); na terra rende menos que a pá. */
export const PICKAXE = {
  RADIUS: 0.8,
  /** Rebaixo no centro (m) por golpe na pedra e na terra. */
  DEPTH: 0.32,
  SOIL_DEPTH: 0.16,
  REACH: 3.0,
  SWING: 0.55,
} as const;

/** Tipo de chão para as ferramentas. */
export type Soil = 'soil' | 'rock' | 'lava';

/**
 * Chão das ilhas desenhadas (códigos de `GROUND`) que é pedra: rocha, pedra-osso, penhasco, crosta de lava, escória e
 * o penhasco marrom do Kraken.
 */
const ROCK_GROUNDS = new Set([5, 9, 10, 14, 16, 20]);
const LAVA_GROUND = 13;

/**
 * Pedra ou terra no ponto, pela mesma regra das cores do relevo: pedra no alto dos morros (h ≥ 13 m) e nas encostas
 * íngremes fora da praia; nas ilhas desenhadas, o chão do modelo (`ground` ≠ 0) decide. Onde já se cavou (`dirt`
 * exposta), sob a crosta é terra, a não ser no alto das montanhas (`base` ≥ 11 m).
 */
export function soilKind(h: number, slope: number, base: number, dirt: number, ground: number): Soil {
  if (ground === LAVA_GROUND) return 'lava';
  if (dirt > 0.3) return base >= 11 ? 'rock' : 'soil';
  if (ground) return ROCK_GROUNDS.has(ground) ? 'rock' : 'soil';
  if (h >= 13) return 'rock';
  return slope > 0.85 && base > 2.5 ? 'rock' : 'soil';
}

/** Bomba: arremesso, gravidade e raio da cratera (m). */
export const BOMB = {
  SPEED: 15,
  LIFT: 4,
  GRAVITY: 22,
  RADIUS: 2.2,
  /** Tempo entre arremessos (s). */
  COOLDOWN: 0.6,
  /** Caiu na água com mais fundo que isto (m): só espirra, sem cratera no leito. */
  WATER_DEPTH: 1.2,
} as const;

/** Ponto do relevo atingido pela mira. */
export interface AimHit {
  x: number;
  y: number;
  z: number;
  /** Distância (m) da origem até o ponto. */
  dist: number;
}

/**
 * Anda pelo raio (origem `o`, direção unitária `d`) até furar o relevo `heightAt`, em passos curtos, e refina o ponto
 * por bisseção. Devolve null se não tocar o chão até `maxDist`.
 */
export function marchAim(
  ox: number, oy: number, oz: number,
  dx: number, dy: number, dz: number,
  maxDist: number,
  heightAt: (x: number, z: number) => number,
  step = 0.2
): AimHit | null {
  if (oy < heightAt(ox, oz)) return null;
  let prev = 0;
  for (let t = step; t <= maxDist + 1e-6; t += step) {
    const x = ox + dx * t, y = oy + dy * t, z = oz + dz * t;
    if (y <= heightAt(x, z)) {
      let a = prev, b = t;
      for (let k = 0; k < 6; k++) {
        const m = (a + b) / 2;
        if (oy + dy * m <= heightAt(ox + dx * m, oz + dz * m)) b = m;
        else a = m;
      }
      return { x: ox + dx * b, y: oy + dy * b, z: oz + dz * b, dist: b };
    }
    prev = t;
  }
  return null;
}

/** Velocidade de arremesso da bomba para quem olha na direção unitária `d`. */
export function bombVelocity(dx: number, dy: number, dz: number): { x: number; y: number; z: number } {
  return { x: dx * BOMB.SPEED, y: dy * BOMB.SPEED + BOMB.LIFT, z: dz * BOMB.SPEED };
}

/**
 * Arco da bomba: preenche `out` (x, y, z por ponto) a cada `dt` s até tocar o relevo ou a água (o que estiver mais
 * alto) e devolve o ponto de impacto e quantos pontos escreveu.
 */
export function bombArc(
  px: number, py: number, pz: number,
  vx: number, vy: number, vz: number,
  heightAt: (x: number, z: number) => number,
  out: Float32Array,
  dt = 0.05
): { x: number; y: number; z: number; n: number; water: boolean } {
  const maxN = Math.floor(out.length / 3);
  let n = 0;
  for (let i = 0; i < maxN; i++) {
    out[n * 3] = px;
    out[n * 3 + 1] = py;
    out[n * 3 + 2] = pz;
    n++;
    const g = heightAt(px, pz);
    if (i > 0 && py <= Math.max(g, 0)) return { x: px, y: Math.max(g, 0), z: pz, n, water: g < 0 };
    vy -= BOMB.GRAVITY * dt;
    px += vx * dt;
    py += vy * dt;
    pz += vz * dt;
  }
  const g = heightAt(px, pz);
  return { x: px, y: Math.max(g, 0), z: pz, n, water: g < 0 };
}

/**
 * Nova altura de um vértice depois de um golpe de pá: `sign` −1 cava, +1 aterra, `f` é o peso (0..1) do vértice na
 * bacia. Respeita os limites em relação ao chão original `base`.
 */
export function shovelHeight(cur: number, base: number, sign: number, f: number, depth: number = SHOVEL.DEPTH): number {
  const target = cur + sign * depth * f;
  if (sign < 0) return Math.min(cur, Math.max(target, base - SHOVEL.MAX_DIG));
  return Math.max(cur, Math.min(target, base + SHOVEL.MAX_FILL));
}
