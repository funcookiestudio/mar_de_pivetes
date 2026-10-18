/**
 * Gera a tabela de `ISLET_DEFS` (`src/world/islands/isletLayout.ts`): `bun scripts/isletGen.ts`.
 * Sorteio com semente fixa e rejeição: ≥ MIN_FIXED m do centro das 6 ilhas, ≥ MIN_PAIR m entre ilhotas e folga da emenda.
 */
import { HALF_WORLD } from '../src/core/torus';
import { LAYOUT, SEAM_MARGIN, torusDistance } from '../src/world/islands/layout';

export const ISLET_COUNT = 9, MIN_FIXED = 900, MIN_PAIR = 900;
let sd = 8128;
const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
const R = (a: number, b: number) => a + (b - a) * rnd();
const lim = HALF_WORLD - SEAM_MARGIN - 120;
const out: { x: number; z: number; r: number; peak: number; palms: number; rocks: number; seed: number }[] = [];
for (let t = 0; out.length < ISLET_COUNT && t < 100000; t++) {
  const p = { x: Math.round(R(-lim, lim) / 8) * 8, z: Math.round(R(-lim, lim) / 8) * 8 };
  if (Object.values(LAYOUT).some((f) => torusDistance(f, p) < MIN_FIXED)) continue;
  if (out.some((o) => torusDistance(o, p) < MIN_PAIR)) continue;
  out.push({ ...p, r: Math.round(R(26, 52)), peak: Math.round(R(3, 6) * 10) / 10, palms: 2 + Math.floor(rnd() * 4), rocks: 2 + Math.floor(rnd() * 5), seed: 100 + out.length * 37 });
}
for (const o of out) console.log(`  ${JSON.stringify(o).replace(/"(\w+)":/g, '$1: ').replace(/,/g, ', ').replace('{', '{ ').replace('}', ' }')},`);
