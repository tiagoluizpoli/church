# Billing operator runbook

How the Platform Operator acts on prices, Terms and Churches (spec
[#1554](https://github.com/tiagoluizpoli/church/issues/1554)). The commands
and their flags are in the
[deployment README](../../deployment/README.md#platform-operator-and-first-church).

## Reasons

Every changing command (`provision-church`, `set-price`, `announce-terms`,
`grant-courtesy`, `end-courtesy`, `waive`)
needs `--reason`: why you are making the change, at most 500 characters. It is
kept for good in the Operator Action log, with who, when and what changed, and
no Church ever sees it.

- **Never** write a name, CPF, CNPJ or contact (email, phone) in a reason.
  Name the case instead: "Launch price for range 2", "Partner church pilot".

## Courtesy

`grant-courtesy --church <slug> [--until <day>]` and `end-courtesy --church
<slug> [--on <day>]` show what would change; add `--confirm` to make it.
Without `--until` it has no end; without `--on` it ends on the earliest day.
The end is the last day in force, at least 30 days ahead, and late enough to
hold a 1st at 00:00: one started on 01/03 at 10:00 ends on 01/04 at the
earliest. The ending notice goes out 30 days before it.

- **When to grant a Courtesy:** the owner's own church, a partner testing the
  product, an agreed free period. Waive any Bill already owed separately.
  Always set an end unless it is meant to last.
- A Courtesy granted on the 1st after 00:00 leaves that month's Bill standing;
  waive it if that month should be free too.

## Billing status

`operator billing-status --environment <env>` prints one row per Church and
writes nothing. It reads everything at one moment, so a Waiver granted
meanwhile shows whole or not at all.

- **`billing-status`:** read State first; act on Review lines by refunding by
  hand in Asaas; the table holds no personal data, so it can be pasted into a
  note.
- **A deleted Church's money to refund:** listed after the footer under "To
  refund on Bills of deleted Churches", by Bill ID, month and amount, with no
  name; find the payment in Asaas by its external reference, the Bill ID, and
  refund it the same way. It is in no Church's totals.

## Simulating a Service Invoice

`operator simulate-invoice --environment <env> --church <slug or id> --month
<yyyy-MM> --event <authorise|refuse|cancel|deny-cancel>` plays the city's
answer to the Bill's newest invoice. It runs only with `BILLING_PROVIDER=fake`,
and changes only the fake: our own row follows when the server next reads it.

## Waiver

`operator waive --environment <env> --church <slug> --month <yyyy-MM> --reason <why> [--confirm]`
forgives one whole unpaid Bill. Without `--confirm` it only prints what it
would do. `--reason` is required, as on every changing command.

- **When to waive:** a Bill that was our mistake, a goodwill gesture after a
  dispute, a Church leaving on good terms. One whole Bill at a time; never to
  give a discount.
- **A payment that arrives after a Waiver:** `billing-status` lists it under
  Review; refund it whole by hand in Asaas; the Bill stays "Dispensada"; the
  line clears when the refund is learnt.
- **A command that says "Run it again":** nothing was written, or the Bill
  changed meanwhile; run the same command again. If the provider keeps
  failing, wait; the daily reconciliation catches a cancel our side missed.
- **"Not waived: the charge is cancelled …" with a cause:** the charge is
  already cancelled and the Bill gets a new one: fix the cause (a missing
  price, for one), then run it again, with or without that new charge.
- **A charge the preview doesn't name:** the preview asks only our database, so
  it can say "Charge: none." of a charge the provider made and we never stored.
  `--confirm` asks the provider too and cancels it. One case is left: a charge
  still being created at that moment, whose save then also fails. It stays
  payable, and if it is paid, `billing-status` lists it under Review as a
  payment after a Waiver: refund it as above.
- **"Not waived: the Bill is unchanged." with a cause:** the Bill had no
  charge, so nothing was cancelled and nothing new is made (a Bill with no
  payer gets no charge until one exists): fix the cause, then run it again.
- **Paid twice:** refund the extra payment by hand in Asaas.
