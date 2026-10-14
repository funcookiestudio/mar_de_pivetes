// @vitest-environment happy-dom
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CannonHud } from '../src/components/CannonHud';
import { CANNON_CTRL } from '../src/combat/cannon/cannonState';
import { GAME, cameraState, interactionState } from '../src/core/state';
import { readCannonHud, sameCannonHud } from '../src/ui/cannonHudView';
import { setupCannonInput } from '../src/ui/cannonInput';

const fired: number[] = [];
const reloads: Record<number, { progress: number; stage: string; ready: boolean }> = {
  1: { progress: 0.425, stage: 'Socando', ready: false },
  [-1]: { progress: 1, stage: 'Pronto', ready: true },
};

beforeEach(() => {
  fired.length = 0;
  setupCannonInput(
    () => ({ fireSide: (side) => (fired.push(side), true), reload: (side) => reloads[side] }),
    () => ({}) as never,
  );
  GAME.state = 'PLAY';
  GAME.canControl = true;
  cameraState.fpv = false;
  CANNON_CTRL.active = true;
  CANNON_CTRL.battery = 'both';
  CANNON_CTRL.elevDeg = 12;
  CANNON_CTRL.azDeg = 0;
  CANNON_CTRL.aimMode = false;
});

afterEach(() => {
  CANNON_CTRL.active = false;
  interactionState.grab = null;
});

describe('readCannonHud', () => {
  it('fica escondido sem canhões ativos ou fora de PLAY', () => {
    CANNON_CTRL.active = false;
    expect(readCannonHud()).toBeNull();
    CANNON_CTRL.active = true;
    GAME.state = 'MENU' as never;
    expect(readCannonHud()).toBeNull();
  });

  it('em câmera livre mostra os dois bordos, a mira e os ângulos', () => {
    CANNON_CTRL.azDeg = 20.4;
    const v = readCannonHud()!;
    expect(v.angles).toBe('ELEV 12° · AZIM +20°');
    expect(v.showAim).toBe(true);
    expect(v.port).toEqual({ progress: '42.5', stage: 'Socando', cooldown: true });
    expect(v.star).toEqual({ progress: '100.0', stage: 'Pronto', cooldown: false });
  });

  it('mostra só o bordo da bateria escolhida', () => {
    CANNON_CTRL.battery = 'starboard';
    const v = readCannonHud()!;
    expect(v.port).toBeNull();
    expect(v.star).not.toBeNull();
  });

  it('em primeira pessoa só aparece segurando um canhão, sem botão de mira', () => {
    cameraState.fpv = true;
    expect(readCannonHud()).toBeNull();
    interactionState.grab = { t: 'cannon', side: -1 } as never;
    const v = readCannonHud()!;
    expect(v.showAim).toBe(false);
    expect(v.port).toBeNull();
    expect(v.star).not.toBeNull();
  });
});

describe('sameCannonHud', () => {
  it('distingue estados iguais de diferentes', () => {
    const a = readCannonHud();
    expect(sameCannonHud(a, readCannonHud())).toBe(true);
    CANNON_CTRL.aimMode = true;
    expect(sameCannonHud(a, readCannonHud())).toBe(false);
    expect(sameCannonHud(null, null)).toBe(true);
    expect(sameCannonHud(a, null)).toBe(false);
  });
});

describe('CannonHud', () => {
  it('não renderiza nada no primeiro quadro (antes de ler o estado)', () => {
    expect(renderToStaticMarkup(React.createElement(CannonHud))).toBe('');
  });
});
