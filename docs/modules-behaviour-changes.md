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
| With no Shift selected, a board volunteer card shows the overall answer across Shifts ("Parcial" when free on only some) | #1591 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/schedules/$ministryId/$cycleId/assign · persona:* · viewport:*` |
| A correct password in the Volunteer Transfer confirm or the last redemption step is accepted even when other people checked theirs just before; too many attempts by one person show "try again" instead of a wrong password or a final failure | #1589 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/invitations/ministry/$invitationId · persona:* · viewport:*`<br>`route:/invitations/church/$invitationId · persona:* · viewport:*` |
| After a Schedule is published, a Volunteer who already confirmed their availability may still offer for an open spot, like one who never answered | #1600 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/availability/$checkId · persona:* · viewport:*`<br>`route:/app/availability · persona:* · viewport:*`<br>`route:/app/ · persona:* · viewport:*` |
| The availability answers list a Volunteer who cannot serve any Shift under "Indisponíveis", apart from "Disponíveis parcialmente" (some Shifts off) | #1614 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/schedules/* · persona:* · viewport:*` |
| Counts of one read in the singular: "1 indisponibilidade após a escala", "Publicada · 1 …", "Enviar atualizações (1 pessoa)", "falta 1" in the Swap request reason | #1608 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/schedules/* · persona:* · viewport:*`<br>`route:/app/ · persona:* · viewport:*`<br>`route:/app/my-schedule/* · persona:* · viewport:*` |
| The Schedules list stays on screen when a background refresh fails, instead of turning into an error | #1608 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/schedules/ · persona:* · viewport:*` |
| An availability request with nothing left to answer says so, instead of asking to turn off Shifts or saying the answer can still be sent | #1608 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/availability/$checkId · persona:* · viewport:*` |
| When the Schedule was already asked in another tab, the Ask dialog stays open with the refusal; closing it shows the asked Schedule | #1608 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/schedules/$ministryId/$cycleId/ · persona:* · viewport:*` |
| The availability answers no longer show "Prazo vencido" once everyone has answered, matching the Respostas meter | #1608 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/schedules/* · persona:* · viewport:*` |
| "Mover" on the board, and dragging a chip, offer only Sectors with room left | #1608 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/schedules/$ministryId/$cycleId/assign · persona:* · viewport:*` |
| Publishing mid-period counts open spots only on Shifts that have not started, under live Sectors and Roles, as the Schedules list does, so it no longer asks to confirm gaps on past Shifts | #1608 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/schedules/* · persona:* · viewport:*` |
| When another tab already sent the updates, pressing "Enviar atualizações" refreshes the board so the button goes away | #1608 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/schedules/$ministryId/$cycleId/assign · persona:* · viewport:*` |
| While a leader's cover can still be undone, the requester's Assignment page reads as a sent request ("Você continua escalado") without "Sua vaga era", as the notice does | #1608 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/my-schedule/$assignmentId · persona:* · viewport:*` |
| "Retirar pedido" after a leader already covered the request closes and shows the current state instead of a false failure | #1608 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/my-schedule/$assignmentId · persona:* · viewport:*` |
| A block's breadcrumb no longer ends in "Slots" while the block loads, fails or is unknown | #1608 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/schedules/$ministryId/$cycleId/slots/$timeSlotId · persona:* · viewport:*` |
| The availability request list's error says the problem is on our side instead of asking to check the connection | #1608 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/availability · persona:* · viewport:*`<br>`route:/app/ · persona:* · viewport:*` |
| An availability Deadline before the Church's today is refused when asking or editing it, and the date pickers do not offer it | #1608 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/schedules/* · persona:* · viewport:*` |
| When the server fails, board actions (assigning, moving, publishing, sending updates) show their own failure message instead of the server's "Algo deu errado. Tente novamente." | #1608 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/schedules/$ministryId/$cycleId/assign · persona:* · viewport:*` |
| A Volunteer or member opening a Schedule board link (including a swap alert) sees "Só líderes podem abrir esta página" with a way back to Início, instead of "your account is not linked to any Church" or an "Algo deu errado" page | #1608 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/schedules/$ministryId/$cycleId/assign · persona:* · viewport:*` |
| A published Schedule with changes to send reads "Publicada · N pessoas a avisar", naming the people it counts, instead of "N alterações não enviadas" | #1608 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/schedules/ · persona:* · viewport:*`<br>`route:/app/ · persona:* · viewport:*` |
| A swap request closed by a board move names where the volunteer now serves ("seu líder mudou você para {função} em {setor}") instead of "seu líder fez a alteração" | #1608 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/my-schedule/$assignmentId · persona:* · viewport:*` |
