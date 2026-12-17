# Web type placement is enforced by a shrinking baseline

## Status

accepted

## Context

The frontend rule "several types that serve one file get their own file" was
review-only, and the review of Spec #1241 (Schedule export) still found export
screens declaring several types inline. On develop, 217 web files break the
rule. [ADR-0010](0010-mechanical-rules-enforced-by-tooling.md) fixes existing
violations before a rule turns on, and rejects a baseline because "every later
change to a baselined file would again depend on someone remembering" the rule.
Moving 1,197 types at once is a refactor across the whole web app.

## Decision

- `bun run validate:web-types` (in `lint` and `validate:affected`) fails a web
  source file that declares more than one `interface` or `type`, outside
  `.types.ts`, `.d.ts` and generated code.
- Files that broke the rule when it turned on are listed with their count in
  `tooling/validation/web-types-baseline.json`. A listed file passes only while
  the branch leaves it untouched and its count does not grow.
- **Touching a listed file means cleaning it.** Any change to it (committed,
  staged or not) fails the check until it holds at most one type and its entry
  is removed. This is what answers ADR-0010's objection: nobody has to remember
  the rule, the check asks for it.
- The baseline only shrinks: an entry for a clean or deleted file fails, and
  an entry added or raised since the merge base fails.

## Considered Options

- **Clean all 217 files first, then turn the rule on strict.** Rejected for
  now: a large import-churning refactor of unrelated screens. The baseline
  reaches the same end file by file.
- **A baseline that only blocks growth.** Rejected: that is the baseline
  ADR-0010 rejected; old files would never get cleaned.

## Consequences

- A small fix in a listed file also moves that file's types: a larger diff,
  paid once per file.
- The check counts types; whether one type is "large" enough to deserve its own
  file stays with review.

## Exception, and how it ended

The Modules reorganisation ([#1534](https://github.com/tiagoluizpoli/church/issues/1534)) needed two exceptions. Both are over.

**Shrink-only baselines.** The boundary baseline and the client-side sort
baseline (`tooling/validation/list-order-sort-baseline.json`) were shrink-only,
not clean-on-touch: the steps edited tangled files without being forced to
untangle them early, and moving a sort to the server changes the API, which
those steps must not do. Decided in [#1536](https://github.com/tiagoluizpoli/church/issues/1536).
Step 5 ([#1542](https://github.com/tiagoluizpoli/church/issues/1542))
replaced the boundary baseline with folder rules and flipped the sort baseline
to clean-on-touch.

**Only moved is not a touch.** A file that only moved, or whose only change was
its import paths, was not a touch, and it kept its baseline entry under its new
path. Any other edit still forced the clean-up. This began with the package
moves ([#1537](https://github.com/tiagoluizpoli/church/issues/1537)), for the
test-mirror and web-types baselines, and step 5 extended it to its own move and
to the client-side sort and English-names baselines.

It ended by itself. One shared condition
(`tooling/validation/specifier-renames.ts`) turns it on only while the sort
baseline **at the merge base** is in shrink-only mode, and a merge base without
that baseline, or with one that can't be read, counts as off. The merge base of
step 5's own change was still shrink-only. Every later branch starts from
clean-on-touch, so moving a listed file, or changing only its imports, means
cleaning it.
