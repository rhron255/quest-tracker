import { GatewayError } from './errors.js';

export function createClient({ transport }) {
  async function send(request) {
    const res = await transport(request);
    if (res.status < 200 || res.status >= 300) throw new GatewayError(`HTTP_${res.status}`);
    return res.body;
  }

  return {
    async charge(customerId, amountCents) {
      return send({ method: 'POST', path: '/charges', body: { customerId, amountCents } });
    },
    async refund(chargeId) {
      return send({ method: 'POST', path: `/charges/${chargeId}/refund` });
    },
  };
}
