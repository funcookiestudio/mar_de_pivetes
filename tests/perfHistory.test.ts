import * as THREE from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addLoaf, emptyLoafTotals, longTaskKey, loafScriptKey, RingBuffer, shortSource, TopTable, type HistorySample } from '../src/debug/historyCore';
import {
  buildHistoryReport,
  computeGrowth,
  shortKey,
  formatGrowth,
  historyCsv,
  HISTORY_COLUMNS,
  isSuspiciousGrowth,
  type OffLoopTotals,
} from '../src/debug/historyReport';

const sample = (o: Partial<HistorySample> = {}): HistorySample => ({
  t: 10, fps: 60, avgMs: 16.7, worstMs: 20, updMs: 3, renMs: 5, gpuMs: null, outMs: 8, gapN: 0, heapMB: 70, objs: 1000,
  calls: 200, tris: 500000, geos: 300, texs: 40, progs: 60, dom: 400, ripples: 0, splashes: 0, sparks: 0, balls: 0,
  smoke: 0, fish: 20, parts: 0, remote: 0, msgIn: 0, msgOut: 0, kbIn: 0, kbOut: 0, wsMs: 0, longMs: 0, longN: 0,
  loafMs: 0, reactMs: 0, reactCommits: 0, appRenders: 0, ...o,
});

describe('RingBuffer', () => {
  it('guarda as últimas N, da mais velha para a mais nova', () => {
    const r = new RingBuffer<number>(3);
    expect(r.toArray()).toEqual([]);
    expect(r.latest()).toBeUndefined();
    r.push(1);
    r.push(2);
    expect(r.toArray()).toEqual([1, 2]);
    expect(r.latest()).toBe(2);
    r.push(3);
    r.push(4);
    r.push(5);
    expect(r.size).toBe(3);
    expect(r.toArray()).toEqual([3, 4, 5]);
    expect(r.latest()).toBe(5);
    r.clear();
    expect(r.size).toBe(0);
  });

  it('90 amostras de 10 s = 15 min: a 91ª empurra a primeira', () => {
    const r = new RingBuffer<number>(90);
    for (let i = 0; i < 91; i++) r.push(i);
    const a = r.toArray();
    expect(a.length).toBe(90);
    expect(a[0]).toBe(1);
    expect(a[89]).toBe(90);
  });
});

describe('crescimento', () => {
  it('primeira vs última, com % e nulos ignorados', () => {
    const g = computeGrowth([sample({ heapMB: 70, objs: 1000, gpuMs: null }), sample({ heapMB: 100 }), sample({ heapMB: 176, objs: 1000, gpuMs: 5 })]);
    const heap = g.find((x) => x.key === 'heapMB')!;
    expect(heap.first).toBe(70);
    expect(heap.last).toBe(176);
    expect(heap.delta).toBe(106);
    expect(heap.pct).toBeCloseTo(151.4, 1);
    expect(isSuspiciousGrowth(heap)).toBe(true);
    expect(isSuspiciousGrowth(g.find((x) => x.key === 'objs')!)).toBe(false);
    expect(g.find((x) => x.key === 'gpuMs')).toBeUndefined();
    expect(formatGrowth(heap)).toBe('heapMB 70→176 (+106, +151%)');
  });

  it('de 0 para algo conta como subida (sem %); menos de 2 amostras não tem crescimento', () => {
    const g = computeGrowth([sample({ sparks: 0 }), sample({ sparks: 30 })]);
    const sp = g.find((x) => x.key === 'sparks')!;
    expect(sp.pct).toBeNull();
    expect(isSuspiciousGrowth(sp)).toBe(true);
    expect(computeGrowth([sample()])).toEqual([]);
  });
});

describe('TopTable', () => {
  it('soma por chave, ordena por ms e tira a menor quando enche', () => {
    const t = new TopTable(2);
    t.add('a', 10);
    t.add('a', 30);
    t.add('b', 5);
    t.add('c', 50); // tira 'b'
    const top = t.top();
    expect(top.map((r) => r.key)).toEqual(['c', 'a']);
    expect(top[1]).toEqual({ key: 'a', ms: 40, n: 2, max: 30 });
    expect(t.total).toBe(90);
    t.clear();
    expect(t.top()).toEqual([]);
  });
});

describe('long tasks e LoAF', () => {
  it('autor de long task e de script', () => {
    expect(longTaskKey({ name: 'self', duration: 80, attribution: [{ containerType: 'window' }] })).toBe('self');
    expect(longTaskKey({ name: 'cross-origin-descendant', duration: 80, attribution: [{ containerType: 'iframe', containerSrc: 'https://ads.x/f.html?a=1' }] })).toBe('cross-origin-descendant/f.html');
    expect(shortSource('https://mar.app/assets/vendor-react-AB12.js?x#y')).toBe('vendor-react-AB12.js');
    expect(loafScriptKey({ invoker: 'MessagePort.onmessage', sourceURL: 'https://mar.app/assets/vendor-react-AB12.js', duration: 30 })).toBe('MessagePort.onmessage @vendor-react-AB12.js');
    expect(loafScriptKey({ invokerType: 'user-callback', sourceFunctionName: 'loop', duration: 30 })).toBe('user-callback loop');
  });

  it('soma duração, scripts, desenho e o que fica sem autor', () => {
    const tot = emptyLoafTotals();
    const top = new TopTable();
    addLoaf(
      {
        startTime: 1000,
        duration: 146,
        blockingDuration: 96,
        renderStart: 1130,
        styleAndLayoutStart: 1135,
        scripts: [
          { invoker: 'FrameRequestCallback', sourceURL: '/assets/index-1.js', duration: 18 },
          { invoker: 'WebSocket.onmessage', sourceURL: '/assets/index-1.js', duration: 12 },
        ],
      },
      tot,
      [top],
    );
    expect(tot.frames).toBe(1);
    expect(tot.ms).toBe(146);
    expect(tot.scriptMs).toBe(30);
    expect(tot.renderMs).toBe(16);
    expect(tot.layoutMs).toBe(11);
    expect(tot.unattributedMs).toBe(100);
    expect(tot.worstMs).toBe(146);
    expect(top.top()[0].key).toBe('FrameRequestCallback @index-1.js');
  });
});

describe('relatório do histórico', () => {
  const totals = (): OffLoopTotals => ({
    ageSec: 900, longSupported: true, loafSupported: false, longMs: 300, longN: 4, longTop: [{ key: 'self', ms: 300, n: 4, max: 120 }],
    loaf: emptyLoafTotals(), loafTop: [], netKinds: { states: { n: 100, ms: 12, max: 1, bytes: 9000 }, fx: { n: 0, ms: 0, max: 0, bytes: 0 } },
    netIn: 100, netOut: 120, netInBytes: 9000, netOutBytes: 7000, reactMeasured: false, reactTop: [], renders: { App: 9000 },
  });

  it('CSV com todas as colunas e uma linha por amostra; crescimento e o que subiu', () => {
    const s = [sample({ t: 10, heapMB: 70 }), sample({ t: 20, heapMB: 120, gpuMs: 20.6 })];
    const csv = historyCsv(s).split('\n');
    expect(csv[0].split(',').length).toBe(HISTORY_COLUMNS.length);
    expect(csv.length).toBe(3);
    expect(csv[1]).toContain(',-,'); // GPU indisponível
    const r = buildHistoryReport(s, null, totals());
    expect(r).toContain('2 amostras, 15 min');
    expect(r).toContain('heapMB 70→120');
    expect(r).toContain('SUBIU (≥20%): heapMB');
    expect(r).toContain('Long tasks: 4 (300 ms) — self 300 ms/4x');
    expect(r).toContain('LoAF não suportado');
    expect(r).toContain('states 100x 12.0 ms');
    expect(r).not.toContain('fx 0x');
    expect(r).toContain('renders App 9000');
  });

  it('sem amostra ainda, diz quando sai a primeira', () => {
    expect(buildHistoryReport([], null, totals())).toContain('ainda sem amostra');
  });
});

describe('offLoop: contadores de rede e janela', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it('soma por tipo na janela e no total; takeWindow zera só a janela', async () => {
    const o = await import('../src/debug/offLoop');
    expect(o.netKind('terrain')).toBe('terrain');
    expect(o.netKind('???')).toBe('outro');
    expect(o.dataBytes('abcd')).toBe(4);
    expect(o.dataBytes(new Uint8Array(10))).toBe(10);
    o.noteNetIn('states', 100, 0.5);
    o.noteNetIn('states', 100, 1.5);
    o.noteNetIn('terrain', 2000, 8);
    o.noteNetOut(50);
    o.onReactRender('OceanUI', 'update', 2);
    o.countRender('App');
    const w = o.takeWindow();
    expect(w.msgIn).toBe(3);
    expect(w.bytesIn).toBe(2200);
    expect(w.msgOut).toBe(1);
    expect(w.wsMs).toBeCloseTo(10);
    expect(w.wsMax).toBe(8);
    expect(w.kinds.states).toEqual({ n: 2, ms: 2, max: 1.5, bytes: 200 });
    expect(w.reactCommits).toBe(1);
    expect(w.reactTop[0].key).toBe('OceanUI');
    expect(w.renders.App).toBe(1);
    const w2 = o.takeWindow();
    expect(w2.msgIn).toBe(0);
    expect(w2.kinds.states.n).toBe(0);
    expect(w2.renders.App).toBe(0);
    expect(o.netStats.totalIn).toBe(3);
    expect(o.netStats.totalKinds.terrain.ms).toBe(8);
  });
});

describe('perfHistory: amostra a cada 10 s', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it('junta os quadros da janela e lê cena, efeitos e rede na hora da amostra', async () => {
    const h = await import('../src/debug/perfHistory');
    const o = await import('../src/debug/offLoop');
    const { gpuTimer } = await import('../src/debug/gpuTimer');
    const scene = new THREE.Scene();
    scene.add(new THREE.Object3D(), new THREE.Object3D());
    const renderer = { info: { render: { calls: 9, triangles: 99 }, memory: { geometries: 3, textures: 2 }, programs: [{}] } } as unknown as THREE.WebGLRenderer;
    h.setHistorySource({ renderer: () => renderer, scene: () => scene, effects: () => ({ ripples: 1, splashes: 2, sparks: 3, balls: 4, smoke: 5, fish: 6, parts: 7 }) });
    o.netStats.remote = 4;
    let t = 1000;
    h.historyFrame(t, 16, 0, 0, null); // primeiro quadro só marca o início
    let samples = 0;
    h.subscribeHistory(() => samples++);
    for (let i = 0; i < 601; i++) {
      t += 1000 / 60;
      if (i === 300) o.noteNetIn('states', 1024, 1);
      h.historyFrame(t, i === 100 ? 140 : 16.7, 3, 5, i === 100 ? 120 : 8);
    }
    expect(samples).toBe(1);
    expect(gpuTimer.enabled).toBe(false); // painel fechado: nenhuma consulta de GPU
    const s = h.getHistory()[0];
    expect(s.t).toBe(10);
    expect(s.fps).toBeCloseTo(60, 0);
    expect(s.worstMs).toBe(140);
    expect(s.updMs).toBe(3);
    expect(s.gapN).toBe(1);
    expect(s.outMs).toBeGreaterThan(8);
    expect(s.objs).toBe(3);
    expect(s.calls).toBe(9);
    expect(s.progs).toBe(1);
    expect(s.sparks).toBe(3);
    expect(s.parts).toBe(7);
    expect(s.remote).toBe(4);
    expect(s.msgIn).toBeCloseTo(0.1, 2);
    expect(s.kbIn).toBeCloseTo(0.1, 2);
    expect(s.gpuMs).toBeNull();
    expect(h.lastWindow?.kinds.states.n).toBe(1);
  });
});

describe('relatório: crescimento sem ruído', () => {
  it('com bastante histórico ignora as 2 primeiras amostras (carregamento) como base', () => {
    const rows = [sample({ heapMB: 300 }), sample({ heapMB: 250 }), sample({ heapMB: 100 }), sample({ heapMB: 100 }), sample({ heapMB: 100 }), sample({ heapMB: 105 })];
    const heap = computeGrowth(rows).find((g) => g.key === 'heapMB')!;
    expect(heap.first).toBe(100);
    expect(heap.delta).toBe(5);
  });
  it('de zero a uma peça não é crescimento suspeito; de zero a muitas é', () => {
    expect(isSuspiciousGrowth({ key: 'ripples', first: 0, last: 1, delta: 1, pct: null })).toBe(false);
    expect(isSuspiciousGrowth({ key: 'ripples', first: 0, last: 9, delta: 9, pct: null })).toBe(true);
  });
  it('o endereço da página some dos nomes de script', () => {
    expect(shortKey('FrameRequestCallback @https://x.claudeusercontent.com/_f/1/ e')).toBe('FrameRequestCallback @ e');
    expect(shortKey('self')).toBe('self');
  });
});
