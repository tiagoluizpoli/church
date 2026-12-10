// Schedule export, Datas em colunas (#1508, spec #1507): landscape A4 pages,
// each one image of 1600×1131 px. Every service in date and time order across
// the top, at most 6 a table; down the left each Sector once, beside its
// Role rows. From the
// locked prototype (prototype/schedule-export-landscape-gallery,
// dates-across.typ). The shared look (payload, colours, header, names,
// dates) is ../_shared/shared.typ.
#import "../_shared/shared.typ": *

#let max-cols = 6
#let quiet = 0.5pt + mut
#let sector-edge = 0.9pt + bd
#let role-pt = 6pt

#show: landscape
// A Role row never splits across images; the date header repeats.
#set table.cell(breakable: false)

// A service's people in one Role, each Shift in its box when it has
// several; `lo`–`hi` the names of a later piece of a Role row too tall for
// an image, which leaves out a Shift with none left.
#let shift-names(s, sector, role, lo: 0, hi: none) = {
  let held(sh) = slice-of(people(sh, sector, role), lo, hi)
  let shown = if lo == 0 { s.shifts } else { s.shifts.filter(sh => held(sh).len() > 0) }
  if s.shifts.len() == 1 and s.shifts.first().day == none {
    if shown.len() > 0 { names-or-dash(held(shown.first())) }
  } else {
    stack(spacing: 5pt, ..shown.map(sh => shift-box(sh, names-or-dash(held(sh)))))
  }
}

// Consecutive services, at most `max-cols` held ones a table; a cancelled
// service is a narrow strip that does not count.
#let chunks(sits) = {
  let out = ()
  let cur = ()
  let live = 0
  for s in sits {
    if not s.cancelled and live == max-cols {
      out.push(cur)
      cur = ()
      live = 0
    }
    cur.push(s)
    if not s.cancelled { live += 1 }
  }
  if cur.len() > 0 { out.push(cur) }
  out
}

// `id` names the table, for the marks that say which image each of its Role
// rows landed on.
#let columns-table(sits, id) = context {
  let secs = shape(sits.filter(s => not s.cancelled))
  // Only cancelled services: one row for their strips.
  let rows-of = if secs.len() == 0 { ((name: none, paletteIndex: 0, roles: (none,)),) } else { secs }
  // The Sector and Role columns are as wide as their longest name, up to
  // a cap past which a name wraps.
  let widest(words, cap, ..style) = calc.min(cap, calc.max(0pt, ..words.map(w => measure(text(..style, w)).width))) + 10pt
  let named = rows-of.filter(sec => sec.name != none)
  let sector-width = widest(named.map(sec => sec.name), 64pt, weight: "bold")
  let role-width = widest(named.map(sec => sec.roles).flatten(), 64pt, size: role-pt)
  let columns = (sector-width, role-width) + sits.map(s => if s.cancelled { 40pt } else { 1fr })
  // A cancelled service says so in its repeating header, on every image.
  let head(s) = if s.cancelled {
    table.cell(fill: des-bg, stroke: (left: sector-edge), inset: (x: 2pt, y: 3pt), align: center,
      text(weight: "bold", fill: des, {
        text(size: 6.5pt, upper(weekday(s.day))); linebreak(); text(size: 8pt, date(s.day))
        v(3pt)
        text(size: 7.5pt, t.noService.split(" ").map(w => [#w]).join(linebreak()))
      }))
  } else {
    table.cell(fill: acc, stroke: (left: sector-edge), { when(s); linebreak(); when-detail(s) })
  }
  let heads = (table.cell(colspan: 2, fill: acc, []), ..sits.map(head))
  // A Sector, once in a tinted cell spanning `rows` of its Role rows.
  let sector-cell(sec, rows, top) = table.cell(rowspan: rows, breakable: true, fill: tint(sec.paletteIndex), stroke: (top: top),
    text(weight: "bold", fill: colour(sec.paletteIndex), sec.name))
  // A Role row's Role; a later piece of a row too tall for an image says
  // "continuação". `mark` says which image the row is on.
  let label(sec, role, lo, top, mark: none) = {
    let body = {
      mark
      if role != none { text(size: role-pt, fill: mfg, role) }
      if lo > 0 { linebreak(); text(size: role-pt, weight: "bold", fill: mfg, t.continued) }
    }
    if sec.name == none { table.cell(colspan: 2, stroke: (top: top), body) } else {
      table.cell(fill: tint(sec.paletteIndex).lighten(50%), stroke: (top: top), body)
    }
  }
  let held(s, sec, role, lo, hi, top) = table.cell(stroke: (top: top, left: sector-edge), { row-mark(s); shift-names(s, sec.name, role, lo: lo, hi: hi) })
  // The height of a header or Role row, as one row of this table.
  let tall(cells) = measure(block(width: body-width, table(columns: columns, inset: 5pt, stroke: none, ..cells))).height
  let room = body-height - tall(heads) - 2pt
  let row-height(sec, role, lo, hi) = tall((
    ..(if sec.name == none { () } else { (sector-cell(sec, 1, none),) }),
    label(sec, role, lo, none),
    ..sits.map(s => if s.cancelled { table.cell([]) } else { held(s, sec, role, lo, hi, none) })))
  // Each Role row, cut between names into pieces that fit an image when it
  // is taller than one.
  let lines = ()
  for (ki, sec) in rows-of.enumerate() {
    for (ri, role) in sec.roles.enumerate() {
      let top = if ki == 0 and ri == 0 { none } else if ri == 0 { sector-edge } else { quiet }
      let most = calc.max(0, ..sits.filter(s => not s.cancelled).map(s => s.shifts.map(sh => people(sh, sec.name, role).len())).flatten())
      if row-height(sec, role, 0, none) <= room {
        lines.push((ki: ki, sec: sec, role: role, lo: 0, hi: none, top: top))
        continue
      }
      let lo = 0
      for k in range(1, most) {
        if row-height(sec, role, lo, k + 1) > room {
          lines.push((ki: ki, sec: sec, role: role, lo: lo, hi: k, top: if lo == 0 { top } else { quiet }))
          lo = k
        }
      }
      lines.push((ki: ki, sec: sec, role: role, lo: lo, hi: none, top: if lo == 0 { top } else { quiet }))
    }
  }
  // The image each Role row landed on in the last layout pass. A Sector's
  // cell spans its rows on one image; a Sector that goes on to the next
  // image starts a new cell there, so every image names its Sectors.
  let landed = (:)
  for m in query(<sector-line>).filter(m => m.value.table == id) {
    landed.insert(str(m.value.line), m.location().page())
  }
  let image-of(n) = landed.at(str(n), default: none)
  let spans = (:)
  let start = 0
  for n in range(1, lines.len() + 1) {
    if n == lines.len() or lines.at(n).ki != lines.at(start).ki or image-of(n) != image-of(start) {
      spans.insert(str(start), n - start)
      start = n
    }
  }
  let cells = ()
  for (n, line) in lines.enumerate() {
    if line.sec.name != none and str(n) in spans {
      cells.push(sector-cell(line.sec, spans.at(str(n)), if n == 0 { none } else if line.top == quiet { quiet } else { sector-edge }))
    }
    cells.push(label(line.sec, line.role, line.lo, line.top, mark: [#metadata((table: id, line: n)) <sector-line>]))
    for s in sits {
      if s.cancelled {
        // The strip runs down the whole table, breaking with it.
        if n == 0 {
          cells.push(table.cell(rowspan: lines.len(), breakable: true, fill: des-bg, stroke: (left: sector-edge), row-mark(s)))
        }
        continue
      }
      cells.push(held(s, line.sec, line.role, line.lo, line.hi, line.top))
    }
  }
  block(stroke: 0.75pt + bd, radius: 6pt, clip: true, width: 100%, fill: white, spacing: 9pt,
    table(columns: columns, inset: 5pt, stroke: none, table.header(repeat: true, ..heads), ..cells))
}

// Each part starts a fresh image, named in its header.
#for (pi, part) in data.parts.enumerate() {
  if pi > 0 { pagebreak() }
  part-mark(pi)
  for (ci, sits) in chunks(sittings(part)).enumerate() { columns-table(sits, str(pi) + "-" + str(ci)) }
}
