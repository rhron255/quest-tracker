const log = [];
export function audit(event, data) { log.push({ event, ...data }); }
export function auditLog() { return log; }
