# Ownership Transfer

The Owner hands a Church to another Church Member, and it takes effect by itself
after a wait. The wait is one setting for the whole platform: no Church can
change it.

## The wait

- It is the row `ownership_transfer_wait` in `runtime_configuration`: a JSON
  number, a whole number of hours from 1 to 8760.
- With no row it is 24 hours. Any other value (0, more than 8760, a negative or
  broken number, text, `null`) also means 24, never "no wait". Each transfer
  that starts with one logs `[OwnershipTransfer] ownership_transfer_wait is not
  a whole number ...` at error level, with the server's other errors (the value
  itself is never logged). Opening a page that shows the wait logs nothing.
- It is read when a transfer starts and fixed into that transfer's
  `effective_at`. Changing it leaves a pending transfer alone.
- There is no settings page, cache or restart: the next transfer reads the row.

### Changing it

Connect to the environment's own database and run, here for 48 hours:

```sql
INSERT INTO runtime_configuration (code, value)
VALUES ('ownership_transfer_wait', '48')
ON CONFLICT (code) DO UPDATE SET value = EXCLUDED.value, updated_at = now();
```

The number has no inner quotes: `'"48"'` is text, and means 24. Check it with
`SELECT value FROM runtime_configuration WHERE code =
'ownership_transfer_wait';`. Delete the row to return to 24 hours.

## When one doesn't take effect

The timed job `ownership.complete-transfers` completes due transfers every
minute, each in its own transaction. One that fails leaves its Church as it was,
doesn't hold up the others, and is tried again on the next run. So does one whose
Church is locked by something else for more than 5 seconds. The run counts
as failed, so the [Timed work alert](alerting.md#logs-grafana) fires at the 5th
in a row. This names the transfers that are late:

```sql
SELECT id, church_id, effective_at
FROM ownership_transfer
WHERE completed_at IS NULL AND cancelled_at IS NULL
  AND effective_at < now() - interval '2 minutes'
ORDER BY effective_at, id;
```

Never move the Owner by hand: the Owner may cancel a late transfer, and the job
completes it once the cause is gone.

## When the Owner is gone for good

An Owner who can no longer sign in or hand the Church on, such as one who died,
can't start a transfer. The Platform Operator gives the Church a new Owner:

```sh
docker compose exec server bun run operator reassign-owner --environment production \
  --church '<slug>' --email '<new Owner email>' --reason '<why>'
```

- Without `--confirm` it changes nothing and prints the Church, the Owner now
  and the Owner after. Check them, then run it again with `--confirm`.
- The new Owner must already be a Church Member: invite them first if not.
- It takes effect at once, with no waiting time. Everything else is as when a
  transfer takes effect: the previous Owner becomes a ChurchAdmin, and both
  people are told. A pending transfer of that Church is cancelled first.
- The previous Owner's account stays, with its Admin access. If somebody else
  may hold it, the new Owner takes Administrador away on that person's page.
- It leaves an Operator Action with its reason. Never write a name or contact
  in the reason: "The Owner died" is enough
  ([reasons](billing-operator.md#reasons)).
