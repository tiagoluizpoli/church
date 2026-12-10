// Schedule export, Mural de cartões (#1510, spec #1507): landscape A4 pages,
// each one image of 1600×1131 px. One card per service, 5 across, in date
// and time order. From the locked prototype
// (prototype/schedule-export-landscape-gallery, card-wall.typ). The shared
// look (payload, colours, header, names, dates) is ../_shared/shared.typ.
#import "../_shared/shared.typ": *

#let page-width = 841.89pt
#let page-height = 595.28pt
#let margin = landscape-margin

#show: landscape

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
