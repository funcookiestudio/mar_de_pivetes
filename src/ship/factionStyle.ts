import * as THREE from 'three';
import type { Faction } from '../net/faction';

/**
 * Cores de cada lado (multiplayer): velas, faixa do casco, bandeira, roupa do personagem e nome. Pirata é o navio de
 * sempre (velas cor de lona, faixa vermelha, Jolly Roger); Marinha tem velas brancas, faixa e bandeira azuis.
 * Só troca de cor (material, cor por vértice): nenhuma malha, desenho ou luz a mais.
 */
export interface FactionStyle {
  sail: number;
  /** Faixa do casco (no navio de sempre, a vermelha logo abaixo da borda). */
  stripe: number;
  flag: number;
  emblem: number;
  /** Nome sobre o navio e sobre a cabeça. */
  label: string;
  /** Roupa do personagem dos outros. */
  outfit: { shirt: number; vest: number; sash: number; pants: number; hat: number };
}

export const FACTION_STYLE: Record<Faction, FactionStyle> = {
  pirata: {
    sail: 0xf0e4c6,
    stripe: 0xa63530,
    flag: 0x17171b,
    emblem: 0xf1ece0,
    label: '#ffd27a',
    outfit: { shirt: 0xe8e0c8, vest: 0x6b4226, sash: 0xb8452c, pants: 0x3a3228, hat: 0x1d1d20 },
  },
  marinha: {
    sail: 0xfbfaf4,
    stripe: 0x2c56b0,
    flag: 0x1f3f8f,
    emblem: 0xf4f4f0,
    label: '#a9d2ff',
    outfit: { shirt: 0xf2f0e8, vest: 0x1f3a73, sash: 0xd8b860, pants: 0xe6e2d6, hat: 0x18264a },
  },
};

/** Variações de claridade com que o casco pinta a faixa (as mesmas de `hull.ts`). */
const STRIPE_SHADES = [0, 0.012, 0.024];

function shades(hex: number): THREE.Color[] {
  return STRIPE_SHADES.map((l) => new THREE.Color(hex).offsetHSL(0, 0, l));
}

/**
 * Repinta a faixa do casco numa lista de cores por vértice (rgb): todo vértice na cor da faixa de qualquer lado vira
 * a do lado `f`, mantendo a variação de claridade. Devolve quantos vértices mudou.
 */
export function paintStripe(colors: Float32Array | number[], f: Faction, tol = 0.02): number {
  const to = shades(FACTION_STYLE[f].stripe);
  const from = (Object.keys(FACTION_STYLE) as Faction[]).map((k) => shades(FACTION_STYLE[k].stripe));
  let n = 0;
  for (let i = 0; i + 2 < colors.length; i += 3) {
    for (const set of from) {
      const j = set.findIndex((c) => Math.abs(colors[i] - c.r) < tol && Math.abs(colors[i + 1] - c.g) < tol && Math.abs(colors[i + 2] - c.b) < tol);
      if (j < 0) continue;
      colors[i] = to[j].r;
      colors[i + 1] = to[j].g;
      colors[i + 2] = to[j].b;
      n++;
      break;
    }
  }
  return n;
}

/**
 * Bandeira do navio dos outros, na mesma malha das velas (nenhum desenho a mais): pano no topo do mastro grande (onde
 * fica a do navio local) e o emblema dos dois lados. Pirata: caveira (crânio e queixo); Marinha: cruz.
 */
export const FLAG_VERTS = 6 + 2 * 2 * 6;
const FLAG = { y0: 10.25, y1: 11.45, z0: 0.2, z1: -1.7 };

/** Escreve as posições da bandeira a partir de `out[o]` (3 floats por vértice). */
export function writeFlag(out: Float32Array, o: number, f: Faction): void {
  let i = o;
  const quad = (x: number, ya: number, yb: number, za: number, zb: number) => {
    for (const [y, z] of [[ya, za], [yb, za], [ya, zb], [ya, zb], [yb, za], [yb, zb]]) {
      out[i++] = x;
      out[i++] = y;
      out[i++] = z;
    }
  };
  quad(0, FLAG.y0, FLAG.y1, FLAG.z0, FLAG.z1);
  const ym = (FLAG.y0 + FLAG.y1) / 2;
  const zm = (FLAG.z0 + FLAG.z1) / 2;
  for (const x of [0.02, -0.02]) {
    if (f === 'marinha') {
      quad(x, ym - 0.11, ym + 0.11, FLAG.z0, FLAG.z1);
      quad(x, FLAG.y0, FLAG.y1, zm - 0.11, zm + 0.11);
    } else {
      quad(x, ym - 0.05, ym + 0.33, zm - 0.2, zm + 0.2);
      quad(x, ym - 0.22, ym - 0.08, zm - 0.12, zm + 0.12);
    }
  }
}

/** Cores (rgb) das velas (`sailVerts` vértices) e da bandeira logo depois, para o lado `f`. */
export function writeSailColors(out: Float32Array, sailVerts: number, f: Faction): void {
  const st = FACTION_STYLE[f];
  const sail = new THREE.Color(st.sail);
  const flag = new THREE.Color(st.flag);
  const emblem = new THREE.Color(st.emblem);
  for (let v = 0; v < sailVerts + FLAG_VERTS; v++) {
    const c = v < sailVerts ? sail : v < sailVerts + 6 ? flag : emblem;
    out[v * 3] = c.r;
    out[v * 3 + 1] = c.g;
    out[v * 3 + 2] = c.b;
  }
}
