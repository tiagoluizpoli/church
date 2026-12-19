# Turning a Module off

The Owner or an Admin turns a Module off for their Church. It applies at once,
unless a time block of the Church is running: then it waits until none is, or
until a longest wait has passed. The longest wait is one setting for the whole
platform: no Church can change it.

## The longest wait

- It is the row `module_turn_off_max_wait` in `runtime_configuration`: a JSON
  number, in whole hours, at least 1.
- With no row it is 24 hours. Any other value (0, a negative or broken number,
  text, `null`) also means 24. Each turn-off that has to wait with one logs
  `[ChurchModules] module_turn_off_max_wait is not a whole number ...` at error
  level, with the server's other errors (the value itself is never logged).
- It is read when a turn-off starts to wait and fixed into that row's
  `off_latest_at`. Changing it leaves a waiting turn-off alone.
- There is no settings page, cache or restart: the next turn-off reads the row.

### Changing it

Connect to the environment's own database and run, here for 6 hours:

```sql
INSERT INTO runtime_configuration (code, value)
VALUES ('module_turn_off_max_wait', '6')
ON CONFLICT (code) DO UPDATE SET value = EXCLUDED.value, updated_at = now();
```

The number has no inner quotes: `'"6"'` is text, and means 24. Check it with
`SELECT value FROM runtime_configuration WHERE code =
'module_turn_off_max_wait';`. Delete the row to return to 24 hours.

## When one doesn't take effect

The timed job `modules.apply-turn-offs` looks at every waiting turn-off every
minute, each Church in its own transaction. One that fails leaves its Church as
it was, doesn't stop the others in that run, and is tried again on the next one.
So does one whose Church is locked by something else for more than 5 seconds. The
run counts as failed, so the [Timed work alert](alerting.md#logs-grafana) fires
at the 5th in a row. As for every timed job, each failure in a row doubles the
wait before the next run, up to an hour, for every Church. This names the
turn-offs that are late:

```sql
SELECT church_id, module, off_requested_at, off_latest_at
FROM church_module
WHERE off_requested_at IS NOT NULL
  AND off_latest_at < now() - interval '2 minutes'
ORDER BY off_latest_at, church_id, module;
```

Never write `church_module` by hand: the change would miss the audit. An Admin
may cancel a late turn-off, and the job applies it once the cause is gone.
