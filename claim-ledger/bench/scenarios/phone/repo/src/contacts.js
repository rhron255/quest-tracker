export function createContact({ name, phone }) {
  if (!name) throw new Error('name required');
  return { name, phone };
}
