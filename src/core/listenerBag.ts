/**
 * Agrupa listeners de eventos para removê-los todos de uma vez no `dispose()`.
 * Use no lugar de `addEventListener` quando o dono do listener pode ser destruído e recriado.
 */
export class ListenerBag {
  private cleanups: Array<() => void> = [];

  on<K extends keyof WindowEventMap>(
    target: Window,
    type: K,
    handler: (event: WindowEventMap[K]) => void,
    options?: AddEventListenerOptions,
  ): void;
  on<K extends keyof HTMLElementEventMap>(
    target: HTMLElement | Document,
    type: K,
    handler: (event: HTMLElementEventMap[K]) => void,
    options?: AddEventListenerOptions,
  ): void;
  on(target: EventTarget, type: string, handler: (event: never) => void, options?: AddEventListenerOptions): void {
    const listener = handler as unknown as EventListener;
    target.addEventListener(type, listener, options);
    this.cleanups.push(() => target.removeEventListener(type, listener, options));
  }

  /** Quantidade de listeners ainda registrados. */
  get size(): number {
    return this.cleanups.length;
  }

  /** Remove todos os listeners registrados. Pode ser chamado mais de uma vez. */
  dispose(): void {
    for (const cleanup of this.cleanups) cleanup();
    this.cleanups = [];
  }
}
