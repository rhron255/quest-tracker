// All amounts in this codebase are integer cents. Never use floats for money.
export const cents = (dollars) => Math.round(dollars * 100);
export const format = (c) => `$${(c / 100).toFixed(2)}`;
