# Modules behaviour changes

This log records every intended behaviour change made during the modules effort
(#1534, spec #1535). The comparison harness renders `modules-baseline` and the
branch under test side by side; a difference that no entry here explains fails
the run. This file is the harness's only input about intended changes, so each
child that changes behaviour on purpose adds its rows in the same pull request.
Rows for changes the baseline already contains move to
[`modules-behaviour-changes-in-baseline.md`](modules-behaviour-changes-in-baseline.md),
which the harness does not read.

## Bugs found

A bug found during the effort is not fixed inside a behaviour-identical step
and does not get its own issue: add it as a checklist item to the bug bucket
[#1655](https://github.com/tiagoluizpoli/church/issues/1655), saying what
happens, where it was found and how to reproduce it.

## Columns

- **Change**: what changed, in one plain sentence.
- **Child**: the child issue or pull request that made it, as `#<number>`.
- **Reason**: exactly `no other way`, `owner decided` or `code review #1535`,
  followed by a Markdown link to the spec line, owner decision or review
  finding behind it.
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
| `api:<operationId>` | the OpenAPI operation with that `operationId`; an operation without one is named `<METHOD> <path>`, for example `api:GET /api/auth/{*}` |

- The three parts of a `route:` key are joined by ` · ` (a space, U+00B7
  middle dot, a space) and always appear in this order.
- `*` stands for any value, in any part of a `route:` key, for example:
  - `route:* · persona:volunteer · viewport:phone`
  - `route:/app/schedules/* · persona:* · viewport:*`
- `move:` separates its paths with ` → ` (a space, U+2192, a space).
- Paths are route paths as the route tree names them, starting with `/`.
- Each key sits in its own backticks.
- `api:` keys explain a difference in the OpenAPI document, not a screen:
  `bun run validate:openapi-unchanged` generates the document at the merge
  base with `develop-modules` and at the branch, and fails on any byte
  difference unless every changed operation (added, removed or altered) has
  its key in a row added to the log since that merge base: a key explains a
  change only when more rows of the Log table carry it than at the merge
  base, so an earlier row, reworded or not, explains only its own change, and
  a key twice in one row counts once. A difference outside every
  operation, such as `info` or `tags`, has no key and always fails. The
  comparison harness compares screens, so it must skip `api:` keys.

Example row, for the format only:

```md
| Change | Child | Reason | Explains |
| --- | --- | --- | --- |
| The schedules list moves under its Ministry | #1600 | no other way ([spec](https://github.com/tiagoluizpoli/church/issues/1535)) | `move:/app/schedules → /app/ministries/$ministryId/schedules`<br>`route:/app/ministries/$ministryId/schedules · persona:* · viewport:*` |
```

## Log

| Change | Child | Reason | Explains |
| --- | --- | --- | --- |
| Deleting an address that earlier deleted addresses chose as their replacement lists all their templates by name and all their Events by start in one list, instead of address by address | #1535 | code review #1535 ([spec](https://github.com/tiagoluizpoli/church/issues/1535)) | `journey:church-addresses.delete.replacement-then-deleted` |
| The inbox data of `ministry_invitation` always carries its offer facts and frozen Church identity, `availability_opened` and `availability_reminder` always carry `checkId`, and each `event_cancelled` Shift always names its Ministry; these fields are required in the notification list and the volunteer dashboard preview | #1664 | owner decided ([spec](https://github.com/tiagoluizpoli/church/issues/1537)) | `api:getNotifications`<br>`api:getVolunteerDashboard` |
| The bell and inbox no longer show the short "You were invited to {Ministry}" wording kept for invitation notices stored without their offer facts, and an availability notice no longer opens the availability list when it has no check; such rows are no longer stored | #1664 | owner decided ([spec](https://github.com/tiagoluizpoli/church/issues/1537)) | `route:/app/notifications · persona:* · viewport:*`<br>`route:/app/ · persona:* · viewport:*` |
| The inbox list, unread count and mark-all-read stop skipping `schedule_published` rows stored without their frozen Schedule facts, and the outbox stops replaying html-only emails and rendering notices queued before the Church identity; such rows are no longer stored (reset local databases with `db:bootstrap`) | #1664 | owner decided ([spec](https://github.com/tiagoluizpoli/church/issues/1537)) | `api:getNotifications` |
| The `transfer_ministry_digest` and `transfer_leaderless_ministry` notices store the withdrawn Assignments (actual Shift start and end, Event title, Role and Sector names) in their data when the transfer commits, and the digest email reads them from there instead of from `assignment_audit` at delivery; the email is unchanged | #1669 | owner decided ([spec](https://github.com/tiagoluizpoli/church/issues/1538)) | none: no screen or OpenAPI operation changes |
| Wide form dialogs on desktop keep their footer button clickable when the form is taller than the window | #1666 | owner decided ([decision](https://github.com/tiagoluizpoli/church/issues/1655)) | `route:/app/event-templates/new · persona:* · viewport:desktop`<br>`route:/app/event-templates/$templateId · persona:* · viewport:desktop`<br>`route:/app/cycles/$cycleId/ · persona:* · viewport:desktop`<br>`route:/app/people/ · persona:* · viewport:desktop`<br>`route:/app/people/invitations · persona:* · viewport:desktop`<br>`route:/app/people/$memberId/ · persona:* · viewport:desktop`<br>`route:/app/ministries/$ministryId/members · persona:* · viewport:desktop` |
| The Ministry responses of `listMinistries`, `listMinistryDirectory`, `createMinistry`, `getMinistry` and `renameMinistry` no longer carry `defaultDirection`; `setMinistryDefaultDirection` still returns it | #1674 | owner decided ([spec](https://github.com/tiagoluizpoli/church/issues/1539)) | `api:listMinistries`<br>`api:listMinistryDirectory`<br>`api:createMinistry`<br>`api:getMinistry`<br>`api:renameMinistry` |
| The Event endpoints `getScheduleBuilderData` (`GET /api/v1/events/schedule-builder`) and `listEvents` (`GET /api/v1/events/`) are removed; no screen, browser test or tool called them | #1688 | owner decided ([spec](https://github.com/tiagoluizpoli/church/issues/1541)) | `api:getScheduleBuilderData`<br>`api:listEvents` |
| The Cycle, Event and EventTimeBlock responses of nine calendar operations no longer carry each block's `requirements` (people needed), which no calendar screen reads; Prepare and Assign still return it | #1689 | owner decided ([spec](https://github.com/tiagoluizpoli/church/issues/1541)) | `api:getCycle`<br>`api:createPlanningEvent`<br>`api:updatePlanningEvent`<br>`api:updatePlanningEventDetails`<br>`api:movePlanningEvent`<br>`api:editPlanningEvent`<br>`api:movePlanningEventTimeBlock`<br>`api:createPlanningEventTimeBlock`<br>`api:updatePlanningEventTimeBlock` |
| Sending a Cycle pre-fills a Ministry created after the Draft's Events from its Usual setup (blocks, Shifts and people needed), and the Send summary counts it; before, only a Ministry that existed when the Events were made was pre-filled | #1690 | owner decided ([spec](https://github.com/tiagoluizpoli/church/issues/1541)) | none: no journey in the path inventory creates a Ministry and then sends the Cycle |
| The clean-up of sent messages no longer runs at every restart, only when an hour has passed since it last succeeded; a failed clean-up no longer delays messages already claimed | #1721 | owner decided ([spec](https://github.com/tiagoluizpoli/church/issues/1548)) | none: no screen or OpenAPI operation changes |
| A Church has one Owner, its first admin. Nobody, the Owner included, can change the Owner's Church-wide role: `changeChurchAccess` answers 409 `CHURCH_OWNER_ROLE_FIXED`. The Owner's Ministry roles change as before | #1714 | owner decided ([spec](https://github.com/tiagoluizpoli/church/issues/1543)) | `api:changeChurchAccess` |
| Accepting a Ministry Invitation now waits for another change of the same person at that moment: their Volunteer Transfer out of that Church, or somebody adding, ending, undoing or lowering them in that Ministry, or a second acceptance. It no longer leaves an active membership on the profile that left, a second membership in the Ministry, or a success answer that gave nothing. The request that comes second gets the answer it gets when the two are sent one after the other. Somebody with no Volunteer profile yet is answered as before | #1715 | owner decided ([spec](https://github.com/tiagoluizpoli/church/issues/1543)) | `api:acceptMinistryInvitation`<br>`api:addMinistryMember` |
| Undoing an add whose membership has already ended reads whether the person leads the Ministry now, not what the add gave. A Ministry leader who tries to undo the ended add of a leader gets 409 `UNDO_WINDOW_CLOSED` instead of 403, and 403 instead of 409 if the person was added again as leader since. Nothing is undone either way | #1715 | owner decided ([spec](https://github.com/tiagoluizpoli/church/issues/1543)) | `api:undoMinistryMemberAdd` |
| The "you were added" notice says whether the person leads the Ministry when it is sent. It may say "volunteer" for someone added as leader whose membership ended before that, or "leader" for someone added as volunteer, ended, and added again as leader | #1715 | owner decided ([spec](https://github.com/tiagoluizpoli/church/issues/1543)) | none: no screen or OpenAPI operation changes |
| Leading a Ministry belongs to the person, not to one membership. For somebody with two active memberships in one Ministry, which the old acceptance could create, ending or lowering one, or undoing its add, ends their leadership; before, the other row could keep it | #1715 | owner decided ([spec](https://github.com/tiagoluizpoli/church/issues/1543)) | `api:endMinistryMembership`<br>`api:changeMinistryAccess`<br>`api:undoMinistryMemberAdd` |
| The last-admin guard ends, because a Church always has its Owner: any Admin can be lowered, the only one beside the Owner included. `changeChurchAccess` no longer answers 409 `LAST_CHURCH_ADMIN`. The person detail says whether the person is the Owner (`isOwner`) instead of whether they are the last admin (`isLastAdmin`), to the same readers: the Owner and Admins | #1716 | owner decided ([spec](https://github.com/tiagoluizpoli/church/issues/1543)) | `api:changeChurchAccess`<br>`api:getPerson` |
| Finance exists and only the Owner may grant it | #1716 | owner decided ([spec](https://github.com/tiagoluizpoli/church/issues/1543)) | none: no screen or OpenAPI operation changes |
| Admin doesn't hold the bill permissions | #1716 | owner decided ([spec](https://github.com/tiagoluizpoli/church/issues/1543)) | none: no screen or OpenAPI operation changes |
| The Acesso tab of the Owner's page says "Responsável" instead of "Administrador da Igreja", with a short note saying that this access can't be changed, and has no button. The Owner reads it about themselves as "Você". The "only Administrador" note is gone with the last-admin guard. Everybody else's tab is unchanged | #1717 | owner decided ([spec](https://github.com/tiagoluizpoli/church/issues/1543)) | `route:/app/people/$memberId/access · persona:church-owner · viewport:desktop`<br>`route:/app/people/$memberId/access · persona:church-owner · viewport:phone`<br>`route:/app/people/$memberId/access · persona:church-admin · viewport:desktop`<br>`route:/app/people/$memberId/access · persona:church-admin · viewport:phone` |
| The capabilities answer carries the caller's finished rules instead of the three old fields (`isChurchAdmin`, `ledMinistries`, `hasVolunteerMembership`): the permissions held, each with the conditions it is held under, and the caller's own permissions by name only. Nobody sees a different screen | #1726, #1727 | owner decided ([spec](https://github.com/tiagoluizpoli/church/issues/1543)) | `api:getCallerCapabilities` |
| `sendCycle` and `getCycleSendSummary` become `openCycle` and `getCycleOpenSummary`, at `POST …/cycles/{cycleId}/open` and `GET …/cycles/{cycleId}/open-summary`; the old addresses answer 404, with no redirect | #1730 | owner decided ([spec](https://github.com/tiagoluizpoli/church/issues/1547)) | `api:sendCycle`<br>`api:getCycleSendSummary`<br>`api:openCycle`<br>`api:getCycleOpenSummary` |
| The Cycle state `sent` becomes `open` in answers, in the Cycles list's filter and in its counts, `hasEverSentCycle` becomes `hasEverOpenedCycle` in the setup progress, and descriptions follow | #1730 | owner decided ([spec](https://github.com/tiagoluizpoli/church/issues/1547)) | `api:getSetupProgress`<br>`api:createCycle`<br>`api:listCycles`<br>`api:getCycleAnchors`<br>`api:getCycle`<br>`api:updateCycle`<br>`api:deleteCycle`<br>`api:createPlanningEvent`<br>`api:deletePlanningEvent`<br>`api:updatePlanningEventDetails`<br>`api:previewPlanningEventCancellation`<br>`api:cancelPlanningEvent`<br>`api:previewPlanningEventMove`<br>`api:movePlanningEvent`<br>`api:previewPlanningEventEdit`<br>`api:editPlanningEvent`<br>`api:previewPlanningEventTimeBlockMove`<br>`api:movePlanningEventTimeBlock`<br>`api:previewPlanningEventTimeBlockCancellation`<br>`api:cancelPlanningEventTimeBlock`<br>`api:setMinistryDefaultDirection`<br>`api:listSchedules`<br>`api:getScheduleInsights`<br>`api:getSchedule` |
| The Cycle's action reads "Abrir ciclo" ("Open Cycle") and its state "Aberto" ("Open"), with "Abrindo…", the hint beside the button, the dialog's title, counting lines, failure and toast, the Cycles list's counts and filter, the Cycles and Cycle page descriptions, the three refusals, deleting a Draft Event, the notice and email to leaders (older notices included), choosing a Ministry to prepare, Usual setup, the Schedules page and its empty state, and Home's setup checklist and coverage, in pt-BR and English, word for word as the spec's text table | #1731 | owner decided ([spec](https://github.com/tiagoluizpoli/church/issues/1547)) | `route:/app/cycles · persona:* · viewport:*`<br>`route:/app/cycles/$cycleId · persona:* · viewport:*`<br>`route:/app/cycles/$cycleId/events/$eventId · persona:* · viewport:*`<br>`route:/app/cycles/$cycleId/events/new · persona:* · viewport:*`<br>`route:/app/schedules · persona:* · viewport:*`<br>`route:/app/ministries/$ministryId/usual-setup · persona:* · viewport:*`<br>`route:/app/ministries/$ministryId/usual-setup/$blockId · persona:* · viewport:*`<br>`route:/app/notifications · persona:* · viewport:*`<br>`route:/app · persona:* · viewport:*`<br>`journey:send-cycle.empty`<br>`journey:send-cycle.summary-failed`<br>`journey:send-cycle.summary-unreachable`<br>`journey:send-cycle.invalid-events`<br>`journey:send-cycle.no-longer-draft`<br>`journey:send-cycle.cancelled`<br>`journey:send-cycle.sent`<br>`journey:send-cycle.sent.no-leaders`<br>`journey:send-cycle.has-staffing`<br>`journey:send-cycle.network-failure`<br>`journey:send-cycle.double`<br>`journey:review-cycle.draft.empty`<br>`journey:review-cycle.sent.upcoming`<br>`journey:review-cycle.sent.started`<br>`journey:review-cycle.sent.cancelled`<br>`journey:review-cycle.sent.block-menu.computer`<br>`journey:review-cycle.sent.block-menu.phone`<br>`journey:browse-cycles.default.filled.computer`<br>`journey:browse-cycles.default.filled.past-hidden`<br>`journey:browse-cycles.filtered.match`<br>`journey:browse-cycles.filtered.only-past`<br>`journey:browse-cycles.filtered.none`<br>`journey:browse-schedules.empty`<br>`journey:browse-schedules.admin.every-ministry`<br>`journey:browse-schedules.admin.open-prepare`<br>`journey:browse-schedules.admin.open-assign`<br>`journey:browse-schedules.leader.one-ministry`<br>`journey:browse-schedules.leader.open-prepare`<br>`journey:browse-schedules.leader.open-assign`<br>`journey:browse-schedules.leader.several-ministries`<br>`journey:browse-schedules.picker.choose`<br>`journey:edit-draft-event.delete.confirmed`<br>`journey:edit-draft-event.delete.kept`<br>`journey:usual-setup.list`<br>`journey:usual-setup.block-needs-review`<br>`journey:notifications.bell.unread`<br>`journey:notifications.open.cycle`<br>`journey:home.admin.sections`<br>`journey:home.leader.sections` |
| The open dialog says what can still change after opening ("Não dá para desfazer. Depois de aberto, o nome e as datas do ciclo não mudam mais e não dá para aplicar modelos; os eventos ainda podem ser adicionados, alterados ou cancelados. Cada líder de ministério é avisado para preparar.") instead of saying the Cycle becomes "somente leitura" | #1731 | owner decided ([spec](https://github.com/tiagoluizpoli/church/issues/1547)) | `route:/app/cycles/$cycleId · persona:* · viewport:*`<br>`journey:send-cycle.summary-failed`<br>`journey:send-cycle.summary-unreachable`<br>`journey:send-cycle.invalid-events`<br>`journey:send-cycle.no-longer-draft`<br>`journey:send-cycle.cancelled`<br>`journey:send-cycle.sent`<br>`journey:send-cycle.sent.no-leaders`<br>`journey:send-cycle.has-staffing`<br>`journey:send-cycle.network-failure`<br>`journey:send-cycle.double` |
| A Ministry can stop serving Volunteer Scheduling: `getMinistryScheduling` answers whether it serves, is Stopping (Encerrando) while its work under way finishes, or is stopped, and `updateMinistryScheduling` switches it off or on again for Owner and Admin; the Módulos card in every Ministry's Configurações shows it to Owner and Admin. A stopped Ministry's page hides Configuração padrão, Grupos de eventos and their setup guide step, and the Ministries list no longer marks it "needs review"; a Stopping one says so on Configuração padrão. While Stopping or stopped, the Ministry gets no empty Shift when an Event it doesn't serve is edited to add a block, and opening a Cycle sends "Hora de preparar" only to leaders of serving Ministries, naming only those | #1737 | owner decided ([#1355](https://github.com/tiagoluizpoli/church/issues/1355)) | `route:/app/ministries/$ministryId/settings · persona:church-owner · viewport:desktop`<br>`route:/app/ministries/$ministryId/settings · persona:church-owner · viewport:phone`<br>`route:/app/ministries/$ministryId/settings · persona:church-admin · viewport:desktop`<br>`route:/app/ministries/$ministryId/settings · persona:church-admin · viewport:phone`<br>`api:getMinistryScheduling`<br>`api:updateMinistryScheduling`<br>`api:editPlanningEvent` |
