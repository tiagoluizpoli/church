# Check-in is a Supporting Module, and Kids runs on template Occurrences

> **Amended** by [Ministry shape in Core](https://github.com/tiagoluizpoli/church/issues/1368) (ADR 0022 on `research/billing`, *the church calendar is Core*): Occurrences are dropped. Kids runs on the Core calendar's EventTimeBlocks that a Ministry serving Kids serves; a one-off is an Event a ChurchAdmin adds to the open Cycle, never one a Kids leader opens by hand. "Lead time" below is Kids' own Prep time, kept per Ministry in Kids. EventTemplates sit in Core together with Cycles and Events.

## Status

accepted ([#1354](https://github.com/tiagoluizpoli/church/issues/1354), map [#1072](https://github.com/tiagoluizpoli/church/issues/1072)); builds on ADR 0019 (Modules depend one way, on `research/billing`)

## Context

Kids was designed on top of Volunteer Scheduling: a Room opened while its Ministry staffed it in a Shift, and a Check-in belonged to an EventTimeBlock. ADR 0019 then made Kids and Volunteer Scheduling separate paid Modules that never depend on each other, so a Church that buys only Kids has no Events and no Shifts, and its Rooms would never open. The owner also decided that Rooms and check-in are not Kids-only: a courses Module is expected soon and will check people in too.

## Decision

- **Check-in is a Supporting Module.** It owns the mechanism: Places, Check-in points with their fixed QR address and the Places they serve, Stays (someone at a Place during an occasion, either looked after or working there), an optional maximum that counts only those looked after, and Tag outputs with their tag queue. It knows nothing about churches or children.
- **The using Module owns the meaning.** Kids maps each Room (a Sector) to a Place, answers whether a Place is open, decides what each tag shows and whether it may be produced again, and keeps every Kids rule: Families, Guardians, Pickup codes, Calls, placement, Pickup restrictions. The Supporting Module only refuses a Stay at a Place its user says is closed.
- **Kids runs on Occurrences, not Events.** An Occurrence is one EventTemplate time block on one date, or a one-off a Kids leader opens by hand. A Ministry that serves Kids chooses the blocks it serves; its Rooms open from a lead time before them. A Check-in belongs to an Occurrence.
- **Volunteer Scheduling only enhances.** When it is on, the Event made from a block overrides the template (moved or cancelled), people assigned in the running Shift are on duty without joining, and Wrap-up time counts from the Ministry's last Shift.
- **Coverage counts who is there.** A team member joins a Room or a Check-in point, recorded as a working Stay; coverage is Children per team member present, not per person scheduled.

## Considered Options

- **Attach Kids to Events.** Rejected: Events and Shifts belong to Volunteer Scheduling, and a Kids-only Church would have none.
- **A Kids-only service calendar.** Rejected: the Church would type its meeting times twice, once in its EventTemplates and once in Kids.
- **Rooms opened only by hand.** Rejected: too much leader work every week, and nothing would open if the leader is late.
- **Team presence as Kids' own record.** Rejected by the owner: courses will need instructor presence soon, so one Stay mechanism with a looked-after/working distinction serves both.

## Consequences

- EventTemplates must sit in Core, since Kids reads them without Volunteer Scheduling; ADR 0019's catalog lists them under neither and must say so.
- A Ministry that serves Kids gets a Kids section on its Ministry page listing the template blocks it serves (ADR 0019 rule 4).
- Glossary entries that hung on Shifts or EventTimeBlocks (Room, Check-in, Check-in close, Call number, Kids team on duty, Wrap-up time) now hang on Occurrences and on who joined.
- The printing module plugs into the Check-in Supporting Module once and serves every Module that uses it.
