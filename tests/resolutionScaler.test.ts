import { describe, expect, it } from 'vitest';
import { ResolutionScaler, SCALER, buildLevels } from '../src/ocean/resolutionScaler';

/** Gerador pseudoaleatório determinístico (mulberry32). */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const gauss = (r: () => number) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());

const VSYNC_MS = 1000 / 60;
/** Tempo do quadro: CPU + GPU·r², com ruído e engasgos ocasionais, quantizado ao vsync de 60 Hz (como num celular). */
function frameMs(cpu: number, gpu: number, ratio: number, r: () => number, sigma: number, pHitch: number): number {
  let ms = (cpu + gpu * ratio * ratio) * (1 + sigma * gauss(r));
  if (r() < pHitch) ms *= 1.6;
  return Math.max(VSYNC_MS, Math.ceil(ms / VSYNC_MS) * VSYNC_MS);
}

/** Roda o controlador novo por `secs` segundos simulados; devolve os instantes e as resoluções das trocas. */
function runScaler(sc: ResolutionScaler, secs: number, ms: (ratio: number, t: number) => number) {
  let t = 0;
  const changes: { t: number; ratio: number }[] = [];
  while (t < secs) {
    const frame = ms(sc.ratio, t);
    t += frame / 1000;
    const next = sc.sample(frame / 1000);
    if (next !== null) changes.push({ t, ratio: next });
  }
  return changes;
}

/** A regra ANTIGA do jogo, só como referência: fps medido por segundo, -0,15 se <45, +0,1 após 4 s ≥56. */
function runLegacy(cap: number, secs: number, ms: (ratio: number) => number): number[] {
  let ratio = cap, acc = 0, n = 0, good = 0, t = 0;
  const changes: number[] = [];
  while (t < secs) {
    const frame = ms(ratio);
    t += frame / 1000;
    acc += Math.min(frame / 1000, 0.05);
    n++;
    if (acc >= 1) {
      const fps = n / acc;
      acc = 0;
      n = 0;
      if (fps < 45 && ratio > 0.75) {
        good = 0;
        ratio = Math.max(0.75, ratio - 0.15);
        changes.push(t);
      } else if (fps >= 56) {
        good++;
        if (good >= 4 && ratio < cap) {
          good = 0;
          ratio = Math.min(cap, ratio + 0.1);
          changes.push(t);
        }
      } else good = 0;
    }
  }
  return changes;
}

const perMinuteAfter = (times: number[], from: number, total: number) => times.filter((x) => x > from).length / ((total - from) / 60);

describe('buildLevels', () => {
  it('usa passos fixos até o teto e termina no próprio teto', () => {
    expect(buildLevels(1.5)).toEqual([0.75, 1, 1.25, 1.5]);
    expect(buildLevels(2)).toEqual([0.75, 1, 1.25, 1.5, 1.75, 2]);
    expect(buildLevels(1.8)).toEqual([0.75, 1, 1.25, 1.5, 1.75, 1.8]);
    expect(buildLevels(1)).toEqual([0.75, 1]);
  });

  it('nunca desce do mínimo', () => {
    expect(buildLevels(0.5)).toEqual([0.75]);
  });
});

describe('ResolutionScaler: comportamento básico', () => {
  it('começa no ponto de partida (ou no teto) e expõe o teto', () => {
    expect(new ResolutionScaler({ cap: 1.5 }).ratio).toBe(1.5);
    const s = new ResolutionScaler({ cap: 1.5, start: 1.0 });
    expect(s.ratio).toBe(1);
    expect(s.cap).toBe(1.5);
  });

  it('com FPS sobrando sobe um nível de cada vez, devagar, até o teto, e para', () => {
    const sc = new ResolutionScaler({ cap: 1.5, start: 1.0 });
    const changes = runScaler(sc, 300, () => VSYNC_MS); // 60 fps firmes
    expect(changes.map((c) => c.ratio)).toEqual([1.25, 1.5]);
    expect(changes[0].t).toBeGreaterThanOrEqual(SCALER.raiseHoldSec);
    expect(changes[1].t - changes[0].t).toBeGreaterThanOrEqual(SCALER.cooldownSec);
    expect(sc.ratio).toBe(1.5);
  });

  it('com FPS baixo desce um nível de cada vez, com espaço entre as trocas, até o mínimo, e para', () => {
    const sc = new ResolutionScaler({ cap: 1.5 });
    // gargalo de GPU: cada nível abaixo realmente deixa o quadro mais rápido, mas segue abaixo de 48 FPS
    const changes = runScaler(sc, 120, (r) => 22 + 8 * r * r);
    expect(changes.map((c) => c.ratio)).toEqual([1.25, 1, 0.75]);
    for (let i = 1; i < changes.length; i++) expect(changes[i].t - changes[i - 1].t).toBeGreaterThanOrEqual(SCALER.cooldownSec);
    expect(sc.ratio).toBe(0.75);
  });

  it('gargalo de CPU: baixar a resolução não ajuda, então volta ao nível anterior e não insiste', () => {
    const sc = new ResolutionScaler({ cap: 1.5, start: 1 });
    const cpuBound = () => 1000 / 30; // o quadro leva 33 ms com qualquer resolução
    const first = runScaler(sc, 50, cpuBound);
    expect(first.map((c) => c.ratio)).toEqual([0.75, 1]); // desceu, mediu, não melhorou, voltou
    expect(sc.ratio).toBe(1);
    // dentro do tempo de espera não tenta de novo
    expect(runScaler(sc, 15, cpuBound)).toEqual([]);
  });

  it('gargalo de CPU: as novas tentativas de descer ficam cada vez mais raras', () => {
    const sc = new ResolutionScaler({ cap: 1.5, start: 1 });
    const changes = runScaler(sc, 600, () => 1000 / 30);
    // 600 s de FPS ruim imutável: no máximo ~5 tentativas (2 trocas cada), antes eram ~60 trocas por oscilação
    expect(changes.length).toBeLessThanOrEqual(10);
    expect(changes.length).toBeGreaterThanOrEqual(2);
    expect(sc.ratio).toBe(1);
  });

  it('se a descida ajuda só um pouco mas ajuda, continua descendo', () => {
    const sc = new ResolutionScaler({ cap: 1.5 });
    const changes = runScaler(sc, 60, (r) => 25 + 20 * r * r);
    expect(changes[0].ratio).toBe(1.25);
    expect(changes.some((c) => c.ratio < 1.25)).toBe(true);
  });

  it('setCap esquece o piso e a espera de uma descida sem ganho', () => {
    const sc = new ResolutionScaler({ cap: 1.5, start: 1 });
    runScaler(sc, 50, () => 1000 / 30);
    expect(sc.setCap(1.5)).toBe(1.5);
    expect(runScaler(sc, 20, () => 1000 / 30)[0]?.ratio).toBe(1.25);
  });

  it('na faixa morta (entre os limites) não troca nunca', () => {
    const sc = new ResolutionScaler({ cap: 1.5, start: 1.25 });
    expect(runScaler(sc, 300, () => 1000 / 52)).toEqual([]);
  });

  it('um engasgo isolado não derruba a resolução', () => {
    const sc = new ResolutionScaler({ cap: 1.5, start: 1.25 });
    let t = 0;
    const out: number[] = [];
    while (t < 60) {
      const frame = Math.abs(t - 20) < 0.02 ? 250 : VSYNC_MS; // um quadro de 250 ms aos 20 s
      t += frame / 1000;
      const n = sc.sample(frame / 1000);
      if (n !== null) out.push(n);
    }
    expect(out.filter((r) => r < 1.25)).toEqual([]);
  });

  it('quadro enorme (aba em segundo plano) não conta e zera a medição', () => {
    const sc = new ResolutionScaler({ cap: 1.5 });
    for (let i = 0; i < 60; i++) expect(sc.sample(1 / 30)).toBeNull(); // 2 s a 30 fps: janela ainda curta, quase decidindo
    expect(sc.sample(5)).toBeNull(); // aba voltou depois de 5 s
    // Depois da volta, 4 s a 60 fps. Se os quadros lentos de antes ainda contassem, a média ficaria abaixo de 48 e desceria.
    for (let i = 0; i < 240; i++) expect(sc.sample(VSYNC_MS / 1000)).toBeNull();
    expect(sc.ratio).toBe(1.5);
  });

  it('depois de uma troca, os quadros do engasgo da realocação são ignorados', () => {
    const sc = new ResolutionScaler({ cap: 1.5 });
    let t = 0;
    let first: number | null = null;
    while (first === null && t < 30) {
      t += 1 / 30;
      first = sc.sample(1 / 30);
    }
    expect(first).toBe(1.25);
    for (let i = 0; i < 3; i++) expect(sc.sample(0.3)).toBeNull(); // realocação: 3 quadros de 300 ms
    const after: number[] = [];
    for (let i = 0; i < 600; i++) {
      const n = sc.sample(VSYNC_MS / 1000); // e logo volta aos 60 fps
      if (n !== null) after.push(n);
    }
    expect(after.filter((r) => r < 1.25)).toEqual([]);
  });
});

describe('ResolutionScaler: escolha do jogador (teto)', () => {
  it('setCap vira o novo teto e o ponto de partida, devolvendo a resolução a aplicar', () => {
    const sc = new ResolutionScaler({ cap: 1.5, start: 1.0 });
    expect(sc.setCap(0.75)).toBe(0.75);
    expect(sc.ratio).toBe(0.75);
    expect(sc.setCap(1.25)).toBe(1.25);
    expect(sc.cap).toBe(1.25);
    expect(runScaler(sc, 120, () => VSYNC_MS)).toEqual([]); // já está no teto: nada a subir
  });

  it('nunca passa do teto escolhido', () => {
    const sc = new ResolutionScaler({ cap: 1.0, start: 0.75 });
    const changes = runScaler(sc, 600, () => VSYNC_MS);
    expect(Math.max(...changes.map((c) => c.ratio))).toBe(1);
  });
});

describe('ResolutionScaler: não oscila', () => {
  it('se subir derruba o FPS, as próximas tentativas de subir esperam cada vez mais', () => {
    // Até 1,0 roda a 60 fps; de 1,25 para cima, a 30 fps.
    const ms = (ratio: number) => (ratio <= 1.0 ? VSYNC_MS : 2 * VSYNC_MS);
    const sc = new ResolutionScaler({ cap: 1.5, start: 1.0 });
    const changes = runScaler(sc, 600, ms);
    const raises = changes.filter((c, i) => c.ratio > (i === 0 ? 1 : changes[i - 1].ratio));
    expect(raises.length).toBeGreaterThanOrEqual(3);
    const gaps = raises.slice(1).map((r, i) => r.t - raises[i].t);
    expect(gaps[1]).toBeGreaterThan(gaps[0]); // no começo, cada espera é maior que a anterior
    for (let i = 1; i < gaps.length; i++) expect(gaps[i]).toBeGreaterThanOrEqual(gaps[i - 1] - 0.5); // e nunca diminui (chega a um teto)
    // Medido: 8 trocas em 10 min (4 tentativas). A regra antiga fazia 216 no mesmo cenário (uma a cada 2,8 s).
    expect(changes.length).toBeLessThanOrEqual(10);
  });

  it('no pior ponto da regra antiga, o controlador novo quase não troca (e a antiga trocava a cada poucos segundos)', () => {
    const runs = 40, secs = 600, from = 60;
    let legacyPerMin = 0, modernPerMin = 0;
    for (let seed = 1; seed <= runs; seed++) {
      const rl = rng(seed);
      legacyPerMin += perMinuteAfter(runLegacy(1.5, secs, (r) => frameMs(6, 14, r, rl, 0.1, 0.03)), from, secs);
      const rm = rng(seed);
      const sc = new ResolutionScaler({ cap: 1.5, start: 1.0 });
      modernPerMin += perMinuteAfter(runScaler(sc, secs, (r) => frameMs(6, 14, r, rm, 0.1, 0.03)).map((c) => c.t), from, secs);
    }
    legacyPerMin /= runs;
    modernPerMin /= runs;
    expect(legacyPerMin).toBeGreaterThan(5); // referência: a regra antiga trocava ~9 vezes por minuto aqui
    expect(modernPerMin).toBeLessThan(0.5);
  });

  it('em toda a grade de aparelhos simulados, o controlador novo troca pouco (média e p95 por minuto)', () => {
    // Medido nesta grade: pior média 0,29/min e pior p95 0,89/min.
    const runs = 12, secs = 600, from = 60;
    for (const cpu of [6, 8, 10]) {
      for (const gpu of [4, 6, 8, 10, 12, 14, 16, 20]) {
        const per: number[] = [];
        for (let seed = 1; seed <= runs; seed++) {
          const r = rng(seed * 7919 + cpu * 31 + gpu);
          const sc = new ResolutionScaler({ cap: 1.5, start: 1.0 });
          per.push(perMinuteAfter(runScaler(sc, secs, (ratio) => frameMs(cpu, gpu, ratio, r, 0.1, 0.03)).map((c) => c.t), from, secs));
        }
        per.sort((a, b) => a - b);
        const mean = per.reduce((a, b) => a + b, 0) / per.length;
        expect(mean, `cpu ${cpu} gpu ${gpu}`).toBeLessThan(0.5);
        expect(per[Math.floor(per.length * 0.95)], `p95 cpu ${cpu} gpu ${gpu}`).toBeLessThanOrEqual(1.2);
      }
    }
  }, 30000);
});
