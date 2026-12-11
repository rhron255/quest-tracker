import { stores } from './stores.js';

export function createOrder({ storeId, items, now = Date.now() }) {
  const store = stores[storeId];
  if (!store) throw new Error(`unknown store ${storeId}`);
  if (!items?.length) throw new Error('empty order');
  return { storeId, items, createdAt: now };
}
