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
| A save, create, delete or confirm made after the session ended sends the person to sign in (and back afterwards) instead of showing a "could not save" message | #1609 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/* · persona:* · viewport:*` |
| A screen that shows its own load error, no-access message or redirect no longer also shows the red error pop-up (Home, My schedule, bell, Igreja, Pessoas, Convites, Ciclos, Modelos de evento, Escalas, board, transfer review) | #1595 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/* · persona:* · viewport:*` |
| When "Carregar mais" fails in Notificações, a message says so and the button can be tried again | #1604 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/notifications · persona:* · viewport:*` |
| When what the person may do cannot be read, a gated page says so with "Tentar novamente" instead of "no access" or "not serving"; a failed background re-read keeps the last answer | #1604 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/* · persona:* · viewport:*` |
| A Shift that cannot be loaded says the problem is on our side instead of asking to check the connection | #1604 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/my-schedule/* · persona:* · viewport:*` |
| My schedule keeps showing the copy stored on the device, flagged as not refreshed, when its read fails with a server error | #1604 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/my-schedule · persona:* · viewport:*` |
| Home shows its removal, access-denied and invitation notices once per arrival; a reload or a link with notice parameters shows none and names no Church | #1604 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app · persona:* · viewport:*`<br>`route:/app/dashboard · persona:* · viewport:*` |
| A Home card that fails to load names its own part (notifications, Church name, people counts, what needs attention) instead of "Não conseguimos carregar seu Início." | #1604 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app · persona:* · viewport:*` |
| The phone top bar names Notificações, the invitation pages and the no-access page, which have no menu entry | #1604 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/notifications · persona:* · viewport:phone`<br>`route:/app/no-access · persona:* · viewport:phone`<br>`route:/app/invitations/* · persona:* · viewport:phone` |
| The Volunteer Transfer review lists the Shifts being withdrawn at the former Church's local time instead of UTC | #1604 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/invitations/ministry/$invitationId · persona:* · viewport:*` |
| After a Volunteer Transfer, Home announces "Você entrou em {Ministry}" as a plain invitation accept does | #1604 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/invitations/ministry/$invitationId · persona:* · viewport:*`<br>`route:/app · persona:* · viewport:*` |
| The no-access page asks for an invitation to a Church instead of asking an admin to "restore" access the person may never have had | #1604 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/no-access · persona:* · viewport:*` |
| Tapping a Notificações row or phone card opens its target, as the intro promises, besides the eye | #1604 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/notifications · persona:* · viewport:*` |
| A signed-in person who opens /forgot-password goes on into the app, as /login already does; /reset-password from the e-mail keeps working while signed in | #1580 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161), [#1580](https://github.com/tiagoluizpoli/church/issues/1580)) | `journey:recover-password.signed-in.*`<br>`route:/forgot-password · persona:* · viewport:*` |
| When signing out fails (server unreachable or refusing), a "Não foi possível sair. Tente novamente." message shows and "Sair" can be tried again | #1585 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161), [#1585](https://github.com/tiagoluizpoli/church/issues/1585)) | `journey:sign-out.server-unreachable` |
| A person in several Churches who signs in from a link reaches the Church lobby with that page remembered; choosing a Church lands on it (lists every Church has) or on Home (a record of another Church) | #1584 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161), [#1584](https://github.com/tiagoluizpoli/church/issues/1584)) | `journey:sign-in.return.several-churches`<br>`route:/app/select-church · persona:* · viewport:*` |
| After "Trocar para {Igreja}" on a link to another Church's record, the app opens that record instead of the new Church's Home; the menu switch keeps its rule | #1586 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161), [#1586](https://github.com/tiagoluizpoli/church/issues/1586)) | `journey:switch-church.link.confirm.switch`<br>`route:/app/switch-church-confirm · persona:* · viewport:*` |
