# Visibility follows state and permission; Notifications are only a heads-up

Field-testing showed a Volunteer who joined a Ministry after the leader asked for availability got no AvailabilityCheck until the next reminder, and none at all once the Schedule was published, because checks were created only by the leader's Ask and Remind. We decided that what a Church Member can see comes only from the current state and their permission (Ministry Membership, the Roles they hold, the leader level, ChurchAdmin). A send action (ask for availability, publish, send updates, send a Cycle) only changes state and sends a Notification as a heads-up, and a Notification is never the only way to reach its target. The alternative we dropped was per-send snapshots: whoever was eligible when the leader pressed the button got the thing, and everyone else waited for the next send.

## Consequences

- While a Schedule is asking for availability, anyone who becomes eligible (added to the Ministry, an accepted invitation, or a Role a Shift needs) gets their AvailabilityCheck at once and counts as not confirmed yet. Nobody is ever assigned automatically.
- Once the Schedule is published no new check opens; the leader assigns directly, and the Volunteer's first Assignment in a published Schedule tells them at once.
- Losing every needed Role withdraws the check, as leaving the Ministry does; regaining eligibility in the same ask reopens it as not confirmed yet, with the earlier answers kept.
- Every current member of a Ministry sees its published Schedules, with or without an Assignment.
