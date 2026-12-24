# An off Module's data: retention

When a paid Module is turned off, its Church's data in that Module is kept for
the retention period, then deleted (spec
[#1555](https://github.com/tiagoluizpoli/church/issues/1555)). The Owner and
Finance are warned twice before. The timed job `modules.retain-off-data` runs
every hour, counts the time off, queues the warnings and, on the deletion day,
deletes the data once ([ADR-0030](../adr/0030-module-retention-deletes-once-and-keeps-empty-shells.md)).
The dry run below shows what it would do.

## The settings

Both are rows of `runtime_configuration`, one for the whole platform, read on
every run: there is no settings page, cache or restart.

- `module_retention_months`: a JSON number, whole months from 12 to 60. With no
  row, or any other value (11, 61, a fraction, text, `null`), it is 12, and
  each run logs
  `[ModuleRetention] module_retention_months is not a whole number of months from 12 to 60; using 12`
  at error level (the value itself is never logged).
- `module_retention_paused`: `true` pauses the job; no row or `false` doesn't.
  Anything else (`"yes"`, `1`, an object) also pauses it, and each run logs
  `[ModuleRetention] module_retention_paused is neither true nor false; paused`
  at error level. While paused, the job sends no warning and deletes nothing,
  and logs one line per run: `[ModuleRetention] paused by module_retention_paused: no warning sent, nothing deleted`.

Set either with SQL, connected to the environment's own database. It works the
same while the app is down, and the job reads the row before its first write
after the app starts:

```sql
INSERT INTO runtime_configuration (code, value)
VALUES ('module_retention_paused', 'true')
ON CONFLICT (code) DO UPDATE SET value = EXCLUDED.value, updated_at = now();
```

Use `'false'` to lift the pause, and `'module_retention_months', '18'` to
change the period. The value has no inner quotes: `'"true"'` is text, and
pauses with an error. When this ships, store `12` and `false` so that neither
is reported as missing.

## The dates

- The deletion day is the day the Module went off, in the Church's time zone,
  plus the period. A deletion day on the 1st moves to the 2nd.
- The first warning is due 30 days before, the second 7 days before; one due
  on a 1st goes the day before.
- Nothing goes out or is deleted on a 1st, also when a day was missed (the
  server was down): a warning or deletion due then waits for the 2nd, and a
  warning sent on the 2nd names the day counted from the 2nd.
- A warning counts once the Owner's bell is stored. It counts for 30 (or 7)
  days, so a warning sent late moves the deletion day later. The second
  warning waits for the first to count, and the deletion waits for the second.
- The first counted warning fixes the day: a shorter period later never moves
  it earlier. A longer period drops both warnings, and they start again for
  the new day.
- Turning the Module on stops the count; turning it off again starts a new
  one, and the old warnings count for nothing.

## The dry run: `operator retention-status`

```sh
bun run --cwd apps/server operator -- retention-status --environment <environment>
```

It refuses any environment but the one it is connected to, and refuses until
`operator setup-identity` has run; it writes nothing (no row, no Operator
Action) and prints no person's data. It prints the period and
whether the job is paused, then each Church with a paid Module off:

- `Church <slug> (<id>), Module <module>` and `off since`;
- `deletion day` (the day the warnings name) and `deletes from` (the first day
  a deletion may run, later if a warning counted late);
- each warning: `not queued`; `queued <time>, not counted yet`;
  `counted <time> (queued <time>)`; or `failed, not stored (queued <time>)`
  when the outbox gave up on the Owner's bell (a Finance copy failing doesn't
  count, and isn't shown);
- what the job would do now: `waits: <reason>` (`first-of-the-month` on a
  1st), `would queue the first/last warning, naming <day>`, or `would delete`;
  prefixed `paused; held:` while paused;
- or `skipped: <rule>` instead: `no-retention-share` (the Module has no share
  in retention yet), `turn-off-waiting`, `on`, `never-turned-on`,
  `already-deleted` (with `data deleted at`);
- `rows a deletion would take`: the Church's row count in each table the
  Module marks `delete`.

## A warning that failed for good

If the Owner's bell failed for good (the dry run's `first warning failed, not
stored` or `last warning failed, not stored`), the warning never counts and
nothing is deleted. To send it again, fix the cause (usually the Owner's email
or the outbox), then clear its queued mark; the next run queues it again for
the Owner and Finance, naming the day counted from that run.

The first warning:

```sql
UPDATE church_module
SET retention_first_queued_at = NULL
WHERE church_id = '<church id>' AND module = '<module>'
  AND retention_first_warned_at IS NULL;
```

The second (last) warning:

```sql
UPDATE church_module
SET retention_last_queued_at = NULL
WHERE church_id = '<church id>' AND module = '<module>'
  AND retention_last_warned_at IS NULL;
```

Each changes nothing once its warning counted. Both are run as written in the
retention integration tests.

A warning shown as `queued <time>, not counted yet` for more than a day, with
no failure, can mean the ownership changed before the bell was delivered: only
the Owner's bell counts, and the bell went to the Owner of that time. The same
statement queues it again, this time for the new Owner.

## After a database restore

A restore can bring back a Module that was turned on after the backup as off,
with its warnings counted, so the job might delete data the Church kept. The
[restore steps](backups.md#database-restoration) therefore pause the job
before the app starts:

1. Before starting the compose, set `module_retention_paused` to `true` with
   the SQL above.
2. Start the app and run the dry run.
3. For each Church it lists, compare with what the Church had before the
   restore: the incident's notes, the Church's own word, and, while the logs
   keep them (30 days), the `[ModuleRetention]` lines the job logged before
   the restore (each warning queued, with its day). Turn a Module that
   was on again on by hand, as the Owner would, in Módulos.
4. Set `module_retention_paused` back to `false`.

## The deletion

On the deletion day the job deletes the Module's data of that Church in one
transaction, under the Church lock, the calendar lock and the Module's own
locks, after reading the rule again under them. A failure rolls the whole
Church back, the next Church is still deleted, and Timed work tries the failed
one again later; it reports after 5 failures (`timedWork.reportAfterFailures`).
Billing's records stay whole: Bills (a waived one too), Courtesy periods
(`courtesy_period`) and the Operator Action log (`operator_action`). No
statement of the deletion names them, and no foreign key reaches them from a
row it deletes. After the commit the job logs:

```text
[ModuleRetention] deleted scheduling for church <churchId> off since <YYYY-MM-DD>
```

The record is `church_module.data_deleted_at` and one `identity_audit` row of
action `module_data_deleted`, with no actor (the job) and these details:

```json
{
  "module": "scheduling",
  "changedAt": "<when it was turned off>",
  "firstWarnedAt": "<the 30-day warning's bell>",
  "lastWarnedAt": "<the 7-day warning's bell>",
  "rows": { "<table or step>": 0 }
}
```

`rows` counts what each step removed, added or reset. The dry run then
answers `skipped: already-deleted` for that Church until it turns the Module
on and off again.

To check one:

```sql
select church_id, module, data_deleted_at from church_module
where data_deleted_at is not null;
select church_id, timestamp, details from identity_audit
where action = 'module_data_deleted' order by timestamp desc;
```

## A Church asks for its data after the deletion

The deleted rows are gone from the database. They are in the backups taken
before the deletion day only for as long as those backups are kept
([recovery pools](backups.md#recovery-pools)), and restoring one Church from a
whole-environment backup is not supported: tell the Church its data was
deleted on that day after two warnings, and that it cannot be recovered.
