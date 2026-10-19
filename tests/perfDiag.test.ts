import { describe, expect, it } from 'vitest';
import {
  buildDiagReport,
  fpsCapLimiting,
  LONG_FRAME_MS,
  resolutionRatio,
  resOverride,
  setResolutionOverride,
  StallTracker,
  type DiagReportInput,
} from '../src/debug/perfDiag';

describe('resolução de teste', () => {
  it('as porcentagens são da resolução CSS e "nativa" é o devicePixelRatio', () => {
    expect(resolutionRatio('25', 3)).toBe(0.25);
    expect(resolutionRatio('50', 3)).toBe(0.5);
    expect(resolutionRatio('75', 3)).toBe(0.75);
    expect(resolutionRatio('100', 3)).toBe(1);
    expect(resolutionRatio('nativa', 3.5)).toBe(3.5);
    expect(resolutionRatio('nativa', 0)).toBe(1);
  });

  it('a troca fica pendente para o próximo quadro e nulo volta aos Ajustes', () => {
    setResolutionOverride('50', 2);
    expect(resOverride).toEqual({ ratio: 0.5, choice: '50', dirty: true });
    resOverride.dirty = false;
    setResolutionOverride(null, 2);
    expect(resOverride).toEqual({ ratio: null, choice: null, dirty: true });
  });
});

describe('teto de FPS', () => {
  it('limita só quando há teto e o FPS encosta nele', () => {
    expect(fpsCapLimiting(0, 144)).toBe(false);
    expect(fpsCapLimiting(60, 59)).toBe(true);
    expect(fpsCapLimiting(60, 40)).toBe(false);
    expect(fpsCapLimiting(30, 30)).toBe(true);
  });
});

describe('StallTracker', () => {
  it('o primeiro quadro só registra os programas; depois conta cada aumento e os quadros longos', () => {
    const t = new StallTracker();
    expect(t.observe(10, 16)).toEqual({ compiled: 0, long: false });
    expect(t.observe(10, 16)).toEqual({ compiled: 0, long: false });
    expect(t.observe(13, 180)).toEqual({ compiled: 3, long: true });
    expect(t.observe(13, LONG_FRAME_MS + 1)).toEqual({ compiled: 0, long: true });
    expect(t.observe(12, 16).compiled).toBe(0); // programa descartado não conta
    expect(t.observe(14, 40).compiled).toBe(2);
    expect(t).toMatchObject({ programs: 14, compileFrames: 2, newPrograms: 5, compileMs: 220, compileWorstMs: 180, longFrames: 2 });
    t.reset();
    expect(t).toMatchObject({ programs: 14, compileFrames: 0, longFrames: 0, longMs: 0 });
  });
});

describe('buildDiagReport', () => {
  const base = (): DiagReportInput => ({
    when: '2026-01-01T00:00:00Z',
    fps: 36,
    avgMs: 27.7,
    updMs: 4,
    renMs: 3,
    calls: 171,
    triangles: 205000,
    programs: 40,
    device: { vendor: 'ARM', renderer: 'Mali-G76', unmasked: true, webgl: 'WebGL 2 (x)', maxTexture: 8192, dpr: 3.5, userAgent: 'UA' },
    canvasCss: [800, 380],
    buffer: [1200, 570],
    pixelRatio: 1.5,
    resChoice: null,
    cloudScale: 0.5,
    settings: { preset: 'ultra', ondas: 3 },
    maxFps: 0,
    flags: { ocean: true, sky: false },
    gpu: { cloud: 8, main: 18.5, total: 26.5 },
    gpuNote: '',
    stalls: new StallTracker(),
    systems: [['Render', 3.21, 9.5]],
    events: ['# marca em t=12 s ocean=OFF', '# marca em t=30 s travada: 2 quadros >100 ms (pior 180 ms)'],
  });

  it('junta aparelho, ajustes, chaves, GPU, travadas, sistemas e eventos num bloco só, sem CSV nem log', () => {
    const r = buildDiagReport(base());
    expect(r).toContain('FPS 36');
    expect(r).toContain('GPU: Mali-G76 | fabricante: ARM');
    expect(r).toContain('buffer 1200x570 px');
    expect(r).toContain('(dos Ajustes)');
    expect(r).toContain('preset=ultra | ondas=3');
    expect(r).toContain('Teto de FPS: sem limite');
    expect(r).toContain('Desligadas: sky');
    expect(r).toContain('GPU total 26.5 ms | nuvens 8.0 ms | cena 18.5 ms');
    expect(r).toContain('Quadros > 100 ms: 0');
    expect(r).toContain('Render 3.21/9.50');
    expect(r).toContain('--- Eventos (marcas e travadas) ---');
    expect(r).toContain('# marca em t=12 s ocean=OFF');
    expect(r).not.toContain('CSV');
    expect(r).not.toContain('Log (10 s)');
    expect(r).not.toContain('texturas');
  });

  it('sem timer de GPU diz o motivo; teto encostado e resolução de teste aparecem', () => {
    const r = buildDiagReport({ ...base(), gpu: null, gpuNote: 'indisponível neste navegador', maxFps: 30, fps: 30, resChoice: '50', flags: { ocean: true } });
    expect(r).toContain('GPU: indisponível neste navegador');
    expect(r).toContain('Teto de FPS: 30 (LIMITANDO)');
    expect(r).toContain('(teste: 50%)');
    expect(r).toContain('Todas ligadas');
  });
});
