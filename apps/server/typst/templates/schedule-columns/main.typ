// Schedule export, Datas em colunas (#1508, spec #1507): landscape A4 pages,
// each one image of 1600×1131 px. Every service in date and time order across
// the top, at most 6 a table; Sector › Role rows down the left. From the
// locked prototype (prototype/schedule-export-landscape-gallery,
// dates-across.typ). Data comes in as JSON only (docs/agents/typst.md): `data`
// is the export tree, `text` the fixed text, `days`/`times` the locale's
// wording of each day and HH:mm time. Never markup from user text.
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
#let max-cols = 6
#let quiet = 0.5pt + mut
#let sector-edge = 0.9pt + bd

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
// A Role row never splits across images; the date header repeats.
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
// Each Shift's people sit in the same soft box, only its time (and a
// multi-day Event's day) on top.
#let shift-box(sh, body) = block(width: 100%, fill: soft, stroke: 0.6pt + bd, radius: 4pt,
  inset: (x: 5pt, top: 4pt, bottom: 5pt),
  stack(spacing: 4pt, text(size: 7pt, weight: "bold", fill: pri,
    (if sh.day != none { day(sh.day) + " · " } else { "" }) + time(sh.startTime) + "–" + time(sh.endTime)), body))
#let shift-names(s, sector, role) = {
  if s.shifts.len() == 1 and s.shifts.first().day == none { names-or-dash(people(s.shifts.first(), sector, role)) } else {
    stack(spacing: 5pt, ..s.shifts.map(sh => shift-box(sh, names-or-dash(people(sh, sector, role)))))
  }
}

// Consecutive services, at most `max-cols` held ones a table; a cancelled
// service is a narrow strip that does not count.
#let chunks(sits) = {
  let out = ()
  let cur = ()
  let live = 0
  for s in sits {
    if not s.cancelled and live == max-cols {
      out.push(cur)
      cur = ()
      live = 0
    }
    cur.push(s)
    if not s.cancelled { live += 1 }
  }
  if cur.len() > 0 { out.push(cur) }
  out
}

#let columns-table(sits) = {
  let secs = shape(sits.filter(s => not s.cancelled))
  // Only cancelled services: one row for their strips.
  let rows-of = if secs.len() == 0 { ((name: none, paletteIndex: 0, roles: (none,)),) } else { secs }
  let rows = rows-of.map(sec => sec.roles.len()).sum()
  let columns = (86pt,) + sits.map(s => if s.cancelled { 40pt } else { 1fr })
  // A cancelled service says so in its repeating header, on every image.
  let head(s) = if s.cancelled {
    table.cell(fill: des-bg, stroke: (left: sector-edge), inset: (x: 2pt, y: 3pt), align: center,
      text(weight: "bold", fill: des, {
        text(size: 6.5pt, upper(weekday(s.day))); linebreak(); text(size: 8pt, date(s.day))
        v(3pt)
        text(size: 7.5pt, t.noService.split(" ").map(w => [#w]).join(linebreak()))
      }))
  } else {
    table.cell(fill: acc, stroke: (left: sector-edge), { when(s); linebreak(); when-detail(s) })
  }
  let header = table.header(repeat: true, table.cell(fill: acc, []), ..sits.map(head))
  let cells = ()
  let first = true
  for (ki, sec) in rows-of.enumerate() {
    for (ri, role) in sec.roles.enumerate() {
      let top = if ki == 0 and ri == 0 { none } else if ri == 0 { sector-edge } else { quiet }
      // The Sector on every one of its Role rows, so a Sector may break
      // between images and still name every row.
      cells.push(table.cell(fill: if sec.name == none { white } else { tint(sec.paletteIndex) }, stroke: (top: top), {
        if sec.name != none { text(weight: "bold", fill: colour(sec.paletteIndex), sec.name) }
        if role != none { linebreak(); text(size: 6pt, fill: mfg, role) }
      }))
      for s in sits {
        if s.cancelled {
          // The strip runs down the whole table, breaking with it.
          if first {
            cells.push(table.cell(rowspan: rows, breakable: true, fill: des-bg, stroke: (left: sector-edge), row-mark(s)))
          }
          continue
        }
        cells.push(table.cell(stroke: (top: top, left: sector-edge), { row-mark(s); shift-names(s, sec.name, role) }))
      }
      first = false
    }
  }
  block(stroke: 0.75pt + bd, radius: 6pt, clip: true, width: 100%, fill: white, spacing: 9pt,
    table(columns: columns, inset: 5pt, stroke: none, header, ..cells))
}

// Each part starts a fresh image, named in its header.
#for (pi, part) in data.parts.enumerate() {
  if pi > 0 { pagebreak() }
  part-mark(pi)
  for sits in chunks(sittings(part)) { columns-table(sits) }
}
