/** Aviso rápido das ordens do capitão ("Capitão ordenou: ..."): texto e se está visível. */
export interface OrderToastView {
  message: string;
  visible: boolean;
}

const HIDE_AFTER_MS = 2500;

let view: OrderToastView = { message: '📜', visible: false };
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
