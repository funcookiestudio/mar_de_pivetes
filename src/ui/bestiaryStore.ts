/** Estado aberto/fechado do bestiário. O menu radial (fora do React) abre; o componente React desenha. */
let isOpen = false;
const listeners = new Set<() => void>();

function set(next: boolean): void {
  if (isOpen === next) return;
  isOpen = next;
  listeners.forEach((fn) => fn());
}

export const bestiaryStore = {
  open: () => set(true),
  close: () => set(false),
  isOpen: () => isOpen,
  subscribe(fn: () => void): () => void {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  },
};
