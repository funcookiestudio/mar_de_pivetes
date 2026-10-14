import React, { useSyncExternalStore } from 'react';
import { getOrderToast, subscribeOrderToast } from '../ui/radial/orderToast';

/** Aviso rápido das ordens do capitão, no centro da tela. */
export const OrderToast: React.FC = () => {
  const { message, visible } = useSyncExternalStore(subscribeOrderToast, getOrderToast, getOrderToast);
  return (
    <div id="order-toast" className={visible ? 'pn show' : 'pn'}>
      {message ?? <span>📜</span>}
    </div>
  );
};
