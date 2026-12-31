// Schedule export, Cartões para celular (#1511, spec #1507): portrait images
// 1080 px wide (540pt at 144 ppi) and at most 1600 px tall (800pt), one card
// per service in the server's order (date and time; stacked parts, spec #1522,
// each under a label naming the part), Sectors 3 across. From the locked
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
// each Role's caption (unless the part has one Role) over its names; `roles`
// the Roles and names of a piece (`role-groups`).
#let sector(part, sec, roles: none) = {
  let body = ()
  if part.singleSector == none {
    body.push(block(width: 100%, fill: tint(sec.paletteIndex), radius: 2pt, inset: (x: 5pt, y: 2pt),
      text(weight: "bold", fill: colour(sec.paletteIndex), sec.name)))
  }
  let groups = role-groups(sec, roles: roles)
  body.push(pad(x: 2.4pt, if sec.people.len() == 0 { text(fill: mfg, "—") } else if part.singleRole != none { names(groups.map(g => g.people).flatten()) } else {
    stack(spacing: 4pt, ..groups.map(g => stack(spacing: 2pt, text(size: 6pt, fill: mfg, g.role), names(g.people))))
  }))
  stack(spacing: 3.2pt, ..body)
}
// Sectors `cols` across, read row by row.
#let sectors(part, secs) = grid(columns: (1fr,) * cols, column-gutter: 7pt, row-gutter: 6pt, ..secs.map(x => sector(part, x.sec, roles: x.roles)))

// `only`: what a piece of a card too tall for an image shows (`shown`). `more` marks a piece after the first, which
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
    rows.push(block(width: 100%, fill: des-bg, inset: 6pt, align(center, text(size: 8.5pt, weight: "bold", fill: des, t.cancelled))))
  } else {
    let boxed = s.shifts.len() > 1 or s.shifts.first().day != none
    for (sh, secs) in shown(s, only).map(x => (x.sh, x.secs)) {
      let body = if secs.len() == 0 { text(fill: mfg, "—") } else { sectors(part, secs) }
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
  let current = none
  let used = 0pt
  // A fresh part with no services still breaks before the next one.
  let fresh = false
  for (pi, part) in data.parts.enumerate() {
    fresh = fresh or t.parts.at(pi).fresh
    let pn = t.parts.at(pi).header
    let sits = sittings(part, label: part-label(pi))
    if sits.len() == 0 { continue }
    let sample = day(sits.first().day) + " – " + day(sits.last().endDay)
    let single = section-single(pi)
    let avail = max-height - height(header-bar(pn, sample, 99, 99, single: single)) - gap
    // A card too tall for an image is cut (`cut-card`); every piece is
    // measured with both tags and its label, so it fits wherever it lands.
    let pieces(s) = {
      let fits(c) = height(if s.run == none { c } else { labelled(s, c) }) <= avail
      let whole = card(part, s)
      if s.cancelled or fits(whole) { return (whole,) }
      let out = cut-card(s, (sel, later) => fits(card(part, s, only: sel, more: true, goes-on: true)))
      out.enumerate().map(((i, o)) => card(part, s, only: o, more: i > 0, goes-on: i < out.len() - 1))
    }
    // Cards one after another; a card that does not fit the space left
    // starts the next image. A `fresh` part starts a fresh image.
    if current == none or fresh {
      fresh = false
      if current != none { pages.push(current) }
      current = (pn: pn, single: single, days: (), cards: ())
      used = 0pt
    }
    for s in sits {
      for (k, piece) in pieces(s).enumerate() {
        let item(fresh) = if has-label(s, k == 0, fresh) { labelled(s, piece) } else { piece }
        let c = item(current.cards.len() == 0)
        let h = height(c)
        if current.cards.len() > 0 and used + gap + h > avail {
          pages.push(current)
          current = (pn: pn, single: single, days: (), cards: ())
          used = 0pt
          c = item(true)
          h = height(c)
        }
        used += if current.cards.len() > 0 { gap + h } else { h }
        current.cards.push(c)
        current.days += (s.day, s.endDay)
      }
    }
  }
  if current != none { pages.push(current) }
  for (i, p) in pages.enumerate() {
    if i > 0 { pagebreak() }
    stack(spacing: gap, header-bar(p.pn, day-span(p.days), i + 1, pages.len(), single: p.single), ..p.cards)
  }
}
