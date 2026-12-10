// PROTOTYPE, throwaway (#1499): the shared visual standard of the landscape
// layouts. Landscape A4 (1600×1131 px on WhatsApp: 1pt ≈ 1.9 px), so 8pt
// names land at about 15 px. One bold sans, light background, accent bars,
// Sector tint repeating the written name, red cancelled marks.
#let d = if "payload" in sys.inputs { json(bytes(sys.inputs.payload)) } else { json(sys.inputs.payload_file) }
#let data = d.data
#let t = d.text
#let part = data.parts.first()

#let fg = oklch(28.6%, 0.032, 254deg)
#let mfg = oklch(48%, 0.024, 250deg)
#let bd = oklch(88.5%, 0.012, 242deg)
#let mut = oklch(95.5%, 0.008, 236deg)
#let acc = oklch(94.8%, 0.018, 247deg)
#let pri = if "accent" in sys.inputs { rgb(sys.inputs.accent) } else { oklch(37.8%, 0.09, 255deg) }
#let on-pri = white
#let des = oklch(56%, 0.207, 26deg)
#let des-bg = oklch(96%, 0.025, 26deg)
#let palette = (
  oklch(45%, 0.13, 255deg),
  oklch(50%, 0.1, 190deg),
  oklch(50%, 0.12, 145deg),
  oklch(50%, 0.13, 300deg),
)
#let colour(i) = palette.at(calc.rem(i, palette.len()))
#let tint(i) = color.mix((colour(i), 13%), (white, 87%))

#let name-pt = 8pt
#let margin = (x: 22pt, top: 62pt, bottom: 18pt)
#let usable-height = 595.28pt - margin.top - margin.bottom
#let usable-width = 841.89pt - 2 * margin.x

#let day(v) = d.days.at(v)
#let time(v) = d.times.at(v)
#let weekday(v) = day(v).split(" ").first()
#let date(v) = day(v).split(" ").slice(1).join(" ")

// What this image shows: the first and last date with a row on the page.
// Every row carries `row-mark` with its ISO date.
#let row-mark(iso) = [#metadata(iso) <blk-row>]
#let shows() = context {
  let pg = here().page()
  let days = query(<blk-row>).filter(m => m.location().page() == pg).map(m => m.value).dedup().sorted()
  if days.len() == 0 { return }
  if days.len() == 1 { day(days.first()) } else { day(days.first()) + " – " + day(days.last()) }
}

#let header = context {
  let total = counter(page).final().first()
  grid(
    columns: (auto, 1fr, auto),
    column-gutter: 9pt,
    align: horizon,
    if "logo" in sys.inputs { box(image(sys.inputs.logo, width: 30pt), radius: 6pt, clip: true) },
    {
      text(size: 11pt, weight: "bold", data.ministry.name)
      h(7pt)
      text(size: 8pt, fill: mfg, [#data.cycle.name · #t.range])
      // a split export's part: the Event group, week or Sector it holds
      let pn = t.parts.first().name
      if pn != none { h(7pt); box(fill: pri, inset: (x: 6pt, y: 2pt), radius: 3pt, baseline: 2pt, text(size: 7.5pt, weight: "bold", fill: on-pri, pn)) }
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

#let setup(body) = {
  set document(title: t.kicker + " · " + data.ministry.name + " · " + data.cycle.name)
  set page(paper: "a4", flipped: true, margin: margin, fill: oklch(99.2%, 0.002, 220deg), header: header, header-ascent: 10pt)
  set text(font: "Atkinson Hyperlegible", size: name-pt, fill: fg)
  set par(leading: 0.35em)
  set table.cell(breakable: false)
  body
}

// One bullet per person with a hanging indent, the lines of a wrapped name
// tight and the gap between people wider, so where each name starts is plain.
#let names(people) = {
  set par(leading: 0.3em)
  stack(spacing: 4.5pt, ..people.map(p => grid(
    columns: (8pt, 1fr),
    text(weight: "bold", fill: pri, "•"),
    if p.name == none { text(fill: mfg, t.emptySpot) } else { text(weight: "bold", p.name) },
  )))
}
#let role-caption(r) = text(size: 6pt, fill: mfg, r)
#let bar(body) = text(size: 10pt, weight: "bold", fill: on-pri, body)
// Only the time span: a Shift's own name ("1º turno") adds nothing the times do not say.
#let shift-label(s) = time(s.startTime) + "–" + time(s.endTime)

// A sitting: one Event's time block on its date (or a cancelled Event), the
// unit every layout lists in date and time order, whatever its Event group.
// A one-off Event (its title used once in the export) is named; a regular
// service is known by its day and time.
#let sittings = {
  let evs = part.groups.map(g => g.events).flatten()
  let titles = evs.map(ev => ev.title)
  let out = ()
  for ev in evs {
    let title = if titles.filter(x => x == ev.title).len() == 1 { ev.title } else { none }
    if ev.cancelled or ev.timeBlocks.len() == 0 {
      out.push((day: ev.startDay, start: "", end: "", title: title, cancelled: t.noService, shifts: ()))
    } else {
      for b in ev.timeBlocks {
        out.push((day: ev.startDay, start: b.shifts.first().startTime, end: b.shifts.last().endTime, title: title,
          cancelled: if b.cancelled { t.cancelled } else { none }, shifts: if b.cancelled { () } else { b.shifts }))
      }
    }
  }
  out.sorted(key: s => s.day + s.start)
}
#let span(s) = time(s.start) + "–" + time(s.end)

// Every Sector (in palette order) with the Roles seen in it, over some sittings.
#let shape(sits) = {
  let secs = sits.map(s => s.shifts.map(sh => sh.sectors)).flatten()
  let found = secs.map(x => (name: x.name, paletteIndex: x.paletteIndex)).dedup(key: x => x.name).sorted(key: x => x.paletteIndex)
  found.map(sec => (..sec, roles: secs.filter(x => x.name == sec.name).map(x => x.people.map(p => p.role)).flatten().dedup()))
}
#let people(sh, sector, role) = {
  let x = sh.sectors.filter(sec => sec.name == sector)
  if x.len() == 0 { () } else { x.first().people.filter(p => role == none or p.role == role) }
}
#let names-or-dash(ps) = if ps.len() == 0 { text(fill: mfg, "—") } else { names(ps) }

// The date, then the whole time block (and a one-off Event's name).
#let when(s) = {
  let c = s.cancelled != none
  text(size: 6.5pt, weight: "bold", fill: if c { des } else { mfg }, upper(weekday(s.day)))
  h(3pt)
  text(size: 10pt, weight: "bold", fill: if c { des } else { fg }, date(s.day))
}
#let when-detail(s) = {
  if s.start != "" { text(size: 7.5pt, weight: "bold", fill: pri, span(s)) }
  if s.title != none {
    if s.start != "" { linebreak() }
    text(size: 7.5pt, weight: "bold", s.title)
  }
}
// A Shift's people sit in their own soft box, its time in the top corner:
// every Shift of a time block looks the same, and where each starts and
// ends is plain.
#let shift-time(sh) = text(size: 7pt, weight: "bold", fill: pri, shift-label(sh))
#let shift-box(sh, body) = block(width: 100%, fill: oklch(97.6%, 0.006, 245deg), stroke: 0.6pt + bd, radius: 4pt,
  inset: (x: 5pt, top: 4pt, bottom: 5pt), stack(spacing: 4pt, shift-time(sh), body))

// One Sector (and Role) of one sitting: the names, under each Shift's tag
// when the time block has more than one.
#let shift-names(s, sector, role) = {
  if s.shifts.len() == 1 { names-or-dash(people(s.shifts.first(), sector, role)) } else {
    stack(spacing: 5pt, ..s.shifts.map(sh => shift-box(sh, names-or-dash(people(sh, sector, role)))))
  }
}
