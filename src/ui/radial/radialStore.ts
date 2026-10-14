import type { SvgNode } from './svg';

/** O que o React precisa do menu radial: se está aberto, o título, o desenho das fatias e o banner inferior. */
export interface RadialView {
  open: boolean;
  title: string;
  nodes: SvgNode[];
  desc: string;
}

const DEFAULT_TITLE = 'ORDENS DO CAPITÃO';
const DEFAULT_DESC = 'Selecione uma ordem com o cursor ou joystick.';

let view: RadialView = { open: false, title: DEFAULT_TITLE, nodes: [], desc: DEFAULT_DESC };
const listeners = new Set<() => void>();

function publish(next: RadialView): void {
  view = next;
  listeners.forEach((fn) => fn());
}

export function setRadialOpen(open: boolean): void {
  if (open !== view.open) publish({ ...view, open });
}

export function setRadialTitle(title: string): void {
  if (title !== view.title) publish({ ...view, title });
}

/** Publica um novo desenho. A árvore é sempre nova, então cada chamada redesenha; `desc: null` mantém o banner. */
export function setRadialScene(scene: { title: string; nodes: SvgNode[]; desc: string | null }): void {
  publish({ ...view, title: scene.title, nodes: scene.nodes, desc: scene.desc ?? view.desc });
}

export const getRadialView = (): RadialView => view;

export function subscribeRadial(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
