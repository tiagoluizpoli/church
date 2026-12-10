// Schedule export, Datas em linhas (#1509, spec #1507): landscape A4 pages,
// each one image of 1600×1131 px. Every service in date and time order down
// the left, at most 5 Sectors across a table (a split by Sector: its Roles),
// names in the cells; each group of 5 runs through every date before the next
// starts. From the locked prototype (prototype/schedule-export-landscape-gallery,
// dates-down.typ); the header and look are Datas em colunas'. Data comes in as
// JSON only (docs/agents/typst.md): `data` is the export tree, `text` the
// fixed text, `days`/`times` the locale's wording of each day and HH:mm time.
// Never markup from user text.
#let d = if "payload" in sys.inputs { json(bytes(sys.inputs.payload)) } else { json(sys.inputs.payload_file) }
#let data = d.data
#let t = d.text

// apps/web/DESIGN.md tokens
#let fg = oklch(28.6%, 0.032, 254deg)
#let mfg = oklch(48%, 0.024, 250deg)
#let bd = oklch(88.5%, 0.012, 242deg)
#let mut = oklch(95.5%, 0.008, 236deg)
#let acc = oklch(94.8%, 0.018, 247deg)
#let soft = oklch(97.6%, 0.006, 245deg)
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

// Names at 8pt (about 15 px at 1600 px wide) are the floor; every other size
// is in proportion to them.
#let name-pt = 8pt
#let max-units = 5

#let day(v) = d.days.at(v)
#let time(v) = d.times.at(v)
#let weekday(v) = day(v).split(" ").first()
#let date(v) = day(v).split(" ").slice(1).join(" ")

// Every row carries its service's ISO days, so the header can say which dates
// the page shows; every part marks where it starts, so the header names it.
#let row-mark(s) = [#metadata(s.day) <export-row>#metadata(s.endDay) <export-row>]
#let part-mark(index) = [#metadata(index) <export-part>]

#let shows() = context {
  let pg = here().page()
  let days = query(<export-row>).filter(m => m.location().page() == pg).map(m => m.value).dedup().sorted()
  if days.len() == 0 { return }
  if days.len() == 1 { day(days.first()) } else { day(days.first()) + " – " + day(days.last()) }
}

// Line one: logo · Ministry · Cycle · dates, the part and Rascunho; line two:
// the first and last date on this image, and "n / total".
#let header = context {
  let pg = here().page()
  let total = counter(page).final().first()
  let starts = query(<export-part>).filter(m => m.location().page() <= pg)
  let pn = if starts.len() > 0 { t.parts.at(starts.last().value).name } else { none }
  grid(
    columns: (auto, 1fr, auto),
    column-gutter: 9pt,
    align: horizon,
    if "logo" in sys.inputs { box(image(sys.inputs.logo, width: 30pt), radius: 6pt, clip: true) },
    {
      text(size: 11pt, weight: "bold", data.ministry.name)
      h(7pt)
      text(size: 8pt, fill: mfg, [#data.cycle.name · #t.range])
      if pn != none {
        h(7pt)
        box(fill: pri, inset: (x: 6pt, y: 2pt), radius: 3pt, baseline: 2pt, text(size: 7.5pt, weight: "bold", fill: on-pri, pn))
      }
      if data.isDraft {
        h(7pt)
        box(stroke: 1pt + des, inset: (x: 5pt, y: 2pt), radius: 3pt, baseline: 2pt, text(size: 6.5pt, weight: "bold", fill: des, t.draft))
      }
      linebreak()
      text(size: 8pt, weight: "bold", fill: pri, shows())
    },
    if total > 1 { text(size: 8pt, weight: "bold", fill: mfg, [#counter(page).display() / #total]) },
  )
  v(-5pt)
  line(length: 100%, stroke: 0.75pt + bd)
}

#set document(title: t.kicker + " · " + data.ministry.name + " · " + data.cycle.name)
#set page(paper: "a4", flipped: true, margin: (x: 22pt, top: 62pt, bottom: 18pt),
  fill: oklch(99.2%, 0.002, 220deg), header: header, header-ascent: 10pt)
#set text(font: "Atkinson Hyperlegible", size: name-pt, fill: fg)
#set par(leading: 0.35em)
// A service never splits across images; the Sector header repeats.
#set table.cell(breakable: false)

// One bullet per person with a hanging indent, 4.5pt between people.
#let names(people) = {
  set par(leading: 0.3em)
  stack(spacing: 4.5pt, ..people.map(p => grid(
    columns: (8pt, 1fr),
    text(weight: "bold", fill: pri, "•"),
    if p.name == none { text(fill: mfg, t.emptySpot) } else { text(weight: "bold", p.name) },
  )))
}
#let names-or-dash(ps) = if ps.len() == 0 { text(fill: mfg, "—") } else { names(ps) }

// A service: one Event's time block on its date (or a cancelled Event),
// whatever its Event group. A one-off Event (its title used once in the
// part) is named; a regular service is known by its day and time.
#let sittings(part) = {
  let evs = part.groups.map(g => g.events).flatten()
  let titles = evs.map(ev => ev.title)
  let out = ()
  for ev in evs {
    let title = if titles.filter(x => x == ev.title).len() == 1 { ev.title } else { none }
    let base = (day: ev.startDay, endDay: ev.endDay, title: title)
    if ev.cancelled or ev.timeBlocks.len() == 0 {
      out.push((..base, start: "", end: "", key: "", cancelled: true, shifts: ()))
    } else {
      // A cancelled block has no times: it keeps its place after the block before it.
      let key = ""
      for b in ev.timeBlocks {
        let live = not b.cancelled and b.shifts.len() > 0
        if live { key = b.shifts.first().startTime }
        out.push((..base, key: key,
          start: if live { b.shifts.first().startTime } else { "" },
          end: if live { b.shifts.last().endTime } else { "" },
          cancelled: not live, shifts: if live { b.shifts } else { () }))
      }
    }
  }
  // Stable: services of one day and time keep the server's order.
  out.sorted(key: s => s.day + s.key)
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

// The date (a multi-day Event's day span), then the whole time block and a
// one-off Event's name.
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
#let when-detail(s) = {
  if s.start != "" { text(size: 7.5pt, weight: "bold", fill: pri, time(s.start) + "–" + time(s.end)) }
  if s.title != none {
    if s.start != "" { linebreak() }
    text(size: 7.5pt, weight: "bold", s.title)
  }
}
// A column: a Sector with its Roles inside, or, when the part holds one
// Sector, one of its Roles.
#let units(part, live) = {
  let secs = shape(live)
  if part.singleSector == none { secs.map(sec => (sector: sec, role: none)) } else {
    secs.map(sec => sec.roles.map(r => (sector: sec, role: r))).flatten()
  }
}

#let firm = 1.4pt + pri
#let light = 0.9pt + bd
#let shift-time(sh) = text(size: 7pt, weight: "bold", fill: pri,
  (if sh.day != none { day(sh.day) + " · " } else { "" }) + time(sh.startTime) + "–" + time(sh.endTime))

#let rows-table(sits, chunk) = {
  // A time column when a service has several Shifts: one row per Shift.
  let multi = sits.any(s => s.shifts.len() > 1)
  let lead = (70pt,) + (if multi { (62pt,) } else { () })
  let unit-head(u) = table.cell(fill: tint(u.sector.paletteIndex), stroke: (left: 0.75pt + bd), {
    if u.role == none { text(weight: "bold", fill: colour(u.sector.paletteIndex), u.sector.name) } else {
      text(weight: "bold", fill: colour(u.sector.paletteIndex), u.role)
      linebreak()
      text(size: 6pt, fill: mfg, u.sector.name)
    }
  })
  // Only cancelled services: one blank column for their red rows.
  let width = calc.max(chunk.len(), 1)
  let heads = if chunk.len() == 0 { (table.cell(fill: acc, []),) } else { chunk.map(unit-head) }
  let header = table.header(repeat: true, ..lead.map(_ => table.cell(fill: acc, [])), ..heads)
  let cells = ()
  let prev = none
  for s in sits {
    // A firm line between days, a light one between services of one day.
    let top = if prev == none { none } else if prev == s.day { light } else { firm }
    prev = s.day
    let n = calc.max(s.shifts.len(), 1)
    // The date cell spans the service's Shift rows: an image never ends between them.
    let date-cell(colspan) = table.cell(rowspan: n, colspan: colspan, fill: if s.cancelled { des-bg } else { acc }, stroke: (top: top), {
      row-mark(s)
      when(s)
      if s.start != "" or s.title != none { linebreak(); when-detail(s) }
    })
    if s.cancelled {
      cells.push(date-cell(lead.len()))
      cells.push(table.cell(colspan: width, fill: des-bg, stroke: (top: top), align: center + horizon,
        text(size: 8.5pt, weight: "bold", fill: des, t.noService)))
      continue
    }
    cells.push(date-cell(if multi and n == 1 { 2 } else { 1 }))
    for (si, sh) in s.shifts.enumerate() {
      let row-top = if si == 0 { top } else { light }
      if multi and n > 1 { cells.push(table.cell(fill: soft, stroke: (top: row-top), shift-time(sh))) }
      for u in chunk {
        let body = if u.role != none { names-or-dash(people(sh, u.sector.name, u.role)) } else {
          let rs = sh.sectors.filter(x => x.name == u.sector.name).map(x => x.people.map(p => p.role)).flatten().dedup()
          if rs.len() == 0 { text(fill: mfg, "—") } else {
            stack(spacing: 4pt, ..rs.map(r => stack(spacing: 2pt, text(size: 6pt, fill: mfg, r), names(people(sh, u.sector.name, r)))))
          }
        }
        cells.push(table.cell(stroke: (top: row-top, left: 0.75pt + bd), { row-mark(s); body }))
      }
    }
  }
  block(stroke: 0.75pt + bd, radius: 6pt, clip: true, width: 100%, fill: white, spacing: 9pt,
    table(columns: lead + (1fr,) * width, inset: 5pt, stroke: none, header, ..cells))
}

// Each part starts a fresh image, named in its header; each group of 5
// columns runs through every date before the next.
#for (pi, part) in data.parts.enumerate() {
  if pi > 0 { pagebreak() }
  part-mark(pi)
  let sits = sittings(part)
  let us = units(part, sits.filter(s => not s.cancelled))
  let groups = if us.len() == 0 { ((),) } else { us.chunks(max-units) }
  for chunk in groups { rows-table(sits, chunk) }
}
