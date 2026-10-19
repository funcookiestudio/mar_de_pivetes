// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEBUG_FLAGS, setAllDebugFlags } from '../src/core/debugProfiler';
import { Audio } from '../src/core/audio';
import { playCannonSound } from '../src/combat/cannon/sfx';
import { fishManager } from '../src/world/fish';
import { entitiesSystem } from '../src/ocean/systems/entitiesSystem';
import type { SceneRuntime } from '../src/ocean/systems';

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
