// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { classifyDevice, mobilePresetVisible, type DeviceHints } from '../src/core/deviceClass';
import {
  applyPreset,
  DEFAULT_GRAPHICS_SETTINGS,
  defaultsForDevice,
  GRAPHICS,
  resetGraphicsSettings,
  resolveInitialSettings,
  sanitizeGraphicsSettings
} from '../src/core/graphicsSettings';
import {
  DYN_STEP,
  DynamicResolution,
  type DynResConfig
} from '../src/core/dynamicResolution';

const desktop: DeviceHints = { renderer: 'NVIDIA GeForce RTX 3060', userAgent: 'Mozilla/5.0 (X11; Linux x86_64) Chrome/120', coarsePointer: false, touch: false, screenMinSide: 1080 };

afterEach(() => resetGraphicsSettings());

describe('classifyDevice', () => {
  it('S10+ (Android Mobile, Mali) é celular', () => {
    expect(classifyDevice({ renderer: 'Mali-G76', userAgent: 'Mozilla/5.0 (Linux; Android 12; SM-G975F) Mobile Safari', coarsePointer: true, touch: true, screenMinSide: 411 })).toBe('mobile');
  });
  it('só a GPU Adreno/Mali/PowerVR já basta', () => {
    for (const renderer of ['Adreno (TM) 650', 'Mali-G78', 'PowerVR Rogue']) expect(classifyDevice({ ...desktop, renderer })).toBe('mobile');
  });
  it('toque + ponteiro grosso + tela pequena é celular; tela grande de toque não', () => {
    expect(classifyDevice({ ...desktop, coarsePointer: true, touch: true, screenMinSide: 800 })).toBe('mobile');
    expect(classifyDevice({ ...desktop, coarsePointer: true, touch: true, screenMinSide: 1440 })).toBe('desktop');
  });
  it('Intel e Apple GPU só contam com toque e tela pequena', () => {
    expect(classifyDevice({ ...desktop, renderer: 'Intel(R) UHD Graphics 620' })).toBe('desktop');
    expect(classifyDevice({ ...desktop, renderer: 'Apple GPU' })).toBe('desktop');
    expect(classifyDevice({ ...desktop, renderer: 'Apple GPU', touch: true, screenMinSide: 768 })).toBe('mobile');
  });
  it('desktop comum continua desktop', () => {
    expect(classifyDevice(desktop)).toBe('desktop');
  });
});

describe('padrões da primeira abertura', () => {
  it('celular: valores leves e preset auto-mobile', () => {
    const g = defaultsForDevice('mobile', 1.75);
    expect(g).toMatchObject({
      preset: 'auto-mobile', shadowQuality: 'medium', shadowDistance: 60, pixelRatio: 1, waveQuality: 2,
      antialias: true, renderDistance: 650, lensFlare: false, cloudsAndSky: false, islandDetail: 'medium',
      reflection: 'sky', maxFps: 45, dynamicResolution: true, dynamicResolutionTarget: 45
    });
  });
  it('a resolução nunca passa da tela do aparelho', () => {
    expect(defaultsForDevice('mobile', 0.75).pixelRatio).toBe(0.75);
  });
  it('desktop mantém o padrão de sempre', () => {
    expect(defaultsForDevice('desktop', 1)).toEqual(DEFAULT_GRAPHICS_SETTINGS);
  });
  it('sem nada salvo vale o padrão do aparelho; com algo salvo o salvo vence', () => {
    const mobile = defaultsForDevice('mobile', 2);
    expect(resolveInitialSettings(null, mobile).preset).toBe('auto-mobile');
    const saved = JSON.stringify({ ...DEFAULT_GRAPHICS_SETTINGS, preset: 'ultra', shadowQuality: 'ultra', antialias: true });
    const r = resolveInitialSettings(saved, mobile);
    expect(r.preset).toBe('ultra');
    expect(r.shadowQuality).toBe('ultra');
    expect(r.antialias).toBe(true);
  });
  it('ajustes salvos antes da resolução dinâmica abrem com ela desligada', () => {
    const g = sanitizeGraphicsSettings({ renderDistance: 500 });
    expect(g.dynamicResolution).toBe(false);
    expect(g.dynamicResolutionMin).toBe(0.6);
    expect(g.dynamicResolutionTarget).toBe(45);
  });
  it('limites da resolução dinâmica são presos', () => {
    const g = sanitizeGraphicsSettings({ dynamicResolutionMin: 0.1, dynamicResolutionTarget: 50 });
    expect(g.dynamicResolutionMin).toBe(0.5);
    expect(g.dynamicResolutionTarget).toBe(45);
  });
  it('botão Celular aplica o preset, liga a resolução dinâmica (alvo 45) e mantém o mínimo escolhido', () => {
    Object.assign(GRAPHICS, { dynamicResolution: false, dynamicResolutionMin: 0.7, dynamicResolutionTarget: 60 });
    applyPreset('mobile');
    expect(GRAPHICS.preset).toBe('mobile');
    expect(GRAPHICS.shadowQuality).toBe('medium');
    expect(GRAPHICS.antialias).toBe(true);
    expect(GRAPHICS.maxFps).toBe(45);
    expect(GRAPHICS.dynamicResolution).toBe(true);
    expect(GRAPHICS.dynamicResolutionTarget).toBe(45);
    expect(GRAPHICS.dynamicResolutionMin).toBe(0.7);
  });
  it('os outros presets preservam a escolha de resolução dinâmica', () => {
    Object.assign(GRAPHICS, { dynamicResolution: false, dynamicResolutionMin: 0.7, dynamicResolutionTarget: 60 });
    applyPreset('high');
    expect(GRAPHICS.dynamicResolution).toBe(false);
    expect(GRAPHICS.dynamicResolutionTarget).toBe(60);
  });
  it('o teto de 45 FPS é aceito ao carregar', () => {
    expect(sanitizeGraphicsSettings({ maxFps: 45 }).maxFps).toBe(45);
  });
});

describe('DynamicResolution', () => {
  const cfg = (p: Partial<DynResConfig> = {}): DynResConfig => ({ enabled: true, base: 1, minScale: 0.6, targetFps: 45, ...p });
  /** Alimenta `seconds` s de quadros fixos de `ms` ms; devolve o último valor. */
  const run = (d: DynamicResolution, ms: number, seconds: number, c = cfg()) => {
    let r = d.current;
    for (let t = 0; t < seconds * 1000; t += ms) r = d.update(ms, c);
    return r;
  };

  it('desligado devolve a base', () => {
    const d = new DynamicResolution();
    expect(run(d, 100, 5, cfg({ enabled: false, base: 1.25 }))).toBe(1.25);
  });
  it('baixa em passos sob carga, no máximo uma troca por segundo, e para no mínimo', () => {
    const d = new DynamicResolution();
    const seen: number[] = [];
    for (let t = 0; t < 3000; t += 50) seen.push(d.update(50, cfg())); // 20 FPS contra meta 45
    expect(new Set(seen).size).toBeLessThanOrEqual(4); // 1 + no máx. 3 trocas em 3 s
    expect(seen[seen.length - 1]).toBeCloseTo(1 - 3 * DYN_STEP, 5);
    expect(run(d, 50, 60)).toBe(0.6);
  });
  it('sobe só depois de ~3 s com folga, em passos, até a base', () => {
    const d = new DynamicResolution();
    run(d, 50, 60);
    expect(d.current).toBe(0.6);
    expect(run(d, 10, 2)).toBe(0.6); // 2 s de folga ainda não basta
    expect(run(d, 10, 1.5)).toBeCloseTo(0.65, 5);
    expect(run(d, 10, 120)).toBe(1);
  });
  it('faixa intermediária (entre 0,8x e 1,15x da meta) não mexe em nada', () => {
    const d = new DynamicResolution();
    run(d, 50, 3);
    const before = d.current;
    expect(run(d, 22, 30)).toBe(before); // 45 FPS = na meta
  });
  it('ignora pausas longas e quadros inválidos', () => {
    const d = new DynamicResolution();
    for (let i = 0; i < 20; i++) d.update(5000, cfg());
    d.update(NaN, cfg());
    d.update(0, cfg());
    expect(d.current).toBe(1);
  });
  it('pausa com o teste manual do painel e não perde o valor', () => {
    const d = new DynamicResolution();
    run(d, 50, 3);
    const before = d.current;
    expect(run(d, 50, 20, cfg({ paused: true }))).toBe(before);
  });
  it('base menor que o ratio atual prende dentro da faixa nova', () => {
    const d = new DynamicResolution();
    d.update(10, cfg({ base: 2 }));
    expect(d.update(10, cfg({ base: 1 }))).toBe(1);
    expect(d.update(10, cfg({ base: 1, minScale: 1 }))).toBe(1);
  });
  it('não oscila em regime estável com ruído', () => {
    const d = new DynamicResolution();
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    let changes = 0;
    let last = d.update(22, cfg());
    for (let i = 0; i < 20000; i++) {
      const r = d.update(22.2 * (0.85 + 0.3 * rnd()), cfg()); // ~45 FPS ± 15%
      if (r !== last) changes++;
      last = r;
    }
    expect(changes).toBe(0);
  });
  it('carga que passa devolve a resolução; carga que volta não gera troca rápida demais', () => {
    const d = new DynamicResolution();
    const times: number[] = [];
    let now = 0;
    let last = d.current;
    const phase = (ms: number, sec: number) => {
      for (let t = 0; t < sec * 1000; t += ms) {
        now += ms;
        const r = d.update(ms, cfg());
        if (r !== last) times.push(now);
        last = r;
      }
    };
    phase(40, 10); phase(8, 30); phase(40, 10); phase(8, 30);
    for (let i = 1; i < times.length; i++) expect(times[i] - times[i - 1]).toBeGreaterThanOrEqual(900);
    expect(d.current).toBeGreaterThan(0.6);
  });
});

describe('preset Celular só em aparelho mobile', () => {
  it('aparece em mobile, e no desktop só se já estiver em uso', () => {
    expect(mobilePresetVisible('mobile', 'high')).toBe(true);
    expect(mobilePresetVisible('desktop', 'high')).toBe(false);
    expect(mobilePresetVisible('desktop', 'mobile')).toBe(true);
    expect(mobilePresetVisible('desktop', 'auto-mobile')).toBe(true);
  });
  it('sem GPU lida, o user agent de celular ainda classifica como mobile', () => {
    const h = { renderer: '', userAgent: 'Mozilla/5.0 (Linux; Android 10; K) Chrome/155 Mobile Safari/537.36', coarsePointer: true, touch: true, screenMinSide: 411 };
    expect(classifyDevice(h)).toBe('mobile');
    expect(classifyDevice({ ...h, userAgent: 'Mozilla/5.0 (X11; Linux x86_64) Chrome/155', coarsePointer: false, touch: false, screenMinSide: 1080 })).toBe('desktop');
  });
});
