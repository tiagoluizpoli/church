# Modules depend one way, and paid Modules only enhance each other

The product is sold per Module, so every part of the code belongs to a **Module** (paid or Core) or to a **Supporting Module**. Dependencies point one way: paid Module → Core → Supporting Module. A paid Module never needs another paid Module to work, so a Church can turn any one of them on or off without breaking the rest. Two paid Modules may still **enhance** each other while both are on. Kids, for example, can use Volunteer Scheduling's Shifts to know who is on duty. The enhancement is always optional, and the Module works without it. Core reaches paid Modules only through **extension points** that it defines. Display extension points apply only while the Module is on. Integrity extension points, such as clean-up and archive or delete blockers, always apply. Each Module talks to anything outside itself through one boundary folder, guarded by lint. Supporting Modules are workspace packages that know nothing about churches, so another application can reuse them. Each one owns a mechanism, such as delivering a notification or checking a permission, while the meaning (kinds, wording, rules over Module facts) stays in the Module that uses it. Decided in [Module catalog and boundaries](https://github.com/tiagoluizpoli/church/issues/1303).

## Considered options

- **A "requires" link between paid Modules** (turning on Kids turns on Scheduling). Rejected: it makes billing and the on/off check depend on a graph, and a Church would pay for a Module it never chose.
- **Events in Core**, so that Kids can attach to them. Rejected: Events carry the whole Cycle-planning machinery. Core instead owns when the church meets (Regular Activities and the Church Programme), and Shifts reach Kids only as an enhancement.
- **Supporting Modules that know about churches** (as notifications does today, with scheduling kinds and a hidden-Event filter). Rejected: they could not be reused, and church rules would spread into them.

## Consequences

- People and how they are organised (Volunteers, Ministries, Teams, Roles, Ministry Memberships, Sectors, Ministry Invitations, Volunteer Transfer) move to Core. Volunteer Scheduling keeps Cycles, Events, Shifts, availability, Assignments, swaps, Usual Setup, Event Groups, `defaultDirection`, export and publish.
- A page that several Modules care about, such as Home, the Ministry page or Church Settings, belongs to Core, and each Module adds its own section. The admin configures a thing in one place, and each Module stores and validates its own settings.
- The permission engine is a Supporting Module: a permission catalog, roles as bundles of permissions, grants within an opaque scope, and a check that denies by default. ADR-0009 still holds: the rules and facts stay with each Module, and `AuthorityService` remains the single gatekeeper.
- Today's tangles must be removed before the boundaries can be enforced: notifications, authority, the archive and address blockers, Volunteer Transfer, the Public Church Profile, Home and the setup checklist, and the web feature imports.
