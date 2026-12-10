// Schedule export, Mural de cartões (#1510, spec #1507): landscape A4 pages,
// each one image of 1600×1131 px. One card per service, 5 across, in date
// and time order. From the locked prototype
// (prototype/schedule-export-landscape-gallery, card-wall.typ). Data comes in
// as JSON only (docs/agents/typst.md): `data` is the export tree, `text` the
// fixed text, `days`/`times` the locale's wording of each day and HH:mm time.
// Never markup from user text. The look up to `shift-box` is shared with
// schedule-columns (the renderer copies only a template's own folder).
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
#let margin = (x: 22pt, top: 62pt, bottom: 18pt)
#let page-width = 841.89pt
#let page-height = 595.28pt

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
#set page(paper: "a4", flipped: true, margin: margin,
  fill: oklch(99.2%, 0.002, 220deg), header: header, header-ascent: 10pt)
#set text(font: "Atkinson Hyperlegible", size: name-pt, fill: fg)
#set par(leading: 0.35em)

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
// Each Shift's people sit in the same soft box, only its time (and a
// multi-day Event's day) on top.
#let shift-box(sh, body) = block(width: 100%, fill: soft, stroke: 0.6pt + bd, radius: 4pt,
  inset: (x: 5pt, top: 4pt, bottom: 5pt),
  stack(spacing: 4pt, text(size: 7pt, weight: "bold", fill: pri,
    (if sh.day != none { day(sh.day) + " · " } else { "" }) + time(sh.startTime) + "–" + time(sh.endTime)), body))

// The wall: 5 cards across with 7pt between columns and 6pt between cards.
#let across = 5
#let gutter = 7pt
#let gap = 6pt
#let usable-height = page-height - margin.top - margin.bottom
#let col-width = (page-width - 2 * margin.x - (across - 1) * gutter) / across

// One Sector of a Shift: its tinted bar repeating the written name, then
// each Role's caption over its people.
#let sector(sec) = {
  let roles = sec.people.map(p => p.role).dedup()
  stack(spacing: 3pt,
    block(width: 100%, fill: tint(sec.paletteIndex), inset: (x: 5pt, y: 2pt),
      text(weight: "bold", fill: colour(sec.paletteIndex), sec.name)),
    pad(x: 5pt, stack(spacing: 4pt, ..roles.map(r => stack(spacing: 2pt,
      text(size: 6pt, fill: mfg, r), names(sec.people.filter(p => p.role == r)))))),
  )
}

// A card, or one piece of a card too tall for an image. `only` lists the
// Shifts it shows, each with the Sectors it shows (`none`: all of them);
// `none` is the whole card. A later piece says "continuação" in its heading;
// `more` is the tag that ends a piece the card goes on from.
#let card(s, only: none, later: false, more: none) = {
  let c = s.cancelled
  let head = block(width: 100%, fill: if c { des-bg } else { acc }, inset: (x: 5pt, y: 4pt),
    stroke: (bottom: 0.75pt + if c { des } else { bd }), {
      row-mark(s)
      when(s)
      // The time block wraps whole under a multi-day Event's day span.
      if s.start != "" { h(1fr); box(text(size: 7.5pt, weight: "bold", fill: pri, time(s.start) + "–" + time(s.end))) }
      if s.title != none { linebreak(); text(size: 7.5pt, weight: "bold", s.title) }
      if later { linebreak(); text(size: 6.5pt, weight: "bold", fill: mfg, t.continued) }
    })
  let rows = if c {
    (block(width: 100%, fill: des-bg, inset: 6pt, align(center, text(size: 8.5pt, weight: "bold", fill: des, t.noService))),)
  } else {
    // A light time box heads each Shift when a time block has several, or
    // runs over several days.
    let boxed = s.shifts.len() > 1 or s.shifts.first().day != none
    let shown = if only == none { s.shifts.map(sh => (sh, none)) } else { only.map(o => (s.shifts.at(o.si), o.names)) }
    shown.map(((sh, names)) => {
      let secs = sh.sectors.filter(sec => names == none or sec.name in names)
      let body = if secs.len() == 0 { pad(x: 5pt, text(fill: mfg, "—")) } else { stack(spacing: 6pt, ..secs.map(sector)) }
      if boxed { pad(x: 4pt, y: 4pt, shift-box(sh, body)) } else { pad(y: 5pt, body) }
    })
  }
  let tail = if more != none {
    (block(width: 100%, fill: soft, inset: (x: 5pt, y: 3pt), stroke: (top: 0.6pt + bd),
      align(right, text(size: 6.5pt, weight: "bold", fill: pri, more))),)
  } else { () }
  block(width: 100%, stroke: 0.75pt + if c { des } else { bd }, radius: 6pt, clip: true,
    fill: if c { des-bg } else { white }, breakable: false,
    stack(head, ..rows, ..tail))
}

#let height(c) = measure(block(width: col-width, c)).height
#let fits(c) = height(c) <= usable-height

// A card taller than a whole image is cut: by Shift, as many whole Shifts a
// piece as fit, then a Shift too tall alone by groups of its Sectors that
// fit. A Sector taller than an image is not cut. Pieces are measured with
// their tags.
#let pieces(s) = {
  if s.cancelled or fits(card(s)) { return ((s: s, only: none),) }
  let out = ()
  let cur = ()
  let fit(only, later) = fits(card(s, only: only, later: later, more: t.continuesNextImage))
  for (si, sh) in s.shifts.enumerate() {
    let whole = (si: si, names: none)
    if fit(cur + (whole,), out.len() > 0) { cur.push(whole); continue }
    if cur.len() > 0 { out.push(cur); cur = () }
    if fit((whole,), out.len() > 0) { cur = (whole,); continue }
    let names = ()
    for sec in sh.sectors {
      if names.len() > 0 and not fit(((si: si, names: names + (sec.name,)),), out.len() > 0) {
        out.push(((si: si, names: names),))
        names = ()
      }
      names.push(sec.name)
    }
    cur = ((si: si, names: names),)
  }
  out.push(cur)
  out.map(only => (s: s, only: only))
}

// Cards go left to right, row after row, each column stacking its cards; a
// card that does not fit under its column closes the row, and one that does
// not fit the space left starts the next image. Images fill one after
// another, with no evening out. Gives each image's rows of columns of piece
// indices.
#let pack(heights) = {
  let images = ()
  let rows = ()
  let used = 0pt
  let cols = ((),) * across
  let tall = (0pt,) * across
  let count = 0
  // `none` closes the last row.
  for (k, h) in heights.enumerate() + ((none, none),) {
    let i = calc.rem(count, across)
    let over = h != none and used + tall.at(i) + h > usable-height
    if h == none or over {
      if count > 0 {
        rows.push(cols)
        used += calc.max(..tall) + gap
      }
      cols = ((),) * across
      tall = (0pt,) * across
      count = 0
      i = 0
      if over and used + h > usable-height and rows.len() > 0 {
        images.push(rows)
        rows = ()
        used = 0pt
      }
      if h == none { continue }
    }
    cols.at(i).push(k)
    tall.at(i) += h + gap
    count += 1
  }
  if rows.len() > 0 { images.push(rows) }
  images
}

#let wall(part) = context {
  let all = sittings(part).map(pieces)
  // Every piece with whether it is a later one and whether more follow.
  let items = all.map(ps => ps.enumerate().map(((n, p)) => (..p, later: n > 0, last: n == ps.len() - 1))).flatten()
  let draw(x, more) = card(x.s, only: x.only, later: x.later, more: more)
  let images = pack(items.map(x => height(draw(x, if x.last { none } else { t.continuesNextImage }))))
  let on = (:)
  for (n, rows) in images.enumerate() { for k in rows.flatten() { on.insert(str(k), n) } }
  for (n, rows) in images.enumerate() {
    if n > 0 { pagebreak() }
    stack(spacing: gap, ..rows.map(cols => grid(columns: (col-width,) * across, column-gutter: gutter,
      ..cols.map(col => stack(spacing: gap, ..col.map(k => {
        let x = items.at(k)
        let more = if x.last { none } else if on.at(str(k + 1)) == n { t.continuesNextColumn } else { t.continuesNextImage }
        draw(x, more)
      }))))))
  }
}

// Each part starts a fresh image, named in its header.
#for (pi, part) in data.parts.enumerate() {
  if pi > 0 { pagebreak() }
  part-mark(pi)
  wall(part)
}
