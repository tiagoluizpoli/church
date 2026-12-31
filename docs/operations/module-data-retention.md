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
- A warning counts once the Owner's bell is stored, and only for the attempt
  still marked queued: a bell of an attempt the job dropped, or that was queued
  again, counts for nothing. It counts for 30 (or 7)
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
- `deletion day`: the first day a deletion may run, which the counted warnings
  name; later than the period's end if a warning counted late;
- each warning: `not queued`; `queued <time>, not counted yet`;
  `counted <time> (queued <time>)`; or `failed, not stored (queued <time>)`
  when the outbox gave up on the Owner's bell of the attempt still marked
  queued (an older attempt's failure, or a Finance copy failing, isn't shown);
- what the job would do now: `waits: <reason>` (`first-of-the-month` on a
  1st), `would queue the first/last warning, naming <day>`, or `would delete`;
  prefixed `paused; held:` while paused;
- or `skipped: <rule>` instead: `no-retention-share` (the Module has no share
  in retention yet), `turn-off-waiting`, `on`, `never-turned-on`,
  `already-deleted` (with `data deleted at` and the two warnings' times);
- `rows a deletion running now would take (more Events end before the real
  day)`: the Church's rows each step would remove or, where the name ends in
  `_reset`, put back to a new Ministry's or an untouched stage, with the
  Module's Notifications and outbox rows. The names are those the deletion
  records in [`rows`](#the-deletion); only `ministry_scheduling_settings_added`
  isn't counted, as it writes rows and takes none. On the real day the numbers
  can be higher. A Module with no share in retention has no such list.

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
no failure, can mean the ownership changed before the bell was delivered:
only the bell of whoever is the Owner when it is stored counts. A new Owner who
got the warning as Finance has it, so it counts; it stays uncounted only when
the new Owner got no copy. The same statement queues it again, this time for
the new Owner.

## After a database restore

A restore brings back the backup's retention state: the period, the warnings
counted and since when each Module is off. After the backup a Church may have
turned a Module on, or on and off again, and the period may have changed, so
the job could delete data the Church kept, or delete without two new warnings.
The [restore steps](backups.md#database-restoration) therefore pause the job
before the app starts, and keep it paused until all of this is done:

1. Before starting the compose, set `module_retention_paused` to `true` with
   the SQL above.
2. Restore the backup of the damaged state (restore step 4) into the isolated
   check database (`church_restore_check`), as in restore step 2. It is the
   last known state: read `module_retention_months` and each Church's
   `church_module` rows (`is_on`, `changed_at`) there. Drop it when done.
3. Put `module_retention_months` back to what it was before the restore, with
   the SQL above (no row there: delete the restored row, or store `12`).
4. Clear every retention mark of every Module that is off, so that two new
   warnings and at least 30 days always come before a deletion:

   ```sql
   UPDATE church_module
   SET retention_from = NULL, retention_deletion_on = NULL,
     retention_first_queued_at = NULL, retention_last_queued_at = NULL,
     retention_first_warned_at = NULL, retention_last_warned_at = NULL
   WHERE is_on = false;
   ```

5. Start the app and run the dry run.
6. For each Church it lists, compare on or off, and off since when, with the
   last known state: the check database of step 2 first, then the incident's
   notes, the Church's own word and, while the logs keep them (30 days), the
   `[ModuleRetention]` lines the job logged before the restore.
   - On before the restore: turn it on by hand in Módulos, as the Owner would.
   - Off in both, but off since a later moment (turned on and off again after
     the backup): set `changed_at` to that moment, with its offset (for
     example `2028-04-01T10:00:00-03:00`). Never turn it on and off for this:
     turning on starts paid service.

     ```sql
     UPDATE church_module
     SET changed_at = '<off since, from the last known state>'
     WHERE church_id = '<church id>' AND module = '<module>'
       AND is_on = false AND changed_at < '<off since, from the last known state>';
     ```

     Of an off Module, only the retention job and the dry run read
     `changed_at`, and no constraint involves it. The statement changes
     nothing on a Module that is on, or already off since then.
7. Run the dry run again: each Church as it was, with no warning counted.
8. Set `module_retention_paused` back to `false`.

The statements of steps 4 and 6 are run as written in the retention
integration tests.

## Rolling back past `0135_module_retention`

The version before 0135 doesn't know the two warnings' kinds: an inbox that
holds one of them fails to list ("Unknown Notification kind"), and its outbox
worker fails on a pending one. Before rolling back past 0135:

1. Set `module_retention_paused` to `true` with the SQL in
   [the settings](#the-settings), so nothing new is queued.
2. Clear the retention marks of every Module that is off, with the statement
   of step 4 of [after a database restore](#after-a-database-restore). A
   counted warning keeps its mark otherwise, and after deploying forward the
   data could be deleted although its bell left the Owner's inbox.
3. Delete the two kinds' Notifications and their pending outbox rows:

   ```sql
   DELETE FROM notification
   WHERE kind IN ('module_data_deletion_soon', 'module_data_deletion_week');
   DELETE FROM outbox_message
   WHERE status IN ('pending', 'processing')
     AND payload->>'kind' IN ('module_data_deletion_soon', 'module_data_deletion_week');
   ```

4. Roll back. After deploying forward again, set the pause back to what it
   was: each Church then gets two new warnings and at least 30 days.

The migration carries no marker for this: no warning can exist before a
Module has been off for about 11 months. The statements of steps 2 and 3 are
run as written in the retention integration tests.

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
