// PROTOTYPE, throwaway (#1499). Layout 3, Card wall: one card per service and
// date, packed into columns on a landscape page (4 across for a one-Sector
// Ministry, 3 otherwise), left to right, row after row. A card taller
// than a page is cut into pieces that fit.
#import "common.typ": *
#show: setup

#let quiet = 0.5pt + mut
#let across = if part.singleSector == none { 3 } else { 4 }
#let gutter = 9pt

// `only` (si, names): just that Shift and those Sectors, a piece of a card too tall for a page.
#let card(svc, ev, only: none) = {
  let multi = svc.shifts.len() > 1
  let rows = ()
  let b = if not ev.cancelled { ev.timeBlocks.at(svc.bi) }
  if ev.cancelled or b.cancelled {
    rows.push(block(width: 100%, fill: des-bg, inset: 8pt, align(center, text(size: 12pt, weight: "bold", fill: des, if ev.cancelled { t.noService } else { t.cancelled }))))
  } else {
    for (si, s) in b.shifts.enumerate() {
      if only != none and si != only.si { continue }
      let secs = s.sectors.filter(sec => only == none or sec.name in only.names).map(sec => {
        let roles = sec.people.map(p => p.role).dedup()
        let body = ()
        if part.singleSector == none {
          body.push(block(width: 100%, fill: tint(sec.paletteIndex), inset: (x: 6pt, y: 3pt), text(weight: "bold", fill: colour(sec.paletteIndex), sec.name)))
        }
        body.push(pad(x: 6pt, if part.singleRole != none { names(sec.people) } else {
          stack(spacing: 5pt, ..roles.map(r => stack(spacing: 2.5pt, role-caption(r), names(sec.people.filter(p => p.role == r)))))
        }))
        stack(spacing: 4pt, ..body)
      })
      let content = stack(spacing: 7pt, ..secs)
      rows.push(if multi {
        grid(columns: (24pt, 1fr), column-gutter: 0pt,
          grid.cell(fill: pri, align: center + horizon, inset: 3pt, rotate(-90deg, reflow: true, text(size: 10.5pt, weight: "bold", fill: on-pri, shift-label(s)))),
          pad(y: 6pt, content))
      } else { pad(y: 6pt, content) })
    }
  }
  let when = {
    text(size: 9.5pt, weight: "bold", fill: if ev.cancelled { des } else { mfg }, upper(weekday(ev.startDay)))
    h(4pt)
    text(size: 13pt, weight: "bold", fill: if ev.cancelled { des } else { fg }, date(ev.startDay))
    h(1fr)
    text(size: 10.5pt, weight: "bold", fill: pri, svc.name.split(" · ").last())
  }
  row-mark(svc.name)
  stack(
    block(width: 100%, fill: acc, inset: (x: 7pt, y: 5pt), stroke: (bottom: 0.75pt + bd), when),
    ..rows.enumerate().map(((i, r)) => if i == 0 { (r,) } else { (line(length: 100%, stroke: 1.6pt + pri), r) }).flatten(),
  )
}

#let col-width = (usable-width - (across - 1) * gutter) / across
#let gap = 8pt
#let framed(c, breakable: false) = block(width: 100%, stroke: 0.75pt + bd, radius: 6pt, clip: true, fill: white, breakable: breakable, c)
#let group-bar(name) = block(width: 100%, fill: pri, radius: 6pt, inset: (x: 9pt, y: 6pt), bar(name))

// Packed by hand, measuring every card: cards go left to right, row after
// row; a card that no longer fits starts a new page, the group's bar
// repeated over it. Typst's own columns squeeze a card into a too-short
// region at a page bottom. A card taller than a page gets pages of its own.
#context {
  let bar-h = measure(block(width: usable-width, group-bar("X"))).height + gap
  let pages = ()
  let page = ()
  let used = 0pt
  for g in services.map(s => s.group).dedup() {
    // A card too tall for a page is cut into pieces: per Shift, then per run
    // of Sectors that fits; each piece keeps the date header.
    let fits(c) = measure(block(width: col-width, framed(c))).height + bar-h <= usable-height
    let pieces(svc, ev) = {
      let whole = card(svc, ev)
      if ev.cancelled or ev.timeBlocks.at(svc.bi).cancelled or fits(whole) { return (whole,) }
      let out = ()
      for (si, s) in ev.timeBlocks.at(svc.bi).shifts.enumerate() {
        let names = ()
        for sec in s.sectors {
          let more = names + (sec.name,)
          if names.len() > 0 and not fits(card(svc, ev, only: (si: si, names: more))) {
            out.push(card(svc, ev, only: (si: si, names: names)))
            names = (sec.name,)
          } else { names = more }
        }
        out.push(card(svc, ev, only: (si: si, names: names)))
      }
      out
    }
    let cards = services.filter(s => s.group == g).map(svc => svc.events.map(ev => pieces(svc, ev))).flatten()
    let cols = ((),) * across
    let heights = (0pt,) * across
    // `none` closes the group's last section
    for c in cards + (none,) {
      let h = if c != none { measure(block(width: col-width, framed(c))).height } else { 0pt }
      let tall = c != none and h + bar-h > usable-height
      // left to right, then the next row: cards keep their reading order
      let i = calc.rem(cols.map(col => col.len()).sum(), across)
      let overflow = c != none and not tall and used + bar-h + heights.at(i) + h > usable-height
      if c == none or tall or overflow {
        if heights.any(x => x > 0pt) {
          page.push(group-bar(g))
          page.push(grid(columns: (1fr,) * across, column-gutter: gutter, ..cols.map(col => stack(spacing: gap, ..col))))
          used += bar-h + calc.max(..heights) + gap
        }
        cols = ((),) * across
        heights = (0pt,) * across
        i = 0
        if tall or overflow {
          if page.len() > 0 { pages.push(page) }
          page = ()
          used = 0pt
        }
        // too tall for any page: pages of its own, breaking between rows
        if tall { pages.push((group-bar(g), framed(c, breakable: true))) }
        if c == none or tall { continue }
      }
      cols.at(i).push(framed(c))
      heights.at(i) += h + gap
    }
  }
  if page.len() > 0 { pages.push(page) }
  for (pi, p) in pages.enumerate() {
    if pi > 0 { pagebreak() }
    stack(spacing: gap, ..p)
  }
}
