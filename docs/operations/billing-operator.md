# Billing operator runbook

How the Platform Operator acts on prices, Terms and Churches (spec
[#1554](https://github.com/tiagoluizpoli/church/issues/1554)). The commands
and their flags are in the
[deployment README](../../deployment/README.md#platform-operator-and-first-church).

## Reasons

Every changing command (`provision-church`, `set-price`, `announce-terms`,
`grant-courtesy`, `end-courtesy`)
needs `--reason`: why you are making the change, at most 500 characters. It is
kept for good in the Operator Action log, with who, when and what changed, and
no Church ever sees it.

- **Never** write a name, CPF, CNPJ or contact (email, phone) in a reason.
  Name the case instead: "Launch price for range 2", "Partner church pilot".

## Courtesy

`grant-courtesy --church <slug> [--until <day>]` and `end-courtesy --church
<slug> [--on <day>]` show what would change; add `--confirm` to make it.
Without `--until` it has no end; without `--on` it ends on the earliest day.
The end is the last day in force, at least 30 days ahead. The ending notice
goes out 30 days before it.

- **When to grant a Courtesy:** the owner's own church, a partner testing the
  product, an agreed free period. Waive any Bill already owed separately.
  Always set an end unless it is meant to last.
- A Courtesy granted on the 1st after 00:00 leaves that month's Bill standing;
  waive it if that month should be free too.
