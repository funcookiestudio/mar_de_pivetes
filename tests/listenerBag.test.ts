// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { ListenerBag } from '../src/core/listenerBag';

describe('core/ListenerBag', () => {
  it('registra e remove listeners em window e em elementos', () => {
    const bag = new ListenerBag();
    const onKey = vi.fn();
    const onClick = vi.fn();
    const button = document.createElement('button');

    bag.on(window, 'keydown', onKey);
    bag.on(button, 'click', onClick);
    expect(bag.size).toBe(2);

    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyA' }));
    button.click();
    expect(onKey).toHaveBeenCalledTimes(1);
    expect(onClick).toHaveBeenCalledTimes(1);

    bag.dispose();
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyA' }));
    button.click();
    expect(onKey).toHaveBeenCalledTimes(1);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(bag.size).toBe(0);
  });

  it('dispose pode ser chamado mais de uma vez', () => {
    const bag = new ListenerBag();
    bag.on(window, 'blur', () => {});
    bag.dispose();
    expect(() => bag.dispose()).not.toThrow();
  });
});
