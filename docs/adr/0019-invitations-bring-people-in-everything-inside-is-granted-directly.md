# Invitations bring people into a Church; everything inside it is granted directly

Field-testing showed the cost of an invitation-only way into a Ministry: a ChurchAdmin had to send themselves a Ministry Invitation to volunteer, and leaders had to invite people already in their Church and wait for them to accept. We decided that invitations exist only to bring a person into a Church (someone new to the app, or a member of another Church): a Church Invitation, optionally paired with a Ministry Invitation. Everything granted inside a Church is direct, with no acceptance step: the `admin` Access Level, joining a Ministry (an **add**), the Ministry `leader` level and Roles. The person is told by Notification instead of being asked. We gave up the consent step on purpose: the person is already a Church Member, an Assignment binds no one (availability is the commitment), and a mistaken add is undone by ending the membership.

## Consequences

- A Ministry Invitation addressed to an existing Church Member no longer exists, except for one who volunteers in another Church (below); pending ones were revoked at rollout, and rejoining after an ended membership is a new add.
- A Church Member who is an active Volunteer in another Church cannot be added: only the person can start a Volunteer Transfer, so the Church can never move someone's volunteering for them. They are the one Church Member who still gets a Ministry Invitation (unpaired, told by Notification): accepting it is how they start the transfer, so there is always a way in (#1611, 2026-12-11).
- A Volunteer added mid-Cycle sees what their permission allows (the open AvailabilityCheck, the published Schedule) under the visibility rule, not because something was sent to them.
