# Church Frontend

Load for frontend or UI work.

- File code by Module ([ADR-0024](../adr/0024-code-is-filed-by-module-first.md)):
  Core's screens in `src/features/core/<area>/`, a paid Module's in
  `src/features/<module>/`. No feature or Core area imports another: what two of
  them need moves up to `src/shared/` (or `components/`, `hooks/`, `lib/`), and
  a screen that mixes several is put together in its route (`src/routes/`).
  `bun run validate:boundaries` enforces it.
- Build UI from shadcn components where one exists.
- A window is a `ResponsiveFormSurface`, with its actions in `footer` so they stay on
  screen, or an `AlertDialog` for a short yes/no question; never `Dialog` or `Drawer`
  directly ([Sheets & Overlays](../../apps/web/DESIGN.md#sheets--overlays))
  ([Adopt house components on touch](../../.specify/memory/constitution.md#core-rules)).
- Keep sensitive operations on the server.
- Ask what the caller may do through `useCallerCapabilities().access`, never by
  role. An answer about one record comes with the record (`canResend`,
  `canEditRoles`, …): use it as sent. Everything else asks the rules:
  - `access.can({ permission, record })` decides about one record, with the
    Active Church's id and what the form knows. A form with no Ministry chosen yet
    asks with `ministryId: null`, so its choices show at once.
  - `access.heldAnywhere({ permission })` is for a menu entry, a page gate
    (`CapabilityGate allow`) or a Home section, never for an action on one record.
    Its answer can't be passed where a record answer is expected.
  - Missing or unreadable rules answer no: a control hides while loading, after a
    failed read and for another Church's answer, and never shows.
- A Module the Church has off hides its screens through one gate
  ([the server's side](backend.md#permissions)):
  - A page behind `CapabilityGate` passes `module`; a Module's pages with no gate
    of their own sit inside `ModuleGate`. Both show the off screen, before the
    permission is looked at.
  - A Core screen asks `useModuleOff({ module })` and drops only the Module's part.
  - Unknown counts as not off: while the access loads, or after a failed read,
    nothing hides and no text changes. Never read `modulesOn` yourself.
  - A text that differs while the Module is off has a key of its own, ending in
    `_scheduling_off`. The key used while it is on stays as it is.
- Select the applicable UI/design skill after identifying the task and targets.
- The web has no DI: read `appConfig` by direct import from `@church/app-config`.
- Gate parked UI at the mount point (do not render it), not with CSS.
- Make ids with `randomId()` from `@/shared/utils/id`, never
  `crypto.randomUUID`: it exists only in a secure context, so over plain HTTP
  off `localhost` (a phone on the LAN) it is undefined and the page crashes.
  `tooling/biome/no-random-uuid.grit` fails it in `apps/web/src` outside `id.ts`.
- The entry CSS has about 130 bytes of headroom under its 30,900-byte gzip
  budget (`validate:bundle-budget`): styles one feature uses go in that route's
  own stylesheet, imported by the route component (precedent:
  `apps/web/src/features/core/home/components/home-dash.css`); check with
  `vite build` and `bun run validate:bundle-budget` before the gate. Prefer a
  token class that already ships (`ring-3`, `h-12`) over an arbitrary twin.
  Every Tailwind word in a comment ships too; `index.css` excludes the common
  ones with `@source not inline`. `src/shadcn-tailwind.css` is shadcn's
  stylesheet without the unused scroll-fade and shimmer rules: re-copy it on
  every shadcn upgrade.
- Component tests flip parked switches by mocking `@church/app-config` with
  `withAllParkedOn`.
- Component tests pick a Select option with
  `await screen.findByRole('option', { name })`. Base UI mounts the options
  while the list is still closed (`pointer-events: none`) and opens it a frame
  later. A role query waits for the open list.
- Animation frames are slow in component tests (`tests/setup/slow-frames.ts`),
  so wait on UI state, never on a frame landing in time; after opening a dialog,
  `await waitForDialogFocus()` before typing or moving focus.
- Interfaces and types: a large interface, or several that serve one file, get
  their own file next to their domain concept. A single small one may stay at
  the top of its file. A split must make sense to a human reader: never split
  just for the sake of splitting. `bun run validate:web-types` fails a file
  with more than one type; a file in its baseline must be cleaned once a
  branch touches it ([ADR-0017](../adr/0017-web-type-placement-is-a-shrinking-baseline.md),
  [tooling](tooling.md#web-types)).
  [Backend: Contracts and composition](backend.md#contracts-and-composition)
  holds the server's stricter rule.
- A script that runs before the app (`apps/web/index.html`) reads each stored
  value as the app does, and the tests of both cover an invalid stored value.
- For a visual check, screenshot the owner's running dev server as a seeded
  persona with `bun run screenshot -- --persona helena [--path /app/…] [--theme dark] [--click <button name>] [--base-url <url>]`
  (prints the saved PNG paths); never start the dev server for it.
