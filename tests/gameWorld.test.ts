import { beforeEach, describe, expect, it } from 'vitest';
import { GAME, anchorState, gameWorld, joy, keys, playerState, resetGameWorld, shipState, windState } from '../src/core/state';

describe('core/state GameWorld', () => {
  beforeEach(resetGameWorld);

  it('restaura posição, vida, vento e âncora ao estado inicial', () => {
    shipState.px = 123;
    shipState.hd = 2;
    GAME.hp = 7;
    GAME.wood = 0;
    windState.s = 99;
    anchorState.t = 1;

    resetGameWorld();

    expect(shipState.px).toBe(0);
    expect(shipState.hd).toBe(0);
    expect(GAME.hp).toBe(100);
    expect(GAME.wood).toBe(50);
    expect(windState.s).toBe(6.5);
    expect(windState.vx).toBeCloseTo(6.5 * Math.sin(0.4), 10); // derivado do estado inicial
    expect(anchorState.t).toBe(0);
  });

  it('preserva a identidade dos objetos (importações antigas continuam válidas)', () => {
    const ship = shipState;
    resetGameWorld();
    expect(gameWorld.ship).toBe(ship);
    expect(shipState).toBe(ship);
  });

  it('limpa teclas, analógico e campos criados depois', () => {
    keys.KeyD = 1;
    joy.dx = 0.8;
    (playerState as Record<string, unknown>).extra = 42;
    resetGameWorld();
    expect(keys.KeyD).toBeUndefined();
    expect(joy.dx).toBe(0);
    expect('extra' in playerState).toBe(false);
  });

  it('inventário volta a ser uma lista vazia nova', () => {
    const before = GAME.backpack;
    GAME.backpack.push({ id: 1, speciesId: 1, name: 'x', weight: 1, tier: 1, icon: '' });
    resetGameWorld();
    expect(GAME.backpack).toEqual([]);
    expect(GAME.backpack).not.toBe(before);
  });
});
