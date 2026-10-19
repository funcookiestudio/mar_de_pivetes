// @vitest-environment happy-dom
import type * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { ArchipelagoTerrainManager, archipelagoTerrain, CELL, CW, EK, ILHAS, MIN_HEIGHT, VR } from '../src/world/archipelago';
import { FarTerrain } from '../src/world/terrain/farTerrain';
import { TerrainHeightmap } from '../src/ocean/sea/TerrainHeightmap';
import { shoalFactor } from '../src/world/sea/shoaling';
import { waveHeightAt } from '../src/world/ocean';
import { WORLD_SIZE, nearestImage, wrap, wrapDelta } from '../src/core/torus';
import { KRAKEN, LANDMARKS, PIRATE_OUTPOST, type Landmark } from '../src/world/islands/landmarks';
import { IslandProps, islandVisibleDistances } from '../src/world/islands/islandProps';
import { hazardAt, PLAYER_RADIUS, STEP_HEIGHT, BODY_HEIGHT, WORLD_COLLIDERS } from '../src/world/islands/colliders';
import { canonicalPos, rebaseIfNeeded, rebaseState } from '../src/core/rebase';
import { anchorState, cameraState, playerState, shipState } from '../src/core/state';
import { SeabedLife } from '../src/world/sea/seabedLife';
import { REBASE_OFFSET } from '../src/core/rebaseCore';
import { rebaseWorld } from '../src/core/rebase';
import { LAYOUT_VERSION } from '../src/world/islands/layout';
import { parseTerrainWorld } from '../src/world/terrain/worldState';

const W = WORLD_SIZE;
const clearBase = () => (archipelagoTerrain as unknown as { baseCache: Map<number, number> }).baseCache.clear();

/** Realoca um marco (só nos testes) e limpa o cache de alturas base. */
async function withLandmark<T>(L: Landmark, x: number, fn: () => T | Promise<T>): Promise<T> {
  const old = L.x;
  (L as { x: number }).x = x;
  clearBase();
  try {
    return await fn();
  } finally {
    (L as { x: number }).x = old;
    clearBase();
  }
}

/** Deslocamentos em volta de uma ilha, em grade, até o alcance dela. */
function ringPoints(L: Landmark, step = 24): [number, number][] {
  const pts: [number, number][] = [];
  const r = L.reach + 40;
  for (let dx = -r; dx <= r; dx += step) for (let dz = -r; dz <= r; dz += step) pts.push([dx, dz]);
  return pts;
}

function farHeights(far: FarTerrain, level: 1 | 2): { x: number; z: number; h: number }[] {
  const mesh = far.group.children[level - 1] as THREE.Mesh;
  const pos = mesh.geometry.getAttribute('position');
  const a = far.levelAttribute(level).array as Float32Array;
  const out = [];
  for (let v = 0; v < pos.count; v++) out.push({ x: mesh.position.x + pos.getX(v), z: mesh.position.z + pos.getZ(v), h: a[v * 3] });
  return out;
}

describe('toro: terreno distante e mapa de altura nas duas imagens', () => {
  afterEach(() => clearBase());

  it('terreno distante: altura de cada vértice = altura canônica (foco na emenda, além dela, 1,4 W, rebase)', async () => {
    await withLandmark(KRAKEN, W / 2 - 100, () => {
      const far = new FarTerrain();
      const z = KRAKEN.z;
      let worst = 0, holes = 0, land = 0, n = 0;
      const check = () => {
        far.flush();
        for (const lv of [1, 2] as const)
          for (const p of farHeights(far, lv)) {
            const ref = archipelagoTerrain.getHeight(p.x, p.z);
            worst = Math.max(worst, Math.abs(p.h - ref));
            if (ref > 0.5) { land++; if (p.h <= MIN_HEIGHT + 0.01) holes++; }
            n++;
          }
      };
      for (const fx of [W / 2 - 50, W / 2 + 50, W / 2 + 400, 1.4 * W, W / 2 - 150]) {
        far.update(fx, z);
        check();
      }
      far.update(W / 2 - 60, z);
      for (let x = W / 2 - 60; x < W / 2 + 60; x += 3) { for (let k = 0; k < 30; k++) far.update(x, z); }
      check();
      far.update(1.6 * W, z); check();
      far.rebase(2 * W, 0); far.update(1.6 * W - 2 * W, z); check();
      console.log(`[far] pontos=${n} pior=${worst.toExponential(2)} terra=${land} buracos=${holes}`);
      expect(worst).toBeLessThan(1e-4);
      expect(holes).toBe(0);
      expect(land).toBeGreaterThan(0);
      far.dispose();
    });
  });

  it('mapa de altura e baixio: igual ao canônico em L, L±W, L+2W e com a ilha na emenda', async () => {
    let worstH = 0, worstShoal = 0, n = 0;
    const sh = (hh: number) => { const t = Math.min(1, Math.max(0, -hh / 7)); return 0.1 + 0.9 * t * t * (3 - 2 * t); };
    const run = (L: Landmark, cx: number, cz: number, canonX: number) => {
      const hm = new TerrainHeightmap({ resolution: 256 });
      for (let k = 0; k < 40 && !hm.update(cx, cz, k === 0); k++);
      for (const [dx, dz] of ringPoints(L, 16)) {
        const x = Math.round((cx + dx) / CELL) * CELL, z = Math.round((cz + dz) / CELL) * CELL;
        if (Math.abs(dx) > 240 || Math.abs(dz) > 240) continue;
        const ref = archipelagoTerrain.getHeight(canonX + dx, L.z + dz - 0);
        void ref;
        const refC = archipelagoTerrain.getHeight(wrap(x), z);
        const got = hm.sampleAtWorldPos(x, z);
        worstH = Math.max(worstH, Math.abs(got - refC) - 0.002 * Math.abs(refC));
        worstShoal = Math.max(worstShoal, Math.abs(sh(got) - shoalFactor(x, z)));
        n++;
      }
      hm.dispose();
    };
    for (const k of [-1, 1, 2]) run(KRAKEN, KRAKEN.x + k * W + 30, KRAKEN.z, KRAKEN.x);
    run(PIRATE_OUTPOST, PIRATE_OUTPOST.x + W + 30, PIRATE_OUTPOST.z, PIRATE_OUTPOST.x);
    await withLandmark(KRAKEN, W / 2 - 100, () => {
      for (const f of [W / 2 - 50, W / 2 + 50, W / 2 + 130]) run(KRAKEN, f, KRAKEN.z, KRAKEN.x);
    });
    console.log(`[hm] amostras=${n} pior altura=${worstH.toExponential(2)} pior baixio=${worstShoal.toExponential(2)}`);
    expect(worstH).toBeLessThan(0.1);
    expect(worstShoal).toBeLessThan(0.02);
  });
});

describe('toro: streaming de chunks na emenda', () => {
  it('antes e depois de cruzar W/2: vizinhança coberta, sem reconstruir chunk à toa', () => {
    const t = new ArchipelagoTerrainManager();
    t.streamBudgetMs = 1e9;
    const built = new Map<string, number>();
    const priv2 = t as unknown as { buildChunk(cx: number, cz: number, base: Float32Array): void };
    const orig2 = priv2.buildChunk.bind(t);
    priv2.buildChunk = (cx, cz, base) => { built.set(`${cx},${cz}`, (built.get(`${cx},${cz}`) ?? 0) + 1); orig2(cx, cz, base); };
    const z = 0;
    t.stream(W / 2 - 20, z, true, 1, 0);
    const base = built.size;
    let maxMissing = 0, ringMissing = 0, frames = 0, maxLate = 0;
    const firstMissing = new Map<string, number>();
    for (let x = W / 2 - 20; x <= W / 2 + 20; x += 0.2, frames++) {
      t.stream(x, z, false, 1, 0);
      const ccx = Math.floor(x / CW), ccz = Math.floor(z / CW);
      let missing = 0;
      for (let dz = -VR; dz <= VR; dz++) for (let dx = -VR; dx <= VR; dx++) {
        if (dx * dx + dz * dz > 15) continue;
        const k = `${ccx + dx},${ccz + dz}`;
        if (!t.chunks.has(k)) { missing++; firstMissing.set(k, firstMissing.get(k) ?? frames); if (dx * dx + dz * dz <= 2) ringMissing++; }
        else if (firstMissing.has(k)) { maxLate = Math.max(maxLate, frames - firstMissing.get(k)!); firstMissing.delete(k); }
      }
      maxMissing = Math.max(maxMissing, missing);
      expect(t.chunks.size).toBeLessThanOrEqual(64);
    }
    const dup = [...built.values()].filter((n) => n > 1).length;
    console.log(`[stream] quadros=${frames} chunks novos=${built.size - base} faltando máx=${maxMissing} anel3x3 faltando=${ringMissing} atraso máx=${maxLate} quadros, reconstruídos=${dup}`);
    expect(ringMissing).toBe(0);
    expect(dup).toBe(0);
    expect(maxMissing).toBeLessThanOrEqual(3);
    expect(maxLate).toBeLessThan(40);
    t.dispose();
  });
});

describe('toro: ilhas perto da emenda', () => {
  afterEach(() => clearBase());

  it('uma só imagem é visível por vez (visão + alcance < W/2) e a raiz fica na imagem mais perto', () => {
    const maxReach = Math.max(...LANDMARKS.map((l) => l.reach));
    expect(islandVisibleDistances(1500).props + maxReach).toBeLessThan(W / 2);
    for (const cam of [W / 2 - 150, W / 2 + 50, W / 2 + 300, -W / 2 + 30, 1.4 * W]) {
      const x = nearestImage(W / 2 - 100, cam);
      expect(Math.abs(x - cam)).toBe(Math.abs(wrapDelta(W / 2 - 100, cam)));
      expect(Math.abs(x - cam)).toBeLessThanOrEqual(W / 2);
    }
  });

  it('ilha realocada para W/2 - 100: raiz na imagem certa e relevo/colisores iguais nos dois lados', async () => {
    const L = KRAKEN;
    await withLandmark(L, W / 2 - 100, async () => {
      const props = new IslandProps();
      props.update(L.x, L.z, 0);
      await props.loadAll();
      const isl = props.islands.find((i) => i.landmark === L)!;
      expect(isl).toBeTruthy();
      props.update(W / 2 + 60, L.z, 0);
      expect(isl.root.position.x).toBe(L.x);
      props.update(1.4 * W, L.z, 0);
      expect(isl.root.visible).toBe(false);
      props.update(L.x + W + 50, L.z, 0);
      expect(isl.root.visible).toBe(true);
      expect(isl.root.position.x).toBe(L.x + W);
      let diff = 0, n = 0, solid = 0;
      for (const [dx, dz] of ringPoints(L, 6)) {
        const x = L.x + dx, z = L.z + dz;
        const a = Math.max(ILHAS.tH(x, z), WORLD_COLLIDERS.topAt(x, z, 999));
        for (const k of [-1, 1, 2]) {
          const b = Math.max(ILHAS.tH(x + k * W, z), WORLD_COLLIDERS.topAt(x + k * W, z, 999));
          diff = Math.max(diff, Math.abs(a - b)); n++;
        }
        if (WORLD_COLLIDERS.topAt(x, z, 999) > -Infinity) solid++;
      }
      console.log(`[ilha na emenda] amostras=${n} pior dif=${diff} com colisor=${solid} colisores=${WORLD_COLLIDERS.size}`);
      expect(diff).toBe(0);
      expect(solid).toBeGreaterThan(0);
      props.dispose();
    });
  }, 60000);
});

describe('toro: andar/nadar na imagem da ilha', () => {
  it('chão, empurrão e perigos iguais no canônico, +W, -W e +2W (ilhas reais)', async () => {
    const props = new IslandProps();
    props.update(KRAKEN.x, KRAKEN.z, 0);
    await props.loadAll();
    let n = 0, bad = 0;
    const out = { x: 0, z: 0 }, out2 = { x: 0, z: 0 };
    for (const L of [PIRATE_OUTPOST, KRAKEN]) {
      for (const [dx, dz] of ringPoints(L, 3)) {
        const x = L.x + dx, z = L.z + dz;
        const f0 = ILHAS.tH(x, z);
        const g0 = Math.max(f0, WORLD_COLLIDERS.topAt(x, z, f0 + STEP_HEIGHT));
        const r0 = WORLD_COLLIDERS.resolve(x, z, g0 + STEP_HEIGHT, g0 + BODY_HEIGHT, PLAYER_RADIUS, out);
        const hz0 = hazardAt(x, z, g0)?.label ?? null;
        for (const k of [-1, 1, 2]) {
          const xi = x + k * W;
          const f1 = ILHAS.tH(xi, z);
          const g1 = Math.max(f1, WORLD_COLLIDERS.topAt(xi, z, f1 + STEP_HEIGHT));
          const r1 = WORLD_COLLIDERS.resolve(xi, z, g1 + STEP_HEIGHT, g1 + BODY_HEIGHT, PLAYER_RADIUS, out2);
          const hz1 = hazardAt(xi, z, g1)?.label ?? null;
          n++;
          if (Math.abs(g0 - g1) > 1e-9 || r0 !== r1 || hz0 !== hz1 || (r0 && (Math.abs(out.x + k * W - out2.x) > 1e-6 || Math.abs(out.z - out2.z) > 1e-6))) bad++;
        }
      }
    }
    console.log(`[andar] amostras=${n} divergentes=${bad} colisores=${WORLD_COLLIDERS.size}`);
    // só empates de aresta (distância == raio) divergem por arredondamento de ~1e-12 m em x ~ 8192 m
    expect(bad / n).toBeLessThan(1e-4);
    expect(n).toBeGreaterThan(1000);
    props.dispose();
  }, 60000);
});

describe('toro: fechamento exato', () => {
  it('+W em x e z volta ao mesmo ponto; rebase em 1,5 W conta e não salta', () => {
    const t = 3.7;
    let worstW = 0, worstH = 0;
    for (let i = 0; i < 400; i++) {
      const x = ((i * 977) % 3000) - 1500, z = ((i * 631) % 3000) - 1500;
      for (const [kx, kz] of [[1, 0], [0, 1], [1, 1], [-1, 0], [2, -1]]) {
        worstW = Math.max(worstW, Math.abs(waveHeightAt(x + kx * W, z + kz * W, t) - waveHeightAt(x, z, t)));
        worstH = Math.max(worstH, Math.abs(archipelagoTerrain.getHeight(x + kx * W, z + kz * W) - archipelagoTerrain.getHeight(x, z)));
      }
    }
    for (const L of LANDMARKS) {
      for (const [dx, dz] of ringPoints(L, 60)) {
        worstH = Math.max(worstH, Math.abs(archipelagoTerrain.getHeight(L.x + dx + W, L.z + dz - W) - archipelagoTerrain.getHeight(L.x + dx, L.z + dz)));
      }
    }
    cameraState.fpv = false;
    playerState.m = 'ship';
    shipState.px = 0; shipState.pz = 0;
    anchorState.ax = 0; anchorState.az = 0; playerState.wx = 0; playerState.wz = 0;
    const n0 = rebaseState.count;
    let worstCanon = 0, worstJump = 0, rebases = 0;
    let cx = 0, cz = 0;
    for (let step = 0; step < 4000; step++) {
      shipState.px += 4.32; shipState.pz += 2.1;
      cx = wrap(cx + 4.32); cz = wrap(cz + 2.1);
      const before = waveHeightAt(shipState.px, shipState.pz, t);
      const [c1x, c1z] = canonicalPos(shipState.px, shipState.pz);
      if (rebaseIfNeeded()) {
        rebases++;
        worstJump = Math.max(worstJump, Math.abs(waveHeightAt(shipState.px, shipState.pz, t) - before));
        const [c2x, c2z] = canonicalPos(shipState.px, shipState.pz);
        worstCanon = Math.max(worstCanon, Math.abs(wrapDelta(c2x, c1x)), Math.abs(wrapDelta(c2z, c1z)));
      }
      const [c3x, c3z] = canonicalPos(shipState.px, shipState.pz);
      worstCanon = Math.max(worstCanon, Math.abs(wrapDelta(c3x, cx)), Math.abs(wrapDelta(c3z, cz)));
    }
    console.log(`[fechamento] onda pior=${worstW.toExponential(1)} relevo pior=${worstH.toExponential(1)} rebases=${rebases} (contador +${rebaseState.count - n0}) salto onda=${worstJump.toExponential(1)} canônica pior=${worstCanon.toExponential(1)}`);
    expect(worstW).toBeLessThan(1e-3);
    expect(worstH).toBeLessThan(1e-4);
    expect(rebases).toBeGreaterThan(0);
    expect(rebaseState.count - n0).toBe(rebases);
    expect(worstJump).toBeLessThan(1e-3);
    expect(worstCanon).toBeLessThan(1e-3);
    shipState.px = shipState.pz = 0;
  });
});

describe('toro: mundo salvo no navegador', () => {
  it('JSON novo carrega W; edição perto da ilha vale nas duas imagens; legado migra', () => {
    const a = new ArchipelagoTerrainManager();
    const i = Math.round(KRAKEN.x / CELL) + 3, j = Math.round(KRAKEN.z / CELL) + 3;
    a.getEdit(i, j, true)![0] = 1.25;
    const saved = parseTerrainWorld(JSON.stringify(a.exportState()))!;
    expect(saved.worldSize).toBe(W);
    const b = new ArchipelagoTerrainManager();
    b.importState(saved);
    expect(b.edits.get(EK(i, j))![0]).toBeCloseTo(1.25, 6);
    const x = i * CELL, z = j * CELL;
    const h0 = b.getHeight(x, z);
    expect(Math.abs(b.getHeight(x + W, z) - h0) + Math.abs(b.getHeight(x - W, z) - h0)).toBe(0);
    const legacy = JSON.stringify({ seedX: 0, seedZ: 0, layout: LAYOUT_VERSION, edits: [[(i + W / CELL + 1e6) * 2e6 + (j + 1e6), 1.25, 0, 0]] });
    const c = new ArchipelagoTerrainManager();
    c.importState(parseTerrainWorld(legacy)!);
    expect(c.getHeight(x, z)).toBeCloseTo(h0, 5);
    expect(c.getHeight(x + W, z)).toBeCloseTo(h0, 5);
    for (const m of [a, b, c]) m.dispose();
  });
});

describe('toro: balanço do fundo e custo', () => {
  it('a fase do balanço usa a posição virtual (instância + deslocamento dos rebases)', () => {
    const life = new SeabedLife(() => -8, () => 0);
    const meshes = (life as unknown as { meshes: Map<string, { material: { onBeforeCompile: (s: unknown) => void } }> }).meshes;
    const sh = { uniforms: {} as Record<string, unknown>, vertexShader: '#include <begin_vertex>' };
    meshes.get('kelp')!.material.onBeforeCompile(sh);
    expect(sh.uniforms.uRebaseOff).toBe(REBASE_OFFSET);
    expect(sh.vertexShader.indexOf('ip.xz += uRebaseOff')).toBeGreaterThan(0);
    expect(sh.vertexShader.indexOf('ip.xz += uRebaseOff')).toBeLessThan(sh.vertexShader.indexOf('sin(uSeaTime'));
    // depois de um rebase de +2W o deslocamento acumulado é 2W: posição local + deslocamento = a virtual de antes
    const before = REBASE_OFFSET.value.x;
    rebaseWorld(2, 0);
    expect(REBASE_OFFSET.value.x - before).toBe(2 * W);
    life.dispose();
  });

  it('custo: stream() e rebase() (microbench, números no log)', () => {
    const t = new ArchipelagoTerrainManager();
    t.streamBudgetMs = 1e9;
    t.stream(0, 0, true);
    let t0 = performance.now();
    let x = 0;
    for (let i = 0; i < 2000; i++) { x += 0.5; t.stream(x, 0, false, 1, 0); }
    const perStream = (performance.now() - t0) / 2000;
    t0 = performance.now();
    for (let i = 0; i < 200; i++) { t.rebase(W, 0); t.rebase(-W, 0); }
    const perRebase = (performance.now() - t0) / 400;
    console.log(`[perf] stream=${perStream.toFixed(3)} ms/quadro (inclui chunks novos) rebase(chunks)=${perRebase.toFixed(3)} ms`);
    expect(perStream).toBeLessThan(10);
    expect(perRebase).toBeLessThan(5);
    t.dispose();
  });
});
