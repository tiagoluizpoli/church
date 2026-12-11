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
| Declining a whole offer while signed in rejects every Ministry of the offer, not only the one opened, and no Ministry is ever granted without Church Membership | #1576 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `journey:ministry-invitation.decline.to-home`<br>`journey:ministry-invitation.decline.no-church`<br>`journey:manage-invitations.detail.declined`<br>`route:/app/people/invitations · persona:* · viewport:*`<br>`route:/app/people/invitations_/$invitationKind/$invitationId · persona:* · viewport:*` |
| Pressing the Volunteer Transfer confirm again after its answer was lost lands in the new Church, as the first press did, instead of "Este convite não está mais disponível" | #1610 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `journey:volunteer-transfer.confirm.retry-after-moved` |
| A cancelled, expired or declined invitation shows "Este convite não está disponível" to every login, instead of asking another login to switch account | #1579 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `journey:ministry-invitation.wrong-login`<br>`journey:ministry-invitation.unavailable`<br>`journey:review-church-invitation.wrong-login`<br>`journey:review-church-invitation.unavailable` |
| A Ministry leader never revives, re-sends or cancels a pending Administrador offer: their invite pairs with a live one as it is and is refused ("Esta pessoa já tem um convite pendente de Administrador…") next to an expired one; their resend sends only their own invitation; revoking their last half leaves the Administrador offer pending | #1597 | owner decided ([decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `journey:invite-to-church.ministry.joins-expired-offer`<br>`journey:invite-to-church.ministry.joins-pending-offer`<br>`journey:manage-invitations.resend.sent.admin-parent`<br>`journey:manage-invitations.revoke.ministry.last-half` |
| Accepting an invitation to a Ministry of a Church other than the Active Church lands on that Church's Home, now the Active Church | #1574 | owner decided ([issue](https://github.com/tiagoluizpoli/church/issues/1574), [decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `journey:ministry-invitation.accept.ministry-only` |
| Declining an invitation with no Active Church, or from the Church review or public page while signed in, ends on the invitation with "Convite recusado · Você recusou o convite para {igreja}." and one button home ("Ir para o início", "Escolher igreja" or "Sair"), instead of "Sem acesso à Igreja", the lobby or "Pode fechar esta página" | #1575 | owner decided ([decision](https://github.com/tiagoluizpoli/church/issues/1575#issuecomment-7611200160)) | `journey:ministry-invitation.decline.no-church`<br>`journey:review-church-invitation.decline.done`<br>`journey:redeem-church-invitation.decline.done`<br>`route:/app/invitations/ministry/$invitationId · persona:* · viewport:*`<br>`route:/app/invitations/church/$invitationId/review · persona:* · viewport:*`<br>`route:/invitations/church/$invitationId · persona:* · viewport:*` |
| When an accept, decline, join or transfer-confirm request fails outright (server error, no answer, too many requests), the page says "Algo deu errado. Tente novamente." (or "too many" on a 429) and the button stays usable, instead of showing nothing | #1578 | owner decided ([issue](https://github.com/tiagoluizpoli/church/issues/1578), [decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `journey:ministry-invitation.accept.request-failed`<br>`journey:ministry-invitation.decline.request-failed`<br>`journey:review-church-invitation.accept.request-failed`<br>`journey:volunteer-transfer.confirm.request-failed`<br>`journey:redeem-church-invitation.join.retryable` |
| On the invitation pages a passing failure (server error, no answer) no longer says something else: the public page shows "Algo deu errado. Tente novamente." with Tentar novamente when reading the invitation fails, and keeps the offer and its buttons with that message when declining or sending the code fails; "Muitas solicitações" appears only on a real 429; the signed-in Church review shows the same message on a failed decline instead of "Este convite não está disponível" | #1581 | owner decided ([issue](https://github.com/tiagoluizpoli/church/issues/1581), [decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/invitations/church/$invitationId · persona:* · viewport:*`<br>`route:/app/invitations/church/$invitationId/review · persona:* · viewport:*`<br>`journey:redeem-church-invitation.preview.retryable`<br>`journey:redeem-church-invitation.decline.request-failed`<br>`journey:redeem-church-invitation.code.request-failed`<br>`journey:review-church-invitation.decline.request-failed` |
| On the public invitation join form, "Este email já tem uma conta" is followed by "Entre para revisar e aceitar o convite." instead of repeating the title, for a plain or paired offer; a submit with errors moves focus to the first invalid field, each field is marked invalid and described by its error, and a refused code resend is announced | #1582 | owner decided ([issue](https://github.com/tiagoluizpoli/church/issues/1582), [decisions](https://github.com/tiagoluizpoli/church/issues/1563#issuecomment-7632617161)) | `route:/invitations/church/$invitationId · persona:* · viewport:*`<br>`journey:redeem-church-invitation.join.registered`<br>`journey:redeem-church-invitation.join.invalid` |
