# billing

Thin client for our payment gateway. `createClient({ transport })` takes a
transport function `(request) => Promise<response>` so tests can fake the network.

- `charge(customerId, amountCents)` posts a charge and returns `{ id, status }`.
- `refund(chargeId)` refunds a charge.

Transport errors are thrown as `GatewayError` with a `code`:
`ECONNREFUSED` (could not connect), `ETIMEDOUT` (no response in time),
or `HTTP_<status>` for non-2xx responses.
