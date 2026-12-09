// PROTOTYPE, throwaway (#1499). Layout 3, Card wall: one card per service in
// date order, packed `across` a row, left to right, row after row. A card
// heads with its date and whole time block; a block with several Shifts
// shows each under the same time tag. A card taller than a page is cut into
// pieces that fit, each keeping the card's head.
#import "common.typ": *
#show: setup

#let across = 5
#let gutter = 7pt
#let gap = 6pt

// `only` (si, names): just that Shift and those Sectors, a piece of a card too tall for a page.
#let card(s, only: none) = {
  let rows = ()
  if s.cancelled != none {
    rows.push(block(width: 100%, fill: des-bg, inset: 6pt, align(center, text(size: 8.5pt, weight: "bold", fill: des, s.cancelled))))
  } else {
    let multi = s.shifts.len() > 1
    for (si, sh) in s.shifts.enumerate() {
      if only != none and si != only.si { continue }
      let secs = sh.sectors.filter(sec => only == none or sec.name in only.names).map(sec => {
        let roles = sec.people.map(p => p.role).dedup()
        let body = ()
        if part.singleSector == none {
          body.push(block(width: 100%, fill: tint(sec.paletteIndex), inset: (x: 5pt, y: 2pt), text(weight: "bold", fill: colour(sec.paletteIndex), sec.name)))
        }
        body.push(pad(x: 5pt, if part.singleRole != none { names(sec.people) } else {
          stack(spacing: 4pt, ..roles.map(r => stack(spacing: 2pt, role-caption(r), names(sec.people.filter(p => p.role == r)))))
        }))
        stack(spacing: 3pt, ..body)
      })
      let content = stack(spacing: 5pt, ..secs)
      rows.push(pad(y: 4pt, if multi { stack(spacing: 4pt, pad(x: 5pt, chip(sh)), content) } else { content }))
    }
  }
  let head = {
    when(s)
    h(1fr)
    if s.start != "" { text(size: 7.5pt, weight: "bold", fill: pri, span(s)) }
    if s.title != none { linebreak(); text(size: 7.5pt, weight: "bold", s.title) }
  }
  row-mark(s.day)
  stack(
    block(width: 100%, fill: acc, inset: (x: 5pt, y: 4pt), stroke: (bottom: 0.75pt + bd), head),
    ..rows.enumerate().map(((i, r)) => if i == 0 { (r,) } else { (line(length: 100%, stroke: 0.6pt + bd), r) }).flatten(),
  )
}

#let col-width = (usable-width - (across - 1) * gutter) / across
#let framed(c, breakable: false) = block(width: 100%, stroke: 0.75pt + bd, radius: 6pt, clip: true, fill: white, breakable: breakable, c)

// Packed by hand, measuring every card: cards go left to right, row after
// row; a card that no longer fits starts a new page. Typst's own columns
// squeeze a card into a too-short region at a page bottom.
#context {
  let fits(c) = measure(block(width: col-width, framed(c))).height <= usable-height
  // A card too tall for a page is cut: per Shift, then per run of Sectors that fits.
  let pieces(s) = {
    let whole = card(s)
    if s.cancelled != none or fits(whole) { return (whole,) }
    let out = ()
    for (si, sh) in s.shifts.enumerate() {
      let names = ()
      for sec in sh.sectors {
        let more = names + (sec.name,)
        if names.len() > 0 and not fits(card(s, only: (si: si, names: more))) {
          out.push(card(s, only: (si: si, names: names)))
          names = (sec.name,)
        } else { names = more }
      }
      out.push(card(s, only: (si: si, names: names)))
    }
    out
  }
  let cards = sittings.map(pieces).flatten()
  let pages = ()
  let page = ()
  let used = 0pt
  let cols = ((),) * across
  let heights = (0pt,) * across
  // `none` closes the last row
  for c in cards + (none,) {
    let h = if c != none { measure(block(width: col-width, framed(c))).height } else { 0pt }
    let i = calc.rem(cols.map(col => col.len()).sum(), across)
    let overflow = c != none and used + heights.at(i) + h > usable-height
    if c == none or overflow {
      if heights.any(x => x > 0pt) {
        page.push(grid(columns: (1fr,) * across, column-gutter: gutter, ..cols.map(col => stack(spacing: gap, ..col))))
        used += calc.max(..heights) + gap
      }
      cols = ((),) * across
      heights = (0pt,) * across
      i = 0
      if overflow and used + h > usable-height {
        if page.len() > 0 { pages.push(page) }
        page = ()
        used = 0pt
      }
      if c == none { continue }
    }
    cols.at(i).push(framed(c))
    heights.at(i) += h + gap
  }
  if page.len() > 0 { pages.push(page) }
  for (pi, p) in pages.enumerate() {
    if pi > 0 { pagebreak() }
    stack(spacing: gap, ..p)
  }
}
