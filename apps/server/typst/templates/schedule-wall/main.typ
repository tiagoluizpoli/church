// Schedule export, Mural de cartões (#1510, spec #1507): landscape A4 pages,
// each one image of 1600×1131 px. One card per service, 5 across, in the
// server's order (date and time, or group by group under a label naming each
// group, spec #1522). From the locked prototype
// (prototype/schedule-export-landscape-gallery, card-wall.typ). The shared
// look (payload, colours, header, names, dates) is ../_shared/shared.typ.
#import "../_shared/shared.typ": *


#show: landscape

// The wall: 5 cards across with 7pt between columns and 6pt between cards.
#let across = 5
#let gutter = 7pt
#let gap = 6pt
#let usable-height = body-height
#let col-width = (body-width - (across - 1) * gutter) / across

// One Sector of a Shift: its tinted bar repeating the written name, then
// each Role's caption over its people; `roles` the Roles and names of a
// piece (`role-groups`).
#let sector(sec, roles: none) = {
  stack(spacing: 3pt,
    block(width: 100%, fill: tint(sec.paletteIndex), inset: (x: 5pt, y: 2pt),
      text(weight: "bold", fill: colour(sec.paletteIndex), sec.name)),
    pad(x: 5pt, stack(spacing: 4pt, ..role-groups(sec, roles: roles).map(g => stack(spacing: 2pt,
      text(size: 6pt, fill: mfg, g.role), names(g.people))))),
  )
}

// A card, or one piece of a card too tall for an image. `only` is what the
// piece shows (`shown`); `none` is the whole card. A later piece says "continuação" in its heading;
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
    shown(s, only).map(x => {
      let (sh, secs) = (x.sh, x.secs)
      let body = if secs.len() == 0 { pad(x: 5pt, text(fill: mfg, "—")) } else { stack(spacing: 6pt, ..secs.map(y => sector(y.sec, roles: y.roles))) }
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
// Ordered by group, a card may sit under its group's label: the label goes
// before the group's first card and at the top of an image that continues
// the group, and moves with the card it heads. What it adds to a card.
#let label-gap = 3pt
#let label-height(s) = if s.group == none { 0pt } else { height(group-label(s.group)) + label-gap }
#let labelled(s, c) = stack(spacing: label-gap, group-label(s.group), c)
// A piece the card goes on from ends with either tag, by where the next
// piece lands: measured with the taller, it fits whichever it gets.
#let tagged-height(s, only, later, last) = if last { height(card(s, only: only, later: later)) } else {
  calc.max(..(t.continuesNextImage, t.continuesNextColumn).map(more => height(card(s, only: only, later: later, more: more))))
}

// A card taller than a whole image, with its label, is cut into pieces that
// fit (`cut-card`).
#let pieces(s) = {
  let room = usable-height - label-height(s)
  if s.cancelled or height(card(s)) <= room { return ((s: s, only: none),) }
  cut-card(s, (only, later) => tagged-height(s, only, later, false) <= room).map(only => (s: s, only: only))
}

// Cards go left to right, row after row, each column stacking its cards; a
// card that does not fit under its column closes the row, and one that does
// not fit the space left starts the next image. Images fill one after
// another, with no evening out. Each item is a piece's `height`, its
// label's `label` and whether it `starts` its group; the first piece of an
// image counts its label too. Gives each image's rows of columns of piece
// indices.
#let pack(items) = {
  let images = ()
  let rows = ()
  let used = 0pt
  let cols = ((),) * across
  let tall = (0pt,) * across
  let count = 0
  // `none` closes the last row.
  for (k, x) in items.enumerate() + ((none, none),) {
    let h = if x == none { none } else { x.height + if x.starts or (rows.len() == 0 and count == 0) { x.label } else { 0pt } }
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
        h = x.height + x.label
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
  let images = pack(items.map(x => (height: tagged-height(x.s, x.only, x.later, x.last),
    label: label-height(x.s), starts: x.s.group-start and not x.later)))
  let on = (:)
  for (n, rows) in images.enumerate() { for k in rows.flatten() { on.insert(str(k), n) } }
  for (n, rows) in images.enumerate() {
    if n > 0 { pagebreak() }
    let top = rows.first().first().first()
    stack(spacing: gap, ..rows.map(cols => grid(columns: (col-width,) * across, column-gutter: gutter,
      ..cols.map(col => stack(spacing: gap, ..col.map(k => {
        let x = items.at(k)
        let more = if x.last { none } else if on.at(str(k + 1)) == n { t.continuesNextColumn } else { t.continuesNextImage }
        let c = draw(x, more)
        if x.s.group != none and ((x.s.group-start and not x.later) or k == top) { labelled(x.s, c) } else { c }
      }))))))
  }
}

// Each part starts a fresh image, named in its header.
#for (pi, part) in data.parts.enumerate() {
  if pi > 0 { pagebreak() }
  part-mark(pi)
  wall(part)
}
