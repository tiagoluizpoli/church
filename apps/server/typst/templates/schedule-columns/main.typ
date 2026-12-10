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

#let shift-names(s, sector, role) = {
  if s.shifts.len() == 1 and s.shifts.first().day == none { names-or-dash(people(s.shifts.first(), sector, role)) } else {
    stack(spacing: 5pt, ..s.shifts.map(sh => shift-box(sh, names-or-dash(people(sh, sector, role)))))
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

#let columns-table(sits) = {
  let secs = shape(sits.filter(s => not s.cancelled))
  // Only cancelled services: one row for their strips.
  let rows-of = if secs.len() == 0 { ((name: none, paletteIndex: 0, roles: (none,)),) } else { secs }
  let rows = rows-of.map(sec => sec.roles.len()).sum()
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
  let header = table.header(repeat: true, table.cell(fill: acc, []), ..sits.map(head))
  let cells = ()
  let first = true
  for (ki, sec) in rows-of.enumerate() {
    for (ri, role) in sec.roles.enumerate() {
      let top = if ki == 0 and ri == 0 { none } else if ri == 0 { sector-edge } else { quiet }
      // The Sector on every one of its Role rows, so a Sector may break
      // between images and still name every row.
      cells.push(table.cell(fill: if sec.name == none { white } else { tint(sec.paletteIndex) }, stroke: (top: top), {
        if sec.name != none { text(weight: "bold", fill: colour(sec.paletteIndex), sec.name) }
        if role != none { linebreak(); text(size: 6pt, fill: mfg, role) }
      }))
      for s in sits {
        if s.cancelled {
          // The strip runs down the whole table, breaking with it.
          if first {
            cells.push(table.cell(rowspan: rows, breakable: true, fill: des-bg, stroke: (left: sector-edge), row-mark(s)))
          }
          continue
        }
        cells.push(table.cell(stroke: (top: top, left: sector-edge), { row-mark(s); shift-names(s, sec.name, role) }))
      }
      first = false
    }
  }
  block(stroke: 0.75pt + bd, radius: 6pt, clip: true, width: 100%, fill: white, spacing: 9pt,
    table(columns: columns, inset: 5pt, stroke: none, header, ..cells))
}

// Each part starts a fresh image, named in its header.
#for (pi, part) in data.parts.enumerate() {
  if pi > 0 { pagebreak() }
  part-mark(pi)
  for sits in chunks(sittings(part)) { columns-table(sits) }
}
