# Modules behaviour changes

This log records every intended behaviour change made during the modules effort
(#1534, spec #1535). The comparison harness renders `modules-baseline` and the
branch under test side by side; a difference that no entry here explains fails
the run. This file is the harness's only input about intended changes, so each
child that changes behaviour on purpose adds its rows in the same pull request.

## Columns

- **Change**: what changed, in one plain sentence.
- **Child**: the child issue or pull request that made it, as `#<number>`.
- **Reason**: exactly `no other way` or `owner decided`, followed by a
  Markdown link to the spec line or owner decision behind it.
- **Explains**: one or more keys, separated by `<br>`, each in one of the
  formats below.

## Key formats

| Key | Matches |
| --- | --- |
| `route:<path> · persona:<name> · viewport:<desktop\|phone>` | the screen of that route, for that persona, at that viewport |
| `journey:<path-inventory id>` | every step of that journey in the path inventory |
| `move:<old path> → <new path>` | a route that moved; the old screen is compared with the new one |
| `new:<path>` | a route that only the branch has |
| `removed:<path>` | a route that only the baseline has |

- The three parts of a `route:` key are joined by ` · ` (a space, U+00B7
  middle dot, a space) and always appear in this order.
- `*` stands for any value, in any part of a `route:` key, for example:
  - `route:* · persona:volunteer · viewport:phone`
  - `route:/app/schedules/* · persona:* · viewport:*`
- `move:` separates its paths with ` → ` (a space, U+2192, a space).
- Paths are route paths as the route tree names them, starting with `/`.
- Each key sits in its own backticks.

Example row, for the format only:

```md
| Change | Child | Reason | Explains |
| --- | --- | --- | --- |
| The schedules list moves under its Ministry | #1600 | no other way ([spec](https://github.com/tiagoluizpoli/church/issues/1535)) | `move:/app/schedules → /app/ministries/$ministryId/schedules`<br>`route:/app/ministries/$ministryId/schedules · persona:* · viewport:*` |
```

## Log

| Change | Child | Reason | Explains |
| --- | --- | --- | --- |
| Deleting an address chosen as another deleted address's replacement asks again where their uses go, and a refused replacement is named in the address section | #1592 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `journey:church-addresses.delete.replacement-then-deleted` |
| A published export shows a service whose spots nobody fills (as in a split by Sector) as happening, never as cancelled | #1590 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `journey:export-schedule.published.empty-block` |
| Every export format prints "Cancelado" for a cancelled Event or block; "Não haverá culto" is gone | #1590 | owner decided ([decision 7](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `journey:export-schedule.cancelled.shown` |
| Images and PDF print the "Todos servem como … / em …" line in their header, as Excel does | #1590 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `journey:export-schedule.single-role-sector` |
| With no Shift selected, a board volunteer card shows the overall answer across Shifts ("Parcial" when free on only some) | #1591 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/schedules/$ministryId/$cycleId/assign · persona:* · viewport:*` |
| After an Event template is deleted, a Ministry's "Grupos de eventos" tab drops it and shows no unsaved changes, instead of a nameless entry that blocks saving | #1593 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/ministries/$ministryId/event-groups · persona:* · viewport:*` |
| A Cycle counts as past once its last day is over, for everyone, without an admin opening Ciclos; Home stops counting its Schedules as running | #1588 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/ · persona:* · viewport:*`<br>`route:/app · persona:* · viewport:*`<br>`route:/login · persona:* · viewport:*`<br>`route:/app/dashboard · persona:* · viewport:*`<br>`journey:sign-out.account-menu` |
| A correct password in the Volunteer Transfer confirm or the last redemption step is accepted even when other people checked theirs just before; too many attempts by one person show "try again" instead of a wrong password or a final failure | #1589 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/invitations/ministry/$invitationId · persona:* · viewport:*`<br>`route:/invitations/church/$invitationId · persona:* · viewport:*` |
