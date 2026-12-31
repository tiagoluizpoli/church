# Billing operator runbook

How the Platform Operator acts on prices, Terms and Churches (spec
[#1554](https://github.com/tiagoluizpoli/church/issues/1554)). The commands
and their flags are in the
[deployment README](../../deployment/README.md#platform-operator-and-first-church).

## Reasons

Every changing command (`provision-church`, `set-price`, `announce-terms`,
`grant-courtesy`, `end-courtesy`, `waive`, `issue-invoice`, `cancel-invoice`,
[`reassign-owner`](ownership-transfer.md#when-the-owner-is-gone-for-good))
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
- **`Invoices:` after the footer:** whether Service Invoices are on and from
  which day, or off and why, and each tax value that is missing or wrong.
- **Invoices under Review:** refused; late (not valid 24 hours after it was
  asked for); valid on an unpaid or waived Bill; cancellation denied. A deleted
  Church's are listed last, by Bill ID. What to do with each is in
  [When something goes wrong](#when-something-goes-wrong).

## Service Invoices

A Service Invoice (nota fiscal) is the NFS-e of one paid Bill. The app issues
them by itself once they are on: a provider, complete tax values and a start
date. Until then none is sent. **Every tax value is the accountant's.** This
runbook gives none: ask, and store exactly the answer.

### Set up the Asaas account

By hand, in Asaas's panel, with the accountant's answers:

1. The municipal registration, the CNAE and the tax regime.
2. The issuer: national or the city's.
3. What that issuer asks for: the city login, or the certificate.
4. The invoice numbering: the series and the next number.
5. The API key's `INVOICE:WRITE` permission.

Never write a login, password, certificate or key in a file, a chat or an issue.

### The two settings rows

Both are in `runtime_configuration`, in each environment's own database, and are
read on every run: no restart is needed. Replace every `<…>`; the app refuses
the row while one value is missing or wrong, and `billing-status` names it.

The tax values. A rate is a percentage from 0 to 100, written as a number
without quotes. Each of `otherRates` is a rate, or `null` to leave it out.
`retainIss` takes only `false`: the app has no way yet to issue with ISS
withheld, so if the accountant says it is, stop and don't turn invoices on.

```sql
INSERT INTO runtime_configuration (code, value)
VALUES ('billing_invoice_tax_values', '{
  "serviceCode": "<code>",
  "serviceName": "<name>",
  "retainIss": false,
  "issRate": <rate>,
  "otherRates": {
    "pis": <rate or null>,
    "cofins": <rate or null>,
    "csll": <rate or null>,
    "inss": <rate or null>,
    "ir": <rate or null>
  },
  "optionalCodes": {}
}')
ON CONFLICT (code) DO UPDATE SET value = EXCLUDED.value, updated_at = now();
```

`optionalCodes` takes only the codes the accountant gives, each as text:
`nbsCode`, `taxSituationCode`, `taxClassificationCode`,
`operationIndicatorCode`, `federalServiceTaxCode`.

The start date. Set it **only after** [the first real
invoice](#the-first-real-invoice) is checked. It is the day of the first real
payment: every Bill paid on or after it gets an invoice, also those paid before
you store it. That day is our pick until the accountant answers whether Bills
paid before invoices were on must get one, and how late (A8 in spec #1553).

```sql
INSERT INTO runtime_configuration (code, value)
VALUES ('billing_invoices_from', '"<yyyy-MM-dd>"')
ON CONFLICT (code) DO UPDATE SET value = EXCLUDED.value, updated_at = now();
```

Removing the date stops only new invoices: those already sent are still
followed, and both commands below still work.

```sql
DELETE FROM runtime_configuration WHERE code = 'billing_invoices_from';
```

### The two commands

```text
operator issue-invoice --environment <env> (--church <slug> --month <yyyy-MM> | --bill <Bill ID> | --all-refused) --reason <why> [--confirm]
operator cancel-invoice --environment <env> (--church <slug> --month <yyyy-MM> | --bill <Bill ID>) --reason <why> [--confirm]
```

- Without `--confirm` they only print what they found and would do.
- They only record the request. The server's job asks the provider within about
  10 minutes.
- **To see how it went, run the same command again without `--confirm`.** It
  changes nothing. `billing-status` doesn't show it: on a paid Bill it lists only
  an invoice that is refused, late or whose cancellation was denied.

  | Command | It prints | Meaning |
  | --- | --- | --- |
  | `issue-invoice` | `The Bill already has a live invoice: waiting.` | Not sent yet |
  | | `… live invoice: sent.` | The city hasn't answered yet |
  | | `… live invoice: authorised.` | Valid |
  | | `Invoice: refused.` and `A new invoice will be asked for.` | Refused |
  | `cancel-invoice` | `Its cancellation was already asked for on <day>.` | Not cancelled yet: the job asks within 10 minutes, then the city or Asaas decides |
  | | `The Bill's invoice is cancelled; only an authorised one can be cancelled.` | Done |
  | | `The city hall or Asaas denied its cancellation, …` | Denied: it stays valid |
  | | `Invoice: authorised.` and `Its cancellation will be asked for.` | A valid invoice is still there: ask again, unless it is a new one you asked for since |

- `--bill` is the only way to a deleted Church's Bill. `billing-status` prints
  the ID.
- `issue-invoice` needs a paid Bill above R$ 0 with no live invoice, and works
  with no start date. `--all-refused` does it for every paid Bill whose invoice
  was refused; one that fails doesn't stop the others, and running it again
  takes only those left.
- `cancel-invoice` needs a valid invoice, and asks once for each.

### The first real invoice

1. Store the tax values, and **not** the start date. `billing-status` says
   `off, no start date` and names no missing value.
2. Take one real paid Bill: `issue-invoice --church <slug> --month <yyyy-MM>`,
   first without `--confirm`.
3. Run `issue-invoice` without `--confirm` until it refuses with `live invoice:
   authorised`. Then go through the invoice with the accountant, field by field.
4. Wrong: follow "A wrong invoice" below, and check the new one too.
5. Right: only now store the start date.

### When something goes wrong

- **Refused:** read the reason in Asaas; the app doesn't store it. Fix the
  cause, then `issue-invoice`. For one cause that refused many, such as a wrong
  service code, fix the row and use `--all-refused`.
- **Refused for the payer's name or address:** the Church corrects its billing
  details, then `issue-invoice`. The new invoice takes the corrected ones only
  while the CPF or CNPJ is the same as the Bill's; with another one it takes the
  Bill's own again.
- **Late:** look for it in Asaas. While the city is slow, wait: the app keeps
  asking.
- **Late, not in Asaas, and the start date was removed or moved past that Bill:**
  the app tried it once, so it keeps the request, but never sends it.
  `issue-invoice` refuses with `live invoice: waiting`. The way out is a start
  date that covers the Bill, for a while:
  1. Know what else that date switches on. While it is stored, **every** Bill paid
     on or after it gets an invoice too, unless it has one: also Bills paid long
     ago, those of other Churches, and one paid again after its invoice was
     cancelled. Those invoices are real and stay when the date changes back. If any
     of those Bills must not have one, stop and ask the accountant first.
  2. Store the day the Bill was paid, the latest date that covers it, as in
     [The two settings rows](#the-two-settings-rows). The tax values must be
     complete.
  3. Wait for the job, about 10 minutes. Run `issue-invoice` without `--confirm`
     until it no longer says `waiting`.
  4. Set the date as it should be, or remove it again.
- **A wrong invoice:** `cancel-invoice`, fix the cause, run `cancel-invoice` without
  `--confirm` until it says the invoice `is cancelled`, then `issue-invoice`.
  While the Bill stays paid, no new invoice comes by itself.
- **After a cancellation, run `cancel-invoice` without `--confirm` again the next
  day:** if the app finds another valid invoice of the same Bill, it follows that
  one, and the request to cancel doesn't pass to it. A normal preview means that
  happened: ask again. If you have used `issue-invoice` since, the preview is
  about the new invoice: don't cancel that one.
- **Money went back.** The app never cancels by itself. Cancelling after a whole
  refund is our pick until the accountant answers what to do after a refund or a
  lost chargeback (A7 in spec #1553):

  | What happened | What to do |
  | --- | --- |
  | Whole refund | `cancel-invoice` |
  | Lost chargeback | Ask the accountant |
  | Partial refund, or a chargeback only requested | Leave the invoice |

- **Cancellation denied, by the city or by Asaas:** the invoice stays valid and
  the case is the accountant's. The reason stands in Asaas; the app doesn't store
  it. A second `cancel-invoice` is refused, so if it can still be cancelled, do it
  by hand in Asaas's panel: the daily check learns of it, for an invoice issued in
  the last 180 days. While the app has it as valid the line stays in Review, so an
  old one isn't new work.
- **Changing the issuer in Asaas** wipes the account's login and service code
  ([Asaas's page](https://docs.asaas.com/reference/configurar-portal-emissor-de-notas-fiscais)).
  Set both again, the service code with the accountant's answer and the login as
  in [Set up the Asaas account](#set-up-the-asaas-account), and check the next
  invoice with the accountant.

### Before 1 January 2027

That is the date Asaas gives for Simples Nacional
([Asaas's page](https://docs.asaas.com/docs/adequando-sua-integração-à-reforma-tributária)).
Review with the accountant, before it:

- `simpleNationalType` and `simpleNationalIbsCbsTaxRegime` in the Asaas account;
- the IBS/CBS codes in our `optionalCodes`: which to send, and from when.

## Simulating a payment on a developer's machine

`bun run billing:simulate-payment <church slug> [yyyy-MM]` pays that month's
Bill (this month's when omitted) in the worktree's development database, as if
the payer had. Leave Pagar agora open meanwhile: the running server applies the
payment within a minute and the window turns to "Pagamento confirmado". The
boleto and the comprovante are test PDFs then. `bun run db:seed:billing-states`
puts the test Churches back as they were.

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
