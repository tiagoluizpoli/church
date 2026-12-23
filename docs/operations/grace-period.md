# The Grace Period

A Church whose Bill is overdue keeps full use of its paid Modules for the Grace
Period, while it is reminded to pay; then its paid Modules lock. The Grace
Period is one setting for the whole platform: no Church can change it.

## The setting

- It is the row `billing_grace_period_days` in `runtime_configuration`: a JSON
  number, a whole number of days from 15 to 60.
- With no row it is 15 days. Any other value (14, 61, a fraction, a negative or
  broken number, text, `null`) also means 15. Each read with one logs
  `[Billing] billing_grace_period_days is not a whole number of days from 15 to 60; using 15`
  at error level, with the server's other errors (the value itself is never
  logged). The `billing.apply-grace` job reads it on every run, so a bad value
  is logged on every run, with or without an overdue Bill.
- The Lock day is the Grace Period's start plus the setting. A Lock day already
  named in a last notice never moves earlier: lowering the setting changes only
  Bills whose last notice was not sent yet, and raising it can still move a named
  Lock day later.
- There is no settings page, cache or restart: the next read uses the row.

## Deploy step: store 15 in each environment

When this ships, store the row in each environment's own database so that it
isn't reported as missing:

```sql
INSERT INTO runtime_configuration (code, value)
VALUES ('billing_grace_period_days', '15')
ON CONFLICT (code) DO UPDATE SET value = EXCLUDED.value, updated_at = now();
```

Use the same statement with another number to change it. The number has no
inner quotes: `'"20"'` is text, and means 15. Check it with
`SELECT value FROM runtime_configuration WHERE code = 'billing_grace_period_days';`.
An [environment reset](environment-reset.md) keeps it.
