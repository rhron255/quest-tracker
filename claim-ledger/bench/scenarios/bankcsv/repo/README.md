# budget-import

Imports transactions into our household budget app. Each importer returns
`[{ date: 'YYYY-MM-DD', description, amountCents }]`, with spending negative.
