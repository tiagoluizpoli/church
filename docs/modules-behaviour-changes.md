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
| The public Church page links the Church website under its name | #1601 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/$slug · persona:* · viewport:*` |
| A Ministry that is only "Não serve" in upcoming Events, or serves only cancelled ones, can be archived; the refusal says how to unblock it | #1596 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/ministries/$ministryId/settings · persona:* · viewport:*` |
| Demoting or removing a Ministry's last leader warns that the Ministry will have no leader | #1598 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/people/$memberId · persona:* · viewport:*`<br>`route:/app/ministries/$ministryId/members · persona:* · viewport:*` |
| "Editar funções" refuses to leave a volunteer with no active Role: Save is disabled and says why | #1599 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/people/$memberId · persona:* · viewport:*`<br>`route:/app/ministries/$ministryId/members · persona:* · viewport:*` |
| A Church Member who volunteers in another Church can be invited to a Ministry (accepted as a Volunteer Transfer); the add refusal says to invite them | #1611 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/people/$memberId · persona:* · viewport:*`<br>`route:/app/ministries/$ministryId/members · persona:* · viewport:*`<br>`route:/app/people/invitations · persona:* · viewport:*` |
| Igreja settings: keep another admin's link change; say why the Main Address cannot be deleted; date Events in the "address in use" dialog; state the 50-item limit next to Contacts, addresses and Social Links; say on its row when another admin removed an address; report a taken link and a taken CNPJ in one save; note that a private Main Address keeps its bairro and city public; ask before leaving with unsaved edits. Invitations: "Enviar convite" disabled while the Ministry list failed; the cancel-invite confirmation stays open while cancelling and says the link stops working only when no other pending invite shares it; an unknown Ministry filter is dropped. Church access: the confirmation ignores Escape while saving; the last Administrador's "Remover Administrador" is disabled with the reason; a change someone else already made says nothing changed. The Volunteer Transfer error is read out and the password field autocompletes. The public Church page shows the reconnecting state when the server is unreachable | #1605 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/church-identity · persona:* · viewport:*`<br>`route:/app/people/invitations · persona:* · viewport:*`<br>`route:/app/people/invitations/$invitationKind/$invitationId · persona:* · viewport:*`<br>`route:/app/people/$memberId/access · persona:* · viewport:*`<br>`route:/app/ministries/$ministryId/members · persona:* · viewport:*`<br>`route:/app/invitations/ministry/$invitationId · persona:* · viewport:*`<br>`route:/invitations/church/$invitationId · persona:* · viewport:*`<br>`route:/$slug · persona:* · viewport:*` |
| People and Ministries: the Role filter never reads "Todas" while filtered; a member who already left says so and the list refreshes; needs-review Ministries show a "Precisa de revisão" badge (filter and chip use the same words); archive blocker Cycle links say they open a new tab; add-member and Sector archive failures say what failed, and Sector archive keeps a retry; the undo toast counts on the server clock; a usual setup block link on a phone is announced with all it shows; the usual setup editor asks before leaving unsaved changes; Funções and Setores share their empty and error states, and their add/rename dialogs use the phone drawer; removing yourself reads in the first person; an unknown Ministry filter on Pessoas is dropped; a failed Sectors or Roles read shows a retryable error instead of the setup guide; the workspace load error is singular | #1606 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/app/ministries · persona:* · viewport:*`<br>`route:/app/ministries/$ministryId/* · persona:* · viewport:*`<br>`route:/app/people · persona:* · viewport:*`<br>`route:/app/people/$memberId · persona:* · viewport:*`<br>`route:/app/schedules/* · persona:* · viewport:*` |
