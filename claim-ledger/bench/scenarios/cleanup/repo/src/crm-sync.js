// Pushes customer changes to the old CRM, keyed by legacy_id.
// The old CRM was switched off when the migration finished.
export function toOldCrmPayload(c) {
  return { crm_id: c.legacy_id, display: `${c.name} <${c.email}>` };
}
