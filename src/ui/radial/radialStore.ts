/** O que o React precisa saber do menu radial: se está aberto e o título. O resto do estado fica em `radial` (state.ts). */
export interface RadialView {
  open: boolean;
  title: string;
}

const DEFAULT_TITLE = 'ORDENS DO CAPITÃO';

let view: RadialView = { open: false, title: DEFAULT_TITLE };
const listeners = new Set<() => void>();

function set(next: Partial<RadialView>): void {
  const merged = { ...view, ...next };
  if (merged.open === view.open && merged.title === view.title) return;
  view = merged;
  listeners.forEach((fn) => fn());
}

export const setRadialOpen = (open: boolean): void => set({ open });
export const setRadialTitle = (title: string): void => set({ title });
export const getRadialView = (): RadialView => view;

export function subscribeRadial(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
