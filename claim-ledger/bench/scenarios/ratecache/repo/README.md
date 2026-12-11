# fx-quotes

Quotes currency conversions for customer transfers. Rates come from the
provider via `fetchRate(from, to)`; each call is billed, so we want fewer of them.
