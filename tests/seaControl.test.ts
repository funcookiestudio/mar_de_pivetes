import { afterEach, describe, expect, it, vi } from 'vitest';
import { baseAmp, baseChop, seaControl, setRoomSea, setUserSea } from '../src/ocean/sea/seaControl';
import { seaClockSystem } from '../src/ocean/systems/sea/seaClockSystem';
import { SEAS } from '../src/core/state';
import { DEBUG_FLAGS } from '../src/core/debugProfiler';
import type { SceneRuntime } from '../src/ocean/systems';

vi.mock('../src/ocean/sea/OceanMesh', () => ({ syncWaveUniforms: () => {} }));

const rtOf = () => ({ uniforms: { uT: { value: 0 }, uH: { value: 9 }, uC: { value: 9 }, uOff: { value: 0 } } }) as unknown as SceneRuntime;
const tick = (rt: SceneRuntime) => seaClockSystem.update(rt, { dt: 0.016 } as never);

afterEach(() => {
  setUserSea({ amp: 1, chop: 0.85 });
  setRoomSea(null);
  DEBUG_FLAGS.waves = true;
});

describe('mar: um dono só para a altura e a agitação', () => {
  it('a escolha do jogador vale offline', () => {
    setUserSea({ amp: 0.4, chop: 0.5 });
    expect(baseAmp()).toBe(0.4);
    expect(baseChop()).toBe(0.5);
  });

  it('a sala manda enquanto está conectado e, ao sair, a escolha do jogador volta', () => {
    setUserSea({ amp: 0.4, chop: 0.5 });
    setRoomSea({ amp: 0.9, chop: 0.8 });
    expect(baseAmp()).toBe(0.9);
    expect(baseChop()).toBe(0.8);
    expect(seaControl.userAmp).toBe(0.4); // a escolha do jogador não é apagada
    setRoomSea(null);
    expect(baseAmp()).toBe(0.4);
    expect(baseChop()).toBe(0.5);
  });

  it('só o relógio do mar escreve o resultado no shader e na física', () => {
    const rt = rtOf();
    setUserSea({ amp: 0.4, chop: 0.5 });
    tick(rt);
    const u = rt.uniforms as unknown as { uH: { value: number }; uC: { value: number } };
    expect(u.uC.value).toBe(0.5);
    expect(u.uH.value).toBeGreaterThan(0);
    expect(SEAS.chop).toBe(0.5);
    expect(SEAS.amp).toBe(u.uH.value);
    setRoomSea({ amp: 0.9, chop: 0.8 });
    tick(rt);
    expect(u.uC.value).toBe(0.8);
    expect(u.uH.value).toBeGreaterThan(SEAS.amp * 0.99);
  });

  it('a chave "Ondas" do painel zera a altura sem apagar a escolha', () => {
    const rt = rtOf();
    setUserSea({ amp: 0.4 });
    DEBUG_FLAGS.waves = false;
    tick(rt);
    expect(SEAS.amp).toBe(0);
    DEBUG_FLAGS.waves = true;
    tick(rt);
    expect(SEAS.amp).toBeGreaterThan(0);
  });
});
