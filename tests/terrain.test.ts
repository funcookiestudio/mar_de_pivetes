import type * as THREE from 'three';
import { FAR_STRIDE } from '../src/world/terrain/farTerrain';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  baseH,
  getTerrainSeedOffset,
  setProceduralIslands,
  setTerrainSeedOffset,
  terrainFbm,
  terrainHash,
  terrainNoise,
} from '../src/world/terrain/heightField';


// O gerador de ilhas procedurais está pausado no jogo; aqui ele é ligado para testar o próprio gerador.
beforeAll(() => setProceduralIslands(true));
afterAll(() => setProceduralIslands(false));

describe('world/terrain/heightField', () => {
  afterEach(() => setTerrainSeedOffset(0, 0));

  it('terrainHash é determinístico e fica em [0, 1)', () => {
    expect(terrainHash(3, 7)).toBe(terrainHash(3, 7));
    for (let i = -20; i < 20; i++) {
      const h = terrainHash(i, i * 3 - 1);
      expect(h).toBeGreaterThanOrEqual(0);
      expect(h).toBeLessThan(1);
    }
  });

  it('terrainNoise coincide com o hash nos vértices inteiros e é contínuo', () => {
    expect(terrainNoise(4, 9)).toBeCloseTo(terrainHash(4, 9), 12);
    expect(Math.abs(terrainNoise(4.0001, 9) - terrainNoise(4, 9))).toBeLessThan(1e-3);
  });

  it('terrainFbm fica normalizado em [0, 1]', () => {
    for (let i = 0; i < 50; i++) {
      const v = terrainFbm(i * 1.37, i * -0.71, 5);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });

  it('baseH é pura: mesma entrada, mesma altura', () => {
    expect(baseH(123.4, -567.8)).toBe(baseH(123.4, -567.8));
  });

  it('o deslocamento de seed muda o relevo e pode ser restaurado', () => {
    const a = baseH(200, 300);
    setTerrainSeedOffset(1234, -5678);
    expect(getTerrainSeedOffset()).toEqual({ x: 1234, z: -5678 });
    expect(baseH(200, 300)).not.toBe(a);
    setTerrainSeedOffset(0, 0);
    expect(baseH(200, 300)).toBe(a);
  });

  it('o mundo tem mar e terra numa amostra ampla', () => {
    let sea = 0;
    let land = 0;
    for (let x = -2000; x <= 2000; x += 100) {
      for (let z = -2000; z <= 2000; z += 100) {
        if (baseH(x, z) > 0) land++;
        else sea++;
      }
    }
    expect(sea).toBeGreaterThan(0);
    expect(land).toBeGreaterThan(0);
  });
});

describe('world/terrain/FarTerrain', () => {
  afterEach(() => setTerrainSeedOffset(0, 0));

  /** Altura e inclinação esperadas de um vértice, calculadas direto com baseH (passo = célula, diferença central). */
  const expected = (x: number, z: number, cell: number) => {
    const h = baseH(x, z);
    const gx = (baseH(x + cell, z) - baseH(x - cell, z)) / (2 * cell);
    const gz = (baseH(x, z + cell) - baseH(x, z - cell)) / (2 * cell);
    return { h, slope: Math.hypot(gx, gz) };
  };

  const check = async (focusX: number, focusZ: number) => {
    const { FarTerrain } = await import('../src/world/terrain/farTerrain');
    const far = new FarTerrain();
    far.update(focusX, focusZ);
    for (const [level, cell] of [[1, 4], [2, 8]] as const) {
      const attr = far.levelAttribute(level);
      const mesh = far.group.children[level - 1] as THREE.Mesh;
      const pos = mesh.geometry.getAttribute('position');
      // amostra vértices espalhados (a malha inteira seria lenta aqui)
      for (let v = 0; v < attr.count; v += 397) {
        const x = pos.getX(v) + mesh.position.x;
        const z = pos.getZ(v) + mesh.position.z;
        const e = expected(x, z, cell);
        expect(attr.getX(v), `nível ${level} altura v=${v}`).toBeCloseTo(e.h, 3);
        expect(attr.getY(v), `nível ${level} inclinação v=${v}`).toBeCloseTo(e.slope, 3);
      }
    }
    return far;
  };

  it('altura e inclinação por vértice batem com baseH, na grade fixa do mundo', async () => {
    await check(7, -11);
    await check(320, -320); // perto de uma ilha
  });

  it('deslizar a janela (andar) dá exatamente o mesmo que recalcular tudo', async () => {
    const { FarTerrain } = await import('../src/world/terrain/farTerrain');
    const walked = new FarTerrain();
    walked.update(300, -300);
    for (let k = 1; k <= 30; k++) walked.update(300 + k * 1.7, -300 + k * 0.9); // passos curtos, várias células
    walked.update(1500, 900); // salto longe: recalcula tudo
    walked.update(1500 + 13, 900 - 21);
    walked.flush();
    expect(walked.pendingCells).toBe(0);
    const fresh = new FarTerrain();
    fresh.update(1500 + 13, 900 - 21);
    for (const level of [1, 2] as const) {
      expect(Array.from(walked.levelAttribute(level).array)).toEqual(Array.from(fresh.levelAttribute(level).array));
    }
  });

  it('andar uma célula calcula poucas alturas por quadro; o resto fica provisório e termina em fatias', async () => {
    const { FarTerrain } = await import('../src/world/terrain/farTerrain');
    const { archipelagoTerrain } = await import('../src/world/archipelago');
    const far = new FarTerrain();
    far.refineBudgetMs = 0; // só o mínimo (8 células por nível) a cada quadro
    far.update(300, -300); // primeira vez: calcula tudo
    expect(far.pendingCells).toBe(0);
    let calls = 0;
    const orig = archipelagoTerrain.baseHeightAtGrid.bind(archipelagoTerrain);
    archipelagoTerrain.baseHeightAtGrid = (i: number, j: number) => (calls++, orig(i, j));
    try {
      far.update(300 + 8, -300); // anda 2 células do nível 1 e 1 do nível 2
      expect(calls).toBeLessThanOrEqual(16);
      expect(far.pendingCells).toBeGreaterThan(100);
      let frames = 0;
      while (far.pendingCells > 0 && frames++ < 100000) far.update(300 + 8, -300);
      expect(far.pendingCells).toBe(0);
    } finally {
      archipelagoTerrain.baseHeightAtGrid = orig;
    }
    // terminado, é idêntico a calcular tudo de uma vez naquela posição
    const fresh = new FarTerrain();
    fresh.update(300 + 8, -300);
    for (const level of [1, 2] as const) {
      expect(Array.from(far.levelAttribute(level).array)).toEqual(Array.from(fresh.levelAttribute(level).array));
    }
  });

  it('um salto grande (teleporte) é calculado na hora, sem células provisórias', async () => {
    const { FarTerrain } = await import('../src/world/terrain/farTerrain');
    const far = new FarTerrain();
    far.refineBudgetMs = 0;
    far.update(0, 0);
    far.update(220, 90); // 55 células do nível 1: acima do limite de passo fatiado
    expect(far.pendingCells).toBe(0);
    const fresh = new FarTerrain();
    fresh.update(220, 90);
    for (const level of [1, 2] as const) {
      expect(Array.from(far.levelAttribute(level).array)).toEqual(Array.from(fresh.levelAttribute(level).array));
    }
  });

  it('esconde os triângulos submersos: no mar aberto quase nada é desenhado, perto de ilha só o que pode aparecer', async () => {
    const { FarTerrain } = await import('../src/world/terrain/farTerrain');
    const { UNDERWATER_HIDE_Y, OCEAN_COVER_RADIUS } = await import('../src/world/terrain/terrainBounds');
    const total = 2 * 128 * 128 + 2 * 112 * 112;

    const sea = new FarTerrain();
    sea.update(-1000, 2200);
    expect(sea.drawnTriangles).toBeLessThan(total * 0.35); // só o anel além do alcance do oceano (nível 2)

    const isle = new FarTerrain();
    isle.update(320 - 150, -320);
    expect(isle.drawnTriangles).toBeGreaterThan(0);
    expect(isle.drawnTriangles).toBeLessThan(total);

    // nenhum triângulo que possa aparecer foi descartado: os que tocam terra, ou ficam fora do alcance do oceano, estão no índice
    for (const level of [1, 2] as const) {
      const mesh = isle.group.children[level - 1] as THREE.Mesh;
      const h = isle.levelAttribute(level).array as Float32Array;
      const pos = mesh.geometry.getAttribute('position');
      const drawn = mesh.geometry.drawRange.count / 3;
      let mustDraw = 0;
      const index = mesh.geometry.getIndex()!.array as Uint16Array;
      const seen = new Set<number>();
      for (let i = 0; i < drawn * 3; i++) seen.add(index[i]);
      for (let v = 0; v < pos.count; v++) {
        const covered = Math.abs(pos.getX(v)) <= OCEAN_COVER_RADIUS && Math.abs(pos.getZ(v)) <= OCEAN_COVER_RADIUS;
        if (h[v * FAR_STRIDE] >= UNDERWATER_HIDE_Y || !covered) {
          mustDraw++;
          expect(seen.has(v), `nível ${level}: vértice ${v} (altura ${h[v * FAR_STRIDE].toFixed(1)}) precisa estar no índice`).toBe(true);
        }
      }
      expect(mustDraw).toBeGreaterThan(0);
    }
  });

  it('o índice de desenho acompanha as alturas ao andar (igual a recalcular tudo)', async () => {
    const { FarTerrain } = await import('../src/world/terrain/farTerrain');
    const walked = new FarTerrain();
    walked.update(200, -320);
    for (let k = 1; k <= 25; k++) walked.update(200 + k * 3.1, -320 + k * 0.4);
    walked.flush();
    const fresh = new FarTerrain();
    fresh.update(200 + 25 * 3.1, -320 + 25 * 0.4);
    expect(walked.drawnTriangles).toBe(fresh.drawnTriangles);
  });

  it('trocar a seed do mundo recalcula as alturas', async () => {
    const { FarTerrain } = await import('../src/world/terrain/farTerrain');
    const far = new FarTerrain();
    far.update(0, 0);
    const before = Array.from(far.levelAttribute(1).array);
    setTerrainSeedOffset(1234, 5678);
    far.update(0, 0);
    expect(Array.from(far.levelAttribute(1).array)).not.toEqual(before);
    await check(0, 0);
  });
});

describe('world/terrain: chunks submersos', () => {
  afterEach(() => setTerrainSeedOffset(0, 0));

  it('um chunk inteiro abaixo da água fica escondido; o de ilha, visível; e voltar a ficar acima da água o mostra', async () => {
    const { ArchipelagoTerrainManager, CS } = await import('../src/world/archipelago');
    const t = new ArchipelagoTerrainManager();
    const deep = t.addChunk(Math.floor(-1000 / (CS * 2)), Math.floor(2200 / (CS * 2)));
    expect(deep.mesh.visible).toBe(false);
    const island = t.addChunk(Math.floor(320 / (CS * 2)), Math.floor(-320 / (CS * 2)));
    expect(island.mesh.visible).toBe(true);
    // aterro que leva um vértice do chunk fundo acima da água
    t.getEdit(deep.cx * CS + 3, deep.cz * CS + 3, true)![0] = 40;
    t.fillChunk(deep);
    expect(deep.mesh.visible).toBe(true);
    t.dispose();
  });
});

describe('world/terrain arquipélago', () => {
  afterEach(() => setTerrainSeedOffset(0, 0));

  const SIZE = 4000;
  const STEP = 25;
  const N = SIZE / STEP;

  /** Amostra uma janela do mundo e devolve alturas em grade. */
  function sample(seedX: number, seedZ: number): Float32Array {
    setTerrainSeedOffset(seedX, seedZ);
    const g = new Float32Array(N * N);
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) g[j * N + i] = baseH(-SIZE / 2 + i * STEP, -SIZE / 2 + j * STEP);
    }
    return g;
  }

  /** Maior componente conectada de água navegável (calado do navio ~0.85 m, folga até -2 m). */
  function navigableStats(g: Float32Array): { total: number; largest: number } {
    const water = (k: number) => g[k] < -2;
    const seen = new Uint8Array(N * N);
    let total = 0;
    let largest = 0;
    for (let k0 = 0; k0 < N * N; k0++) {
      if (water(k0)) total++;
      if (seen[k0] || !water(k0)) continue;
      let size = 0;
      const stack = [k0];
      seen[k0] = 1;
      while (stack.length) {
        const k = stack.pop()!;
        size++;
        const i = k % N;
        const j = (k / N) | 0;
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const ni = i + di;
          const nj = j + dj;
          if (ni < 0 || nj < 0 || ni >= N || nj >= N) continue;
          const nk = nj * N + ni;
          if (!seen[nk] && water(nk)) {
            seen[nk] = 1;
            stack.push(nk);
          }
        }
      }
      largest = Math.max(largest, size);
    }
    return { total, largest };
  }

  it('as ilhas não se fundem: o mar navegável forma uma só massa em várias seeds', () => {
    for (const [sx, sz] of [[0, 0], [1234, -5678], [-9000, 4321]]) {
      const { total, largest } = navigableStats(sample(sx, sz));
      expect(largest / total).toBeGreaterThan(0.97);
    }
  });

  it('há ilhas, mas o mar domina (arquipélago, não continente)', () => {
    for (const [sx, sz] of [[0, 0], [1234, -5678], [-9000, 4321]]) {
      const g = sample(sx, sz);
      let land = 0;
      for (const h of g) if (h > 0) land++;
      const frac = land / g.length;
      expect(frac).toBeGreaterThan(0.03);
      expect(frac).toBeLessThan(0.3);
    }
  });

  it('o oceano aberto é fundo e a praia é larga', () => {
    const g = sample(0, 0);
    let min = 0;
    for (const h of g) min = Math.min(min, h);
    expect(min).toBeLessThan(-18);
    expect(min).toBeGreaterThanOrEqual(-24);
    // faixa de areia: células com 0 < h < 1.5 são uma fração relevante da terra
    let land = 0;
    let sand = 0;
    for (const h of g) {
      if (h > 0) land++;
      if (h > 0 && h < 1.5) sand++;
    }
    expect(sand / land).toBeGreaterThan(0.25);
  });
});
