// Schedule export, Cartões para celular (#1511, spec #1507): portrait images
// 1080 px wide (540pt at 144 ppi) and at most 1600 px tall (800pt), one card
// per service in date and time order, Sectors 3 across. From the locked
// prototype (prototype/phone-cards-new-look, phone-cards.typ). A card that
// does not fit the space left starts the next image; a card taller than an
// image is cut by Shift, then by runs of Sectors. The shared look (payload,
// colours, header, names, dates) is ../_shared/shared.typ.
#import "../_shared/shared.typ": *

#let cols = 3
#let page-width = 540pt
#let margin = (x: 16pt, top: 16pt, bottom: 16pt)
#let content-width = page-width - 2 * margin.x
// 1600 px at 144 ppi, less the margins; 1pt spare against rounding.
#let max-height = 800pt - margin.top - margin.bottom - 1pt
#let gap = 0.9 * name-pt

#set document(title: document-title)
#set page(width: page-width, height: auto, margin: margin, fill: paper)
#set text(font: "Atkinson Hyperlegible", size: name-pt, fill: fg)
#set par(leading: 0.35em)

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
    let avail = max-height - height(header-bar(pn, sample, 99, 99)) - gap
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
    stack(spacing: gap, header-bar(p.pn, day-span(p.days), i + 1, pages.len()), ..p.cards)
  }
}
