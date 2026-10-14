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

/** Joystick virtual (toque): onde a base foi posta e quanto o botão se afastou do centro dela. */
export interface RadialJoystick {
  visible: boolean;
  /** Posição da base na tela; `null` enquanto o joystick nunca foi mostrado. */
  x: number | null;
  y: number | null;
  kx: number;
  ky: number;
}

let joystick: RadialJoystick = { visible: false, x: null, y: null, kx: 0, ky: 0 };
const joystickListeners = new Set<() => void>();

export function setJoystick(next: Partial<RadialJoystick>): void {
  const merged = { ...joystick, ...next };
  if (merged.visible === joystick.visible && merged.x === joystick.x && merged.y === joystick.y && merged.kx === joystick.kx && merged.ky === joystick.ky) return;
  joystick = merged;
  joystickListeners.forEach((fn) => fn());
}

export const getRadialJoystick = (): RadialJoystick => joystick;

export function subscribeRadialJoystick(fn: () => void): () => void {
  joystickListeners.add(fn);
  return () => {
    joystickListeners.delete(fn);
  };
}
