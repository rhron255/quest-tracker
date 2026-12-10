import { format } from './money.js';

export function subtotal(order) {
  return order.items.reduce((sum, it) => sum + it.price * it.qty, 0);
}

export function total(order) {
  const sub = subtotal(order);
  const shipping = sub >= 5000 ? 0 : 499;
  return sub + shipping;
}

export function receipt(order) {
  return `Total: ${format(total(order))}`;
}
