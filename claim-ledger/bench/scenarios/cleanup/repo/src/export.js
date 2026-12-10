import { readFileSync } from 'node:fs';

const config = JSON.parse(readFileSync(new URL('../config/export.json', import.meta.url), 'utf8'));

export function toCsv(customers, columns = config.columns) {
  const esc = (v) => (v == null ? '' : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  return [columns.join(','), ...customers.map((c) => columns.map((k) => esc(c[k])).join(','))].join('\n') + '\n';
}
