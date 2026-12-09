// PROTOTYPE, throwaway (#1499): the shared visual standard of the landscape
// layouts. Landscape A4 (1600×1131 px on WhatsApp: 1pt ≈ 1.9 px), so 10pt
// names land at about 19 px. One bold sans, light background, accent bars,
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

#let name-pt = 10pt
#let margin = (x: 22pt, top: 62pt, bottom: 18pt)
#let usable-height = 595.28pt - margin.top - margin.bottom
#let usable-width = 841.89pt - 2 * margin.x

#let day(v) = d.days.at(v)
#let time(v) = d.times.at(v)
#let weekday(v) = day(v).split(" ").first()
#let date(v) = day(v).split(" ").slice(1).join(" ")

// What this image shows: the blocks with a row on the page, "(cont.)" when
// the block started on an earlier page. Every row carries `row-mark`.
#let row-mark(name) = [#metadata(name) <blk-row>]
#let shows() = context {
  let pg = here().page()
  let marks = query(<blk-row>)
  let names = ()
  for m in marks.filter(m => m.location().page() == pg) {
    let first = marks.find(x => x.value == m.value).location().page()
    let label = if first < pg { m.value + " (cont.)" } else { m.value }
    if label not in names { names.push(label) }
  }
  names.join("  ·  ")
}

#let header = context {
  let total = counter(page).final().first()
  grid(
    columns: (auto, 1fr, auto),
    column-gutter: 9pt,
    align: horizon,
    if "logo" in sys.inputs { box(image(sys.inputs.logo, width: 30pt), radius: 6pt, clip: true) },
    {
      text(size: 13pt, weight: "bold", data.ministry.name)
      h(7pt)
      text(size: 10pt, fill: mfg, [#data.cycle.name · #t.range])
      // a split export's part: the Event group, week or Sector it holds
      let pn = t.parts.first().name
      if pn != none { h(7pt); box(fill: pri, inset: (x: 6pt, y: 2pt), radius: 3pt, baseline: 2pt, text(size: 9.5pt, weight: "bold", fill: on-pri, pn)) }
      if data.isDraft {
        h(7pt)
        box(stroke: 1pt + des, inset: (x: 5pt, y: 2pt), radius: 3pt, baseline: 2pt, text(size: 8.5pt, weight: "bold", fill: des, t.draft))
      }
      linebreak()
      text(size: 10pt, weight: "bold", fill: pri, shows())
    },
    if total > 1 { text(size: 10pt, weight: "bold", fill: mfg, [#counter(page).display() / #total]) },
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
  stack(spacing: 6pt, ..people.map(p => grid(
    columns: (8pt, 1fr),
    text(weight: "bold", fill: pri, "•"),
    if p.name == none { text(fill: mfg, t.emptySpot) } else { text(weight: "bold", p.name) },
  )))
}
#let role-caption(r) = text(size: 8pt, fill: mfg, r)
#let bar(body) = text(size: 12pt, weight: "bold", fill: on-pri, body)
// Only the time span: a Shift's own name ("1º turno") adds nothing the times do not say.
#let shift-label(s) = time(s.startTime) + "–" + time(s.endTime)
// A Shift's own bar: where it starts is plain, and the next Shift's bar is the split.
#let shift-fill = color.mix((pri, 16%), (white, 84%))
#let shift-text(s) = text(weight: "bold", fill: pri, shift-label(s))

// A service: one time block of the Events of a group (or one special Event),
// with its shape, the union of every date's Shifts, Sectors and Roles.
#let services = {
  let out = ()
  for g in part.groups {
    let gname = if g.name == none { t.catchAll } else { g.name }
    let live = g.events.filter(ev => not ev.cancelled)
    if live.len() == 0 { continue }
    let chunks = if g.kind == "group" { (g.events,) } else { live.map(ev => (ev,)) }
    for evs in chunks {
      let first = evs.filter(ev => not ev.cancelled).first()
      for (bi, b) in first.timeBlocks.enumerate() {
        let shifts = b.shifts.enumerate().map(((si, s)) => {
          let secs = evs.filter(ev => not ev.cancelled and not ev.timeBlocks.at(bi).cancelled)
            .map(ev => ev.timeBlocks.at(bi).shifts.at(si).sectors).flatten()
          let sectors = secs.map(x => (name: x.name, paletteIndex: x.paletteIndex)).dedup(key: x => x.name).sorted(key: x => x.paletteIndex)
          sectors = sectors.map(sec => (..sec, roles: secs.filter(x => x.name == sec.name).map(x => x.people.map(p => p.role)).flatten().dedup()))
          (shift: s, sectors: sectors)
        })
        let when = if b.label != none { b.label } else if shifts.len() > 1 { time(b.shifts.first().startTime) } else { time(b.shifts.first().startTime) }
        let name = if g.kind == "group" { gname + " · " + when } else { first.title + " · " + day(first.startDay) + " · " + when }
        out.push((name: name, group: gname, events: evs, bi: bi, shifts: shifts, special: g.kind != "group"))
      }
    }
  }
  out
}

// The people of one Sector and Role in one service on one date, or a mark.
#let cell(svc, ev, si, sector, role) = {
  if ev.cancelled { return (cancelled: t.noService) }
  let b = ev.timeBlocks.at(svc.bi)
  if b.cancelled { return (cancelled: t.cancelled) }
  let secs = b.shifts.at(si).sectors.filter(x => x.name == sector)
  if secs.len() == 0 { return (people: ()) }
  (people: secs.first().people.filter(p => role == none or p.role == role))
}
