# The church calendar is Core, and Modules only staff it

EventTemplates, Recurrence, template precedence, Cycles, Events and EventTimeBlocks belong to **Core**, whatever Modules a Church has on. They answer "when does this church meet?", which every Module that runs on gatherings needs: Kids opens its Rooms for the Event blocks its Ministries serve, with or without Volunteer Scheduling. Which blocks a Ministry serves (usually, per template block, and actually, per EventTimeBlock) is a Core fact too. Volunteer Scheduling keeps only what staffs a block: Shift split and headcounts, Shifts, availability, Assignments, swaps, Event Groups, Schedules and `defaultDirection`. Each Module that runs on Events adds its own step when a Cycle **opens** (formerly *sent*), and its own columns to the Ministry's block grid through Core's display extension point, so the screens look as they do today. This supersedes ADR-0022's rejection of "Events in Core" and its list of what Scheduling keeps. Decided in [Ministry shape in Core](https://github.com/tiagoluizpoli/church/issues/1368).

## Considered options

- **Events stay in Scheduling; Kids runs on template Occurrences** (ADR-0022 with the Kids ADR's Occurrences). Rejected: Kids needed two paths, Occurrences when Scheduling is off and Events when it is on, and a hand-opened one-off that the calendar never saw.
- **Calendar in Core, but "serves this block" stays in Usual Setup.** Rejected: whether a Ministry works at a block is a fact about the Ministry that Kids needs without Scheduling.
- **A Core switch that turns the calendar on only while a Module needs it.** Rejected: a Cycle alone gives nothing a free Church lacks (Public Events and the Church Programme were Core already), and the block grid already shows only for a Ministry that serves a Module that runs on Events.

## Consequences

- A Church without Volunteer Scheduling that wants Kids must open a Cycle; creating one fills it from its templates.
- The Cycle's *Send to Ministries* and the states *Draft · Sent · Past* become *Open the Cycle* and *Draft · Open · Past* in code, API and UI, so "publish" stays reserved for Schedules.
- Usual Setup is stored in two places (the serves tick in Core, Shift split and headcounts in Scheduling) but stays one screen, proven unchanged by before-and-after screenshots.
- Until a Module needs the block grid without Scheduling, the Usual Setup screen and its two operations stay Scheduling's and write the serves tick through Core in the same transaction; that first Module builds Core's own grid ([#1541](https://github.com/tiagoluizpoli/church/issues/1541)).
- Prep time and Wrap-up time are not Core: each Module keeps its own pair in its part of each Ministry.
