// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { baseH } from '../src/world/terrain/heightField';
import { CAVEIRA, KRAKEN, LUA, SPAWN, toWorld, VOLCANO } from '../src/world/islands/landmarks';
import { krakenHeight, krakenShoreRadius, sampleTentacle, SKULL, TENTACLES } from '../src/world/islands/krakenIsland';
import { BODY_HEIGHT, ColliderSet, PLAYER_RADIUS, STEP_HEIGHT } from '../src/world/islands/colliders';

describe('world/islands: Ilha do Kraken no mapa', () => {
  it('fica a ~1,1 km da partida, longe das outras ilhas, com a praia sul virada para quem chega', () => {
    const d = Math.hypot(KRAKEN.x - SPAWN.x, KRAKEN.z - SPAWN.z);
    expect(d).toBeGreaterThan(1050);
    expect(d).toBeLessThan(1150);
    for (const L of [CAVEIRA, LUA, VOLCANO]) expect(Math.hypot(KRAKEN.x - L.x, KRAKEN.z - L.z), L.id).toBeGreaterThan(700);
    const [fx, fz] = toWorld(KRAKEN, 0, 1);
    expect(((fx - KRAKEN.x) * (SPAWN.x - KRAKEN.x) + (fz - KRAKEN.z) * (SPAWN.z - KRAKEN.z)) / d).toBeGreaterThan(0.99);
  });

  it('o relevo é o da ilha (platô, penhascos, praia, recife) e há mar livre em volta', () => {
    for (const [lx, lz] of [[0, 0], [-30, -10], [20, 30], [SKULL.x, SKULL.z]]) {
      const [x, z] = toWorld(KRAKEN, lx, lz);
      expect(baseH(x, z), `(${lx}, ${lz})`).toBeCloseTo(krakenHeight(lx, lz), 5);
    }
    expect(krakenHeight(0, -5)).toBeGreaterThan(3.5); // platô
    expect(krakenHeight(SKULL.x, SKULL.z)).toBeCloseTo(SKULL.y, 1); // chão plano sob a caveira
    expect(krakenHeight(0, 40)).toBeLessThan(1.6); // praia sul
    expect(krakenHeight(0, 58)).toBeLessThan(-1.5); // recife raso
    expect(krakenHeight(0, 58)).toBeGreaterThan(-4.5);
    for (let lx = -200; lx <= 200; lx += 4) {
      for (let lz = -200; lz <= 200; lz += 4) {
        const r = krakenShoreRadius(lx, lz);
        if (r < 2.5 || r > 3.2) continue; // o recife vai até ~1,85; a mistura com o mar procedural, até 3,8
        const [x, z] = toWorld(KRAKEN, lx, lz);
        expect(baseH(x, z), `(${lx}, ${lz})`).toBeLessThan(-3);
      }
    }
  });

  it('oito tentáculos: quatro entram no mar até o recife, os outros ficam na ilha', () => {
    expect(TENTACLES.length).toBe(8);
    const tips = TENTACLES.map((_, i) => {
      const s = sampleTentacle(i);
      const q = s[s.length - 1];
      return krakenHeight(q.x, q.z);
    });
    const sea = tips.filter((h) => h < -1);
    expect(sea.length).toBe(4);
    // as pontas no mar ficam no recife raso, à vista pela água
    for (const h of sea) expect(h).toBeGreaterThan(-8);
  });
});

async function walker() {
  const { landmarkGroundY } = await import('../src/world/islands/groundMesh');
  const { buildKrakenIsland } = await import('../src/world/islands/krakenBuild');
  const isl = buildKrakenIsland();
  const set = new ColliderSet();
  set.addAll(isl.colliders);
  const gy = landmarkGroundY(KRAKEN);
  const ground = (x: number, z: number, feet: number) => Math.max(gy(x, z), set.topAt(x, z, feet + STEP_HEIGHT));
  const out = { x: 0, z: 0 };
  /** Percorre os pontos em sequência; devolve onde parou e a altura dos pés. */
  const path = (pts: [number, number][]) => {
    let [x, z] = pts[0];
    let feet = ground(x, z, gy(x, z) + 0.2);
    for (let k = 1; k < pts.length; k++) {
      const [tx, tz] = pts[k];
      const n = Math.max(1, Math.ceil(Math.hypot(tx - x, tz - z) / 0.05));
      const sx = (tx - x) / n;
      const sz = (tz - z) / n;
      for (let i = 0; i < n; i++) {
        set.resolve(x + sx, z + sz, feet + STEP_HEIGHT, feet + BODY_HEIGHT, PLAYER_RADIUS, out);
        x = out.x;
        z = out.z;
        feet = ground(x, z, feet);
      }
    }
    return { x, z, feet };
  };
  return { isl, path };
}

describe('world/islands: esqueleto e naufrágios da Ilha do Kraken', () => {
  it('a caveira é oca: entra-se pela boca sob o focinho e chega-se ao baú; as paredes barram por fora', async () => {
    const { CHEST } = await import('../src/world/islands/krakenBuild');
    const w = await walker();
    const front = SKULL.z + SKULL.front;
    const r = w.path([[10, front - 2.5], [0, front - 1.5], [CHEST.x - 1.5, CHEST.z + 2]]);
    expect(Math.hypot(r.x - (CHEST.x - 1.5), r.z - (CHEST.z + 2)), `parou em (${r.x.toFixed(1)}, ${r.z.toFixed(1)})`).toBeLessThan(0.3);
    // De fora, pelo lado, a casca barra
    const side = w.path([[16, SKULL.z - 2], [0, SKULL.z - 2]]);
    expect(side.x).toBeGreaterThan(SKULL.rm * 0.65);
  }, 60000);

  it('passa-se por baixo do arco do tentáculo oeste, mas um tentáculo no chão barra o caminho', async () => {
    const w = await walker();
    const arch = w.path([[-26, -3], [-26, 11]]);
    expect(arch.z).toBeGreaterThan(10.7);
    const low = w.path([[-1, 24], [11, 24]]);
    expect(low.x).toBeLessThan(8);
  }, 60000);

  it('o naufrágio afundado a leste deixa o mastro para fora d’água', async () => {
    const { WRECKS } = await import('../src/world/islands/krakenBuild');
    const w = await walker();
    const mesh = w.isl.root.getObjectByName('kraken_props') as import('three').Mesh;
    const a = mesh.geometry.attributes.position.array;
    let top = -99;
    for (let i = 0; i < a.length; i += 3) if (Math.hypot(a[i] - WRECKS.sunk.x, a[i + 2] - WRECKS.sunk.z) < 12) top = Math.max(top, a[i + 1]);
    expect(top).toBeGreaterThan(3);
    expect(krakenHeight(WRECKS.sunk.x, WRECKS.sunk.z)).toBeLessThan(-1.5);
  }, 60000);
});
