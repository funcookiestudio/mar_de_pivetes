// @vitest-environment happy-dom
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const open = vi.fn();
const close = vi.fn();
const toggle = vi.fn();
const execute = vi.fn();
const byDirection = vi.fn();

vi.mock('../src/ui/radial/menuView', () => ({ openRadialMenu: open, closeRadialMenu: close, toggleRadialMenu: toggle }));
vi.mock('../src/ui/radial/selection', () => ({ executeSelectedRadialAction: execute, updateRadialSelectionByDirection: byDirection }));

const { cameraState, GAME, playerState } = await import('../src/core/state');
const { radial } = await import('../src/ui/radial/state');
const { cannonKeyDown, radialKeyDown, radialKeyUp } = await import('../src/ui/radial/keyboardInput');
const { getOrderToast, showOrderToast, subscribeOrderToast } = await import('../src/ui/radial/orderToast');
const { OrderToast } = await import('../src/components/OrderToast');

function key(code: string, over: Partial<{ repeat: boolean; target: { tagName: string } }> = {}) {
  return {
    code,
    repeat: false,
    target: { tagName: 'BODY' } as unknown as EventTarget,
    preventDefault: vi.fn<() => void>(),
    stopPropagation: vi.fn<() => void>(),
    ...(over as { repeat?: boolean; target?: EventTarget }),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  GAME.state = 'PLAY';
  GAME.canControl = true;
  radial.isOpen = false;
  radial.activeMenu = 'main';
  radial.keySelectionStartTime = 0;
});

describe('Q e Tab', () => {
  it('Q abre o menu de ordens e Tab o inventário, marcando o instante', () => {
    const q = key('KeyQ');
    radialKeyDown(q);
    expect(open).toHaveBeenCalledWith('main');
    expect(q.preventDefault).toHaveBeenCalled();
    expect(q.stopPropagation).toHaveBeenCalled();
    expect(radial.keySelectionStartTime).toBeGreaterThan(0);
    radialKeyDown(key('Tab'));
    expect(open).toHaveBeenLastCalledWith('inventory');
  });

  it('com o menu aberto, Q fecha', () => {
    radial.isOpen = true;
    radialKeyDown(key('KeyQ'));
    expect(close).toHaveBeenCalledTimes(1);
    expect(open).not.toHaveBeenCalled();
  });

  it('repetição, fora de jogo ou sem controle não abrem (mas o evento é consumido)', () => {
    const rep = key('KeyQ', { repeat: true });
    radialKeyDown(rep);
    expect(rep.preventDefault).toHaveBeenCalled();
    GAME.canControl = false;
    radialKeyDown(key('KeyQ'));
    GAME.canControl = true;
    GAME.state = 'MENU' as never;
    radialKeyDown(key('Tab'));
    expect(open).not.toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
  });

  it('ignora o atalho dentro de um campo de texto', () => {
    const e = key('KeyQ', { target: { tagName: 'INPUT' } });
    radialKeyDown(e);
    expect(open).not.toHaveBeenCalled();
    expect(e.preventDefault).not.toHaveBeenCalled();
  });
});

describe('teclas com o menu aberto', () => {
  beforeEach(() => {
    radial.isOpen = true;
  });

  it('com o menu fechado, só Q/Tab fazem algo', () => {
    radial.isOpen = false;
    radialKeyDown(key('Escape'));
    radialKeyDown(key('KeyW'));
    radialKeyDown(key('Enter'));
    expect(byDirection).not.toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
  });

  it('Esc num submenu volta ao principal; no principal fecha', () => {
    radial.activeMenu = 'inventory';
    radialKeyDown(key('Escape'));
    expect(open).toHaveBeenCalledWith('main');
    radial.activeMenu = 'main';
    radialKeyDown(key('Escape'));
    expect(close).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['KeyW', 0, -1],
    ['ArrowUp', 0, -1],
    ['KeyS', 0, 1],
    ['ArrowDown', 0, 1],
    ['KeyA', -1, 0],
    ['ArrowLeft', -1, 0],
    ['KeyD', 1, 0],
    ['ArrowRight', 1, 0],
  ])('%s escolhe pela direção (%i, %i)', (code, dx, dy) => {
    const e = key(code);
    radialKeyDown(e);
    expect(byDirection).toHaveBeenCalledWith(dx, dy);
    expect(e.stopPropagation).toHaveBeenCalled();
  });

  it('Enter e Espaço executam a seleção', () => {
    radialKeyDown(key('Enter'));
    radialKeyDown(key('Space'));
    expect(execute).toHaveBeenCalledTimes(2);
  });

  it('outra tecla não faz nada', () => {
    const e = key('KeyZ');
    radialKeyDown(e);
    expect(byDirection).not.toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalled();
    expect(e.stopPropagation).not.toHaveBeenCalled();
  });
});

describe('soltar Q/Tab', () => {
  beforeEach(() => {
    radial.isOpen = true;
  });

  it('depois de 250 ms executa a seleção; se não havia seleção, fecha', () => {
    radial.keySelectionStartTime = Date.now() - 400;
    execute.mockReturnValueOnce(true);
    radialKeyUp(key('KeyQ'));
    expect(execute).toHaveBeenCalledTimes(1);
    expect(close).not.toHaveBeenCalled();
    execute.mockReturnValueOnce(false);
    radialKeyUp(key('Tab'));
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('um toque rápido (até 250 ms) não faz nada', () => {
    radial.keySelectionStartTime = Date.now() - 100;
    radialKeyUp(key('KeyQ'));
    expect(execute).not.toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
  });

  it('só vale nos menus principal e inventário', () => {
    radial.keySelectionStartTime = Date.now() - 400;
    radial.activeMenu = 'cannons';
    radialKeyUp(key('KeyQ'));
    expect(execute).not.toHaveBeenCalled();
  });

  it('menu fechado ou campo de texto: ignora', () => {
    radial.keySelectionStartTime = Date.now() - 400;
    radialKeyUp(key('KeyQ', { target: { tagName: 'INPUT' } }));
    radial.isOpen = false;
    radialKeyUp(key('KeyQ'));
    expect(execute).not.toHaveBeenCalled();
  });
});

describe('C (canhões)', () => {
  it('alterna o menu dos canhões em jogo', () => {
    const e = key('KeyC');
    cannonKeyDown(e);
    expect(toggle).toHaveBeenCalledWith('cannons');
    expect(e.preventDefault).toHaveBeenCalled();
  });

  it('ignora repetição, campo de texto, outra tecla e fora de jogo', () => {
    cannonKeyDown(key('KeyC', { repeat: true }));
    cannonKeyDown(key('KeyC', { target: { tagName: 'TEXTAREA' } }));
    cannonKeyDown(key('KeyX'));
    GAME.state = 'MENU' as never;
    cannonKeyDown(key('KeyC'));
    expect(toggle).not.toHaveBeenCalled();
  });

  it('nadando em 1ª pessoa, C é mergulhar: não abre o menu', () => {
    cameraState.fpv = true;
    playerState.m = 'swim';
    try {
      cannonKeyDown(key('KeyC'));
      expect(toggle).not.toHaveBeenCalled();
    } finally {
      cameraState.fpv = false;
      playerState.m = 'ship';
    }
  });
});

describe('aviso das ordens (toast)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('mostra a mensagem e some depois de 2,5 s', () => {
    vi.useFakeTimers();
    const seen: string[] = [];
    const off = subscribeOrderToast(() => seen.push(`${getOrderToast().visible}:${getOrderToast().message}`));
    showOrderToast('Âncora baixada!');
    expect(getOrderToast()).toEqual({ message: 'Âncora baixada!', visible: true });
    vi.advanceTimersByTime(2499);
    expect(getOrderToast().visible).toBe(true);
    vi.advanceTimersByTime(2);
    expect(getOrderToast()).toEqual({ message: 'Âncora baixada!', visible: false });
    expect(seen).toEqual(['true:Âncora baixada!', 'false:Âncora baixada!']);
    off();
  });

  it('uma segunda mensagem reinicia a contagem', () => {
    vi.useFakeTimers();
    showOrderToast('A');
    vi.advanceTimersByTime(2000);
    showOrderToast('B');
    vi.advanceTimersByTime(2000);
    expect(getOrderToast()).toEqual({ message: 'B', visible: true });
    vi.advanceTimersByTime(600);
    expect(getOrderToast().visible).toBe(false);
  });

  it('antes do primeiro aviso a caixa mostra só o pergaminho', async () => {
    vi.resetModules();
    const { OrderToast: Fresh } = await import('../src/components/OrderToast');
    expect(renderToStaticMarkup(React.createElement(Fresh))).toBe('<div id="order-toast" class="pn"><span>📜</span></div>');
  });

  it('o componente usa a classe show só enquanto visível', () => {
    vi.useFakeTimers();
    showOrderToast('Oi');
    expect(renderToStaticMarkup(React.createElement(OrderToast))).toBe('<div id="order-toast" class="pn show">Oi</div>');
    vi.advanceTimersByTime(3000);
    expect(renderToStaticMarkup(React.createElement(OrderToast))).toBe('<div id="order-toast" class="pn">Oi</div>');
  });
});
