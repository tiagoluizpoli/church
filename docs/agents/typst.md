# Church Typst

Load for work on Schedule export rendering: Typst templates, the render
service, or the export preview.

Typst renders every Schedule export file and the export screen's preview
(PDF, PNG, SVG) on the server, from templates kept in the repo. Why Typst over
Chromium, WeasyPrint and browser libraries, with benchmarks:
[schedule-export-pdf-routes.md](https://github.com/tiagoluizpoli/church/blob/research/schedule-export-pdf-routes/docs/research/schedule-export-pdf-routes.md)
(branch `research/schedule-export-pdf-routes`). Decision record: map #1101,
ticket "How the export files are generated"; the layouts and their break
rules: spec #1507.

## Version

Pinned to **Typst 0.15.1**, the static musl CLI binary
(`typst-x86_64-unknown-linux-musl` from GitHub releases). Typst is pre-1.0:
a minor release can change template syntax. Upgrade on purpose, in its own
change, with the fixture regression check green. Read the docs for the pinned
version; the website shows the latest.

## Install

```sh
bun run typst:install
```

Puts the pinned binary at `.tools/bin/typst` (gitignored), where the server
runs it. It downloads the release asset for Linux x64 or arm64, checks its
sha256, and needs `tar` and `xz` (`apt-get install xz-utils` where missing).
Rerunning it keeps an installed binary of the pinned version. The same command
runs in `bun run worktree:bootstrap`, in the CI setup action
(`.github/actions/setup-church-ci`, which also installs `poppler-utils` for
`pdftotext`/`pdffonts`) and in `deployment/server.Dockerfile`. To upgrade,
change `VERSION` and the hashes in `tooling/typst/install.ts` together with
`TYPST_VERSION` in
`apps/server/src/modules/scheduling/infrastructure/typst/typst-paths.ts`;
the server's pinned-version test
(`apps/server/tests/integration/typst/typst-paths.integration.test.ts`)
fails when they disagree.

## Reference

Official docs, fetched on demand. These cover everything the export uses:

- Tables: <https://typst.app/docs/reference/model/table/>
  (`table.header(repeat:)`, `table.cell(rowspan:, breakable:, fill:, stroke:)`)
- Guide to tables: <https://typst.app/docs/guides/tables/>
- Page and text setup: <https://typst.app/docs/reference/layout/page/>,
  <https://typst.app/docs/reference/text/text/>
- Blocks and page-break control: <https://typst.app/docs/reference/layout/block/>
  (`breakable`, `sticky`)
- Rotation: <https://typst.app/docs/reference/layout/rotate/> (`reflow: true`)
- Data in: <https://typst.app/docs/reference/foundations/sys/> (`sys.inputs`),
  <https://typst.app/docs/reference/data-loading/json/>
- Colour: <https://typst.app/docs/reference/visualize/color/> (`oklch()`)
- CLI: `typst compile --help`

## Template rules

- **Data comes in as JSON, never as markup.** The server passes the export
  payload with `--input payload=<json>`, or past 128 KiB as the file
  `payload.json` in the render root named by `--input payload_file=/payload.json`
  (from the root, so every file reaches it). The shared module reads it with
  `#let d = if "payload" in sys.inputs { json(bytes(sys.inputs.payload)) } else { json(sys.inputs.payload_file) }`.
  Never interpolate names or any user text into Typst source: that is code
  injection.
- **Fonts ship in the repo.** Atkinson Hyperlegible TTFs in
  `apps/server/typst/fonts/` (OFL), compiled with
  `--font-path <dir> --ignore-system-fonts`, so output matches on every
  machine.
- **No Typst packages** (`#import "@preview/…"`). They download from the
  network at compile time. Write the code, or vendor it inside the repo.
- **Images are files inside `--root`.** Typst cannot fetch URLs (which also
  means a template cannot leak anything). Given named `assetKeys`, the
  renderer reads each object with `ObjectStorage.get` and writes it into the
  render root as `<name>.<ext>`, passed as `--input <name>=/<name>.<ext>`.
  The schedule export passes the Church logo as `{ logo: <key> }`; the header
  shows `image(sys.inputs.logo)` when `"logo" in sys.inputs` (absent when
  there is no logo).
- **Colours are the app's DESIGN.md tokens**, written as `oklch()`, so exports
  stay in the app's identity. Sector colour only repeats the written Sector
  name.
- **One shared look.** `templates/_shared/shared.typ` holds what every layout
  shares: the payload, the colours, the two-line header, names, the services
  and their dates, Shift boxes, the landscape page (`#show: landscape`) and
  the cutting of a card too tall for an image (`cut-card`). Each template
  starts with `#import "../_shared/shared.typ": *` and keeps only its own
  layout. A set rule does not cross an import: page and text settings live
  in a function applied with `#show:`.
- **One visual standard** (spec #1507): every layout is a set of images, and
  a PDF page is exactly one image. Landscape layouts are A4 landscape pages,
  rendered at `(1600 * 72) / 841.89` ppi so a PNG is 1600×1131 px, what
  WhatsApp delivers. Names are 8pt (the floor), 4.5pt between names, 5pt
  inside rows; every other size is in proportion. Every page repeats the
  same two-line `page(header:)`: logo · Ministry · Cycle · dates, the part's
  name and Rascunho; then the first and last date on that page, the
  part's "Todos servem como … / em …" line when the parts sharing the
  image have one (`section-single`), and "n / total", "1 / 1" included.
- **Page header facts come from marks in the body.** Each row carries a
  `metadata(<iso day>) <export-row>`; the header queries the marks on its
  own page for the dates it shows. Each part starts with
  `metadata(<index>) <export-part>` after a `pagebreak()`; the header names
  the last part started on or before its page.
- **Datas em colunas break rules** (`schedule-columns`):
  - At most 6 services across a table; a cancelled service is a narrow
    strip that does not count. The next table follows on the same page
    when it fits.
  - `#set table.cell(breakable: false)`: a page ends only between Role
    rows. Down the left, each Sector's run of Role rows on a page has a
    narrow strip (`rowspan`, `breakable: true`) with the Sector's name, in
    its colour, turned on its side, and beside it a Role cell per row,
    level with that row's first name; neither has a background. When the run is
    too short for the turned name, the strip stays blank and the name is
    written above the first Role instead. A Sector may
    continue on the next page: each Role row carries a
    `metadata((table:, line:)) <sector-line>` mark, and the table reads on
    which page each row landed to start a new strip there, so every page
    names its Sectors. The Role column is as wide as its longest name, up
    to a cap past which a name wraps. A last table of fewer than 6 services
    keeps a full table's column width instead of stretching.
  - `table.header(repeat: true, …)` repeats the date header, and above it
    the part's band when it runs on under a label (Juntas). A cancelled
    service writes "Cancelado" in its header cell, so every page
    says so; its body is one `rowspan` strip with `breakable: true`, or it
    would glue the whole table into one block.
  - A Role row taller than a whole image is cut between names into rows that
    each fit an image (measured as rows of the same table). Each repeats the
    Role, a later one with "continuação"; the date header repeats
    on every image.
- **Datas em linhas break rules** (`schedule-rows`):
  - Services down the left, at most 5 columns a table: the Sectors, or a
    part's Roles when it holds one Sector (a split by Sector, a one-Sector
    Ministry). Role columns are headed by their Role alone, since the image's
    header already names that one Sector (the part, or the Ministry's only
    Sector); the header repeats on every page. In Sector columns, a cell
    holding several Roles captions each in the Sector's colour. Each group of 5 runs through every date before the next
    group starts; the next table follows on the same page when it fits.
  - A service's date cell spans its Shift rows (`rowspan`) and
    `#set table.cell(breakable: false)` keeps it whole, so a page ends only
    between services. As a last resort, a service taller than an image
    breaks between its Shift rows, each row then with its own date cell (a
    later one saying "continuação"); a Shift row taller than an image is cut
    between names into rows that fit, its time repeated with "continuação". `table.header(repeat: true, …)` repeats the
    columns.
  - A time column appears when a service in the part has several Shifts,
    one row per Shift; a one-Shift service spans it. A firm accent line
    separates days, a light one services of one day and Shift rows.
  - A cancelled service is one red row saying "Cancelado".
- **Mural de cartões break rules** (`schedule-wall`):
  - One card per service, 5 across, in date and time order. Cards are
    measured and packed by hand: left to right, row after row, each column
    stacking its cards. Typst's own `columns` would squeeze a card into a
    too-short region at a page bottom.
  - A card that does not fit under its column closes the row; one that does
    not fit the space left starts the next page whole. Pages fill one after
    another, with no evening out.
  - A card taller than a page is cut into pieces that fit (`cut-card`): as
    many whole Shifts as fit, then a Shift too tall alone by groups of its
    Sectors, a Sector too tall alone by groups of its Roles, a Role too tall
    alone by groups of its names. Pieces flow into the next column like
    cards, each repeating its Sector and Role. Every later piece repeats the heading with "continuação";
    every piece but the last ends with "continua na próxima coluna →" or
    "continua na próxima imagem →", by where the next piece landed. A piece
    is measured with the taller of the two, so it fits whichever it gets.
  - A cancelled service is a red card saying "Cancelado".
- **Cartões para celular break rules** (`schedule-phone-cards`):
  - Portrait pages 540pt wide at 144 ppi (1080 px), `height: auto`, at most
    800pt (1600 px). Names at 8pt are 16 px; Sectors 3 across. One card per
    service in date order; a cancelled service is a red card.
  - The template packs the images itself (`measure`), so the header sits in
    the body and is told its part, dates and "n / total"; no page marks.
  - A card that does not fit the space left starts the next image. A card
    taller than an image is cut into pieces as on the Mural (`cut-card`):
    whole Shifts, then Sectors, then Roles, then names. Every later piece
    repeats the card's head with "continuação"; every piece but the last
    ends with "continua na próxima imagem →". No image grows past 1600 px.
- **Order and titles come from the server**: each part's `services` run in
  date and time order (sorted on the server; a cancelled block keeps its
  place after the block before it). A template never re-sorts them. A service's
  `oneOff` says the whole export uses its Event's title once, so the
  template names it; a part never counts titles itself.
- **Stacked parts** (spec #1522): `per` holds one choice per Separar level,
  Juntas (`together`, the default), Por imagem (`export`) or Por arquivo
  (`part`), an inner level never more separate than the one before it
  (`@church/domain-rules/schedule-export-per`). The Por arquivo levels pick
  the file (`exportFiles`); in the file each part's text says whether it
  starts a fresh image (`fresh`: a Por imagem cut changed), what the header
  names (`header`: its Por arquivo and Por imagem cuts) and what its label
  says (`label`: its Juntas cuts). `sections` groups the parts between fresh
  ones; `part-label(pi)` gives each part's services its label as their run label,
  and `sittings(part, label:)` passes it on as `run`, with `run-start` on
  the part's first service. `run-label` draws it quietly (small, `mfg`, no
  fill), and `runs-of` cuts consecutive services into runs, a run also
  starting at a table's first service so a part in progress is named again.
  A label adds height and is counted, but never forces a new image. Datas
  em colunas packs the parts into rows of at most 6 services (`shelves`): a
  part starts in the row where the one before it ends, as a table of its
  own with its own Sectors and Roles, side by side in a `grid` (`shelf`);
  the services share what the tables' `lead-widths` leave, and the last
  table stretches so the row ends flush. A band row in each table's
  repeating `table.header` names its part. Datas em linhas puts a label row before the part's first
  service, a `table.header(level: 2, repeat: true)`, so Typst never leaves
  it last on an image and repeats it atop an image the part continues on,
  in every set of 5 columns; it takes the line the service had, a light one
  sets the service off, and its height comes off the room a tall service is
  cut to. Mural de cartões and Cartões para celular put the label above the
  part's first card and above the first card or piece of an image that
  continues a part (`labelled`, `has-label`); it is drawn with that card, so
  it moves with it, and a card or piece is cut and placed with its label's
  height counted. Stacked, the Mural packs every part's cards as one wall
  and the phone images run on across parts.
- **Vertical time labels** use `rotate(-90deg, reflow: true, …)`.
- **No letter-spacing (`tracking`) on words people search for.** Extraction
  then splits them ("ESCAL A").

## Rendering on the server

`TypstRenderer`, implemented by `TypstCliRenderer`, lives in the reusable
package `@lunalabs/document-rendering` (`libs/document-rendering/`, no
`@church/*` imports). `main/di/build-services.ts` builds it with the
server's binary, version pin, templates and fonts from
`apps/server/src/modules/scheduling/infrastructure/typst/typst-paths.ts`. It runs the CLI as one child process per render.
It uses `node:child_process`, not `Bun.spawn`: the dev server and Vitest run
on Node. The in-process napi addon is not used: if it crashes, the API goes
down. Its Typst version is also behind.

A template is a directory `apps/server/typst/templates/<name>/` with a
`main.typ`; for each render the renderer copies it and `templates/_shared/`
side by side into a fresh temporary root, compiles `<name>/main.typ` there and
deletes the root afterwards. The shared folder is part of the cache key. A failure or timeout throws
`TypstRenderError` (`reason: 'failed' | 'timeout'`) and logs only the first
`error:` line of the short diagnostic. Its suite and fixtures are in
`libs/document-rendering/tests/` (the package's `test:integration`).

```sh
typst compile --root <dir> --font-path <fonts> --ignore-system-fonts \
  --creation-timestamp <unix-seconds> --input payload=<json> \
  [--format png --ppi 200 | --format svg] [--pages <n>] <template.typ> -
```

- `-` as output writes to stdout. That works for a PDF, or for PNG and SVG
  with exactly one page (`--pages n`). A multi-page PNG or SVG to stdout fails
  with "cannot export multiple images to stdout": render page by page, or to
  `out-{p}.png`.
- Output is byte-identical for the same input only with a fixed
  `--creation-timestamp`. Otherwise the PDF embeds the current time. Use the
  Schedule's last change time; this keeps cache entries and fixture checks
  stable.
- One argument is capped at 128 KiB on Linux. A payload past that goes in a
  file under the render's root.
- On failure the exit code is 1 and stderr carries the diagnostic.
  `--diagnostic-format short` gives one-line `file:line:col: error: …` for
  logs.
- Load controls: a semaphore sized to the core count around the spawn, a
  ~10 s kill timeout, and single-flight per cache key.
- Cache by hash of (template version, Typst version, font version, logo hash,
  export options, payload). Files hold people's names: serve them through the
  authenticated API only, never a public bucket URL.
- Planning figures (2 vCPU): ~47 ms and ~10 MB per PDF, ~180 ms per PNG at
  200 ppi, ~40 ms per SVG page, ~30 PDF/s sustained.

## Working on a template

- Live edit: `typst watch --root apps/server/typst/templates <template.typ>`
  re-renders on save (the root lets a template reach `../_shared`). The Tinymist VS
  Code extension adds a live preview pane.
- Judge changes at real size against the layout prototypes
  (`prototype/schedule-export-landscape-gallery`,
  `prototypes/schedule-export-landscape`, and
  `prototype/phone-cards-new-look`). The owner signs off visual changes.
- Regression: render the fixture payloads with a fixed timestamp, then check
  page count and `pdftotext` output, including á ã ç é ê ó õ. Check
  `pdffonts` for embedded fonts.
