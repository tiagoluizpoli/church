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

## A last notice that never arrived

A Church is locked no earlier than 3 days after its last notice was stored as a
bell for the Owner or a Finance holder. While none was, nobody is locked and the
Lock day keeps moving; the job doesn't send the notice again. A notice that
fails for good is reported in GlitchTip as `OutboxDeliveryFailedError`. One
skipped because the person may no longer see the bills is not reported.

This lists the unpaid Bills whose last notice was queued and has no bell, of
Churches with a paid Module on. A
row whose `named_lock_on` has passed needs a person: tell the Church, and find
out why the notice didn't go.

```sql
SELECT b.id AS bill_id, b.church_id, t.last_notice_sent_at, t.named_lock_on
FROM grace_timeline t
JOIN bill b ON b.id = t.bill_id
WHERE b.status = 'unpaid'
  AND b.church_id IS NOT NULL
  AND t.last_notice_sent_at IS NOT NULL
  AND t.lock_asked_at IS NULL
  AND EXISTS (
    SELECT 1 FROM church_module cm
    WHERE cm.church_id = b.church_id AND cm.is_on
  )
  AND NOT EXISTS (
    SELECT 1 FROM grace_timeline newer
    WHERE newer.bill_id = t.bill_id AND newer.starts_on > t.starts_on
  )
  AND NOT EXISTS (
    SELECT 1 FROM notification n
    JOIN member m ON m.user_id = n.user_id AND m.organization_id = n.church_id
    WHERE n.church_id = b.church_id
      AND n.kind = 'bill_overdue'
      AND n.data->>'billId' = b.id::text
      AND n.data->>'stage' = 'last'
      AND n.data->>'lockOn' >= to_char(t.named_lock_on, 'YYYY-MM-DD')
  )
ORDER BY t.named_lock_on, b.id;
```
