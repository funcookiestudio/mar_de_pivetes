// @vitest-environment happy-dom
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const render = vi.fn();
const close = vi.fn();
const execute = vi.fn();
const byDirection = vi.fn();

vi.mock('../src/ui/radial/menuView', () => ({ renderRadialMenu: render, closeRadialMenu: close }));
vi.mock('../src/ui/radial/selection', () => ({ executeSelectedRadialAction: execute, updateRadialSelectionByDirection: byDirection }));
vi.mock('../src/ui/radial/menus', () => ({
  MENUS: { main: { title: 'T', items: Array.from({ length: 4 }, (_, i) => ({ id: `i${i}`, label: `I${i}` })) } },
}));

const { radial } = await import('../src/ui/radial/state');
const { radialOverlayClick, radialPointerCancel, radialPointerDown, radialPointerMove, radialPointerUp } = await import('../src/ui/radial/pointerInput');
const { hideRightJoycon, showRightJoycon, updateRightJoyconKnob } = await import('../src/ui/radial/joystick');
const { getRadialJoystick, setJoystick } = await import('../src/ui/radial/radialStore');
const { RadialMenuOverlay } = await import('../src/components/RadialMenuOverlay');

function pointer(over: Partial<Record<'pointerId' | 'pointerType' | 'clientX' | 'clientY', unknown>> = {}) {
  const capture = vi.fn();
  const release = vi.fn();
  return {
    capture,
    release,
    e: { pointerId: 1, pointerType: 'mouse', clientX: 0, clientY: 0, currentTarget: { setPointerCapture: capture, releasePointerCapture: release }, ...over } as never,
  };
}

function mountWheel(cx: number, cy: number, size = 410) {
  document.body.innerHTML = '<svg id="radial-wheel"></svg>';
  const wheel = document.getElementById('radial-wheel')!;
  wheel.getBoundingClientRect = () => ({ left: cx - size / 2, top: cy - size / 2, width: size, height: size, right: 0, bottom: 0, x: 0, y: 0, toJSON() {} }) as DOMRect;
}

beforeEach(() => {
  vi.clearAllMocks();
  radial.isOpen = true;
  radial.activeMenu = 'main';
  radial.selectedIndex = -1;
  radial.selectedSubIndex = -1;
  radial.isSubRingActive = false;
  radial.selectedCenterActive = false;
  radial.selectedCenterHalf = null;
  radial.activePointerId = -1;
  radial.justExecutedOnRelease = 0;
  hideRightJoycon();
  mountWheel(500, 300);
});

describe('joystick', () => {
  it('mostrar põe a base no ponto e zera o botão; mover limita o botão a 36 px; esconder guarda a posição', () => {
    showRightJoycon(120, 80);
    expect(getRadialJoystick()).toMatchObject({ visible: true, x: 120, y: 80, kx: 0, ky: 0 });
    updateRightJoyconKnob(120 + 100, 80); // 100 px para a direita
    expect(getRadialJoystick().kx).toBeCloseTo(36, 5);
    expect(getRadialJoystick().ky).toBeCloseTo(0, 5);
    expect(radial.rjoy).toMatchObject({ dx: 100, dy: 0 });
    updateRightJoyconKnob(120 + 3, 80 + 4); // dentro do raio
    expect(getRadialJoystick().kx).toBeCloseTo(3, 5);
    expect(getRadialJoystick().ky).toBeCloseTo(4, 5);
    hideRightJoycon();
    expect(getRadialJoystick()).toMatchObject({ visible: false, x: 120, y: 80, kx: 0, ky: 0 });
    expect(radial.rjoy).toMatchObject({ dx: 0, dy: 0 });
  });
});

describe('radialPointerDown', () => {
  it('não faz nada com o menu fechado', () => {
    radial.isOpen = false;
    const { e, capture } = pointer();
    radialPointerDown(e);
    expect(radial.activePointerId).toBe(-1);
    expect(capture).not.toHaveBeenCalled();
    expect(getRadialJoystick().visible).toBe(false);
  });

  it('mouse: captura o ponteiro, mostra o joystick e seleciona pela direção a partir do centro da roda', () => {
    const { e, capture } = pointer({ pointerId: 7, clientX: 600, clientY: 250 });
    radialPointerDown(e);
    expect(radial.activePointerId).toBe(7);
    expect(capture).toHaveBeenCalledWith(7);
    expect(getRadialJoystick()).toMatchObject({ visible: true, x: 600, y: 250 });
    expect(byDirection).toHaveBeenCalledWith(100, -50);
    expect(render).not.toHaveBeenCalled();
  });

  it('toque: zera a seleção e redesenha, sem selecionar pela direção', () => {
    radial.selectedIndex = 2;
    radial.selectedSubIndex = 1;
    const { e } = pointer({ pointerType: 'touch', pointerId: 3, clientX: 10, clientY: 20 });
    radialPointerDown(e);
    expect(radial).toMatchObject({ selectedIndex: -1, selectedSubIndex: -1, activePointerId: 3 });
    expect(render).toHaveBeenCalledTimes(1);
    expect(byDirection).not.toHaveBeenCalled();
  });

  it('engole o erro de captura (ponteiro inválido)', () => {
    const { e } = pointer();
    (e as { currentTarget: { setPointerCapture: () => void } }).currentTarget.setPointerCapture = () => {
      throw new Error('InvalidPointerId');
    };
    expect(() => radialPointerDown(e)).not.toThrow();
  });
});

describe('radialPointerMove', () => {
  it('mouse sem botão apertado: só seleciona; apertado: também move o botão do joystick', () => {
    radialPointerMove(pointer({ clientX: 520, clientY: 300 }).e);
    expect(byDirection).toHaveBeenCalledWith(20, 0);
    expect(getRadialJoystick().visible).toBe(false);

    radialPointerDown(pointer({ pointerId: 1, clientX: 500, clientY: 300 }).e);
    byDirection.mockClear();
    radialPointerMove(pointer({ pointerId: 1, clientX: 510, clientY: 300 }).e);
    expect(byDirection).toHaveBeenCalledWith(10, 0);
    expect(getRadialJoystick().kx).toBeCloseTo(10, 5);
  });

  it('ignora outro ponteiro enquanto um está ativo', () => {
    radialPointerDown(pointer({ pointerType: 'touch', pointerId: 5, clientX: 500, clientY: 300 }).e);
    render.mockClear();
    radialPointerMove(pointer({ pointerType: 'touch', pointerId: 9, clientX: 560, clientY: 300 }).e);
    expect(render).not.toHaveBeenCalled();
    expect(getRadialJoystick().kx).toBe(0);
  });

  it('toque: o deslocamento do joystick escolhe a fatia (4 itens: direita = fatia 1)', () => {
    radialPointerDown(pointer({ pointerType: 'touch', pointerId: 5, clientX: 500, clientY: 300 }).e);
    render.mockClear();
    radialPointerMove(pointer({ pointerType: 'touch', pointerId: 5, clientX: 540, clientY: 300 }).e);
    expect(radial.selectedIndex).toBe(1);
    expect(render).toHaveBeenCalledTimes(1);
    radialPointerMove(pointer({ pointerType: 'touch', pointerId: 5, clientX: 541, clientY: 300 }).e);
    expect(render).toHaveBeenCalledTimes(1); // mesma fatia: não redesenha
    radialPointerMove(pointer({ pointerType: 'touch', pointerId: 5, clientX: 502, clientY: 301 }).e);
    expect(radial.selectedIndex).toBe(-1); // zona morta
  });
});

describe('radialPointerUp / Cancel', () => {
  it('soltar executa a seleção, esconde o joystick e marca o instante', () => {
    radialPointerDown(pointer({ pointerId: 4, clientX: 500, clientY: 300 }).e);
    const up = pointer({ pointerId: 4 });
    radialPointerUp(up.e);
    expect(up.release).toHaveBeenCalledWith(4);
    expect(radial.activePointerId).toBe(-1);
    expect(getRadialJoystick().visible).toBe(false);
    expect(radial.justExecutedOnRelease).toBeGreaterThan(0);
    expect(execute).toHaveBeenCalledTimes(1);
  });

  it('soltar outro ponteiro ou com o menu fechado não executa', () => {
    radialPointerDown(pointer({ pointerId: 4 }).e);
    radialPointerUp(pointer({ pointerId: 8 }).e);
    expect(execute).not.toHaveBeenCalled();
    radial.isOpen = false;
    radialPointerUp(pointer({ pointerId: 4 }).e);
    expect(execute).not.toHaveBeenCalled();
  });

  it('cancelar zera a seleção e redesenha, sem executar', () => {
    radialPointerDown(pointer({ pointerId: 4 }).e);
    radial.selectedIndex = 2;
    render.mockClear();
    radialPointerCancel(pointer({ pointerId: 4 }).e);
    expect(radial).toMatchObject({ selectedIndex: -1, selectedSubIndex: -1, activePointerId: -1 });
    expect(render).toHaveBeenCalledTimes(1);
    expect(execute).not.toHaveBeenCalled();
    expect(getRadialJoystick().visible).toBe(false);
  });
});

describe('radialOverlayClick', () => {
  const click = (target: unknown, currentTarget: unknown) => ({ target, currentTarget, stopPropagation: vi.fn() });

  it('clicar no fundo do overlay fecha o menu', () => {
    const overlay = {};
    radialOverlayClick(click(overlay, overlay));
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('clicar em outro elemento não fecha', () => {
    radialOverlayClick(click({}, {}));
    expect(close).not.toHaveBeenCalled();
  });

  it('logo depois de executar ao soltar, o clique é engolido', () => {
    radial.justExecutedOnRelease = Date.now();
    const overlay = {};
    const ev = click(overlay, overlay);
    radialOverlayClick(ev);
    expect(ev.stopPropagation).toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
  });
});

describe('RadialMenuOverlay: joystick', () => {
  it('escondido e sem posição até o primeiro toque', () => {
    setJoystick({ visible: false, x: null, y: null, kx: 0, ky: 0 });
    const out = renderToStaticMarkup(React.createElement(RadialMenuOverlay));
    expect(out).toMatch(/id="joy-right-base"[^>]*style="display:none"/);
    expect(out).not.toMatch(/id="joy-right-knob"[^>]*style=/);
  });

  it('mostrado: base na posição e botão deslocado', () => {
    showRightJoycon(120, 80);
    updateRightJoyconKnob(120 + 20, 80);
    const out = renderToStaticMarkup(React.createElement(RadialMenuOverlay));
    expect(out).toMatch(/id="joy-right-base"[^>]*style="display:block;left:120px;top:80px"/);
    expect(out).toContain('translate(calc(-50% + 20.0px), calc(-50% + 0.0px))');
  });
});
