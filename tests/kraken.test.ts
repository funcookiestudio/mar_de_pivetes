// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { baseH } from '../src/world/terrain/heightField';
import { CAVEIRA, KRAKEN, LUA, SPAWN, toWorld, VOLCANO } from '../src/world/islands/landmarks';
import { HEAD, krakenHeight, krakenShoreRadius, sampleTentacle, TENTACLES } from '../src/world/islands/krakenIsland';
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
    for (const [lx, lz] of [[0, 0], [-30, -10], [20, 30], [HEAD.x, HEAD.z]]) {
      const [x, z] = toWorld(KRAKEN, lx, lz);
      expect(baseH(x, z), `(${lx}, ${lz})`).toBeCloseTo(krakenHeight(lx, lz), 5);
    }
    expect(krakenHeight(0, -5)).toBeGreaterThan(3.5); // platô
    expect(krakenHeight(HEAD.x, HEAD.z)).toBeCloseTo(HEAD.y, 1); // chão plano sob a cabeça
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

  it('oito braços: três entram no mar até o recife, o do leste acaba na água, os outros ficam na ilha', () => {
    expect(TENTACLES.length).toBe(8);
    const tips = TENTACLES.map((_, i) => {
      const s = sampleTentacle(i);
      const q = s[s.length - 1];
      return krakenHeight(q.x, q.z);
    });
    // sudoeste (1), sul (2) e sudeste (3) mar adentro; o leste (4) acaba no pé do penhasco, com a ponta na água
    for (const i of [1, 2, 3]) expect(tips[i], `braço ${i}`).toBeLessThan(-1);
    expect(tips[4]).toBeLessThan(0.3);
    const sea = tips.filter((h) => h < -1);
    for (const i of [0, 5, 6, 7]) expect(tips[i], `braço ${i}`).toBeGreaterThan(0.5);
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
  it('o crânio fica em pé sobre os braços, com as duas órbitas vazadas', async () => {
    const { EYE_DIRS, EYE_R, headCenter, headRadius } = await import('../src/world/islands/krakenSkeleton');
    const w = await walker();
    const mesh = w.isl.root.getObjectByName('kraken_bones') as import('three').Mesh;
    const a = mesh.geometry.attributes.position.array;
    let top = -99;
    for (let i = 0; i < a.length; i += 3) if (Math.hypot(a[i] - HEAD.x, a[i + 2] - HEAD.z) < 12) top = Math.max(top, a[i + 1]);
    expect(top - HEAD.y).toBeGreaterThan(17); // cúpula alta, como na imagem
    // Olhando por uma órbita, de fora para o centro, não há casca no caminho até o lado de dentro
    const C = headCenter();
    for (const e of EYE_DIRS) {
      const r = headRadius(e);
      const px = C[0] + e[0] * r;
      const py = C[1] + e[1] * r;
      const pz = C[2] + e[2] * r;
      let near = 99;
      for (let i = 0; i < a.length; i += 3) near = Math.min(near, Math.hypot(a[i] - px, a[i + 1] - py, a[i + 2] - pz));
      expect(near).toBeGreaterThan(r * Math.sin(EYE_R) * 0.6);
    }
  }, 60000);

  it('passa-se por baixo do arco do braço nordeste, mas um braço no chão barra o caminho', async () => {
    const w = await walker();
    // ponto mais alto do arco e a direção do braço ali
    const S = sampleTentacle(5);
    let k = 1;
    for (let i = 1; i < S.length - 1; i++) if (S[i].lift > S[k].lift) k = i;
    const dx = S[k + 1].x - S[k - 1].x;
    const dz = S[k + 1].z - S[k - 1].z;
    const l = Math.hypot(dx, dz);
    const nx = -dz / l;
    const nz = dx / l;
    const arch = w.path([[S[k].x - nx * 5, S[k].z - nz * 5], [S[k].x + nx * 5, S[k].z + nz * 5]]);
    expect(Math.hypot(arch.x - (S[k].x + nx * 5), arch.z - (S[k].z + nz * 5))).toBeLessThan(0.3);
    const low = w.path([[3, 22], [18, 22]]);
    expect(low.x).toBeLessThan(11);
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
