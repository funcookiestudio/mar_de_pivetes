// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ArchipelagoTerrainManager, CELL, CS, CW, EK, keyIndex } from '../src/world/archipelago';
import { baseH, setTerrainSeedOffset } from '../src/world/terrain/heightField';
import { FineLayer } from '../src/world/terrain/fineTerrain';
import { WORLD_SIZE, COARSE_CELLS, FINE_CELLS, wrap } from '../src/core/torus';
import { cellIndex, cellKey, fineCellKey } from '../src/net/protocol';
import { applyLandmarks, CAVEIRA, LANDMARKS, toLocal } from '../src/world/islands/landmarks';
import { boxCollider, ColliderSet, cylCollider, HAZARDS, hazardAt } from '../src/world/islands/colliders';
import { LAYOUT_VERSION } from '../src/world/islands/layout';
import { parseTerrainWorld } from '../src/world/terrain/worldState';

const W = WORLD_SIZE;
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
}

/** Sobe o terreno em volta de (x, z): o fundo do mar já está no piso (`carve` não mexeria nele). */
function raise(t: ArchipelagoTerrainManager, x: number, z: number): void {
  t.modifyArea(x, z, 1.5, (i, j) => {
    t.getEdit(i, j, true)![0] = 3;
  });
}

describe('mundo em toro: altura do terreno periódica', () => {
  afterEach(() => setTerrainSeedOffset(0, 0));

  it('baseH e getHeight dão o mesmo valor em x, x±W e z±W (pontos aleatórios e em volta das ilhas)', () => {
    const t = new ArchipelagoTerrainManager();
    const r = rng(11);
    const pts: [number, number][] = [];
    for (let n = 0; n < 400; n++) pts.push([(r() - 0.5) * 2400, (r() - 0.5) * 2400]);
    for (const L of LANDMARKS) for (let n = 0; n < 40; n++) pts.push([L.x + (r() - 0.5) * 2 * L.reach, L.z + (r() - 0.5) * 2 * L.reach]);
    // perto da emenda também
    for (let n = 0; n < 100; n++) pts.push([W / 2 - 20 + r() * 40, (r() - 0.5) * 8192]);
    for (const [x, z] of pts) {
      const h = t.getHeight(x, z);
      expect(t.getHeight(x + W, z)).toBeCloseTo(h, 8);
      // x ± k·W perde bits de baixo (o double soma o expoente maior): igual até ~1e-9
      expect(t.getHeight(x, z - W)).toBeCloseTo(h, 8);
      expect(t.getHeight(x - 3 * W, z + 2 * W)).toBeCloseTo(h, 8);
      expect(baseH(x + W, z)).toBeCloseTo(baseH(x, z), 8);
    }
    t.dispose();
  });

  it('valor em 5000 e -9000 é o da imagem canônica', () => {
    const t = new ArchipelagoTerrainManager();
    expect(t.getHeight(5000, -9000)).toBe(t.getHeight(5000 - W, -9000 + W));
    expect(t.getHeight(5000, 7)).toBe(t.getHeight(wrap(5000), 7));
    t.dispose();
  });

  it('edição vale nas duas imagens (altura e detalhe fino)', () => {
    const t = new ArchipelagoTerrainManager();
    t.getEdit(10, -7, true)![0] = 1.5;
    const h = t.getHeight(10 * CELL, -7 * CELL);
    expect(t.getHeight(10 * CELL + W, -7 * CELL)).toBe(h);
    expect(t.getHeight(10 * CELL, -7 * CELL - W)).toBe(h);
    t.fine.ensure(40, 41)[0] = -0.7;
    expect(t.fine.delta(20.1, 20.9)).toBeCloseTo(t.fine.delta(20.1 + W, 20.9 - W), 9);
    expect(t.fine.delta(20.1, 20.9)).not.toBe(0);
    t.dispose();
  });
});

describe('mundo em toro: chaves de edição e chunks', () => {
  afterEach(() => setTerrainSeedOffset(0, 0));

  it('EK(i, j) == EK(i + N, j - N) e keyIndex devolve o canônico', () => {
    expect(EK(5, -9)).toBe(EK(5 + COARSE_CELLS, -9 - 2 * COARSE_CELLS));
    expect(EK(COARSE_CELLS / 2, 0)).toBe(EK(-COARSE_CELLS / 2, 0));
    expect(keyIndex(EK(5 + COARSE_CELLS, -9))).toEqual([5, -9]);
    // dentro do quadro a chave é a de sempre
    expect((3 + 1e6) * 2e6 + (-4 + 1e6)).toBe(EK(3, -4));
  });

  it('uma edição de cada lado da emenda usa a mesma chave', () => {
    const t = new ArchipelagoTerrainManager();
    const a = t.getEdit(COARSE_CELLS / 2 - 1, 3, true)!;
    const b = t.getEdit(-COARSE_CELLS / 2 - 1, 3, true)!;
    expect(b).toBe(a);
    expect(t.edits.size).toBe(1);
    t.dispose();
  });

  it('modifyArea suja os chunks das duas imagens quando ambos estão carregados', () => {
    const t = new ArchipelagoTerrainManager();
    const chunksAround = COARSE_CELLS / CS; // 256
    // Dois chunks que são imagens um do outro: cx = 3 e cx = 3 - 256
    const A = t.addChunk(3, 0);
    const B = t.addChunk(3 - chunksAround, 0);
    const fills: string[] = [];
    const orig = t.fillChunk.bind(t);
    t.fillChunk = (ch, cells) => {
      fills.push(`${ch.cx}`);
      orig(ch, cells);
    };
    // Edita no quadro de A (x = 3 chunks + 5 m)
    raise(t, 3 * CW + 5, 8);
    expect(fills.sort()).toEqual([String(3 - chunksAround), '3'].sort());
    // E as duas malhas ficam iguais (mesma edição vista nos dois)
    expect(Array.from(A.pos)).toEqual(Array.from(B.pos));
    expect(A.hh.some((h) => h > -23)).toBe(true);
    t.dispose();
  });

  it('modifyArea pedido pela imagem do outro lado suja o chunk carregado', () => {
    const t = new ArchipelagoTerrainManager();
    const A = t.addChunk(3, 0);
    const before = Float32Array.from(A.pos);
    // Mesma célula, mas pedida em x + W
    raise(t, 3 * CW + 5 + W, 8);
    expect(Array.from(A.pos)).not.toEqual(Array.from(before));
    t.dispose();
  });

  it('applyCells/refreshCells com chave canônica redesenha o chunk em qualquer imagem', () => {
    const t = new ArchipelagoTerrainManager();
    const A = t.addChunk(3 + 256 * 2, 0); // imagem +2 voltas
    const before = Float32Array.from(A.pos);
    const i = 3 * CS + 4;
    t.applyCells([[cellKey(i, 5), -1, 0.5, 0]], []);
    expect(Array.from(A.pos)).not.toEqual(Array.from(before));
    // a chave (EK) guardada é a canônica
    expect(t.edits.has(EK(i, 5))).toBe(true);
    t.dispose();
  });

  it('detalhe fino: key módulo W/0,5; as duas imagens são a mesma célula', () => {
    const f = new FineLayer();
    f.ensure(7, 9)[0] = 1;
    expect(f.get(7 + FINE_CELLS, 9 - FINE_CELLS)).toBe(f.get(7, 9));
    expect(f.size).toBe(1);
    f.ensure(7 - FINE_CELLS, 9); // não cria outra
    expect(f.size).toBe(1);
    expect(f.hasCell(1 + COARSE_CELLS, 2)).toBe(f.hasCell(1, 2));
    expect(f.hasCell(1, 2)).toBe(true);
  });
});

describe('mundo em toro: protocolo', () => {
  it('cellKey canônico e decodificação compatível', () => {
    expect(cellKey(5, -9)).toBe(cellKey(5 + COARSE_CELLS, -9 - COARSE_CELLS));
    expect(cellKey(5, -9)).toBe((5 + 1e6) * 2e6 + (-9 + 1e6)); // formato no fio igual ao de antes
    expect(cellIndex(cellKey(5 + COARSE_CELLS, -9))).toEqual([5, -9]);
    expect(cellKey(COARSE_CELLS / 2, 0)).toBe(cellKey(-COARSE_CELLS / 2, 0));
    for (const [i, j] of [[0, 0], [-15, 40], [1234, -987]]) expect(cellIndex(cellKey(i, j))).toEqual([i, j]);
    expect(fineCellKey(40 + FINE_CELLS, 3)).toBe(fineCellKey(40, 3));
    expect(fineCellKey(8000, 3)).toBe(cellKey(8000, 3, FINE_CELLS));
    // a chave grossa e a de EK são a mesma
    expect(cellKey(77, -3)).toBe(EK(77, -3));
  });
});

describe('mundo em toro: marcos (ilhas desenhadas)', () => {
  it('applyLandmarks e toLocal de uma ilha encostada na emenda dão o mesmo dos dois lados', () => {
    const { x: ox, z: oz } = CAVEIRA;
    const refs: number[] = [];
    const pts: [number, number][] = [];
    const r = rng(5);
    for (let n = 0; n < 150; n++) pts.push([(r() - 0.5) * 2 * CAVEIRA.reach, (r() - 0.5) * 2 * CAVEIRA.reach]);
    for (const [dx, dz] of pts) refs.push(applyLandmarks(ox + dx, oz + dz, 5));
    const local0 = pts.map(([dx, dz]) => toLocal(CAVEIRA, ox + dx, oz + dz));
    try {
      CAVEIRA.x = W / 2 - 40; // a ilha cruza a emenda (±160 m)
      CAVEIRA.z = oz;
      // Longe das outras ilhas o resultado depende só do deslocamento até a Caveira
      pts.forEach(([dx, dz], n) => {
        const x = CAVEIRA.x + dx;
        const z = CAVEIRA.z + dz;
        const h1 = applyLandmarks(x, z, 5);
        const h2 = applyLandmarks(x - W, z, 5); // a mesma posição vista do outro lado
        expect(h2).toBe(h1);
        expect(h1).toBeCloseTo(refs[n], 9);
        const l = toLocal(CAVEIRA, x - W, z);
        expect(l[0]).toBeCloseTo(local0[n][0], 9);
        expect(l[1]).toBeCloseTo(local0[n][1], 9);
      });
    } finally {
      CAVEIRA.x = ox;
      CAVEIRA.z = oz;
    }
  });

  it('dentro de ±W/2 nada mudou e as imagens coincidem', () => {
    expect(applyLandmarks(CAVEIRA.x + 3, CAVEIRA.z - 2, 5)).toBe(applyLandmarks(CAVEIRA.x + 3 + W, CAVEIRA.z - 2 - W, 5));
  });
});

describe('mundo em toro: colisores', () => {
  it('colisor perto de x = W/2 − 5 responde em x = −W/2 − 5 (e vice-versa)', () => {
    const set = new ColliderSet();
    set.add(boxCollider(W / 2 - 5, 10, 4, 4, 0, 0, 1));
    set.add(cylCollider(-W / 2 + 2, -20, 1, 0, 2));
    expect(set.topAt(W / 2 - 5, 10, 5)).toBe(1);
    expect(set.topAt(-W / 2 - 5, 10, 5)).toBe(1);
    expect(set.topAt(W / 2 - 5 + 3 * W, 10, 5)).toBe(1);
    expect(set.contains(-W / 2 - 5, 10, 0.5)).toBe(true);
    expect(set.contains(-W / 2 - 5, 10, 3)).toBe(false);
    expect(set.bottomAt(-W / 2 - 5, 10, -1)).toBe(0);
    expect(set.nearAny(-W / 2 - 5, 10, 1)).toBe(true);
    expect(set.nearAny(-W / 2 - 5, 100, 1)).toBe(false);
    // o cilindro do outro lado
    expect(set.topAt(W / 2 + 2, -20, 5)).toBe(2);
  });

  it('colisor que cruza a emenda: células da grade dão a volta', () => {
    const set = new ColliderSet();
    set.add(boxCollider(W / 2 - 0.5, 0, 6, 4, 0, 0, 1)); // de W/2 − 3,5 até W/2 + 2,5
    expect(set.topAt(-W / 2 + 1, 0, 5)).toBe(1); // 1,5 m depois da emenda
    expect(set.topAt(W / 2 - 3, 0, 5)).toBe(1);
  });

  it('resolve devolve a saída no ramo de quem chamou', () => {
    const set = new ColliderSet();
    set.add(boxCollider(W / 2 - 5, 0, 4, 4, 0, 0, 3));
    const out = { x: 0, z: 0 };
    // Jogador no ramo +1 volta, encostando na parede leste da caixa (x local = 2)
    const xIn = W / 2 - 5 + 2.1 + W;
    expect(set.resolve(xIn, 0, 0.5, 2, 0.3, out)).toBe(true);
    expect(out.x).toBeCloseTo(W / 2 - 5 + 2.3 + W, 9);
    expect(out.z).toBeCloseTo(0, 9);
    // Do outro lado da emenda, no ramo −W/2
    const xIn2 = -W / 2 - 5 + 2.1;
    expect(set.resolve(xIn2, 0, 0.5, 2, 0.3, out)).toBe(true);
    expect(out.x).toBeCloseTo(-W / 2 - 5 + 2.3, 9);
    // Sem contato: devolve a entrada intacta
    expect(set.resolve(-W / 2 + 50, 0, 0.5, 2, 0.3, out)).toBe(false);
    expect(out.x).toBe(-W / 2 + 50);
  });

  it('zona de perigo perto da emenda', () => {
    HAZARDS.push({ x: W / 2 - 2, z: 0, r: 5, y: 0, label: 'teste' });
    try {
      expect(hazardAt(-W / 2 + 1, 0, -1)?.label).toBe('teste');
      expect(hazardAt(-W / 2 + 20, 0, -1)).toBeNull();
    } finally {
      HAZARDS.pop();
    }
  });
});

describe('mundo em toro: mundo salvo', () => {
  afterEach(() => setTerrainSeedOffset(0, 0));

  it('exportState grava o tamanho do mundo e o ciclo exportar/importar mantém as edições', () => {
    const a = new ArchipelagoTerrainManager();
    a.getEdit(12, 7, true)![0] = -0.8;
    const saved = parseTerrainWorld(JSON.stringify(a.exportState()))!;
    expect(saved.worldSize).toBe(W);
    const b = new ArchipelagoTerrainManager();
    b.importState(saved);
    expect(b.edits.get(EK(12, 7))![0]).toBeCloseTo(-0.8, 6);
    a.dispose();
    b.dispose();
  });

  it('mundo legado (sem worldSize): re-chaveia pelo índice canônico, sem perdas perto das ilhas', () => {
    const legacy = [[(12 + 1e6) * 2e6 + (7 + 1e6), -0.8, 0.5, 0], [(-300 + 1e6) * 2e6 + (900 + 1e6), 0.3, 0, 0]];
    const parsed = parseTerrainWorld(JSON.stringify({ seedX: 1, seedZ: 2, layout: LAYOUT_VERSION, edits: legacy }))!;
    expect(parsed.worldSize).toBeUndefined();
    const t = new ArchipelagoTerrainManager();
    t.importState(parsed);
    expect(t.edits.size).toBe(2);
    expect(Array.from(t.edits.get(EK(12, 7))!)).toEqual([Math.fround(-0.8), 0.5, 0]);
    expect(t.edits.get(EK(-300, 900))![0]).toBeCloseTo(0.3, 6);
    // Chave legada fora do quadro cai na canônica
    const far = [[(5 + COARSE_CELLS + 1e6) * 2e6 + (7 + 1e6), 1, 0, 0]];
    t.importState({ seedX: 0, seedZ: 0, layout: LAYOUT_VERSION, edits: far });
    expect(t.edits.has(EK(5, 7))).toBe(true);
    t.dispose();
  });

  it('mundo salvo com outro W: edições descartadas com console.info, seed mantida', () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    const t = new ArchipelagoTerrainManager();
    t.getEdit(1, 1, true);
    t.importState({ seedX: 5, seedZ: 6, worldSize: 16384, edits: [[EK(2, 2), 1, 0, 0]], fine: [[EK(3, 3), 1, 0, 0]] });
    expect(t.edits.size).toBe(0);
    expect(t.fine.size).toBe(0);
    expect(t.getSeed()).toEqual({ sx: 5, sz: 6 });
    expect(info).toHaveBeenCalledOnce();
    info.mockRestore();
    t.dispose();
  });

  it('mundo salvo sem layout (=1) ou com outro layout: edições descartadas com console.info, seed mantida; o salvo leva o layout', () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    const t = new ArchipelagoTerrainManager();
    expect(t.exportState().layout).toBe(LAYOUT_VERSION);
    for (const layout of [undefined, 1, LAYOUT_VERSION + 1]) {
      t.getEdit(1, 1, true);
      t.importState({ seedX: 5, seedZ: 6, worldSize: WORLD_SIZE, ...(layout !== undefined ? { layout } : {}), edits: [[EK(2, 2), 1, 0, 0]], fine: [[EK(3, 3), 1, 0, 0]] });
      expect(t.edits.size).toBe(0);
      expect(t.fine.size).toBe(0);
      expect(t.getSeed()).toEqual({ sx: 5, sz: 6 });
    }
    expect(info).toHaveBeenCalledTimes(3);
    t.importState({ seedX: 5, seedZ: 6, worldSize: WORLD_SIZE, layout: LAYOUT_VERSION, edits: [[EK(2, 2), 1, 0, 0]], fine: [] });
    expect(t.edits.size).toBe(1);
    info.mockRestore();
    t.dispose();
  });

  it('parseTerrainWorld rejeita worldSize inválido', () => {
    expect(parseTerrainWorld('{"seedX":1,"seedZ":2,"worldSize":"x","edits":[]}')).toBeNull();
  });
});
