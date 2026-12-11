export function createStore() {
  const users = new Map();
  let next = 1;
  return {
    users, // raw records, by id
    create({ email, name }) {
      const id = String(next++);
      users.set(id, { id, email, name, createdAt: Date.now() });
      return users.get(id);
    },
    get(id) {
      return users.get(id) ?? null;
    },
    list() {
      return [...users.values()];
    },
  };
}
