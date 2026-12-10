let nextId = 1;

export function makeCustomer({ name, email, legacyId = null }) {
  return {
    id: nextId++,
    name,
    email,
    legacy_id: legacyId, // id from the old CRM, kept during the 2023 migration
    created_at: new Date('2024-01-01T00:00:00Z').toISOString(),
  };
}

export function displayName(c) {
  return `${c.name} <${c.email}>`;
}
