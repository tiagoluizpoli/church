# Billing operator runbook

How the Platform Operator acts on prices, Terms and Churches (spec
[#1554](https://github.com/tiagoluizpoli/church/issues/1554)). The commands
and their flags are in the
[deployment README](../../deployment/README.md#platform-operator-and-first-church).

## Reasons

Every changing command (`provision-church`, `set-price`, `announce-terms`)
needs `--reason`: why you are making the change, at most 500 characters. It is
kept for good in the Operator Action log, with who, when and what changed, and
no Church ever sees it.

- **Never** write a name, CPF, CNPJ or contact (email, phone) in a reason.
  Name the case instead: "Launch price for range 2", "Partner church pilot".
