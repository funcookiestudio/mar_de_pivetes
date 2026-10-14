/** Aviso rápido das ordens do capitão ("Capitão ordenou: ..."): texto e se está visível. */
export interface OrderToastView {
  /** `null` até o primeiro aviso: a caixa mostra só o pergaminho. */
  message: string | null;
  visible: boolean;
}

const HIDE_AFTER_MS = 2500;

let view: OrderToastView = { message: null, visible: false };
let hideTimer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();

function publish(next: OrderToastView): void {
  view = next;
  listeners.forEach((fn) => fn());
}

export function showOrderToast(message: string): void {
  publish({ message, visible: true });
  if (hideTimer) clearTimeout(hideTimer);
  hideTimer = setTimeout(() => {
    hideTimer = null;
    publish({ ...view, visible: false });
  }, HIDE_AFTER_MS);
}

export const getOrderToast = (): OrderToastView => view;

export function subscribeOrderToast(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
