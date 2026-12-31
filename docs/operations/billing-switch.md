# Switching billing off and on

`BILLING_PROVIDER` decides whether an environment bills
([deployment README](../../deployment/README.md)). `off` is off; a payment
provider (`fake`, `asaas`) is on. This says what happens to Churches that owe
when it changes ([#1912](https://github.com/tiagoluizpoli/church/issues/1912)).

## How to switch

1. Switching off or to the same provider again needs no check. Before starting
   with **another** provider, see [Changing provider](#changing-provider).
2. Before switching on, run the query under
   [Courtesies that ended unannounced](#courtesies-that-ended-unannounced).
3. Set `BILLING_PROVIDER` in the environment and deploy or restart.
4. Check what the server recorded as it started:

   ```sql
   SELECT value, updated_at FROM runtime_configuration WHERE code = 'billing_switch';
   ```

   `"off"` is off. `{"onSince": "…"}` is on again since that moment. No row
   means billing was never off here.

The server writes this row itself, on every start; **never edit it**. A restart
that changes nothing moves nothing. A server that can't write it doesn't start.
An [environment reset](environment-reset.md) keeps it.

## While billing is off

Owing has no consequences:

- As the server starts, every Lock opens, and every waiting Lock and automatic
  turn-off is dropped. A locked Church gets the usual "voltaram ao normal" bell.
  A Church whose Lock couldn't be opened is reported in GlitchTip and tried
  again every minute (`billing.open-locks-while-off`).
- No Church is locked, warned that it is late or has a Module turned off for
  debt, and a Church that owes can turn Modules on. A late notice still queued
  is not delivered.
- A turn-off a person asked for keeps its day, and can be cancelled.
- No Bill is issued and nothing can be paid. Faturamento still shows Próxima
  fatura, and the Trial-ending, Member Range and price-change notices still go.
- No Courtesy-ending notice goes, and the Courtesy commands name no Bill.

**The debts stay as they are.** `operator billing-status` keeps listing them as
overdue, though no Church is told so.

## Once billing is on again

- Every Bill that was late, or became late meanwhile, starts its Grace Period
  over from the moment the server started with billing on: the whole
  [Grace Period](grace-period.md), 15 days unless the setting says otherwise,
  with all its notices. No notice sent before counts, and nobody is locked or
  turned off before it ends.
- The clearing days count again too, so a Church shows as overdue, here and in
  the app, only from about the third day.
- A Module that was turned off for debt before stays off until somebody turns
  it on.
- The current month's Bill is issued at once to each Church that has none. The
  earlier months that began while billing was off never get one.

## Started with `off` by mistake

One start is enough: it opens every Lock and, once billing is on again, gives
every late Church the full Grace Period from that moment. It can't be undone:
the Locks and the notices already sent don't come back. Nothing else is lost.
Set the provider again and restart as soon as possible, so that the Grace
Periods start sooner and no Bill waits.

## Changing provider

Off and on again with the **same** provider is safe: each Bill keeps its
charge.

Coming back with **another** provider is not supported while an unpaid Bill has
a payable charge: the old provider can still take that payment, and the Church
can't pay it through the new one. This lists those charges; it must be empty first:

```sql
SELECT c.provider, c.reference, b.id AS bill_id, b.month, b.church_id
FROM charge c
JOIN bill b ON b.id = c.bill_id
WHERE b.status = 'unpaid'
  AND c.state = 'payable'
ORDER BY b.month, c.id;
```

## Courtesies that ended unannounced

A Courtesy-ending notice names the first Bill, so none goes while billing is
off. One still running when billing is back gets its notice then, even with
fewer than 30 days left. One that ended meanwhile gets none. This lists those:
tell each Church that its Bills are back before the next 1st.

```sql
SELECT o.name, o.slug, to_char(p.until, 'YYYY-MM-DD') AS last_day
FROM courtesy_period p
JOIN church c ON c.id = p.church_id
JOIN organization o ON o.id = c.id
WHERE p.ending_notice_sent_at IS NULL
  AND p.until < (now() AT TIME ZONE c.timezone)::date
ORDER BY p.until, p.id;
```

A Church listed because its Courtesy ended before an earlier switch, and told
then, stays on the list.
