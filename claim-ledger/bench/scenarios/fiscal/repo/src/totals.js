export const sumCents = (orders) => orders.reduce((s, o) => s + o.totalCents, 0);
