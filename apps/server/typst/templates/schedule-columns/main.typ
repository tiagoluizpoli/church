// Schedule export, Datas em colunas (#1508, spec #1507): landscape A4 pages,
// each one image of 1600×1131 px. Every service in date and time order across
// the top, at most 6 a table; Sector › Role rows down the left. From the
// locked prototype (prototype/schedule-export-landscape-gallery,
// dates-across.typ). The shared look (payload, colours, header, names,
// dates) is ../_shared/shared.typ.
#import "../_shared/shared.typ": *

#let max-cols = 6
#let quiet = 0.5pt + mut
#let sector-edge = 0.9pt + bd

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

#let columns-table(sits) = context {
  let secs = shape(sits.filter(s => not s.cancelled))
  // Only cancelled services: one row for their strips.
  let rows-of = if secs.len() == 0 { ((name: none, paletteIndex: 0, roles: (none,)),) } else { secs }
  let columns = (86pt,) + sits.map(s => if s.cancelled { 40pt } else { 1fr })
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
  let heads = (table.cell(fill: acc, []), ..sits.map(head))
  // A Role row: the Sector and Role, then each held service's names `lo`
  // to `hi`. The Sector on every one of its Role rows, so a Sector may
  // break between images and still name every row; a later piece of a row
  // too tall for an image says "continuação".
  let label(sec, role, lo, top) = table.cell(fill: if sec.name == none { white } else { tint(sec.paletteIndex) }, stroke: (top: top), {
    if sec.name != none { text(weight: "bold", fill: colour(sec.paletteIndex), sec.name) }
    if role != none { linebreak(); text(size: 6pt, fill: mfg, role) }
    if lo > 0 { linebreak(); text(size: 6pt, weight: "bold", fill: mfg, t.continued) }
  })
  let held(s, sec, role, lo, hi, top) = table.cell(stroke: (top: top, left: sector-edge), { row-mark(s); shift-names(s, sec.name, role, lo: lo, hi: hi) })
  // The height of a header or Role row, as one row of this table.
  let tall(cells) = measure(block(width: body-width, table(columns: columns, inset: 5pt, stroke: none, ..cells))).height
  let room = body-height - tall(heads) - 2pt
  let row-height(sec, role, lo, hi) = tall((label(sec, role, lo, none),
    ..sits.map(s => if s.cancelled { table.cell([]) } else { held(s, sec, role, lo, hi, none) })))
  // Each Role row, cut between names into pieces that fit an image when it
  // is taller than one.
  let lines = ()
  for (ki, sec) in rows-of.enumerate() {
    for (ri, role) in sec.roles.enumerate() {
      let top = if ki == 0 and ri == 0 { none } else if ri == 0 { sector-edge } else { quiet }
      let most = calc.max(0, ..sits.filter(s => not s.cancelled).map(s => s.shifts.map(sh => people(sh, sec.name, role).len())).flatten())
      if row-height(sec, role, 0, none) <= room {
        lines.push((sec: sec, role: role, lo: 0, hi: none, top: top))
        continue
      }
      let lo = 0
      for k in range(1, most) {
        if row-height(sec, role, lo, k + 1) > room {
          lines.push((sec: sec, role: role, lo: lo, hi: k, top: if lo == 0 { top } else { quiet }))
          lo = k
        }
      }
      lines.push((sec: sec, role: role, lo: lo, hi: none, top: if lo == 0 { top } else { quiet }))
    }
  }
  let cells = ()
  for (n, line) in lines.enumerate() {
    cells.push(label(line.sec, line.role, line.lo, line.top))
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
  for sits in chunks(sittings(part)) { columns-table(sits) }
}
