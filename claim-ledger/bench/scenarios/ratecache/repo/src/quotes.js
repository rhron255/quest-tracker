// createQuoter({ fetchRate, clock }) -> { quote(from, to, amountCents) }
// fetchRate(from, to) returns a Promise of the rate (number). clock() returns epoch ms.
export function createQuoter({ fetchRate, clock = Date.now }) {
  return {
    async quote(from, to, amountCents) {
      const rate = await fetchRate(from, to);
      return { from, to, rate, amountCents, converted: Math.round(amountCents * rate), at: clock() };
    },
  };
}
