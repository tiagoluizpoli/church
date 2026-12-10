// PROTOTYPE, throwaway (wayfinder #1505 on map #1101). The phone cards
// (Cartões para celular) in the identity locked by the landscape gallery
// (#1499): one card per service in date order, the date + whole time block on
// its head, Shifts as same-looking boxes with their time, Sector › Role ›
// names, red cancelled cards. Portrait, 1080 px wide (540pt at 144 ppi), each
// image at most 1600 px tall (800pt). A card taller than an image is cut by
// Shift, then by groups of Sectors, each piece repeating the head with a
// "continuação" tag (#1504). Every size is in em of the names' size
// (`--input namePt=…`), so the landscape proportions carry over unchanged.
#import "common.typ": d, data, t, part, fg, mfg, bd, acc, pri, on-pri, des, des-bg, colour, tint, day, time, weekday, date, row-mark, shows, sittings, span

#let name-pt = float(sys.inputs.at("namePt", default: "11")) * 1pt
#let cols = int(sys.inputs.at("cols", default: "2"))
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

// Same header on every image: logo · Ministry · Cycle · dates (· part ·
// Rascunho), then the dates shown on this image, and "n / total".
#let header = context {
  let total = counter(page).final().first()
  grid(
    columns: (auto, 1fr, auto),
    column-gutter: 0.9em,
    align: horizon,
    if "logo" in sys.inputs { box(image(sys.inputs.logo, width: 3.4em), radius: 0.7em, clip: true) },
    {
      text(size: 1.375em, weight: "bold", data.ministry.name)
      h(0.7em)
      text(fill: mfg, [#data.cycle.name · #t.range])
      let pn = t.parts.first().name
      if pn != none { h(0.7em); box(fill: pri, inset: (x: 0.6em, y: 0.2em), radius: 0.3em, baseline: 0.2em, text(size: 0.94em, weight: "bold", fill: on-pri, pn)) }
      if data.isDraft {
        h(0.7em)
        box(stroke: 1pt + des, inset: (x: 0.5em, y: 0.2em), radius: 0.3em, baseline: 0.2em, text(size: 0.81em, weight: "bold", fill: des, t.draft))
      }
      linebreak()
      text(weight: "bold", fill: pri, shows())
    },
    if total > 1 { text(weight: "bold", fill: mfg, [#counter(page).display() / #total]) },
  )
  v(-0.4em)
  line(length: 100%, stroke: 0.75pt + bd)
}

#let names(people) = {
  set par(leading: 0.3em)
  stack(spacing: 0.56em, ..people.map(p => grid(
    columns: (1em, 1fr),
    text(weight: "bold", fill: pri, "•"),
    if p.name == none { text(fill: mfg, t.emptySpot) } else { text(weight: "bold", p.name) },
  )))
}
#let role-caption(r) = text(size: 0.75em, fill: mfg, r)
#let shift-box(sh, body) = block(width: 100%, fill: oklch(97.6%, 0.006, 245deg), stroke: 0.6pt + bd, radius: 0.5em,
  inset: (x: 0.6em, top: 0.5em, bottom: 0.6em),
  stack(spacing: 0.5em, text(size: 0.875em, weight: "bold", fill: pri, time(sh.startTime) + "–" + time(sh.endTime)), body))

// One Sector: its tinted name bar (unless the export has one Sector), then
// each Role's caption over its names.
#let sector(sec) = {
  let body = ()
  if part.singleSector == none {
    body.push(block(width: 100%, fill: tint(sec.paletteIndex), radius: 0.25em, inset: (x: 0.6em, y: 0.25em), text(weight: "bold", fill: colour(sec.paletteIndex), sec.name)))
  }
  let roles = sec.people.map(p => p.role).dedup()
  body.push(pad(x: 0.3em, if sec.people.len() == 0 { text(fill: mfg, "—") } else if part.singleRole != none { names(sec.people) } else {
    stack(spacing: 0.5em, ..roles.map(r => stack(spacing: 0.25em, role-caption(r), names(sec.people.filter(p => p.role == r)))))
  }))
  stack(spacing: 0.4em, ..body)
}
// Sectors `cols` across, read row by row.
#let sectors(secs) = grid(columns: (1fr,) * calc.min(cols, calc.max(1, secs.len())), column-gutter: 0.9em, row-gutter: 0.75em, ..secs.map(sector))

// `only` (si, names): just that Shift and those Sectors, a piece of a card
// too tall for an image; `more` marks a piece after the first, `goes-on`
// one before the last (a note at its foot says the card goes on).
#let card(s, only: none, more: false, goes-on: false) = {
  let c = s.cancelled != none
  let head = {
    text(size: 0.81em, weight: "bold", fill: if c { des } else { mfg }, upper(weekday(s.day)))
    h(0.35em)
    text(size: 1.25em, weight: "bold", fill: if c { des } else { fg }, date(s.day))
    if s.start != "" { h(0.6em); text(weight: "bold", fill: pri, span(s)) }
    if more { h(0.6em); box(stroke: 0.75pt + mfg, inset: (x: 0.45em, y: 0.15em), radius: 0.3em, baseline: 0.15em, text(size: 0.81em, weight: "bold", fill: mfg, "continuação")) }
    if s.title != none { linebreak(); text(weight: "bold", s.title) }
  }
  let rows = ()
  if c {
    rows.push(block(width: 100%, fill: des-bg, inset: 0.75em, align(center, text(size: 1.06em, weight: "bold", fill: des, s.cancelled))))
  } else {
    let multi = s.shifts.len() > 1
    for (si, sh) in s.shifts.enumerate() {
      if only != none and si != only.si { continue }
      let body = sectors(sh.sectors.filter(sec => only == none or sec.name in only.names))
      rows.push(if multi { pad(0.5em, shift-box(sh, body)) } else { pad(x: 0.6em, y: 0.6em, body) })
    }
  }
  if goes-on { rows.push(block(width: 100%, fill: acc, inset: (x: 0.6em, y: 0.4em), align(right, text(size: 0.81em, weight: "bold", fill: mfg, "continua na próxima imagem →")))) }
  row-mark(s.day)
  block(width: 100%, stroke: 0.75pt + if c { des } else { bd }, radius: 0.75em, clip: true, fill: white, breakable: false, stack(
    block(width: 100%, fill: if c { des-bg } else { acc }, inset: (x: 0.6em, y: 0.5em), stroke: (bottom: 0.75pt + if c { des } else { bd }), head),
    ..rows,
  ))
}

#context {
  let avail = max-height - measure(block(width: content-width, header)).height - gap
  let fits(c) = measure(block(width: content-width, c)).height <= avail
  // A card too tall for an image: per Shift, then per run of Sectors that fits.
  let pieces(s) = {
    let whole = card(s)
    if s.cancelled != none or fits(whole) { return (whole,) }
    // what each piece holds, measured with the foot note so any piece fits
    let out = ()
    for (si, sh) in s.shifts.enumerate() {
      let names = ()
      for sec in sh.sectors {
        let more = names + (sec.name,)
        if names.len() > 0 and not fits(card(s, only: (si: si, names: more), more: true, goes-on: true)) {
          out.push((si: si, names: names))
          names = (sec.name,)
        } else { names = more }
      }
      out.push((si: si, names: names))
    }
    out.enumerate().map(((i, o)) => card(s, only: o, more: i > 0, goes-on: i < out.len() - 1))
  }
  // Whole cards one after another; a card that does not fit the space left
  // starts the next image.
  let pages = ((),)
  let used = 0pt
  for c in sittings.map(pieces).flatten() {
    let h = measure(block(width: content-width, c)).height
    if pages.last().len() > 0 and used + gap + h > avail {
      pages.push(())
      used = 0pt
    }
    used += if pages.last().len() > 0 { gap + h } else { h }
    pages.last().push(c)
  }
  for (i, p) in pages.enumerate() {
    if i > 0 { pagebreak() }
    stack(spacing: gap, header, ..p)
  }
}
