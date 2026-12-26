# The assignment proposal rechecks only what a placement changes

The assignment proposal (`proposeAssignments`, Montar escala › Sugerir escalas) is a greedy loop: pick the scarcest Volunteer, place them on their scarcest need, repeat. It used to recheck every Volunteer against every need after each placement, so its cost grew as placements × Volunteers × needs. That was about 1 million eligibility checks on the dev seed's Kids Schedule, and a Kids Ministry 4× bigger in people and places took 4.2 s. We decided to build the eligible (Volunteer, need) pairs once and, after each placement, update only the pairs it can change: the placed Volunteer's own, and the placed need's once it is full (#1489). The output is identical, and that 4× Kids run takes 0.69 s. We dropped keeping the full recheck, which was simpler but grows too fast as Ministries grow.

This is correct only because every eligibility rule (`assignment-eligibility.ts`) reads nothing but:

- the Volunteer's own bookings (already on the Shift, double-booked);
- the need's own fill (full);
- facts fixed for the whole run (now, Roles, availability, unavailable marks, cancellation).

A placement changes one Volunteer's bookings and one need's fill, so no other pair can change.

## Consequences

- A new eligibility rule must read only those three kinds of facts. A rule that reads **other Volunteers' Assignments** would break the update without any error, for example "no two people from the same family on one Shift" or "a newcomer only next to an experienced Volunteer". The owner considers such rules out of scope (2026-12-08). If one is ever needed, either recheck that rule's pairs after each placement as well, or go back to the full recheck.
- `tests/modules/scheduling/domain/services/scheduling/assignment-proposal.incremental.test.ts` runs random placement sequences on 300 generated Schedules and compares the kept pairs with a full recheck after every placement. It covers today's rules only and does **not** cover a rule that reads other Volunteers' Assignments: that case is left for when such a rule is real. `assignment-proposal.golden.test.ts` locks the exact proposal on the seed's Kids facts.
- What remains of the cost is picking the next placement (`choosePlacement` rebuilds its counts from the pairs each step). It grows as placements × pairs, not cubically, and it can be made incremental too if a Ministry ever needs it.
