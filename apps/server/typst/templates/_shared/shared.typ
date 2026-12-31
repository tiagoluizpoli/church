// The look every Schedule export layout shares (spec #1507): the payload, the
// app's colours, the page header, names, services and their dates. The
// renderer puts this folder beside the template, which imports it with
// `#import "../_shared/shared.typ": *`. Data comes in as JSON only
// (docs/agents/typst.md): `data` is the export tree, `t` the fixed text,
// `days`/`times` the locale's wording of each day and HH:mm time. Never
// markup from user text.
#let d = if "payload" in sys.inputs { json(bytes(sys.inputs.payload)) } else { json(sys.inputs.payload_file) }
#let data = d.data
#let t = d.text
// Juntas: the parts run one after another, each under its name, rather than
// each starting a fresh image named in the header.

// apps/web/DESIGN.md tokens
#let fg = oklch(28.6%, 0.032, 254deg)
#let mfg = oklch(48%, 0.024, 250deg)
#let bd = oklch(88.5%, 0.012, 242deg)
#let mut = oklch(95.5%, 0.008, 236deg)
#let acc = oklch(94.8%, 0.018, 247deg)
#let soft = oklch(97.6%, 0.006, 245deg)
#let paper = oklch(99.2%, 0.002, 220deg)
// The Church's accent colour (`#rrggbb`) when it set one, with the text that
// reads on it; otherwise the app's primary.
#let pri = if "accent" in sys.inputs { rgb(sys.inputs.accent) } else { oklch(37.8%, 0.09, 255deg) }
#let on-pri = if "accentText" in sys.inputs { rgb(sys.inputs.accentText) } else { white }
#let des = oklch(56%, 0.207, 26deg)
#let des-bg = oklch(96%, 0.025, 26deg)
// Sector colours only repeat the written Sector name.
#let palette = (
  oklch(45%, 0.13, 255deg),
  oklch(50%, 0.1, 190deg),
  oklch(50%, 0.12, 145deg),
  oklch(50%, 0.13, 300deg),
)
#let colour(i) = palette.at(calc.rem(i, palette.len()))
#let tint(i) = color.mix((colour(i), 13%), (white, 87%))

// Names at 8pt (about 15 px on a 1600 px wide image, 16 px on a phone card)
// are the floor; every other size is in proportion to them.
#let name-pt = 8pt
// 4.5pt between names.
#let name-gap = 4.5pt

#let day(v) = d.days.at(v)
#let time(v) = d.times.at(v)
#let weekday(v) = day(v).split(" ").first()
#let date(v) = day(v).split(" ").slice(1).join(" ")
// The first and last of some ISO days, worded.
#let day-span(days) = {
  let sorted = days.dedup().sorted()
  if sorted.len() == 0 { none } else if sorted.len() == 1 { day(sorted.first()) } else {
    day(sorted.first()) + " – " + day(sorted.last())
  }
}

#let document-title = t.kicker + " · " + data.ministry.name + " · " + data.cycle.name

// Line one: logo · Ministry · Cycle · dates, the part and Rascunho; line two:
// the first and last date on this image, "Todos servem como …" when it
// applies, and "n / total".
#let header-bar(part-name, shows, n, total, single: none) = {
  grid(
    columns: (auto, 1fr, auto),
    column-gutter: 9pt,
    align: horizon,
    if "logo" in sys.inputs { box(image(sys.inputs.logo, width: 30pt), radius: 6pt, clip: true) },
    {
      text(size: 11pt, weight: "bold", data.ministry.name)
      h(7pt)
      text(size: 8pt, fill: mfg, [#data.cycle.name · #t.range])
      if part-name != none {
        h(7pt)
        box(fill: pri, inset: (x: 6pt, y: 2pt), radius: 3pt, baseline: 2pt, text(size: 7.5pt, weight: "bold", fill: on-pri, part-name))
      }
      if data.isDraft {
        h(7pt)
        box(stroke: 1pt + des, inset: (x: 5pt, y: 2pt), radius: 3pt, baseline: 2pt, text(size: 6.5pt, weight: "bold", fill: des, t.draft))
      }
      linebreak()
      text(size: 8pt, weight: "bold", fill: pri, shows)
      if single != none {
        h(7pt)
        text(size: 8pt, fill: mfg, single)
      }
    },
    text(size: 8pt, weight: "bold", fill: mfg, [#n / #total]),
  )
  v(-5pt)
  line(length: 100%, stroke: 0.75pt + bd)
}

// Landscape layouts: every row carries its service's ISO days, so the header
// can say which dates the page shows; every part marks where it starts, so
// the header names it.
#let row-mark(s) = [#metadata(s.day) <export-row>#metadata(s.endDay) <export-row>]
#let part-mark(index) = [#metadata(index) <export-part>]
// "Todos servem como …" for the parts that share images with part `pi`
// (from a `fresh` part to the next): their one line, none when they differ.
#let section-single(pi) = {
  let lo = pi
  while lo > 0 and not t.parts.at(lo).fresh { lo -= 1 }
  let hi = pi + 1
  while hi < t.parts.len() and not t.parts.at(hi).fresh { hi += 1 }
  let singles = range(lo, hi).map(i => t.parts.at(i).single).dedup()
  if singles.len() == 1 { singles.first() } else { none }
}
#let page-header = context {
  let pg = here().page()
  let days = query(<export-row>).filter(m => m.location().page() == pg).map(m => m.value)
  let starts = query(<export-part>).filter(m => m.location().page() <= pg)
  let pi = if starts.len() == 0 { none } else { starts.last().value }
  let pn = if pi == none { none } else { t.parts.at(pi).header }
  let single = if pi == none { none } else { section-single(pi) }
  header-bar(pn, day-span(days), counter(page).display(), counter(page).final().first(), single: single)
}

// A landscape A4 page is one 1600×1131 px image.
#let landscape-width = 841.89pt
#let landscape-height = 595.28pt
#let landscape-margin = (x: 22pt, top: 62pt, bottom: 18pt)
// The room under the header, and its width.
#let body-height = landscape-height - landscape-margin.top - landscape-margin.bottom
#let body-width = landscape-width - 2 * landscape-margin.x
#let landscape(doc) = {
  set document(title: document-title)
  set page(paper: "a4", flipped: true, margin: landscape-margin, fill: paper, header: page-header, header-ascent: 10pt)
  set text(font: "Atkinson Hyperlegible", size: name-pt, fill: fg)
  set par(leading: 0.35em)
  doc
}

// One bullet per person with a hanging indent.
#let names(people) = {
  set par(leading: 0.3em)
  stack(spacing: name-gap, ..people.map(p => grid(
    columns: (8pt, 1fr),
    text(weight: "bold", fill: pri, "•"),
    if p.at("deletedAccount", default: false) == true { text(fill: mfg, t.deletedAccount) } else if p.name == none { text(fill: mfg, t.emptySpot) } else { text(weight: "bold", p.name) },
  )))
}
#let names-or-dash(ps) = if ps.len() == 0 { text(fill: mfg, "—") } else { names(ps) }
// People `lo` to `hi` (`none`: to the end), however few there are.
#let slice-of(ps, lo, hi) = ps.slice(calc.min(lo, ps.len()), if hi == none { ps.len() } else { calc.min(hi, ps.len()) })

// The label a part's services run under: its Juntas cuts' name (spec
// #1522), none when it has none (unsplit, or every cut starts a fresh image).
#let part-label(pi) = if t.parts.at(pi).label != none { (name: t.parts.at(pi).label) } else { none }
// The parts' indexes in runs that share images: a part `fresh` (its Por
// arquivo or Por imagem cuts differ from the part before's) starts a run.
#let sections = {
  let out = ()
  for pi in range(data.parts.len()) {
    if out.len() == 0 or t.parts.at(pi).fresh { out.push((pi,)) } else {
      let last = out.pop()
      last.push(pi)
      out.push(last)
    }
  }
  out
}
// A part's services, in the server's order: an Event's time block on its
// date, or a cancelled Event. A one-off Event (its title used once in the
// whole export) is named; a regular service is known by its day and time.
// `run` is the label of the run it belongs to (`part-label`), `run-start`
// true on the part's first service.
#let sittings(part, label: none) = part.services.enumerate().map(((i, s)) => (
  day: s.startDay,
  endDay: s.endDay,
  title: if s.oneOff { s.title } else { none },
  start: if s.startTime == none { "" } else { s.startTime },
  end: if s.endTime == none { "" } else { s.endTime },
  cancelled: s.cancelled,
  shifts: s.shifts,
  run: label,
  run-start: label != none and i == 0,
))

// Run labels stay quiet: small, the shared muted ink, no fill.
#let run-label(r) = text(size: 7pt, weight: "bold", fill: mfg, r.name)
// Stacked, a card sits under its part's label when it is the first piece of
// the part's first service or tops an image; the label moves with the card
// it heads.
#let label-gap = 3pt
#let labelled(s, c) = stack(spacing: label-gap, run-label(s.run), c)
#let has-label(s, first-piece, tops-image) = s.run != none and ((s.run-start and first-piece) or tops-image)
// Consecutive services in runs of one label: `(label:, from:, count:)`. A
// run starts at the first service and wherever a part starts, so a run in
// progress at the top of a table or image is named there too. No runs when
// no part runs under a label.
#let runs-of(sits) = {
  let runs = ()
  for (i, s) in sits.enumerate() {
    if s.run == none { continue }
    if runs.len() == 0 or s.run-start or runs.last().label != s.run {
      runs.push((label: s.run, from: i, count: 1))
    } else {
      let last = runs.pop()
      runs.push((..last, count: last.count + 1))
    }
  }
  runs
}

// Every Sector (in palette order) with the Roles seen in it.
#let shape(sits) = {
  let secs = sits.map(s => s.shifts.map(sh => sh.sectors)).flatten()
  let found = secs.map(x => (name: x.name, paletteIndex: x.paletteIndex)).dedup(key: x => x.name).sorted(key: x => x.paletteIndex)
  found.map(sec => (..sec, roles: secs.filter(x => x.name == sec.name).map(x => x.people.map(p => p.role)).flatten().dedup()))
}
#let people(sh, sector, role) = {
  let x = sh.sectors.filter(sec => sec.name == sector)
  if x.len() == 0 { () } else { x.first().people.filter(p => p.role == role) }
}

// The date (a multi-day Event's day span).
#let when(s) = {
  let c = s.cancelled
  let one(v) = {
    text(size: 6.5pt, weight: "bold", fill: if c { des } else { mfg }, upper(weekday(v)))
    h(3pt)
    text(size: 10pt, weight: "bold", fill: if c { des } else { fg }, date(v))
  }
  one(s.day)
  if s.endDay != s.day { text(size: 10pt, weight: "bold", fill: if c { des } else { fg }, " – "); one(s.endDay) }
}
// The whole time block and a one-off Event's name, under the date.
#let when-detail(s) = {
  if s.start != "" { text(size: 7.5pt, weight: "bold", fill: pri, time(s.start) + "–" + time(s.end)) }
  if s.title != none {
    if s.start != "" { linebreak() }
    text(size: 7.5pt, weight: "bold", s.title)
  }
}
// A Shift's time, with a multi-day Event's day.
#let shift-time(sh, size: 7pt) = text(size: size, weight: "bold", fill: pri,
  (if sh.day != none { day(sh.day) + " · " } else { "" }) + time(sh.startTime) + "–" + time(sh.endTime))
// Each Shift's people sit in the same soft box, only its time on top.
#let shift-box(sh, body) = block(width: 100%, fill: soft, stroke: 0.6pt + bd, radius: 4pt,
  inset: (x: 5pt, top: 4pt, bottom: 5pt),
  stack(spacing: 4pt, shift-time(sh), body))

// A Sector's people by Role, in order. `roles`, a piece of a Sector too tall
// for an image: the Roles it shows, each with the slice `from`–`to` of its
// people; `none` is every Role whole.
#let role-groups(sec, roles: none) = {
  let picks = if roles == none { sec.people.map(p => p.role).dedup().map(r => (role: r, from: 0, to: none)) } else { roles }
  picks.map(pick => (role: pick.role, people: sec.people.filter(p => p.role == pick.role).slice(pick.from, pick.to)))
}

// What one piece of a card shows: each Shift by index (`si`) with the
// Sectors it shows, each with its `roles` (see `role-groups`); `secs: none`
// is the whole Shift. Gives the Shifts with their Sectors, ready to draw.
#let shown(s, only) = {
  let held = if only == none { range(s.shifts.len()).map(si => (si: si, secs: none)) } else { only }
  held.map(o => {
    let sh = s.shifts.at(o.si)
    let secs = if o.secs == none { sh.sectors.map(sec => (sec: sec, roles: none)) } else {
      o.secs.map(x => (sec: sh.sectors.find(sec => sec.name == x.name), roles: x.roles))
    }
    (sh: sh, secs: secs)
  })
}

// A card taller than an image, cut into pieces that fit: as many whole
// Shifts a piece as fit; a Shift too tall alone by groups of its Sectors; a
// Sector too tall alone by groups of its Roles; a Role too tall alone by
// groups of its names. A piece may go on with what follows. `fit(only,
// later)` says whether a piece fits, `later` when it is not the first.
#let cut-card(s, fit) = {
  let out = ()
  let cur = ()
  for (si, sh) in s.shifts.enumerate() {
    let whole = (si: si, secs: none)
    if fit(cur + (whole,), out.len() > 0) { cur.push(whole); continue }
    if cur.len() > 0 { out.push(cur); cur = () }
    if fit((whole,), out.len() > 0) { cur = (whole,); continue }
    let run = ()
    for sec in sh.sectors {
      let all = (name: sec.name, roles: none)
      if fit(((si: si, secs: run + (all,)),), out.len() > 0) { run.push(all); continue }
      if run.len() > 0 { out.push(((si: si, secs: run),)); run = () }
      if fit(((si: si, secs: (all,)),), out.len() > 0) { run = (all,); continue }
      let piece(picks) = ((si: si, secs: ((name: sec.name, roles: picks),)),)
      let picks = ()
      for (role, ps) in role-groups(sec).map(g => (g.role, g.people)) {
        let whole-role = (role: role, from: 0, to: ps.len())
        if fit(piece(picks + (whole-role,)), out.len() > 0) { picks.push(whole-role); continue }
        if picks.len() > 0 { out.push(piece(picks)); picks = () }
        if fit(piece((whole-role,)), out.len() > 0) { picks = (whole-role,); continue }
        let from = 0
        for k in range(1, ps.len()) {
          if not fit(piece(((role: role, from: from, to: k + 1),)), out.len() > 0) {
            out.push(piece(((role: role, from: from, to: k),)))
            from = k
          }
        }
        picks = ((role: role, from: from, to: ps.len()),)
      }
      run = ((name: sec.name, roles: picks),)
    }
    cur = ((si: si, secs: run),)
  }
  out.push(cur)
  out
}
