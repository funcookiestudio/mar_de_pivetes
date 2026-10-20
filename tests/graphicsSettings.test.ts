// @vitest-environment happy-dom
import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import {
  applyPreset,
  DEFAULT_GRAPHICS_SETTINGS,
  GRAPHICS,
  RENDER_DISTANCE_MIN,
  resetGraphicsSettings,
  sanitizeGraphicsSettings,
  saveGraphicsSettings,
  type GraphicsSettings
} from '../src/core/graphicsSettings';
import { FrameLimiter } from '../src/core/frameLimiter';
import { applySunShadow } from '../src/ocean/light/sunShadow';
import { applyOceanGraphics, createOceanMesh } from '../src/ocean/sea/OceanMesh';
import { oceanFragmentShader } from '../src/ocean/shaders/oceanShader';
import { DayNightCycle } from '../src/ocean/light/DayNightCycle';
import { lensFlareSystem } from '../src/ocean/systems/light/lensFlareSystem';
import type { OceanUniforms } from '../src/ocean/types';
import type { SceneRuntime } from '../src/ocean/systems/types';
import { PIRATE_OUTPOST } from '../src/world/islands/landmarks';

const set = (patch: Partial<GraphicsSettings>) => saveGraphicsSettings({ ...GRAPHICS, ...patch, preset: 'custom' });

afterEach(() => resetGraphicsSettings());

describe('core/graphicsSettings', () => {
  it('lê ajustes antigos: campos que saíram são ignorados e valores fora da faixa são presos', () => {
    const g = sanitizeGraphicsSettings({
      ...({ contactShadows: true, fogEnabled: true, fogDensity: 0.1 } as object),
      renderDistance: 2000,
      shadowQuality: 'xyz'
    } as unknown as Partial<GraphicsSettings>);
    expect('contactShadows' in g || 'fogEnabled' in g || 'fogDensity' in g).toBe(false);
    expect(g.renderDistance).toBe(1500);
    expect(g.shadowQuality).toBe(DEFAULT_GRAPHICS_SETTINGS.shadowQuality);
  });

  it('a distância mínima ainda mostra as ilhas em volta da Ilha Pirata', () => {
    // A barra começa em 300 m (o aviso na UI fala em 400 m): da vaga de partida se vê a própria ilha pirata
    expect(RENDER_DISTANCE_MIN).toBeLessThan(400);
  });

  it('os presets têm todos os campos e ficam mais leves do ultra ao baixo', () => {
    const keys = Object.keys(DEFAULT_GRAPHICS_SETTINGS).sort();
    const order = ['low', 'medium', 'high', 'ultra'] as const;
    const got = order.map((p) => ({ ...applyPreset(p) }));
    for (const g of got) expect(Object.keys(g).sort()).toEqual(keys);
    for (let i = 1; i < got.length; i++) {
      expect(got[i].renderDistance).toBeGreaterThanOrEqual(got[i - 1].renderDistance);
      expect(got[i].shadowDistance).toBeGreaterThanOrEqual(got[i - 1].shadowDistance);
    }
    expect(got[0]).toMatchObject({ shadowQuality: 'low', maxFps: 30, reflection: 'off' });
  });
});

describe('ajustes de gráficos mudam a cena', () => {
  it('distância de renderização: construções somem além da distância escolhida, vegetação segue junto', async () => {
    const { IslandProps } = await import('../src/world/islands/islandProps');
    const props = new IslandProps();
    const pirate = props.group.getObjectByName('pirate_details')!.parent!;
    const veg = props.islands[0].vegetation;
    set({ renderDistance: 1000 });
    props.update(PIRATE_OUTPOST.x, PIRATE_OUTPOST.z + 900, 0);
    expect(pirate.visible).toBe(true);
    set({ renderDistance: 500 });
    props.update(PIRATE_OUTPOST.x, PIRATE_OUTPOST.z + 600, 0);
    expect(pirate.visible).toBe(false);
    props.update(PIRATE_OUTPOST.x, PIRATE_OUTPOST.z + 250, 0);
    expect(veg.visible).toBe(false); // 500 m → vegetação até ~215 m
    set({ renderDistance: 1500 });
    props.update(PIRATE_OUTPOST.x, PIRATE_OUTPOST.z + 250, 0);
    expect(veg.visible).toBe(true);
    props.dispose();
  });

  it('distância de renderização: a neblina do dia/noite fica mais rala de longe e igual no padrão', () => {
    const u = { uSunD: { value: new THREE.Vector3() }, uMoonD: { value: new THREE.Vector3() } } as unknown as OceanUniforms;
    for (const k of ['uTop', 'uHor', 'uSunC', 'uDeep', 'uShal', 'uMoonC', 'uMoonDiskC']) u[k] = { value: new THREE.Color() };
    for (const k of ['uLit', 'uNight', 'uMoonPhase', 'uGreenFlash', 'uMoonScale']) u[k] = { value: 0 };
    const sun = new THREE.DirectionalLight();
    const fog = new THREE.FogExp2(0xffffff, 0);
    const dn = new DayNightCycle(u, { sun, moon: new THREE.DirectionalLight(), hemi: new THREE.HemisphereLight(), fog }, 12);
    const base = fog.density;
    expect(base).toBeCloseTo(0.0043, 4);
    dn.fogScale = 650 / 1300;
    dn.setTime(12);
    expect(fog.density).toBeCloseTo(base / 2, 6);
  });

  it('qualidade das sombras troca o tamanho do mapa e descarta o antigo', () => {
    const sun = new THREE.DirectionalLight();
    applySunShadow(sun, { ...GRAPHICS, shadowQuality: 'medium' });
    expect(sun.shadow.mapSize.x).toBe(1024);
    let disposed = false;
    sun.shadow.map = { dispose: () => (disposed = true) } as unknown as THREE.WebGLRenderTarget;
    applySunShadow(sun, { ...GRAPHICS, shadowQuality: 'ultra' });
    expect(sun.shadow.mapSize.x).toBe(4096);
    expect(disposed).toBe(true);
    expect(sun.shadow.map).toBe(null);
    applySunShadow(sun, { ...GRAPHICS, shadowQuality: 'high' });
    expect(sun.shadow.mapSize.x).toBe(2048);
  });

  it('distância das sombras muda o alcance da câmera de sombra; suavidade muda o raio', () => {
    const sun = new THREE.DirectionalLight();
    applySunShadow(sun, { ...GRAPHICS, shadowDistance: 30, shadowSoftness: 0 });
    const cam = sun.shadow.camera;
    expect([cam.left, cam.right, cam.top, cam.bottom]).toEqual([-30, 30, 30, -30]);
    const p30 = cam.projectionMatrix.elements[0];
    const r0 = sun.shadow.radius;
    applySunShadow(sun, { ...GRAPHICS, shadowDistance: 150, shadowSoftness: 1 });
    expect(cam.right).toBe(150);
    expect(cam.projectionMatrix.elements[0]).toBeCloseTo(p30 / 5, 8);
    expect(sun.shadow.radius).toBeGreaterThan(r0);
  });

  it('lens flare desligado fica escondido (não volta a aparecer)', () => {
    let updates = 0;
    const group = new THREE.Group();
    const rt = {
      lensFlare: { group, update: () => { updates++; group.visible = true; } },
      uniforms: { uSunD: { value: null }, uSunC: { value: null } }
    } as unknown as SceneRuntime;
    set({ lensFlare: false });
    lensFlareSystem.update(rt, { dt: 0.016, vwx: 0, vwz: 0, wang: 0 });
    expect(group.visible).toBe(false);
    expect(updates).toBe(0);
    set({ lensFlare: true });
    lensFlareSystem.update(rt, { dt: 0.016, vwx: 0, vwz: 0, wang: 0 });
    expect(updates).toBe(1);
  });

  it('qualidade das ondas recria a malha do mar com outra densidade; reflexo liga/desliga no shader', () => {
    const u = { uWa: { value: [] }, uWb: { value: [] }, uWn: { value: 6 }, uRefl: { value: 1 }, uCellS: { value: 1 }, uPer: { value: 1 } } as unknown as OceanUniforms;
    const mesh = createOceanMesh(u, 2);
    const mid = mesh.geometry.attributes.position.count;
    const old = mesh.geometry;
    applyOceanGraphics(mesh, u, { waveQuality: 1, oceanSegments: 0, reflection: 'sky' });
    expect(mesh.geometry).not.toBe(old);
    expect(mesh.geometry.attributes.position.count).toBeLessThan(mid);
    applyOceanGraphics(mesh, u, { waveQuality: 3, oceanSegments: 0, reflection: 'off' });
    expect(mesh.geometry.attributes.position.count).toBeGreaterThan(mid);
    expect(u.uRefl.value).toBe(0);
    const same = mesh.geometry;
    applyOceanGraphics(mesh, u, { waveQuality: 3, oceanSegments: 0, reflection: 'sky' });
    expect(mesh.geometry).toBe(same);
    expect(u.uRefl.value).toBe(1);
    expect(oceanFragmentShader).toContain('uniform float uRefl');
  });

  it('FPS máximo pula quadros (relógio falso numa tela de 120 Hz)', () => {
    const count = (max: number) => {
      const lim = new FrameLimiter(max);
      let n = 0;
      for (let i = 0; i < 120; i++) if (lim.shouldRender(i * (1000 / 120))) n++;
      return n;
    };
    expect(count(0)).toBe(120);
    expect(count(60)).toBe(60);
    expect(count(30)).toBe(30);
    // Tela de 60 Hz com teto de 60: nenhum quadro perdido, mesmo com o rAF oscilando
    const lim = new FrameLimiter(60);
    let n = 0;
    for (let i = 0; i < 60; i++) if (lim.shouldRender(i * 16.667 + (i % 2 ? 0.8 : -0.8))) n++;
    expect(n).toBe(60);
  });
});

describe('triângulos do mar à mão', () => {
  it('0 = automático pela qualidade; valor à mão manda, no passo de 8 e dentro da faixa', async () => {
    const m = await import('../src/core/graphicsSettings');
    expect(m.oceanSegmentsFor(2, 0)).toBe(160);
    expect(m.oceanSegmentsFor(2, 96)).toBe(96);
    expect(m.sanitizeOceanSegments(0)).toBe(0);
    expect(m.sanitizeOceanSegments(-5)).toBe(0);
    expect(m.sanitizeOceanSegments('x')).toBe(0);
    expect(m.sanitizeOceanSegments(10)).toBe(m.OCEAN_SEGMENTS_MIN);
    expect(m.sanitizeOceanSegments(999)).toBe(m.OCEAN_SEGMENTS_MAX);
    expect(m.sanitizeOceanSegments(101)).toBe(104);
    expect(m.oceanTriangles(160)).toBe(51200);
  });
  it('mudar o valor recria a malha com outra contagem de vértices e "automático" volta ao da qualidade', async () => {
    const { createOceanMesh, applyOceanGraphics } = await import('../src/ocean/sea/OceanMesh');
    const u = { uWa: { value: [] }, uWb: { value: [] }, uWn: { value: 6 }, uRefl: { value: 1 }, uCellS: { value: 1 }, uPer: { value: 1 } } as never;
    const mesh = createOceanMesh(u, 2);
    const base = mesh.geometry.attributes.position.count;
    applyOceanGraphics(mesh, u, { waveQuality: 2, oceanSegments: 64, reflection: 'sky' });
    expect(mesh.geometry.attributes.position.count).toBeLessThan(base);
    applyOceanGraphics(mesh, u, { waveQuality: 2, oceanSegments: 0, reflection: 'sky' });
    expect(mesh.geometry.attributes.position.count).toBe(base);
  });
});
