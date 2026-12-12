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
| "Editar horários" on a sent Event refuses a new or changed time that has already passed, with a plain message, instead of saving it or failing with a generic error | #1594 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/cycles/$cycleId · persona:* · viewport:*` |
| "Novo evento" in a sent Cycle refuses an Event whose start has already passed, with a plain message, and notifies no leader | #1613 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/cycles/$cycleId/events/new · persona:* · viewport:*` |
| "Novo evento" defaults to the Cycle's first day before it starts and to tomorrow once it has started (its last day when tomorrow is past it) | #1602 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/cycles/$cycleId/events/new · persona:* · viewport:*` |
| "Novo ciclo" refuses a Cycle whose last day is before today, in the form before saving and on the server, so a mistyped year no longer leaves a Cycle that can never be edited or deleted | #1612 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/cycles · persona:* · viewport:*` |
| Applying a template that loses a Template Precedence without its winner adds all its blocks; the overlapping blocks are skipped only when the winner is applied too | #1603 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/cycles/$cycleId · persona:* · viewport:*` |
| A Cycle link with a malformed id shows "not found" instead of an error with "Tentar novamente" | #1607 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/cycles/$cycleId · persona:* · viewport:*`<br>`route:/app/cycles/$cycleId/events/$eventId · persona:* · viewport:*`<br>`route:/app/cycles/$cycleId/events/new · persona:* · viewport:*` |
| Saving the details of an Event that someone just cancelled is refused with a message and the review refreshes, instead of saving | #1607 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/cycles/$cycleId/events/$eventId · persona:* · viewport:*` |
| "Aplicar modelos" opened with no templates ticks a template created meanwhile in another tab, as on entry | #1607 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/cycles/$cycleId · persona:* · viewport:*` |
| Saving an unchanged template returns to the list without sending it or saying "Modelo atualizado" | #1607 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/event-templates/$templateId · persona:* · viewport:*` |
| A save error on the template form clears once the repeat changes or a time block is added or removed | #1607 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/event-templates/$templateId · persona:* · viewport:*`<br>`route:/app/event-templates/new · persona:* · viewport:*` |
| While the server is unreachable, the Ciclos and Modelos de evento pages show the error panel with "Tentar novamente" at once instead of staying blank | #1607 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/cycles · persona:* · viewport:*`<br>`route:/app/cycles/* · persona:* · viewport:*`<br>`route:/app/event-templates · persona:* · viewport:*`<br>`route:/app/event-templates/* · persona:* · viewport:*` |
| When editing or deleting a Draft, sending a Cycle, deleting an Event or saving a sent Event's details is refused because someone else changed the Cycle or Event, the reason stays on screen in a notice after the page refreshes | #1607 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/cycles/$cycleId · persona:* · viewport:*`<br>`route:/app/cycles/$cycleId/events/$eventId · persona:* · viewport:*` |
| Once a Draft is found deleted, the Cycle page drops its name and its Draft actions beside the "not found" message | #1607 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/cycles/$cycleId · persona:* · viewport:*` |
| On a computer, a single active time block of a sent Event offers "Prever alteração de horário" in its row menu, as on a phone | #1607 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/cycles/$cycleId · persona:* · viewport:desktop` |
| A refused "Excluir horário" refreshes the Cycle review behind its error | #1607 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/cycles/$cycleId · persona:* · viewport:*` |
| "Cancelar evento" or "Cancelar bloco" refused because it was already cancelled or has started refreshes the Cycle, so the stale action goes, and keeps the reason in a notice after the dialog closes | #1607 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/cycles/$cycleId · persona:* · viewport:*`<br>`route:/app/cycles/$cycleId/events/$eventId · persona:* · viewport:*` |
| An Event page that can no longer be edited (cancelled, or in a closed Cycle) is headed by the Event's name with no editing instructions, and a cancelled Event says it was cancelled | #1607 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/cycles/$cycleId/events/$eventId · persona:* · viewport:*` |
| Confirming "Prever alteração de horário" with the current start is refused with a plain message and tells no leader, instead of reporting a move | #1607 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/cycles/$cycleId · persona:* · viewport:*` |
| When "Grupos de eventos" fails to load, its error offers "Tentar novamente" | #1607 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/ministries/$ministryId/event-groups · persona:* · viewport:*` |
| "Aplicar modelos" no longer tells you to cancel leftover blocks of a sent Cycle (it only applies to a Draft); it says to delete them | #1607 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/cycles/$cycleId · persona:* · viewport:*` |
| With no filter applied and only Past Cycles left, Ciclos says there is no current or future Cycle and how many Past ones are left out, instead of talking about filters | #1607 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/cycles · persona:* · viewport:*` |
| The "Excluir este modelo?" dialog says deleting also drops the template's priorities and its place in Ministries' event groups | #1607 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/event-templates · persona:* · viewport:*`<br>`route:/app/event-templates/$templateId · persona:* · viewport:*` |
| Saving "Separar em grupos" with every group emptied saves as "Uma lista só", asking "Juntar tudo numa lista só?" first when groups were saved | #1607 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/ministries/$ministryId/event-groups · persona:* · viewport:*` |
| Template Precedences are called "Prioridades" ("Priorities" in English) everywhere on screen, matching the glossary, instead of "Precedências" | #1607 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/event-templates · persona:* · viewport:*`<br>`route:/app/event-templates/$templateId · persona:* · viewport:*`<br>`route:/app/cycles/$cycleId · persona:* · viewport:*` |
| A monthly "Dia 29", "30" or "31" in the template editor shows a hint that shorter months get no Event and points to "Último dia do mês" | #1607 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/event-templates/$templateId · persona:* · viewport:*`<br>`route:/app/event-templates/new · persona:* · viewport:*` |
| The Modelos de evento page no longer calls templates weekly ("encontros reutilizáveis"), since they can repeat monthly | #1607 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/event-templates · persona:* · viewport:*` |
