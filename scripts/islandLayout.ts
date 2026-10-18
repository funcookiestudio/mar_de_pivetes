/**
 * Reproduz os números do layout das ilhas: `bun scripts/islandLayout.ts`.
 * Imprime a tabela de distâncias (caminho mais curto no toro) e a folga da emenda. Com `--search`, refaz a busca em
 * grade das 3 ilhas livres (Caveira, Lua, Vulcão) que maximiza a menor distância entre pares.
 */
import { HALF_WORLD } from '../src/core/torus';
import { LAYOUT, minPairwiseTorusDistance, SEAM_MARGIN, seamOverrun, torusDistance } from '../src/world/islands/layout';

const REACH: Record<string, number> = { kraken: 230, pirate: 54 * 3.4, marinha: 250, caveira: 160, lua: 150, volcano: 150 };
const ids = Object.keys(LAYOUT) as (keyof typeof LAYOUT)[];

console.log('distâncias (m):');
for (let a = 0; a < ids.length; a++) {
  for (let b = a + 1; b < ids.length; b++) console.log(`  ${ids[a]}–${ids[b]}: ${torusDistance(LAYOUT[ids[a]], LAYOUT[ids[b]]).toFixed(0)}`);
}
console.log(`mínima: ${minPairwiseTorusDistance(Object.values(LAYOUT)).toFixed(0)} m`);
for (const id of ids) console.log(`  ${id}: ${(-seamOverrun(LAYOUT[id], REACH[id])).toFixed(0)} m de folga além dos ${SEAM_MARGIN} m da emenda (limite ±${HALF_WORLD - SEAM_MARGIN})`);

if (process.argv.includes('--search')) {
  const fixed = [LAYOUT.kraken, LAYOUT.pirate, LAYOUT.marinha];
  const lim = HALF_WORLD - SEAM_MARGIN - 160;
  const pts: { x: number; z: number }[] = [];
  for (let x = -lim; x <= lim; x += 128) for (let z = -lim; z <= lim; z += 128) pts.push({ x, z });
  const ok = pts.filter((p) => Math.min(...fixed.map((f) => torusDistance(f, p))) >= 2500);
  let best = 0;
  let pick: typeof pts = [];
  for (let i = 0; i < ok.length; i++) {
    for (let j = i + 1; j < ok.length; j++) {
      if (torusDistance(ok[i], ok[j]) < best) continue;
      for (let k = j + 1; k < ok.length; k++) {
        const m = minPairwiseTorusDistance([...fixed, ok[i], ok[j], ok[k]]);
        if (m > best) {
          best = m;
          pick = [ok[i], ok[j], ok[k]];
        }
      }
    }
  }
  console.log(`busca: melhor mínima = ${best.toFixed(0)} m com ${JSON.stringify(pick)}`);
}
