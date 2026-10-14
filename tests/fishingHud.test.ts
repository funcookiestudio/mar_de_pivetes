// @vitest-environment happy-dom
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it } from 'vitest';
import { FishingHud } from '../src/components/FishingHud';
import { GAME, cameraState } from '../src/core/state';
import { actionButtonDown, actionButtonUp, sideButtonDown, sideButtonUp } from '../src/world/fishing/buttons';
import type { FishingSystem } from '../src/world/fishing/FishingSystem';
import { readFishingHud, sameFishingHud } from '../src/world/fishing/hudView';

/** Só os campos que o HUD e os botões leem. */
function fakeSys(over: Record<string, unknown> = {}) {
  const sys = {
    equipped: true,
    state: 'idle',
    fish: null as null | { ph: number; fd: number },
    tension: 0,
    hold: 0,
    pressed: 0,
    mx: 0,
    btnLeftHold: false,
    btnRightHold: false,
    btnActionHold: false,
    collected: 0,
    collectFish() {
      this.collected++;
    },
    ...over,
  };
  return sys as unknown as FishingSystem & { collected: number };
}

const touchOn = () => Object.defineProperty(window, 'ontouchstart', { value: null, configurable: true });
const touchOff = () => delete (window as unknown as Record<string, unknown>).ontouchstart;

beforeEach(() => {
  touchOff();
  GAME.state = 'PLAY';
  cameraState.fpv = true;
});

describe('readFishingHud', () => {
  it('fica escondido sem vara equipada', () => {
    expect(readFishingHud(fakeSys({ equipped: false }))).toBeNull();
  });

  it('parado: botão LANÇAR, sem barras, sem botões laterais', () => {
    const v = readFishingHud(fakeSys())!;
    expect(v.fight).toBe(false);
    expect(v.action).toMatchObject({ icon: '🎣', label: 'LANÇAR', bite: false });
    expect(v.tension).toMatchObject({ width: 0, text: '0%', textColor: 'var(--cr)' });
    expect(v.pull).toEqual({ left: 50, width: 0 });
    expect(v.left.visible || v.right.visible).toBe(false);
  });

  it('o botão de ação acompanha a etapa; a mordida pede FISGAR!', () => {
    expect(readFishingHud(fakeSys({ state: 'bite' }))!.action).toMatchObject({ icon: '❗', label: 'FISGAR!', bite: true });
    expect(readFishingHud(fakeSys({ state: 'catch' }))!.action.label).toBe('COLETAR');
    expect(readFishingHud(fakeSys({ state: 'qualquer-outra' }))!.action.label).toBe('LANÇAR');
  });

  it('brigando: tensão em %, vermelha acima de 80%', () => {
    const calm = readFishingHud(fakeSys({ state: 'reel', fish: { ph: 1, fd: 0 }, tension: 0.5 }))!;
    expect(calm.fight).toBe(true);
    expect(calm.tension).toMatchObject({ width: 50, text: '50%', textColor: 'var(--cr)' });
    const hot = readFishingHud(fakeSys({ state: 'reel', fish: { ph: 1, fd: 0 }, tension: 0.9 }))!;
    expect(hot.tension).toMatchObject({ text: '90%', color: '#e0553a', textColor: '#e0553a' });
  });

  it('arrancada: a faixa cresce do centro para o lado da força', () => {
    const run = (fd: number) => readFishingHud(fakeSys({ state: 'reel', fish: { ph: 2, fd } }))!.pull;
    expect(run(-1)).toEqual({ left: 0, width: 50 });
    expect(run(1)).toEqual({ left: 50, width: 50 });
    expect(run(0.5).width).toBeCloseTo(27.5, 5);
    expect(readFishingHud(fakeSys({ state: 'reel', fish: { ph: 1, fd: 1 } }))!.pull).toEqual({ left: 50, width: 0 });
  });

  it('botões laterais só no toque, durante a arrancada, e pulsam enquanto não seguros', () => {
    const sys = (extra = {}) => fakeSys({ state: 'reel', fish: { ph: 2, fd: 1 }, ...extra });
    expect(readFishingHud(sys())!.left.visible).toBe(false);
    touchOn();
    const v = readFishingHud(sys())!;
    expect(v.left).toEqual({ visible: true, pulse: true, held: false });
    expect(v.right.visible).toBe(false);
    expect(readFishingHud(sys({ btnLeftHold: true }))!.left).toEqual({ visible: true, pulse: false, held: true });
    expect(readFishingHud(fakeSys({ state: 'reel', fish: { ph: 2, fd: -1 } }))!.right.visible).toBe(true);
  });
});

describe('sameFishingHud', () => {
  it('detecta mudanças e ignora leituras iguais', () => {
    const a = readFishingHud(fakeSys({ tension: 0.3 }));
    expect(sameFishingHud(a, readFishingHud(fakeSys({ tension: 0.3 })))).toBe(true);
    expect(sameFishingHud(a, readFishingHud(fakeSys({ tension: 0.31 })))).toBe(false);
    expect(sameFishingHud(a, readFishingHud(fakeSys({ tension: 0.3, btnActionHold: true })))).toBe(false);
    expect(sameFishingHud(null, null)).toBe(true);
    expect(sameFishingHud(a, null)).toBe(false);
  });
});

describe('botões da pesca', () => {
  it('ação: segura e solta', () => {
    const sys = fakeSys();
    actionButtonDown(sys);
    expect(sys).toMatchObject({ hold: 1, pressed: 1, btnActionHold: true });
    actionButtonUp(sys);
    expect(sys).toMatchObject({ hold: 0, btnActionHold: false });
  });

  it('ação: coletar quando há peixe; ignora quando o peixe fugiu, fora de jogo ou sem vara', () => {
    const catching = fakeSys({ state: 'catch' });
    actionButtonDown(catching);
    expect(catching.collected).toBe(1);
    expect(catching.hold).toBe(0);

    for (const sys of [fakeSys({ state: 'escape' }), fakeSys({ equipped: false })]) {
      actionButtonDown(sys);
      expect(sys.hold).toBe(0);
      expect(sys.btnActionHold).toBe(false);
    }
    GAME.state = 'MENU' as never;
    const menu = fakeSys();
    actionButtonDown(menu);
    expect(menu.hold).toBe(0);
  });

  it('laterais: marcam o lado e inclinam o leme', () => {
    const sys = fakeSys();
    sideButtonDown(sys, -1);
    expect(sys).toMatchObject({ btnLeftHold: true, mx: -1 });
    sideButtonDown(sys, 1);
    expect(sys).toMatchObject({ btnRightHold: true, mx: 1 });
    sideButtonUp(sys, -1);
    sideButtonUp(sys, 1);
    expect(sys).toMatchObject({ btnLeftHold: false, btnRightHold: false });
  });
});

describe('FishingHud', () => {
  it('não renderiza nada antes da primeira leitura', () => {
    expect(renderToStaticMarkup(React.createElement(FishingHud))).toBe('');
  });
});
