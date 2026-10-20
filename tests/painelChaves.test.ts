// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEBUG_FLAGS, setAllDebugFlags } from '../src/core/debugProfiler';
import { Audio } from '../src/core/audio';
import { playCannonSound } from '../src/combat/cannon/sfx';
import { fishManager } from '../src/world/fish';
import { entitiesSystem } from '../src/ocean/systems/world/entitiesSystem';
import type { SceneRuntime } from '../src/ocean/systems';

vi.mock('../src/ocean/sea/OceanMesh', () => ({ syncWaveUniforms: () => {} }));

afterEach(() => {
  setAllDebugFlags(true);
  vi.unstubAllGlobals();
});

describe('painel de FPS: chaves que de fato desligam', () => {
  it('"Fundo do mar" existe e começa ligada', () => {
    expect(DEBUG_FLAGS.seabed).toBe(true);
  });

  it('"Áudio" desligada: nenhum efeito, passo, canhão nem carretel cria som', () => {
    let made = 0;
    vi.stubGlobal('AudioContext', class { constructor() { made++; } } as unknown as typeof AudioContext);
    DEBUG_FLAGS.audio = false;
    Audio.play('plop');
    Audio.footstep('sand');
    Audio.reelStart();
    playCannonSound('boom');
    expect(made).toBe(0);
  });

  it('"Peixes" desligada: o grupo dos peixes some da cena (não fica parado desenhado) e volta ao religar', () => {
    const rt = { cameraWorldPos: { x: 0, z: 0 } } as unknown as SceneRuntime;
    const frame = { dt: 0.016 } as never;
    DEBUG_FLAGS.fish = false;
    entitiesSystem.update(rt, frame);
    expect(fishManager.container.visible).toBe(false);
    DEBUG_FLAGS.fish = true;
    entitiesSystem.update(rt, frame);
    expect(fishManager.container.visible).toBe(true);
  });
});

import { seaClockSystem } from '../src/ocean/systems/sea/seaClockSystem';
import { SEAS } from '../src/core/state';
import { setUserSea } from '../src/ocean/sea/seaControl';

describe('painel de FPS: ondas, vento e partículas', () => {
  it('as chaves novas existem e começam ligadas', () => {
    for (const k of ['waves', 'windFx', 'terrainFx', 'shipFx'] as const) expect(DEBUG_FLAGS[k]).toBe(true);
  });

  it('"Ondas" desligada: a altura do mar vai a zero na GPU e na física; religada, volta', () => {
    const uniforms = { uT: { value: 0 }, uH: { value: 1 }, uC: { value: 0.5 }, uOff: { value: 0 } };
    const rt = { uniforms } as unknown as SceneRuntime;
    setUserSea({ amp: 0.6, chop: 0.5 });
    DEBUG_FLAGS.waves = false;
    seaClockSystem.update(rt, { dt: 0.016 } as never);
    expect(uniforms.uH.value).toBe(0);
    expect(SEAS.amp).toBe(0);
    DEBUG_FLAGS.waves = true;
    seaClockSystem.update(rt, { dt: 0.016 } as never);
    expect(uniforms.uH.value).toBeGreaterThan(0.2);
  });
});

import { oceanVertexShader } from '../src/ocean/shaders/oceanShader';

describe('mar: sombra de nuvem só com as nuvens ligadas', () => {
  it('o vértice só calcula a sombra falsa quando uClouds > 0,5 (sem nuvens, vCl = 0)', () => {
    expect(oceanVertexShader).toContain('uniform float uClouds;');
    expect(oceanVertexShader).toMatch(/vCl = 0\.0;\s*if \(uClouds > 0\.5\) \{/);
  });
});
