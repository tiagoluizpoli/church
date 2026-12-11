# Comparison harness (prototype, never merged)

Lives on `prototype/modules-comparison` only (#1535).

## Path inventory (#1563)

`inventory/<journey>.yaml` holds one tree per journey; `inventory/personas.yaml`
names the eight personas and their dev-seed users; `inventory/REVIEW.md` is generated
for the owner's review.

Each journey file has `journey` (= file name), `title`, `area`, `summary`, `routes`,
optional `notes`, and `tree`: a list of branches. A branch has `when` (plain words),
optional `personas` (keys from `personas.yaml`) and exactly one of `branches` (more
branches) or `leaf`. A leaf has `id` (`<journey>.<kebab>[.<kebab>…]`, unique; the
behaviour log refers to it as `journey:<id>`), `outcome` and `coverage`: either
`harness` or `{spec, test}`, where `spec` is relative to `apps/web` and `test` is the
full Playwright title (describe titles joined by ` › `).

```sh
bun comparison/src/inventory.ts           # check ids, personas, E2E tests; print counts
bun comparison/src/inventory.ts --review  # same, then regenerate inventory/REVIEW.md
cd comparison && bun test                 # the reader's unit test
```

The E2E check lists tests with `playwright test --list` in `apps/web`, so it needs the
workspace's dependencies installed but no database or running app.
