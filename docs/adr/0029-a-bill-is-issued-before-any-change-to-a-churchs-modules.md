# A Bill is issued before any change to a Church's Modules

A month's Bill charges what a Church had on as the month began: the Modules as of the month's first instant minus one, in the Church's time zone, at the price in effect at that first instant. Once a change has gone through, that state is gone, so the Bill is issued first. Before anything writes a Church's Modules (turning one on, asking for a turn-off, cancelling one, applying one), Core asks Billing "before this Church's Modules change" (`IModuleSwitchBilling.beforeModulesChange`). It asks in the change's own transaction, under the Church lock. Billing answers by issuing the missing Bill of the month that has started, through the same step the `billing.issue-bills` job runs, and writes that month's Billed-month row. A Bill therefore never depends on when the job runs: a turn-off applied at 00:00 on the 1st, a turn-on at 00:05, a server down across midnight and a cancel after midnight all issue the same Bill. Decided in spec [#1551](https://github.com/tiagoluizpoli/church/issues/1551) sections 3, 4 and 15, built in [#1787](https://github.com/tiagoluizpoli/church/issues/1787).

Two things enforce it, because a forgotten question would charge the wrong month without failing anything:

- **A proof value.** Core mints a `ModulesChangeClearance` only after Billing answers ready, in one place (`DbChurchModuleManager.clearBeforeChange`). Every save of the Module repository takes one and refuses a clearance made for another Church or another transaction. Core never imports Billing (ADR-0022): the question and the clearance are Core's own types.
- **A guard test.** `bun run validate:module-writes` refuses a write of `church_module` outside the repository's two writing methods, a change of a Church's time zone, and a clearance minted anywhere else. It is part of `lint` and `validate:affected`.
- **Retention marks (spec [#1555](https://github.com/tiagoluizpoli/church/issues/1555)).** A third writing method, `writeRetention`, writes only the retention job's marks on `church_module`, never a Module's state, so it takes no clearance; the guard allows it in that method alone.

When Billing can't issue the Bill (a line has no price on the month's 1st), the change doesn't happen. The person gets 409 `BILL_PRICE_MISSING`, the Platform Operator gets an error report, and a waiting turn-off keeps waiting until a later run. With `BILLING_PROVIDER=off` Billing answers ready and issues nothing.

## Considered options

- **Keep charged periods as rows, and issue Bills later from them.** Each change would close a period row (Module, first day, last day) and the job would add up the periods when it issues the Bill. Rejected: it is a second history beside the Module audit that has to agree with it, every path that changes Modules still has to write it, and the price, the Member Range and the Trial still have to be read as of the 1st. The Bill would also be issued at whatever hour the job ran, so a slow job or a server down across midnight would change which Modules and prices it saw unless every period also kept them.
- **Issue only from the job, on the 1st.** Rejected: a change in the minutes between midnight and the job's run would be lost from the Bill, or charged in the wrong month. A turn-off waiting for midnight is applied exactly then.
- **Ask the question without a proof value, and trust review.** Rejected: one new path that writes Modules without asking charges money wrongly and fails no test.

## Consequences

- The shared calculation (B2's next-Bill function) takes this month's Billed-month row. Days the issued Bill already covers are never charged again: a Module chargeable on days this month's Bill doesn't cover gets a pro-rated line on the next one. Without a Billed-month row, B2's calculation stands exactly as it was.
- Only the month that has started is issued: a whole month that passes with no Bill (a very long outage, a price that stays missing) is not billed later.
- A missing price throws instead of leaving the line off. The preview answers the same 409, so the preview and the Bill read the same calculation and can't disagree.
- No feature changes a Church's time zone today, and the guard refuses one. One that does needs its own place in the issue-first question, because a month's first instant moves with the time zone.
- Seeds and tests write Module history directly and are not checked by the guard.
