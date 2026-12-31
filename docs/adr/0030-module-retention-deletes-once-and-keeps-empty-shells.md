# Module retention deletes an off Module's data once and keeps empty shells

When a paid Module has been off for the whole retention period, and its Owner and Finance were warned twice, the timed job `modules.retain-off-data` deletes that Church's data in the Module once, on the deletion day, in one transaction. It runs only after the retention rule, read again under the Church lock, the calendar lock and the Module's own locks, answers "delete". For Volunteer Scheduling, the people's data goes (Assignments, availability, swap requests, the audit of Assignments, last-told Schedules, Usual Setup, Event groups) together with every Shift and participation of Events that have ended or sit in a Draft. Events still to come keep their participations as empty shells (back to the first stage, untouched) and their Shifts with no headcount. Every Ministry's Scheduling part goes back to a new Ministry's, and the Module's Notifications leave the inboxes and the outbox. Core data, Billing data, logs and backups stay. The record is `church_module.data_deleted_at` and one `module_data_deleted` audit row with no actor. Decided in spec [#1555](https://github.com/tiagoluizpoli/church/issues/1555) decisions 4 to 6, 8 and 11, built in [#1820](https://github.com/tiagoluizpoli/church/issues/1820).

Three things here surprise a reader, so they are written down:

- **It can't be undone.** A deleted row is only in the backups taken before the deletion day, for as long as they are kept, and one Church is never restored from a whole-environment backup. The two warnings, the dry run and the restore runbook's pause exist for this.
- **It runs once.** After the deletion, while the Module stays off, the calendar and membership changes keep writing what they always write (a participation for a new Event, a Shift for a new block). That data holds no person and is kept. Deleting again would only delete those rows.
- **It keeps shells.** An Event still to come keeps its participations and Shifts, empty. Turning the Module on again shows those Events as "needs headcount", and the calendar does not have to rebuild anything.

## Considered options

- **Delete on a rhythm**, every run while the Module stays off. Rejected: the rows written after the deletion hold no person. Deleting them again and again only moves the calendar's own bookkeeping out from under it, and every run would need the locks.
- **Stop writing Scheduling rows while the Module is off.** Rejected: every calendar and membership path would need a Module check, against ADR-0022 (Modules depend one way), and turning the Module on would find Events with nothing behind them.
- **Delete everything and rebuild on turn-on.** Rejected: rebuilding the participations and Shifts of Events to come means a second writer of the calendar's rows, taking the same locks as all the others, for a moment nobody waits on.

## Consequences

- A Module takes part through its retention share (`IModuleRetentionDeletionShare`), listed beside `RETENTION_SHARES`; a test fails when the two name different Modules. Each statement of a share has the Church in its own WHERE.
- "Past service always reads" no longer holds for a Retired Volunteer Profile in a Church whose Scheduling data was deleted.
- A Ministry that had stopped serving Scheduling serves it again after a deletion, with Prep and Wrap-up time 0.
- A failure rolls the whole Church back; the job goes on to the next Church, and Timed work tries the failed one again later and reports it after 5 failures.
