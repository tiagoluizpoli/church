// Schedule export, Cartões para celular (#1511, spec #1507): portrait images
// 1080 px wide (540pt at 144 ppi) and at most 1600 px tall (800pt), one card
// per service in date and time order, Sectors 3 across. From the locked
// prototype (prototype/phone-cards-new-look, phone-cards.typ). A card that
// does not fit the space left starts the next image; a card taller than an
// image is cut by Shift, then by runs of Sectors. Data comes in as JSON only
// (docs/agents/typst.md): `data` is the export tree, `text` the fixed text,
// `days`/`times` the locale's wording of each day and HH:mm time. Never
// markup from user text.
#let d = if "payload" in sys.inputs { json(bytes(sys.inputs.payload)) } else { json(sys.inputs.payload_file) }
#let data = d.data
#let t = d.text

// apps/web/DESIGN.md tokens
#let fg = oklch(28.6%, 0.032, 254deg)
#let mfg = oklch(48%, 0.024, 250deg)
#let bd = oklch(88.5%, 0.012, 242deg)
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

// Names at 8pt are 16 px; every other size is in proportion to them.
#let name-pt = 8pt
#let cols = 3
#let page-width = 540pt
#let margin = (x: 16pt, top: 16pt, bottom: 16pt)
#let content-width = page-width - 2 * margin.x
// 1600 px at 144 ppi, less the margins; 1pt spare against rounding.
#let max-height = 800pt - margin.top - margin.bottom - 1pt
#let gap = 0.9 * name-pt

#set document(title: t.kicker + " · " + data.ministry.name + " · " + data.cycle.name)
#set page(width: page-width, height: auto, margin: margin, fill: oklch(99.2%, 0.002, 220deg))
#set text(font: "Atkinson Hyperlegible", size: name-pt, fill: fg)
#set par(leading: 0.35em)

#let day(v) = d.days.at(v)
#let time(v) = d.times.at(v)
#let weekday(v) = day(v).split(" ").first()
#let date(v) = day(v).split(" ").slice(1).join(" ")

// Line one: logo · Ministry · Cycle · dates, the part and Rascunho; line two:
// the first and last date on this image, and "n / total". The images are
// packed before they are drawn, so each header is told its own facts.
#let header(pn, shows, n, total) = {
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
      text(size: 8pt, weight: "bold", fill: pri, shows)
    },
    if total > 1 { text(size: 8pt, weight: "bold", fill: mfg, [#n / #total]) },
  )
  v(-5pt)
  line(length: 100%, stroke: 0.75pt + bd)
}

// One bullet per person with a hanging indent.
#let names(people) = {
  set par(leading: 0.3em)
  stack(spacing: 4.5pt, ..people.map(p => grid(
    columns: (8pt, 1fr),
    text(weight: "bold", fill: pri, "•"),
    if p.name == none { text(fill: mfg, t.emptySpot) } else { text(weight: "bold", p.name) },
  )))
}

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

// Each Shift's people sit in the same soft box, only its time (and a
// multi-day Event's day) on top.
#let shift-box(sh, body) = block(width: 100%, fill: soft, stroke: 0.6pt + bd, radius: 4pt,
  inset: (x: 5pt, top: 4pt, bottom: 5pt),
  stack(spacing: 4pt, text(size: 7pt, weight: "bold", fill: pri,
    (if sh.day != none { day(sh.day) + " · " } else { "" }) + time(sh.startTime) + "–" + time(sh.endTime)), body))

// One Sector: its tinted name bar (unless the part has one Sector), then
// each Role's caption (unless the part has one Role) over its names.
#let sector(part, sec) = {
  let body = ()
  if part.singleSector == none {
    body.push(block(width: 100%, fill: tint(sec.paletteIndex), radius: 2pt, inset: (x: 5pt, y: 2pt),
      text(weight: "bold", fill: colour(sec.paletteIndex), sec.name)))
  }
  let roles = sec.people.map(p => p.role).dedup()
  body.push(pad(x: 2.4pt, if sec.people.len() == 0 { text(fill: mfg, "—") } else if part.singleRole != none { names(sec.people) } else {
    stack(spacing: 4pt, ..roles.map(r => stack(spacing: 2pt, text(size: 6pt, fill: mfg, r), names(sec.people.filter(p => p.role == r)))))
  }))
  stack(spacing: 3.2pt, ..body)
}
// Sectors `cols` across, read row by row.
#let sectors(part, secs) = grid(columns: (1fr,) * cols, column-gutter: 7pt, row-gutter: 6pt, ..secs.map(sec => sector(part, sec)))

// The date (a multi-day Event's day span), the whole time block, and a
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

// `only`: the Shifts (by index) and the Sectors of each it holds, a piece of
// a card too tall for an image. `more` marks a piece after the first, which
// says "continuação"; `goes-on` one before the last, whose foot says the card
// goes on.
#let card(part, s, only: none, more: false, goes-on: false) = {
  let c = s.cancelled
  let head = {
    when(s)
    if s.start != "" { h(6pt); text(weight: "bold", fill: pri, time(s.start) + "–" + time(s.end)) }
    if more {
      h(6pt)
      box(stroke: 0.75pt + mfg, inset: (x: 3.6pt, y: 1.2pt), radius: 2.4pt, baseline: 1.2pt,
        text(size: 6.5pt, weight: "bold", fill: mfg, t.continued))
    }
    if s.title != none { linebreak(); text(weight: "bold", s.title) }
  }
  let rows = ()
  if c {
    rows.push(block(width: 100%, fill: des-bg, inset: 6pt, align(center, text(size: 8.5pt, weight: "bold", fill: des, t.noService))))
  } else {
    let boxed = s.shifts.len() > 1 or s.shifts.first().day != none
    for (si, sh) in s.shifts.enumerate() {
      let x = if only == none { ((si: si, names: sh.sectors.map(sec => sec.name)),) } else { only.filter(o => o.si == si) }
      if x.len() == 0 { continue }
      let held = x.first().names
      let body = sectors(part, sh.sectors.filter(sec => sec.name in held))
      rows.push(if boxed { pad(4pt, shift-box(sh, body)) } else { pad(x: 5pt, y: 5pt, body) })
    }
  }
  if goes-on {
    rows.push(block(width: 100%, fill: acc, inset: (x: 5pt, y: 3.2pt),
      align(right, text(size: 6.5pt, weight: "bold", fill: mfg, t.continuesNextImage))))
  }
  block(width: 100%, stroke: 0.75pt + if c { des } else { bd }, radius: 6pt, clip: true, fill: white, breakable: false, stack(
    block(width: 100%, fill: if c { des-bg } else { acc }, inset: (x: 5pt, y: 4pt), stroke: (bottom: 0.75pt + if c { des } else { bd }), head),
    ..rows,
  ))
}

#context {
  let height(c) = measure(block(width: content-width, c)).height
  // Each image: its part, its services' days and its cards.
  let pages = ()
  for (pi, part) in data.parts.enumerate() {
    let pn = t.parts.at(pi).name
    let sits = sittings(part)
    if sits.len() == 0 { continue }
    let sample = day(sits.first().day) + " – " + day(sits.last().endDay)
    let avail = max-height - height(header(pn, sample, 99, 99)) - gap
    let fits(c) = height(c) <= avail
    // A card too tall for an image: whole Shifts while they fit, a Shift
    // too tall alone cut into runs of Sectors; every piece is measured with
    // both tags, so it fits whichever it gets.
    let pieces(s) = {
      let whole = card(part, s)
      if s.cancelled or fits(whole) { return (whole,) }
      let probe(sel) = fits(card(part, s, only: sel, more: true, goes-on: true))
      let out = ()
      let cur = ()
      for (si, sh) in s.shifts.enumerate() {
        let all = sh.sectors.map(sec => sec.name)
        if cur.len() > 0 and probe(cur + ((si: si, names: all),)) {
          cur.push((si: si, names: all))
          continue
        }
        if cur.len() > 0 { out.push(cur) }
        let run = ()
        for n in all {
          if run.len() > 0 and not probe(((si: si, names: run + (n,)),)) {
            out.push(((si: si, names: run),))
            run = ()
          }
          run.push(n)
        }
        cur = ((si: si, names: run),)
      }
      out.push(cur)
      out.enumerate().map(((i, o)) => card(part, s, only: o, more: i > 0, goes-on: i < out.len() - 1))
    }
    // Cards one after another; a card that does not fit the space left
    // starts the next image. Each part starts a fresh image.
    let current = (pn: pn, days: (), cards: ())
    let used = 0pt
    for s in sits {
      for c in pieces(s) {
        let h = height(c)
        if current.cards.len() > 0 and used + gap + h > avail {
          pages.push(current)
          current = (pn: pn, days: (), cards: ())
          used = 0pt
        }
        used += if current.cards.len() > 0 { gap + h } else { h }
        current.cards.push(c)
        current.days += (s.day, s.endDay)
      }
    }
    pages.push(current)
  }
  for (i, p) in pages.enumerate() {
    if i > 0 { pagebreak() }
    let days = p.days.dedup().sorted()
    let shows = if days.len() == 1 { day(days.first()) } else { day(days.first()) + " – " + day(days.last()) }
    stack(spacing: gap, header(p.pn, shows, i + 1, pages.len()), ..p.cards)
  }
}
