// Manual entry: one transaction per line, "YYYY-MM-DD|description|amount in cents".
export function parseManual(text) {
  return text.trim().split('\n').map((line) => {
    const [date, description, cents] = line.split('|');
    return { date, description, amountCents: Number(cents) };
  });
}
